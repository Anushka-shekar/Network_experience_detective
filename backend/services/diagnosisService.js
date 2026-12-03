const { performance } = require("node:perf_hooks");
const { validateTargetUrl, resolvePublicTarget } = require("./ipSafety");
const { runNetworkHealthCheck } = require("./networkHealthService");
const { lookupHostname } = require("./dnsService");
const { pingTarget } = require("./pingService");
const { traceTarget } = require("./traceRouteService");
const { checkTcpConnection } = require("./tcpService");
const { checkTls } = require("./tlsService");
const { measureHttp } = require("./httpTimingService");

function unavailable(error) {
  return { available: false, success: false, error };
}

function classify({ networkHealth, dns, ping, traceroute, tcp, tls, http }) {
  const findings = [];
  const steps = [];

  if (!networkHealth.remoteDiagnosisReliable) {
    findings.push({
      issue: networkHealth.status === "Local network problem" ? "Local connectivity problem" : "Internet connectivity problem",
      evidence: networkHealth.note,
      explanation: "External connectivity checks failed before the target was evaluated.",
      nextStep: "Check Wi-Fi or Ethernet, the default gateway, and whether a VPN or firewall is blocking connectivity."
    });
    return findings;
  }

  if (!dns?.success) {
    findings.push({
      issue: "DNS resolution failure",
      evidence: dns?.error || "No address was resolved for the target.",
      explanation: "The target hostname could not be resolved while general connectivity checks succeeded.",
      nextStep: "Check the configured DNS resolver and try resolving the hostname with another trusted resolver."
    });
  } else if (dns.durationMs > 500) {
    findings.push({
      issue: "High DNS lookup latency",
      evidence: `The target lookup took ${dns.durationMs} ms.`,
      explanation: "The measured hostname lookup took longer than the 500 ms diagnostic threshold.",
      nextStep: "Compare another DNS resolver and repeat the lookup to see whether the delay is consistent."
    });
  }

  if (tcp && !tcp.success) {
    findings.push({
      issue: "TCP connection failure",
      evidence: tcp.error,
      explanation: "A TCP connection to the target port could not be established from this host.",
      nextStep: "Check the target port, destination firewall, local firewall, and network route."
    });
  }

  if (tls && !tls.success) {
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

  if (http?.statusCode && http.statusCode >= 500) {
    findings.push({
      issue: "Possible destination server problem",
      evidence: `The target returned HTTP ${http.statusCode}.`,
      explanation: "The server or an upstream service returned a server-error response.",
      nextStep: "Check the target service's health and server-side logs."
    });
  } else if (http?.success && http.totalDurationMs > 2000) {
    findings.push({
      issue: "High HTTP response time",
      evidence: `The total request duration was ${http.totalDurationMs} ms.`,
      explanation: "The request exceeded the 2000 ms initial diagnostic threshold; this timing includes network and server work.",
      nextStep: "Compare repeated requests and inspect server processing time and upstream dependencies."
    });
  }

  if (findings.length === 0) {
    findings.push({
      issue: "No clear bottleneck detected",
      evidence: "The available network checks and HTTP request completed without a strong failure signal.",
      explanation: "These measurements provide a single point-in-time observation and do not isolate every network segment.",
      nextStep: "Run the diagnosis again during the slowdown and compare results from another network."
    });
  }

  return findings;
}

async function runDiagnosis(inputUrl, options = {}) {
  const checkedAt = new Date().toISOString();
  const networkHealth = await runNetworkHealthCheck();

  let validated;
  try {
    validated = validateTargetUrl(inputUrl);
  } catch (error) {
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
      tls: validated.url.protocol === "https:" ? unavailable(message) : { available: true, applicable: false },
      http: unavailable(message),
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

  const hostname = validated.hostname;
  const dnsStarted = performance.now();
  const dnsResult = await lookupHostname(hostname);
  const dnsDurationMs = dnsResult.durationMs;

  if (!dnsResult.success) {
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
      tls: validated.url.protocol === "https:" ? failed : { available: true, applicable: false },
      http,
      rootCauses: classify({ networkHealth, dns: dnsResult, http })
    };
  }

  // Re-resolve and revalidate before using the address. All outgoing target
  // connections below are pinned to this validated address.
  let safeTarget;
  try {
    safeTarget = await resolvePublicTarget(hostname);
  } catch (error) {
    const blocked = unavailable(error.message);
    return {
      targetUrl: validated.url.href,
      checkedAt,
      networkHealth,
      skipped: false,
      dns: { ...dnsResult, success: false, error: error.message },
      ping: blocked,
      traceroute: blocked,
      tcp: blocked,
      tls: validated.url.protocol === "https:" ? blocked : { available: true, applicable: false },
      http: blocked,
      rootCauses: classify({ networkHealth, dns: { success: false, error: error.message } })
    };
  }

  const target = safeTarget.selected;
  const port = Number(validated.url.port) || (validated.url.protocol === "https:" ? 443 : 80);

  const results = await Promise.allSettled([
    pingTarget(target.address, options.pingCount),
    traceTarget(target.address, options.maxHops),
    checkTcpConnection(target.address, port),
    validated.url.protocol === "https:"
      ? checkTls(hostname, target.address, port)
      : Promise.resolve({ available: true, applicable: false, success: null }),
    measureHttp(
      validated.url,
      target.address,
      target.family,
      dnsDurationMs
    )
  ]);

  const unpack = (index, label) =>
    results[index].status === "fulfilled"
      ? results[index].value
      : unavailable(`${label} diagnostic failed.`);

  const ping = unpack(0, "Ping");
  const traceroute = unpack(1, "Traceroute");
  const tcp = unpack(2, "TCP");
  const tls = unpack(3, "TLS");
  const http = unpack(4, "HTTP");

  const rootCauses = classify({ networkHealth, dns: dnsResult, ping, traceroute, tcp, tls, http });

  return {
    targetUrl: validated.url.href,
    checkedAt,
    skipped: false,
    networkHealth,
    dns: { ...dnsResult, hostname, ipv4: dnsResult.ipv4, ipv6: dnsResult.ipv6 },
    ping: { ...ping, targetIp: target.address },
    traceroute: { ...traceroute, targetIp: target.address },
    tcp,
    tls,
    http,
    rootCauses
  };
}

module.exports = { runDiagnosis };