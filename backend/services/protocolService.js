const http2 = require("node:http2");
const tls = require("node:tls");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { performance } = require("node:perf_hooks");

const execFileAsync = promisify(execFile);

const http3CapabilityCache = new Map();

async function checkCurlHttp3Capability() {
  const curlBin = process.env.NED_HTTP3_CURL_PATH || (process.platform === "win32" ? "curl.exe" : "curl");
  if (http3CapabilityCache.has(curlBin)) return http3CapabilityCache.get(curlBin);

  let result;
  try {
    const { stdout } = await execFileAsync(curlBin, ["--version"], {
      timeout: 2000,
      windowsHide: true,
      maxBuffer: 32 * 1024
    });
    const hasHttp3Feature = /HTTP3/i.test(stdout);
    result = {
      available: hasHttp3Feature,
      curlBin,
      skipCategory: hasHttp3Feature ? null : "runtime_missing_http3_support",
      reason: hasHttp3Feature
        ? null
        : "System curl is not compiled with HTTP/3 (nghttp3/quiche) support."
    };
  } catch {
    result = {
      available: false,
      curlBin,
      skipCategory: "curl_unavailable",
      reason: "System curl could not be queried for HTTP/3 capability."
    };
  }
  http3CapabilityCache.set(curlBin, result);
  return result;
}

function probeHttp2(url, selectedAddress, port, timeoutMs = 6000, options = {}) {
  if (url.protocol !== "https:") {
    return Promise.resolve({
      protocol: "HTTP/2",
      available: false,
      skipped: true,
      supported: null,
      statusCode: null,
      alpnProtocol: null,
      altSvcHeader: null,
      connectMs: null,
      ttfbMs: null,
      totalDurationMs: 0,
      reason: "HTTP/2 ALPN negotiation check applies to HTTPS endpoints."
    });
  }

  const startedAt = performance.now();
  const signal = options.signal;

  return new Promise((resolve) => {
    let settled = false;
    let client;
    let req;
    let connectMs = null;
    let alpnProtocol = null;
    let ttfbMs = null;
    let altSvcHeader = null;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      try { req?.close(); } catch {}
      try { client?.close(); } catch {}
      resolve({
        protocol: "HTTP/2",
        ...result
      });
    };

    const onAbort = () =>
      finish({
        available: true,
        supported: false,
        statusCode: null,
        alpnProtocol,
        altSvcHeader,
        connectMs,
        ttfbMs,
        totalDurationMs: Number((performance.now() - startedAt).toFixed(2)),
        reason: "HTTP/2 probe was cancelled."
      });

    if (signal?.aborted) return onAbort();
    signal?.addEventListener("abort", onAbort, { once: true });

    const timer = setTimeout(() => {
      finish({
        available: true,
        supported: false,
        statusCode: null,
        alpnProtocol,
        altSvcHeader,
        connectMs,
        ttfbMs,
        totalDurationMs: Number((performance.now() - startedAt).toFixed(2)),
        reason: `HTTP/2 probe timed out after ${timeoutMs} ms.`
      });
    }, timeoutMs);

    try {
      const hostname = url.hostname.replace(/^\[|\]$/g, "");
      client = http2.connect(url.origin, {
        createConnection: () => {
          const socket = tls.connect({
            host: selectedAddress,
            port,
            servername: hostname,
            ALPNProtocols: ["h2", "http/1.1"],
            rejectUnauthorized: true
          });
          socket.once("secureConnect", () => {
            connectMs = Number((performance.now() - startedAt).toFixed(2));
            alpnProtocol = socket.alpnProtocol || null;
          });
          return socket;
        }
      });

      client.on("error", (err) => {
        finish({
          available: true,
          supported: false,
          statusCode: null,
          alpnProtocol,
          altSvcHeader,
          connectMs,
          ttfbMs,
          totalDurationMs: Number((performance.now() - startedAt).toFixed(2)),
          reason: err.code || err.message || "HTTP/2 connection failed."
        });
      });

      client.on("connect", () => {
        if (alpnProtocol && alpnProtocol !== "h2") {
          return finish({
            available: true,
            supported: false,
            statusCode: null,
            alpnProtocol,
            altSvcHeader,
            connectMs,
            ttfbMs: null,
            totalDurationMs: Number((performance.now() - startedAt).toFixed(2)),
            reason: `Server negotiated ${alpnProtocol} instead of h2.`
          });
        }

        const pathWithQuery = `${url.pathname || "/"}${url.search || ""}`;
        req = client.request({
          ":method": "GET",
          ":path": pathWithQuery,
          "user-agent": "NetworkExperienceDetective/1.0"
        });

        let statusCode = null;
        req.on("response", (headers) => {
          statusCode = Number(headers[":status"]) || null;
          if (typeof headers["alt-svc"] === "string") {
            altSvcHeader = headers["alt-svc"];
          }
          if (ttfbMs === null) {
            ttfbMs = Number((performance.now() - startedAt).toFixed(2));
          }
        });

        req.on("data", () => {});

        req.on("end", () => {
          finish({
            available: true,
            supported: statusCode !== null,
            statusCode,
            alpnProtocol: alpnProtocol || "h2",
            altSvcHeader,
            connectMs,
            ttfbMs,
            totalDurationMs: Number((performance.now() - startedAt).toFixed(2)),
            reason: null
          });
        });

        req.on("error", (err) => {
          finish({
            available: true,
            supported: false,
            statusCode,
            alpnProtocol,
            altSvcHeader,
            connectMs,
            ttfbMs,
            totalDurationMs: Number((performance.now() - startedAt).toFixed(2)),
            reason: err.code || err.message || "HTTP/2 request failed."
          });
        });

        req.end();
      });
    } catch (error) {
      finish({
        available: false,
        supported: false,
        statusCode: null,
        alpnProtocol: null,
        altSvcHeader: null,
        connectMs: null,
        ttfbMs: null,
        totalDurationMs: Number((performance.now() - startedAt).toFixed(2)),
        reason: error.message || "HTTP/2 probe could not start."
      });
    }
  });
}

async function probeHttp3(url, selectedAddress, port, altSvcHeader, options = {}) {
  const advertisedViaAltSvc = typeof altSvcHeader === "string" && /\bh3(?:-\d+)?=/i.test(altSvcHeader);

  if (url.protocol !== "https:") {
    return {
      protocol: "HTTP/3 (QUIC)",
      available: false,
      skipped: true,
      skipCategory: "plaintext_http",
      supported: null,
      measured: false,
      advertisedViaAltSvc: false,
      altSvcHeader: null,
      statusCode: null,
      totalDurationMs: 0,
      reason: "HTTP/3 / QUIC applies to HTTPS endpoints only."
    };
  }

  const cap = await checkCurlHttp3Capability();
  if (!cap.available) {
    return {
      protocol: "HTTP/3 (QUIC)",
      available: false,
      skipped: true,
      skipCategory: cap.skipCategory,
      supported: null,
      measured: false,
      advertisedViaAltSvc,
      altSvcHeader: altSvcHeader || null,
      statusCode: null,
      totalDurationMs: 0,
      reason: `${cap.reason} Node.js built-in HTTP client does not expose a stable QUIC/HTTP3 client API. Alt-Svc advertisement is still reported accurately.`
    };
  }

  const hostname = url.hostname.replace(/^\[|\]$/g, "");
  const startedAt = performance.now();
  try {
    const { stdout } = await execFileAsync(
      cap.curlBin,
      [
        "--http3-only",
        "--silent",
        "--show-error",
        "--max-time",
        "6",
        "--output",
        process.platform === "win32" ? "NUL" : "/dev/null",
        "--write-out",
        "%{http_code} %{time_total}",
        "--resolve",
        `${hostname}:${port}:${selectedAddress}`,
        url.href
      ],
      {
        timeout: 7500,
        windowsHide: true,
        maxBuffer: 16 * 1024,
        signal: options.signal
      }
    );
    const [codeStr, timeStr] = stdout.trim().split(/\s+/);
    const statusCode = Number(codeStr) || null;
    const totalDurationMs = Number.isFinite(Number(timeStr))
      ? Number((Number(timeStr) * 1000).toFixed(2))
      : Number((performance.now() - startedAt).toFixed(2));

    return {
      protocol: "HTTP/3 (QUIC)",
      available: true,
      skipped: false,
      supported: statusCode !== null && statusCode > 0,
      measured: true,
      advertisedViaAltSvc,
      altSvcHeader: altSvcHeader || null,
      statusCode,
      totalDurationMs,
      reason: null
    };
  } catch (error) {
    return {
      protocol: "HTTP/3 (QUIC)",
      available: true,
      skipped: false,
      supported: false,
      measured: true,
      advertisedViaAltSvc,
      altSvcHeader: altSvcHeader || null,
      statusCode: null,
      totalDurationMs: Number((performance.now() - startedAt).toFixed(2)),
      reason: error.stderr?.trim() || error.message || "HTTP/3 QUIC handshake failed."
    };
  }
}

async function analyzeProtocols(url, selectedAddress, port, httpResult, options = {}) {
  const http1 = {
    protocol: httpResult?.protocolVersion || "HTTP/1.1",
    available: true,
    supported: httpResult?.statusCode != null,
    statusCode: httpResult?.statusCode ?? null,
    ttfbMs: httpResult?.ttfbMs ?? null,
    totalDurationMs: httpResult?.totalDurationMs ?? null,
    reason: httpResult?.statusCode == null ? (httpResult?.error || "HTTP/1.1 request did not complete.") : null
  };

  const http2 = await probeHttp2(url, selectedAddress, port, 6000, options);
  const altSvc = httpResult?.headers?.["alt-svc"] || http2?.altSvcHeader || null;
  const http3 = await probeHttp3(url, selectedAddress, port, altSvc, options);

  return {
    http1,
    http2,
    http3
  };
}

module.exports = { analyzeProtocols, probeHttp2, probeHttp3 };
