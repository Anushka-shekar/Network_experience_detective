const { performance } = require("node:perf_hooks");
const axios = require("axios");
const { validateTargetUrl, resolvePublicTarget } = require("./ipSafety");
const { runNetworkHealthCheck } = require("./networkHealthService");
const { lookupHostname } = require("./dnsService");
const { pingTarget } = require("./pingService");
const { traceTarget } = require("./traceRouteService");
const { checkTcpConnection } = require("./tcpService");
const { checkTls } = require("./tlsService");
const { measureHttpColdAndWarm } = require("./httpTimingService");
const { probeHttp2, probeHttp3 } = require("./protocolService");
const { thresholds } = require("./intelligenceConfig");
const { calculateJitter } = require("./intelligenceService");

function unavailable(error) {
  return { available: false, success: null, error };
}

function classify({ networkHealth, dns, ping, traceroute, tcp, tls, http }) {
  const findings = [];

  if (!networkHealth.remoteDiagnosisReliable) {
    findings.push({
      issue: networkHealth.status === "Local network problem"
        ? "Local connectivity problem"
        : "Internet connectivity problem",
      evidence: networkHealth.note,
      explanation: "External connectivity checks failed before the target was evaluated.",
      nextStep: "Check Wi-Fi or Ethernet, the default gateway, and whether a VPN or firewall is blocking connectivity."
    });
    return findings;
  }

  if (networkHealth.status && networkHealth.status !== "Healthy") {
    findings.push({
      issue: networkHealth.status === "DNS problem"
        ? "DNS connectivity problem"
        : networkHealth.status === "Local network problem"
          ? "Local network problem"
          : networkHealth.status === "Limited connectivity"
            ? "Limited connectivity detected"
            : "Network health is inconclusive",
      evidence: networkHealth.note || `Network health pre-check reported ${networkHealth.status}.`,
      explanation: "The pre-check found a local, DNS, or partial connectivity issue. Some individual remote checks may still succeed.",
      nextStep: "Review the interface, gateway, DNS connectivity, and individual internet endpoint checks."
    });
  }

  if (dns?.success === false && dns?.available !== false) {
    findings.push({
      issue: "DNS resolution failure",
      evidence: `${dns?.errorCode || "DNS_ERROR"}: ${dns?.error || "No address was resolved for the target."}`,
      explanation: "The target hostname could not be resolved while general connectivity checks succeeded.",
      nextStep: "Check the configured DNS resolver and try resolving the hostname with another trusted resolver."
    });
  } else if (dns?.durationMs > 500) {
    findings.push({
      issue: "High DNS lookup latency",
      evidence: `The target lookup took ${dns.durationMs} ms.`,
      explanation: "The measured hostname lookup took longer than the 500 ms diagnostic threshold.",
      nextStep: "Compare another DNS resolver and repeat the lookup to see whether the delay is consistent."
    });
  }

  if (tcp?.success === false && tcp?.available !== false) {
    findings.push({
      issue: "TCP connection failure",
      evidence: tcp.error,
      explanation: "A TCP connection to the target port could not be established from this host.",
      nextStep: "Check the target port, destination firewall, local firewall, and network route."
    });
  }

  if (
    tls?.success === false &&
    tls?.available !== false &&
    tls.failureStage !== "tcp" &&
    tcp?.success !== false
  ) {
    findings.push({
      issue: "TLS handshake failure",
      evidence: tls.error,
      explanation: "The HTTPS connection did not complete certificate-verified TLS negotiation.",
      nextStep: "Check certificate validity, supported TLS settings, and any TLS inspection or proxy on the route."
    });
  }

  if (traceroute?.hops?.length && traceroute.hops.every((hop) => hop.timeout)) {
    findings.push({
      issue: "Possible network routing or probe filtering issue",
      evidence: "All reported traceroute hops timed out.",
      explanation: "Routers may filter traceroute probes, so this alone cannot prove a routing failure.",
      nextStep: "Compare from another network and treat traceroute timeouts as inconclusive unless other checks also fail."
    });
  }

  if (Number.isInteger(http?.statusCode) && http.statusCode >= 500) {
    findings.push({
      issue: "Possible destination server problem",
      evidence: `The target returned HTTP ${http.statusCode}.`,
      explanation: "The server or an upstream service returned a server-error response.",
      nextStep: "Check the target service's health and server-side logs."
    });
  } else if (Number.isInteger(http?.statusCode) && http.statusCode >= 400) {
    findings.push({
      issue: "HTTP client error response",
      evidence: `The target returned HTTP ${http.statusCode}.`,
      explanation: "A 4xx status is an HTTP response from the server, not a DNS, TCP, or TLS connection failure.",
      nextStep: "Check the requested path, method, and any required authentication."
    });
  } else if (Number.isInteger(http?.statusCode) && http.statusCode >= 300) {
    findings.push({
      issue: "HTTP redirect response",
      evidence: `The target returned HTTP ${http.statusCode}.${http.location ? ` Location: ${http.location}` : " No Location header was returned."}`,
      explanation: "A 3xx status is a valid HTTP redirect response and confirms that an HTTP server responded.",
      nextStep: "Check the Location header and confirm that the redirect destination is expected."
    });
  } else if (
    Number.isInteger(http?.statusCode) &&
    http.statusCode >= 200 &&
    http.statusCode < 300 &&
    http.totalDurationMs > 2000
  ) {
    findings.push({
      issue: "High HTTP response time",
      evidence: `The total request duration was ${http.totalDurationMs} ms.`,
      explanation: "The request exceeded the 2000 ms initial diagnostic threshold; this timing includes network and server work.",
      nextStep: "Compare repeated requests and inspect server processing time and upstream dependencies."
    });
  } else if (
    http?.statusCode == null &&
    /timeout|timed out|ECONNABORTED|ETIMEDOUT/i.test(`${http?.errorCode || ""} ${http?.error || ""}`)
  ) {
    findings.push({
      issue: "HTTP request timeout",
      evidence: `${http.errorCode ? `${http.errorCode}: ` : ""}${http.error || "The HTTP request timed out before a response was received."}`,
      explanation: "No HTTP response status arrived before the request timeout. This does not by itself identify whether the delay was in the network or destination server.",
      nextStep: "Retry the request and compare the TCP, TLS, TTFB, and total request measurements."
    });
  } else if (
    http?.statusCode == null &&
    !findings.some((item) => item.issue === "TCP connection failure" || item.issue === "TLS handshake failure") &&
    /ECONNREFUSED|ECONNRESET|EHOSTUNREACH|ENETUNREACH/i.test(`${http?.errorCode || ""} ${http?.error || ""}`)
  ) {
    findings.push({
      issue: "HTTP request connection error",
      evidence: `${http.errorCode ? `${http.errorCode}: ` : ""}${http.error || "The HTTP request connection failed."}`,
      explanation: "The HTTP request did not receive a status because its connection attempt failed. This is separate from HTTP 4xx and 5xx responses.",
      nextStep: "Compare this request with the independent TCP check and retry to see whether the connection failure persists."
    });
  }

  if (findings.length === 0) {
    const hasMeasuredResult = [
      typeof dns?.success === "boolean",
      Number.isFinite(dns?.durationMs),
      typeof tcp?.success === "boolean",
      typeof tls?.success === "boolean",
      Number.isInteger(http?.statusCode),
      Number.isFinite(http?.ttfbMs),
      Number.isFinite(http?.totalDurationMs),
      Number.isFinite(ping?.averageRttMs),
      Number.isFinite(ping?.packetLossPercent),
      Array.isArray(traceroute?.hops) && traceroute.hops.length > 0
    ].some(Boolean);

    findings.push({
      issue: hasMeasuredResult ? "No clear bottleneck detected" : "Insufficient measurement data",
      evidence: hasMeasuredResult
        ? "Available actual measurements did not show a strong failure signal."
        : "No usable DNS, TCP, TLS, HTTP, ping, or traceroute measurement was returned, so a root cause cannot be identified.",
      explanation: hasMeasuredResult
        ? "These measurements provide a single point-in-time observation and do not isolate every network segment."
        : "Unavailable checks are not treated as successful or as zero-valued measurements.",
      nextStep: hasMeasuredResult
        ? "Run the diagnosis again during the slowdown and compare results from another network."
        : "Retry the diagnosis after checking the backend and local network health results."
    });
  }

  return findings;
}

function buildPerspectiveComparison(browserMetrics, backend) {
  if (!browserMetrics || typeof browserMetrics !== "object") {
    return {
      available: false,
      browserObserved: null,
      differences: [],
      limitations: [
        "Browser timing telemetry was not provided for this run.",
        "Server-side probe measurements alone cannot confirm the state of the user's browser, Wi-Fi, or local ISP link."
      ]
    };
  }

  const differences = [];
  const serverHttpMs = backend.http?.totalDurationMs ?? null;
  const browserProbeMs = typeof browserMetrics.browserFetchDurationMs === "number"
    ? browserMetrics.browserFetchDurationMs
    : null;

  if (browserProbeMs !== null && serverHttpMs !== null) {
    const delta = Number((browserProbeMs - serverHttpMs).toFixed(2));
    differences.push({
      aspect: "HTTP round-trip (Browser vs Backend Probe)",
      browserValueMs: browserProbeMs,
      backendValueMs: serverHttpMs,
      deltaMs: delta,
      interpretation: Math.abs(delta) < 100
        ? "Browser and backend HTTP timings are closely aligned."
        : delta > 0
          ? `Browser fetch took ${delta} ms longer than the backend probe, which can reflect browser network path, CORS preflight, proxy, or local link overhead.`
          : `Backend probe took ${Math.abs(delta)} ms longer than the browser fetch.`
    });
  }

  if (browserMetrics.browserReachable === false && backend.http?.statusCode != null) {
    differences.push({
      aspect: "Reachability divergence",
      browserValueMs: null,
      backendValueMs: serverHttpMs,
      deltaMs: null,
      interpretation: browserMetrics.corsBlocked
        ? "Browser direct fetch was blocked by CORS policy (normal for third-party websites without Access-Control-Allow-Origin), while backend probe succeeded."
        : "Backend reached the destination, while the browser probe failed. This can indicate a client-side network, proxy, extension, or CORS restriction."
    });
  }

  return {
    available: true,
    browserObserved: {
      online: typeof browserMetrics.online === "boolean" ? browserMetrics.online : null,
      effectiveType: browserMetrics.effectiveType || null,
      rttEstimateMs: typeof browserMetrics.rttMs === "number" ? browserMetrics.rttMs : null,
      downlinkMbps: typeof browserMetrics.downlinkMbps === "number" ? browserMetrics.downlinkMbps : null,
      navigationTiming: browserMetrics.navigationTiming || null,
      browserProbe: {
        attempted: Boolean(browserMetrics.probeAttempted),
        reachable: typeof browserMetrics.browserReachable === "boolean" ? browserMetrics.browserReachable : null,
        corsBlocked: Boolean(browserMetrics.corsBlocked),
        durationMs: browserProbeMs,
        resourceTiming: browserMetrics.resourceTiming || null,
        error: browserMetrics.probeError || null
      }
    },
    backendObserved: {
      dnsMs: backend.dns?.durationMs ?? null,
      tcpMs: backend.tcp?.durationMs ?? backend.http?.tcpConnectionMs ?? null,
      tlsMs: backend.tls?.applicable === false ? null : (backend.tls?.durationMs ?? backend.http?.tlsHandshakeMs ?? null),
      ttfbMs: backend.http?.ttfbMs ?? null,
      totalHttpMs: serverHttpMs
    },
    differences,
    limitations: [
      "Cross-origin websites without Timing-Allow-Origin headers restrict browser Resource Timing details (DNS/TCP/TLS appear as 0 or unavailable in the browser).",
      "Browser probes cannot bypass CORS; an opaque or blocked browser fetch does not mean the user's internet is down.",
      "Server-side probes reflect the backend host's network path, not independently the user's Wi-Fi or local ISP."
    ]
  };
}

async function queryRemoteProbeAgent(targetUrl, signal) {
  const remoteUrl = process.env.NED_REMOTE_PROBE_URL?.trim();
  if (!remoteUrl) {
    return {
      configured: false,
      agents: [],
      note: "No external remote probe agents are configured (NED_REMOTE_PROBE_URL is unset). Geographic vantage points are not fabricated."
    };
  }

  try {
    const validatedRemote = validateTargetUrl(remoteUrl);
    await resolvePublicTarget(validatedRemote.hostname);
    const headers = { "Content-Type": "application/json" };
    if (process.env.NED_REMOTE_PROBE_TOKEN) {
      headers.Authorization = `Bearer ${process.env.NED_REMOTE_PROBE_TOKEN}`;
    }
    const resp = await axios.post(
      validatedRemote.url.href,
      { url: targetUrl },
      { timeout: 15000, maxRedirects: 0, signal, headers }
    );
    return {
      configured: true,
      agents: [
        {
          endpoint: remoteUrl,
          reachable: true,
          result: resp.data
        }
      ],
      note: null
    };
  } catch (error) {
    return {
      configured: true,
      agents: [
        {
          endpoint: remoteUrl,
          reachable: false,
          error: error.message
        }
      ],
      note: "Configured remote probe agent did not return a valid measurement."
    };
  }
}

async function runDiagnosis(inputUrl, options = {}) {
  const checkedAt = new Date().toISOString();
  const signal = options.signal;
  const rawEmit = typeof options.onProgress === "function" ? options.onProgress : () => {};

  const emit = (stage, status, detail, extra = {}) => {
    rawEmit(stage, status, detail, extra);
  };

  const skipDownstream = (reason) => {
    for (const s of ["dns", "network_diagnostics", "tcp", "tls", "http", "ping", "traceroute", "protocol_diagnostics", "http2", "http3"]) {
      emit(s, "SKIPPED", reason);
    }
  };

  // NODE 1: Local & Internet Health
  const nhStarted = performance.now();
  emit("network_health", "RUNNING", "Checking local interfaces, gateway, DNS, and internet connectivity");
  const networkHealth = await runNetworkHealthCheck({ signal });
  const nhDuration = Number((performance.now() - nhStarted).toFixed(2));
  const nhStatus = networkHealth.status === "Healthy"
    ? "SUCCESS"
    : networkHealth.remoteDiagnosisReliable
      ? "WARNING"
      : "FAILED";
  emit("network_health", nhStatus, `Network health: ${networkHealth.status}`, {
    durationMs: nhDuration,
    error: nhStatus === "FAILED" ? networkHealth.note : null
  });

  // NODE 2: URL & SSRF Validation
  const valStarted = performance.now();
  emit("validation", "RUNNING", "Validating target URL syntax and SSRF security rules");
  let validated;
  try {
    validated = validateTargetUrl(inputUrl);
    emit("validation", "SUCCESS", `Validated ${validated.hostname}`, {
      durationMs: Number((performance.now() - valStarted).toFixed(2))
    });
  } catch (error) {
    emit("validation", "FAILED", error.message, {
      durationMs: Number((performance.now() - valStarted).toFixed(2)),
      error: error.message
    });
    skipDownstream(`Skipped: ${error.message}`);
    return {
      targetUrl: inputUrl,
      checkedAt,
      networkHealth,
      skipped: false,
      dns: unavailable(error.message),
      ping: unavailable("Target validation failed."),
      traceroute: unavailable("Target validation failed."),
      tcp: unavailable("Target validation failed."),
      tls: unavailable("Target validation failed."),
      http: unavailable("Target validation failed."),
      protocols: null,
      perspectiveComparison: buildPerspectiveComparison(options.browserMetrics, {}),
      remoteAgents: { configured: false, agents: [], note: "Skipped due to invalid target URL." },
      rootCauses: [{
        issue: "Invalid or blocked URL",
        evidence: error.message,
        explanation: "Only public HTTP and HTTPS destinations can be diagnosed.",
        nextStep: "Enter a valid public HTTP or HTTPS URL."
      }]
    };
  }

  if (!networkHealth.remoteDiagnosisReliable) {
    const message = "Remote diagnosis skipped because internet connectivity could not be confirmed.";
    skipDownstream(message);
    return {
      targetUrl: validated.url.href,
      checkedAt,
      networkHealth,
      skipped: true,
      skipReason: message,
      dns: unavailable(message),
      ping: unavailable(message),
      traceroute: unavailable(message),
      tcp: unavailable(message),
      tls: validated.url.protocol === "https:"
        ? unavailable(message)
        : { available: true, applicable: false },
      http: unavailable(message),
      protocols: null,
      perspectiveComparison: buildPerspectiveComparison(options.browserMetrics, {}),
      remoteAgents: { configured: false, agents: [], note: message },
      rootCauses: classify({
        networkHealth,
        dns: null,
        ping: null,
        traceroute: null,
        tcp: null,
        tls: null,
        http: null
      })
    };
  }

  // NODE 3: DNS Investigation
  const hostname = validated.hostname;
  const dnsStarted = performance.now();
  emit("dns", "RUNNING", `Resolving IPv4 (A), IPv6 (AAAA), and warm DNS for ${hostname}`);
  const dnsResult = await lookupHostname(hostname);
  const dnsDurationMs = dnsResult.durationMs;

  if (!dnsResult.success) {
    emit("dns", "FAILED", `${dnsResult.errorCode || "DNS_ERROR"}: ${dnsResult.error}`, {
      durationMs: Number((performance.now() - dnsStarted).toFixed(2)),
      error: dnsResult.error
    });
    const skipMsg = "Skipped because target DNS resolution failed.";
    for (const s of ["network_diagnostics", "tcp", "tls", "http", "ping", "traceroute", "protocol_diagnostics", "http2", "http3"]) {
      emit(s, "SKIPPED", skipMsg);
    }
    const failed = unavailable("Target DNS resolution failed.");
    const http = unavailable("HTTP request skipped because target DNS failed.");
    return {
      targetUrl: validated.url.href,
      checkedAt,
      networkHealth,
      skipped: false,
      dns: dnsResult,
      ping: failed,
      traceroute: failed,
      tcp: failed,
      tls: validated.url.protocol === "https:"
        ? failed
        : { available: true, applicable: false },
      http,
      protocols: null,
      perspectiveComparison: buildPerspectiveComparison(options.browserMetrics, { dns: dnsResult }),
      remoteAgents: { configured: false, agents: [], note: "Skipped due to DNS resolution failure." },
      rootCauses: classify({ networkHealth, dns: dnsResult, http })
    };
  }

  // Re-resolve and revalidate before using the address (anti-DNS-rebinding).
  let safeTarget;
  try {
    safeTarget = await resolvePublicTarget(hostname);
  } catch (error) {
    emit("dns", "FAILED", error.message, {
      durationMs: Number((performance.now() - dnsStarted).toFixed(2)),
      error: error.message
    });
    for (const s of ["network_diagnostics", "tcp", "tls", "http", "ping", "traceroute", "protocol_diagnostics", "http2", "http3"]) {
      emit(s, "SKIPPED", "Blocked by SSRF address safety check.");
    }
    const blocked = unavailable(error.message);
    const blockedDns = {
      ...dnsResult,
      success: false,
      errorCode: error.code || dnsResult.errorCode || "EPRIVATEADDR",
      error: error.message
    };

    return {
      targetUrl: validated.url.href,
      checkedAt,
      networkHealth,
      skipped: false,
      dns: blockedDns,
      ping: blocked,
      traceroute: blocked,
      tcp: blocked,
      tls: validated.url.protocol === "https:"
        ? blocked
        : { available: true, applicable: false },
      http: blocked,
      protocols: null,
      perspectiveComparison: buildPerspectiveComparison(options.browserMetrics, { dns: blockedDns }),
      remoteAgents: { configured: false, agents: [], note: "Blocked by SSRF address safety check." },
      rootCauses: classify({ networkHealth, dns: blockedDns })
    };
  }

  const dnsNodeStatus = dnsDurationMs > thresholds.dnsMs ? "WARNING" : "SUCCESS";
  emit(
    "dns",
    dnsNodeStatus,
    dnsNodeStatus === "WARNING"
      ? `Resolved in ${dnsDurationMs} ms (above ${thresholds.dnsMs} ms threshold · ${dnsResult.ipv4.length} IPv4, ${dnsResult.ipv6.length} IPv6)`
      : `Resolved in ${dnsDurationMs} ms (${dnsResult.ipv4.length} IPv4, ${dnsResult.ipv6.length} IPv6)`,
    { durationMs: Number((performance.now() - dnsStarted).toFixed(2)) }
  );

  const target = safeTarget.selected;
  const port = Number(validated.url.port) ||
    (validated.url.protocol === "https:" ? 443 : 80);
  const isHttps = validated.url.protocol === "https:";

  // PARALLEL EXECUTION: Branch A (Network Diagnostics) + Branch B (Protocol Diagnostics)
  const branchAStarted = performance.now();
  const branchBStarted = performance.now();

  emit("network_diagnostics", "RUNNING", `Running TCP, TLS, HTTP, Ping, and Traceroute against ${target.address}`);
  emit("tcp", "RUNNING", `Probing TCP ${target.address}:${port}`, { parent: "network_diagnostics" });
  emit("http", "RUNNING", `Measuring cold & warm HTTP GET`, { parent: "network_diagnostics" });
  emit("ping", "RUNNING", `Sending ICMP echo probes`, { parent: "network_diagnostics" });
  emit("traceroute", "RUNNING", `Tracing path to ${target.address}`, { parent: "network_diagnostics" });
  if (isHttps) {
    emit("tls", "RUNNING", `Verifying TLS handshake & certificate`, { parent: "network_diagnostics" });
  } else {
    emit("tls", "SKIPPED", "Not applicable for plaintext HTTP", { parent: "network_diagnostics", durationMs: 0 });
  }

  emit("protocol_diagnostics", "RUNNING", "Probing HTTP/2 (ALPN) and checking HTTP/3 capability");
  if (isHttps) {
    emit("http2", "RUNNING", "Testing HTTP/2 ALPN h2 support", { parent: "protocol_diagnostics" });
  } else {
    emit("http2", "SKIPPED", "HTTP/2 ALPN check applies to HTTPS endpoints", { parent: "protocol_diagnostics", durationMs: 0 });
  }
  emit("http3", "RUNNING", "Checking HTTP/3 QUIC capability & Alt-Svc", { parent: "protocol_diagnostics" });

  // Track individual probe completions in real time with accurate durations & warning/failure semantics.
  const pingStarted = performance.now();
  const pingPromise = pingTarget(target.address, options.pingCount, { signal })
    .then((res) => {
      const durationMs = Number((performance.now() - pingStarted).toFixed(2));
      const jitterMs = calculateJitter(res.rttsMs);
      const enriched = { ...res, jitterMs, durationMs };
      const st = res.skipped || res.available === false
        ? "SKIPPED"
        : !res.success || res.packetLossPercent > thresholds.packetLossPercent || (jitterMs !== null && jitterMs > thresholds.jitterMs)
          ? "WARNING"
          : "SUCCESS";

      let detail;
      if (st === "SKIPPED") {
        detail = res.error || "Ping unavailable in this runtime";
      } else if (!res.success) {
        detail = res.icmpBlockedLikely
          ? `0/${res.probesSent} ICMP replies (likely filtered; check TCP/HTTP)`
          : (res.error || "No ping replies received");
      } else if (res.packetLossPercent > 0) {
        detail = `Avg RTT ${res.averageRttMs} ms · ${res.packetLossPercent}% loss${jitterMs !== null ? ` · jitter ${jitterMs} ms` : ""}`;
      } else if (jitterMs !== null && jitterMs > thresholds.jitterMs) {
        detail = `Avg RTT ${res.averageRttMs} ms · high jitter ${jitterMs} ms (>${thresholds.jitterMs} ms)`;
      } else {
        detail = `Avg RTT ${res.averageRttMs} ms · 0% loss${jitterMs !== null ? ` · jitter ${jitterMs} ms` : ""}`;
      }

      emit("ping", st, detail, {
        parent: "network_diagnostics",
        durationMs,
        error: null
      });
      return enriched;
    })
    .catch((err) => {
      const durationMs = Number((performance.now() - pingStarted).toFixed(2));
      const res = { ...unavailable(err.message || "Ping failed."), durationMs };
      emit("ping", "FAILED", res.error, { parent: "network_diagnostics", durationMs, error: res.error });
      return res;
    });

  const traceStarted = performance.now();
  const tracePromise = traceTarget(target.address, options.maxHops, { signal })
    .then((res) => {
      const durationMs = Number((performance.now() - traceStarted).toFixed(2));
      const enriched = { ...res, durationMs };
      const allTimeout = Array.isArray(res.hops) && res.hops.length > 0 && res.hops.every((h) => h.timeout);
      const respondingCount = Array.isArray(res.hops) ? res.hops.filter((h) => !h.timeout).length : 0;
      const st = res.skipped || res.available === false
        ? "SKIPPED"
        : !res.success || allTimeout || res.error
          ? "WARNING"
          : "SUCCESS";

      let detail;
      if (st === "SKIPPED") {
        detail = res.error || "Traceroute unavailable in this runtime";
      } else if (allTimeout) {
        detail = `${res.hops.length} hops timed out (ICMP likely filtered)`;
      } else if (res.error) {
        detail = `${respondingCount}/${res.hops?.length || 0} responding hops (${res.error})`;
      } else {
        detail = `${respondingCount}/${res.hops?.length || 0} responding hops recorded`;
      }

      emit("traceroute", st, detail, {
        parent: "network_diagnostics",
        durationMs,
        error: null
      });
      return enriched;
    })
    .catch((err) => {
      const durationMs = Number((performance.now() - traceStarted).toFixed(2));
      const res = { ...unavailable(err.message || "Traceroute failed."), durationMs };
      emit("traceroute", "FAILED", res.error, { parent: "network_diagnostics", durationMs, error: res.error });
      return res;
    });

  const tcpPromise = checkTcpConnection(target.address, port, 5000, { signal })
    .then((res) => {
      const st = !res.success
        ? "FAILED"
        : res.durationMs > thresholds.tcpMs
          ? "WARNING"
          : "SUCCESS";
      const detail = !res.success
        ? res.error
        : st === "WARNING"
          ? `Connected in ${res.durationMs} ms (>${thresholds.tcpMs} ms threshold)`
          : `Connected in ${res.durationMs} ms`;
      emit("tcp", st, detail, {
        parent: "network_diagnostics",
        durationMs: res.durationMs,
        error: res.success ? null : res.error
      });
      return res;
    })
    .catch((err) => {
      const res = unavailable(err.message || "TCP check failed.");
      emit("tcp", "FAILED", res.error, { parent: "network_diagnostics", error: res.error });
      return res;
    });

  const tlsPromise = isHttps
    ? checkTls(hostname, target.address, port, 6000, { signal })
        .then((res) => {
          const certExpiring = res.certificate?.expiringSoon === true;
          const certExpired = res.certificate?.expired === true;
          const slowTls = res.success && res.durationMs > thresholds.tlsMs;
          const st = !res.success || certExpired
            ? "FAILED"
            : slowTls || certExpiring
              ? "WARNING"
              : "SUCCESS";
          const detail = !res.success
            ? `${res.errorCode || "TLS_ERROR"}: ${res.error}`
            : certExpired
              ? `Certificate expired (${res.certificate.validTo})`
              : certExpiring
                ? `${res.protocol} in ${res.durationMs} ms (cert expires in ${res.certificate.daysUntilExpiry}d)`
                : slowTls
                  ? `${res.protocol} in ${res.durationMs} ms (>${thresholds.tlsMs} ms threshold)`
                  : `${res.protocol} in ${res.durationMs} ms`;
          emit("tls", st, detail, {
            parent: "network_diagnostics",
            durationMs: res.durationMs,
            error: st === "FAILED" ? detail : null
          });
          return res;
        })
        .catch((err) => {
          const res = unavailable(err.message || "TLS check failed.");
          emit("tls", "FAILED", res.error, { parent: "network_diagnostics", error: res.error });
          return res;
        })
    : Promise.resolve({ available: true, applicable: false, success: null });

  const httpPromise = measureHttpColdAndWarm(
    validated.url,
    target.address,
    target.family,
    dnsDurationMs,
    12000,
    { signal }
  )
    .then((res) => {
      const code = res.statusCode;
      const slowTtfb = res.ttfbMs != null && res.ttfbMs > thresholds.ttfbMs;
      const slowTotal = res.totalDurationMs != null && res.totalDurationMs > thresholds.totalHttpMs;
      const st = code == null || code >= 500
        ? "FAILED"
        : code >= 400 || slowTtfb || slowTotal
          ? "WARNING"
          : "SUCCESS";

      let detail;
      if (code == null) {
        detail = res.error || "No HTTP status received";
      } else if (code >= 500) {
        detail = `HTTP ${code} server error in ${res.totalDurationMs} ms (network connected)`;
      } else if (code >= 400) {
        detail = `HTTP ${code} client error in ${res.totalDurationMs} ms (network connected)`;
      } else if (code >= 300) {
        detail = `HTTP ${code} redirect in ${res.totalDurationMs} ms (TTFB ${res.ttfbMs ?? "—"} ms)`;
      } else if (slowTtfb || slowTotal) {
        detail = `HTTP ${code} in ${res.totalDurationMs} ms (slow: TTFB ${res.ttfbMs ?? "—"} ms)`;
      } else {
        detail = `HTTP ${code} in ${res.totalDurationMs} ms (TTFB ${res.ttfbMs ?? "—"} ms)`;
      }

      emit(
        "http",
        st,
        detail,
        {
          parent: "network_diagnostics",
          durationMs: res.totalDurationMs,
          error: code == null ? (res.error || "HTTP request failed") : null
        }
      );
      return res;
    })
    .catch((err) => {
      const res = unavailable(err.message || "HTTP check failed.");
      emit("http", "FAILED", res.error, { parent: "network_diagnostics", error: res.error });
      return res;
    });

  // Branch A aggregate completion — explicitly enumerates why a branch is WARNING vs FAILED vs SUCCESS.
  const branchAPromise = Promise.all([
    pingPromise,
    tracePromise,
    tcpPromise,
    tlsPromise,
    httpPromise
  ]).then(([ping, traceroute, tcp, tls, http]) => {
    const branchADuration = Number((performance.now() - branchAStarted).toFixed(2));
    const coreFailed =
      tcp.success === false ||
      http.statusCode == null ||
      http.statusCode >= 500 ||
      (isHttps && (tls.success === false || tls.certificate?.expired === true));
    const allCoreFailed = tcp.success === false && http.statusCode == null;

    const warningReasons = [];
    if (tcp.success === true && tcp.durationMs > thresholds.tcpMs) warningReasons.push("Slow TCP");
    if (isHttps && tls.success === true && tls.durationMs > thresholds.tlsMs) warningReasons.push("Slow TLS");
    if (isHttps && tls.certificate?.expiringSoon) warningReasons.push(`TLS expires in ${tls.certificate.daysUntilExpiry}d`);
    if (http.statusCode >= 400 && http.statusCode < 500) warningReasons.push(`HTTP ${http.statusCode}`);
    if (http.statusCode >= 500) warningReasons.push(`HTTP ${http.statusCode} server error`);
    if (http.ttfbMs != null && http.ttfbMs > thresholds.ttfbMs) warningReasons.push("Slow TTFB");
    if (http.totalDurationMs != null && http.totalDurationMs > thresholds.totalHttpMs) warningReasons.push("Slow HTTP");
    if (ping.available !== false && !ping.skipped) {
      if (ping.success === false) warningReasons.push(ping.icmpBlockedLikely ? "Ping ICMP filtered" : "Ping failed");
      else if (ping.packetLossPercent > thresholds.packetLossPercent) warningReasons.push(`${ping.packetLossPercent}% loss`);
      else if (ping.jitterMs != null && ping.jitterMs > thresholds.jitterMs) warningReasons.push(`Jitter ${ping.jitterMs} ms`);
    }
    if (traceroute.available !== false && !traceroute.skipped) {
      const allTimeout = Array.isArray(traceroute.hops) && traceroute.hops.length > 0 && traceroute.hops.every((h) => h.timeout);
      if (allTimeout) warningReasons.push("Trace filtered");
      else if (traceroute.error) warningReasons.push("Trace partial");
    }

    const branchAStatus = allCoreFailed
      ? "FAILED"
      : coreFailed || warningReasons.length > 0
        ? "WARNING"
        : "SUCCESS";

    const baseSummary = `TCP ${tcp.success ? "OK" : "Err"} · HTTP ${http.statusCode ?? "Err"} · Ping ${ping.averageRttMs != null ? `${ping.averageRttMs} ms` : "—"}`;
    const detail = warningReasons.length
      ? `${baseSummary} · Notice: ${warningReasons.slice(0, 3).join(", ")}`
      : baseSummary;

    emit(
      "network_diagnostics",
      branchAStatus,
      detail,
      {
        durationMs: branchADuration,
        error: allCoreFailed ? (tcp.error || http.error || "Network probes failed") : null
      }
    );

    return { ping, traceroute, tcp, tls, http };
  });

  // Branch B runs in parallel with Branch A
  const http2Promise = probeHttp2(validated.url, target.address, port, 6000, { signal })
    .then((res) => {
      const st = res.skipped || res.available === false
        ? "SKIPPED"
        : res.supported
          ? "SUCCESS"
          : "WARNING";
      emit(
        "http2",
        st,
        res.supported ? `Supported (${res.alpnProtocol}) · TTFB ${res.ttfbMs} ms` : (res.reason || "Unsupported"),
        { parent: "protocol_diagnostics", durationMs: res.totalDurationMs }
      );
      return res;
    });

  const branchBPromise = Promise.all([http2Promise, httpPromise])
    .then(async ([http2, http]) => {
      const altSvc = http?.headers?.["alt-svc"] || http2?.altSvcHeader || null;
      const http3 = await probeHttp3(validated.url, target.address, port, altSvc, { signal });
      const h3Status = http3.skipped || !http3.measured
        ? "SKIPPED"
        : http3.supported
          ? "SUCCESS"
          : "FAILED";
      emit(
        "http3",
        h3Status,
        http3.measured
          ? (http3.supported ? `Supported (${http3.totalDurationMs} ms)` : http3.reason)
          : (http3.advertisedViaAltSvc ? "Advertised via Alt-Svc (probe unavailable in runtime)" : "Probe unavailable in runtime"),
        { parent: "protocol_diagnostics", durationMs: http3.totalDurationMs || 0 }
      );

      const http1 = {
        protocol: http?.protocolVersion || "HTTP/1.1",
        available: true,
        supported: http?.statusCode != null,
        statusCode: http?.statusCode ?? null,
        ttfbMs: http?.ttfbMs ?? null,
        totalDurationMs: http?.totalDurationMs ?? null,
        reason: http?.statusCode == null ? (http?.error || "HTTP/1.1 request did not complete.") : null
      };

      const branchBDuration = Number((performance.now() - branchBStarted).toFixed(2));
      const branchBStatus = !isHttps
        ? "SKIPPED"
        : http2.supported
          ? "SUCCESS"
          : "WARNING";

      emit(
        "protocol_diagnostics",
        branchBStatus,
        `HTTP/2 ${http2.supported ? "supported" : isHttps ? "not negotiated" : "skipped"} · HTTP/3 ${http3.measured ? (http3.supported ? "supported" : "failed") : "skipped"}`,
        { durationMs: branchBDuration }
      );

      return { http1, http2, http3 };
    });

  const remotePromise = options.includeRemote
    ? queryRemoteProbeAgent(validated.url.href, signal)
    : Promise.resolve({
        configured: Boolean(process.env.NED_REMOTE_PROBE_URL?.trim()),
        agents: [],
        note: process.env.NED_REMOTE_PROBE_URL?.trim()
          ? "Remote agent configured; not queried for this run."
          : "No external remote probe agents are configured. Geographic vantage points are not fabricated."
      });

  const [branchA, protocols, remoteAgents] = await Promise.all([
    branchAPromise,
    branchBPromise,
    remotePromise
  ]);

  const { ping, traceroute, tcp, tls, http } = branchA;

  const rootCauses = classify({
    networkHealth,
    dns: dnsResult,
    ping,
    traceroute,
    tcp,
    tls,
    http
  });

  const perspectiveComparison = buildPerspectiveComparison(options.browserMetrics, {
    dns: dnsResult,
    tcp,
    tls,
    http
  });

  return {
    targetUrl: validated.url.href,
    checkedAt,
    skipped: false,
    networkHealth,
    dns: {
      ...dnsResult,
      hostname,
      ipv4: dnsResult.ipv4,
      ipv6: dnsResult.ipv6
    },
    ping: { ...ping, targetIp: target.address },
    traceroute: { ...traceroute, targetIp: target.address },
    tcp,
    tls,
    http,
    protocols,
    perspectiveComparison,
    remoteAgents,
    rootCauses
  };
}

module.exports = { classify, runDiagnosis };
