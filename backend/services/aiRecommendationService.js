function createRecommendations(context) {
  const measurements = context?.measurements || {};
  const findings = Array.isArray(context?.deterministicFindings)
    ? context.deterministicFindings
    : [];
  const categories = new Set(findings.map((item) => item.id));
  const recommendations = [];

  function add(id, title, text, evidence) {
    if (recommendations.some((item) => item.id === id)) return;
    recommendations.push({ id, title, text, evidence });
  }

  if (
    categories.has("dns_failure") ||
    categories.has("dnsMs") ||
    (measurements.dnsMs !== null && measurements.dnsMs > 150)
  ) {
    add(
      "check_dns",
      "Investigate DNS",
      "Check the configured resolver and compare repeated lookups using a trusted resolver.",
      measurements.dnsMs === null
        ? "DNS measurement is unavailable or DNS resolution failed."
        : `Measured DNS lookup was ${measurements.dnsMs} ms.`
    );
  }

  if (
    categories.has("tcp_failure") ||
    categories.has("tcpMs") ||
    (measurements.tcpMs !== null && measurements.tcpMs > 200)
  ) {
    add(
      "check_tcp",
      "Investigate the TCP connection",
      "Check the destination port and compare connection timing from another network.",
      measurements.tcpMs === null
        ? "TCP timing is unavailable or the connection failed."
        : `Measured TCP connection was ${measurements.tcpMs} ms.`
    );
  }

  if (
    categories.has("tls_failure") ||
    categories.has("tlsMs") ||
    (measurements.tlsMs !== null && measurements.tlsMs > 250)
  ) {
    add(
      "check_tls",
      "Investigate TLS negotiation",
      "Review certificate validity, TLS configuration, and any proxy or TLS inspection on the route.",
      measurements.tlsMs === null
        ? "TLS timing is unavailable or the handshake failed."
        : `Measured TLS handshake was ${measurements.tlsMs} ms.`
    );
  }

  if (
    categories.has("possible_server_response_delay") ||
    categories.has("ttfbMs") ||
    (measurements.ttfbMs !== null && measurements.ttfbMs > 500)
  ) {
    add(
      "check_server_response",
      "Investigate time to first byte",
      "Compare server processing time and upstream dependencies; high TTFB alone does not prove a server fault.",
      measurements.ttfbMs === null
        ? "TTFB measurement is unavailable."
        : `Measured TTFB was ${measurements.ttfbMs} ms.`
    );
  }

  if (
    categories.has("packetLossPercent") ||
    categories.has("jitterMs") ||
    categories.has("averageRttMs") ||
    (measurements.packetLossPercent !== null && measurements.packetLossPercent > 2) ||
    (measurements.jitterMs !== null && measurements.jitterMs > 30) ||
    (measurements.averageRttMs !== null && measurements.averageRttMs > 150)
  ) {
    add(
      "check_network_stability",
      "Check network stability",
      "Repeat ping measurements and compare packet loss, RTT, and jitter across times or networks. ICMP filtering can affect ping results.",
      [
        measurements.packetLossPercent === null ? null : `${measurements.packetLossPercent}% loss`,
        measurements.averageRttMs === null ? null : `${measurements.averageRttMs} ms average RTT`,
        measurements.jitterMs === null ? null : `${measurements.jitterMs} ms jitter`
      ].filter(Boolean).join("; ") || "Network stability measurements are incomplete."
    );
  }

  if (categories.has("http_server_error") || (context?.http?.statusCode >= 500)) {
    add(
      "check_server_error",
      "Investigate the HTTP server response",
      "Check the destination service and upstream server logs for the returned 5xx response.",
      `The target returned HTTP ${context.http.statusCode}.`
    );
  }

  if (context?.path?.timedOutHopCount > 0) {
    add(
      "review_traceroute",
      "Review traceroute observations",
      "Compare traceroutes from another network. Intermediate routers may filter probes, so timeouts alone do not identify a fault.",
      `${context.path.timedOutHopCount} traceroute hop(s) timed out.`
    );
  }

  if (!recommendations.length) {
    add(
      "repeat_diagnosis",
      "Build a comparable baseline",
      "Repeat the diagnosis during the slowdown and compare measurements for the same target.",
      "No current deterministic finding requires a targeted recommendation."
    );
  }

  return recommendations;
}

module.exports = { createRecommendations };