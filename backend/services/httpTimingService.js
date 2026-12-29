const axios = require("axios");
const http = require("node:http");
const https = require("node:https");
const { performance } = require("node:perf_hooks");
const { analyzeCdnAndCache } = require("./cdnCacheService");
const { validateTargetUrl } = require("./ipSafety");

function makePinnedLookup(address, family) {
  return (_hostname, options, callback) => {
    if (options && options.all) {
      callback(null, [{ address, family }]);
    } else {
      callback(null, address, family);
    }
  };
}

class TimingHttpAgent extends http.Agent {
  constructor(timing, lookup) {
    super({ keepAlive: false });
    this.timing = timing;
    this.lookup = lookup;
  }

  createConnection(options, callback) {
    const socket = super.createConnection({ ...options, lookup: this.lookup }, callback);
    socket.once("connect", () => {
      this.timing.tcpConnectionMs = Number((performance.now() - this.timing.started).toFixed(2));
    });
    socket.once("data", () => {
      if (this.timing.ttfbMs === null) {
        this.timing.ttfbMs = Number((performance.now() - this.timing.started).toFixed(2));
      }
    });
    return socket;
  }
}

class TimingHttpsAgent extends https.Agent {
  constructor(timing, lookup) {
    super({ keepAlive: false });
    this.timing = timing;
    this.lookup = lookup;
  }

  createConnection(options, callback) {
    const socket = super.createConnection({ ...options, lookup: this.lookup }, callback);
    socket.once("connect", () => {
      this.timing.tcpConnectionMs = Number((performance.now() - this.timing.started).toFixed(2));
    });
    socket.once("secureConnect", () => {
      this.timing.tlsHandshakeMs = Number((performance.now() - this.timing.started).toFixed(2));
      this.timing.tlsVersion = socket.getProtocol();
      this.timing.alpnProtocol = socket.alpnProtocol || null;
      const cert = socket.getPeerCertificate();
      this.timing.certificate = cert && cert.subject
        ? { subject: cert.subject, issuer: cert.issuer, validTo: cert.valid_to }
        : null;
    });
    socket.once("data", () => {
      if (this.timing.ttfbMs === null) {
        this.timing.ttfbMs = Number((performance.now() - this.timing.started).toFixed(2));
      }
    });
    return socket;
  }
}

function buildPhaseTimings({ dnsDurationMs, timing, isHttps, totalDurationMs }) {
  const tcpDelta = timing.tcpConnectionMs !== null ? Number(timing.tcpConnectionMs.toFixed(2)) : null;
  const tlsDelta = isHttps && timing.tlsHandshakeMs !== null
    ? Number(
        Math.max(0, timing.tlsHandshakeMs - (timing.tcpConnectionMs ?? 0)).toFixed(2)
      )
    : null;
  const afterConnectMs = isHttps
    ? (timing.tlsHandshakeMs ?? timing.tcpConnectionMs ?? 0)
    : (timing.tcpConnectionMs ?? 0);
  const serverWaitMs = timing.ttfbMs !== null
    ? Number(Math.max(0, timing.ttfbMs - afterConnectMs).toFixed(2))
    : null;
  const contentTransferMs = timing.ttfbMs !== null && totalDurationMs !== null
    ? Number(Math.max(0, totalDurationMs - timing.ttfbMs).toFixed(2))
    : null;

  return {
    dnsMs: typeof dnsDurationMs === "number" && Number.isFinite(dnsDurationMs) ? dnsDurationMs : null,
    tcpConnectMs: tcpDelta,
    tlsHandshakeMs: tlsDelta,
    serverWaitMs,
    contentTransferMs,
    totalMs: totalDurationMs
  };
}

function inspectRedirectLocation(location, baseUrl) {
  if (!location) return null;
  try {
    const resolved = new URL(location, baseUrl);
    validateTargetUrl(resolved.href);
    return { url: resolved.href, safe: true, reason: null };
  } catch (err) {
    return { url: location, safe: false, reason: err.message };
  }
}

async function measureHttp(url, selectedAddress, family, dnsDurationMs, timeoutMs = 12000, options = {}) {
  const timing = {
    started: performance.now(),
    tcpConnectionMs: null,
    tlsHandshakeMs: null,
    tlsVersion: null,
    alpnProtocol: null,
    certificate: null,
    ttfbMs: null
  };
  const lookup = makePinnedLookup(selectedAddress, family);
  const isHttps = url.protocol === "https:";
  const httpAgent = isHttps ? undefined : new TimingHttpAgent(timing, lookup);
  const httpsAgent = isHttps ? new TimingHttpsAgent(timing, lookup) : undefined;

  try {
    const response = await axios.get(url.href, {
      timeout: timeoutMs,
      signal: options.signal,
      maxRedirects: 0,
      maxContentLength: 2 * 1024 * 1024,
      validateStatus: () => true,
      responseType: "arraybuffer",
      httpAgent,
      httpsAgent,
      headers: { "User-Agent": "NetworkExperienceDetective/1.0" }
    });

    const totalDurationMs = Number((performance.now() - timing.started).toFixed(2));
    const phaseTimings = buildPhaseTimings({ dnsDurationMs, timing, isHttps, totalDurationMs });
    const contentTransferMs = phaseTimings.contentTransferMs;

    const responseSizeBytes = Buffer.isBuffer(response.data)
      ? response.data.length
      : response.data?.byteLength ?? null;

    const httpVersionRaw = response.request?.res?.httpVersion;
    const protocolVersion = httpVersionRaw ? `HTTP/${httpVersionRaw}` : "HTTP/1.1";
    const cdnCache = analyzeCdnAndCache(response.headers);
    const isRedirect = response.status >= 300 && response.status < 400;
    const location = isRedirect ? response.headers.location || null : null;
    const redirectSafety = isRedirect ? inspectRedirectLocation(location, url.href) : null;

    return {
      success: response.status >= 200 && response.status < 300,
      statusCode: response.status,
      statusText: response.statusText || null,
      location,
      redirectSafety,
      protocolVersion,
      alpnProtocol: isHttps ? timing.alpnProtocol : null,
      responseSizeBytes,
      contentType: response.headers["content-type"] || null,
      dnsDurationMs,
      tcpConnectionMs: timing.tcpConnectionMs,
      tlsHandshakeMs: isHttps ? timing.tlsHandshakeMs : null,
      tlsVersion: isHttps ? timing.tlsVersion : null,
      certificate: isHttps ? timing.certificate : null,
      ttfbMs: timing.ttfbMs,
      contentTransferMs,
      totalDurationMs,
      phaseTimings,
      headers: cdnCache.inspectedHeaders,
      cdnCache,
      errorCode: null,
      error: response.status >= 400 ? `Target returned HTTP ${response.status}.` : null
    };
  } catch (error) {
    const code = error.code || null;
    const totalDurationMs = Number((performance.now() - timing.started).toFixed(2));
    const phaseTimings = buildPhaseTimings({ dnsDurationMs, timing, isHttps, totalDurationMs });
    return {
      success: false,
      statusCode: error.response?.status ?? null,
      statusText: error.response?.statusText || null,
      location: error.response?.status >= 300 && error.response?.status < 400
        ? error.response?.headers?.location || null
        : null,
      redirectSafety: null,
      protocolVersion: null,
      alpnProtocol: isHttps ? timing.alpnProtocol : null,
      responseSizeBytes: null,
      contentType: null,
      dnsDurationMs,
      tcpConnectionMs: timing.tcpConnectionMs,
      tlsHandshakeMs: isHttps ? timing.tlsHandshakeMs : null,
      tlsVersion: isHttps ? timing.tlsVersion : null,
      certificate: isHttps ? timing.certificate : null,
      ttfbMs: timing.ttfbMs,
      contentTransferMs: null,
      totalDurationMs,
      phaseTimings,
      headers: {},
      cdnCache: null,
      errorCode: code,
      error: error.name === "CanceledError"
        ? "HTTP request was cancelled."
        : code === "ECONNABORTED"
          ? "HTTP request timed out."
          : code === "CERT_HAS_EXPIRED" || code === "DEPTH_ZERO_SELF_SIGNED_CERT"
            ? "TLS certificate validation failed."
            : code || "HTTP request failed."
    };
  } finally {
    httpAgent?.destroy();
    httpsAgent?.destroy();
  }
}

async function measureHttpColdAndWarm(url, selectedAddress, family, dnsDurationMs, timeoutMs = 12000, options = {}) {
  const cold = await measureHttp(url, selectedAddress, family, dnsDurationMs, timeoutMs, options);

  if (cold.statusCode === null || options.signal?.aborted) {
    return {
      ...cold,
      coldWarm: {
        available: false,
        reason: "Cold request did not return an HTTP status, so repeat comparison was skipped."
      }
    };
  }

  const warm = await measureHttp(url, selectedAddress, family, 0, Math.min(timeoutMs, 8000), options);

  const ttfbDeltaMs = cold.ttfbMs !== null && warm.ttfbMs !== null
    ? Number((warm.ttfbMs - cold.ttfbMs).toFixed(2))
    : null;
  const totalDeltaMs = cold.totalDurationMs !== null && warm.totalDurationMs !== null
    ? Number((warm.totalDurationMs - cold.totalDurationMs).toFixed(2))
    : null;

  return {
    ...cold,
    coldWarm: {
      available: warm.statusCode !== null,
      cold: {
        statusCode: cold.statusCode,
        ttfbMs: cold.ttfbMs,
        contentTransferMs: cold.contentTransferMs,
        totalDurationMs: cold.totalDurationMs,
        cacheStatus: cold.cdnCache?.cache?.label || "Indeterminate"
      },
      warm: {
        statusCode: warm.statusCode,
        ttfbMs: warm.ttfbMs,
        contentTransferMs: warm.contentTransferMs,
        totalDurationMs: warm.totalDurationMs,
        cacheStatus: warm.cdnCache?.cache?.label || "Indeterminate"
      },
      ttfbDeltaMs,
      totalDeltaMs,
      note: "Repeated requests compare initial and follow-up response timings, but faster repeat timing alone does not prove a cache hit unless cache headers confirm it."
    }
  };
}

module.exports = { measureHttp, measureHttpColdAndWarm };
