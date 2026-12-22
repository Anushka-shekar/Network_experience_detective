function createRecommendations(context) {
  const measurements = context?.measurements || {};
  const findings = Array.isArray(context?.deterministicFindings)
    ? context.deterministicFindings
    : [];
  const categories = new Set(findings.map((item) => item.id));
  const recommendations = [];

  function add(rec) {
    if (recommendations.some((item) => item.id === rec.id)) return;
    recommendations.push({
      advisory: true,
      ...rec
    });
  }

  if (
    categories.has("dns_failure") ||
    categories.has("dnsMs") ||
    (measurements.dnsMs !== null && measurements.dnsMs > 150)
  ) {
    add({
      id: "check_dns",
      category: "DNS",
      priority: categories.has("dns_failure") ? "High" : "Medium",
      title: "Review DNS resolution and resolver latency",
      whatIsWrong: measurements.dnsMs === null
        ? "Hostname DNS resolution failed."
        : `DNS resolution took ${measurements.dnsMs} ms, exceeding the 150 ms threshold.`,
      whyRelevant: "Every new connection must resolve the hostname before TCP/TLS/HTTP traffic can start.",
      whatToInvestigate: "Verify DNS A/AAAA records, check TTL configuration, and test an alternative authoritative or recursive DNS provider (e.g., 1.1.1.1 or 8.8.8.8).",
      expectedImprovement: "Lower initial connection startup delay and more consistent cold-start page loads.",
      evidence: measurements.dnsMs === null
        ? "DNS lookup failed or returned no usable IP address."
        : `Measured DNS lookup was ${measurements.dnsMs} ms.`
    });
  }

  if (
    categories.has("tcp_failure") ||
    categories.has("tcpMs") ||
    (measurements.tcpMs !== null && measurements.tcpMs > 200)
  ) {
    add({
      id: "check_tcp",
      category: "TCP / Network",
      priority: categories.has("tcp_failure") ? "High" : "Medium",
      title: "Investigate TCP handshake latency or reachability",
      whatIsWrong: measurements.tcpMs === null
        ? "TCP connection failed or timed out."
        : `TCP connection setup took ${measurements.tcpMs} ms, exceeding the 200 ms threshold.`,
      whyRelevant: "TCP handshake time reflects round-trip distance between probe host and server, or network congestion/firewall delays.",
      whatToInvestigate: "Check target port availability, firewall rules, geographic proximity to users, and run comparisons from another network.",
      expectedImprovement: "Faster connection establishment and reduced tail latency on new sessions.",
      evidence: measurements.tcpMs === null
        ? "TCP timing is unavailable or the connection failed."
        : `Measured TCP handshake was ${measurements.tcpMs} ms.`
    });
  }

  if (
    categories.has("tls_failure") ||
    categories.has("tlsMs") ||
    (measurements.tlsMs !== null && measurements.tlsMs > 250)
  ) {
    add({
      id: "check_tls",
      category: "TLS",
      priority: categories.has("tls_failure") ? "High" : "Medium",
      title: "Review TLS configuration and handshake overhead",
      whatIsWrong: measurements.tlsMs === null
        ? "TLS handshake or certificate verification failed."
        : `TLS handshake took ${measurements.tlsMs} ms, exceeding the 250 ms threshold.`,
      whyRelevant: "Slow or misconfigured TLS adds round trips before any HTTP request bytes can be exchanged.",
      whatToInvestigate: "Verify certificate chain completeness, enable TLS 1.3 and session resumption, and check whether an inline proxy is inspecting TLS.",
      expectedImprovement: "Reduced HTTPS connection setup overhead via 1-RTT/0-RTT TLS 1.3 negotiation.",
      evidence: measurements.tlsMs === null
        ? "TLS timing is unavailable or handshake failed."
        : `Measured TLS handshake was ${measurements.tlsMs} ms.`
    });
  }

  if (
    categories.has("possible_server_response_delay") ||
    categories.has("ttfbMs") ||
    (measurements.ttfbMs !== null && measurements.ttfbMs > 500)
  ) {
    add({
      id: "check_server_response",
      category: "Server / Backend",
      priority: measurements.ttfbMs > 1000 ? "High" : "Medium",
      title: "Investigate backend processing time (high TTFB)",
      whatIsWrong: measurements.ttfbMs === null
        ? "Time to First Byte could not be measured."
        : `TTFB measured ${measurements.ttfbMs} ms, exceeding the 500 ms threshold.`,
      whyRelevant: "High TTFB relative to low TCP/TLS suggests delay after the connection was established, often from backend logic, database queries, or uncached origin rendering.",
      whatToInvestigate: "Profile application server handlers, inspect slow database/upstream API calls, and review origin caching.",
      expectedImprovement: "Substantially faster initial byte delivery and improved perceived load speed.",
      evidence: measurements.ttfbMs === null
        ? "TTFB measurement is unavailable."
        : `Measured TTFB was ${measurements.ttfbMs} ms.`
    });
  }

  if (
    context?.cdnCache &&
    (context.cdnCache.cacheStatus === "uncached" || !context.cdnCache.cdnDetected) &&
    measurements.ttfbMs !== null &&
    measurements.ttfbMs > 300
  ) {
    add({
      id: "check_cdn_cache",
      category: "CDN / Caching",
      priority: "Medium",
      title: "Evaluate CDN edge caching and Cache-Control headers",
      whatIsWrong: `Response cache status is '${context.cdnCache.cacheLabel || "Indeterminate"}' while TTFB is ${measurements.ttfbMs} ms.`,
      whyRelevant: "Serving cacheable responses from a nearby CDN edge avoids repeated origin round trips and backend compute.",
      whatToInvestigate: "Review Cache-Control, Vary, and ETag headers for public assets/endpoints and confirm whether CDN caching rules are active.",
      expectedImprovement: "Lower TTFB and reduced origin server load for repeat and geographically distributed visitors.",
      evidence: context.cdnCache.explanation || "Cache headers suggest uncached or unconfirmed edge caching."
    });
  }

  if (context?.protocols && context.protocols.http2Supported === false && measurements.totalHttpMs !== null) {
    add({
      id: "check_http2",
      category: "HTTP Protocol",
      priority: "Low",
      title: "Verify HTTP/2 support on the origin or proxy",
      whatIsWrong: "HTTP/2 (h2 via ALPN) was not negotiated during the protocol probe.",
      whyRelevant: "HTTP/2 enables multiplexed requests and header compression over a single TLS connection.",
      whatToInvestigate: "Check web server / reverse proxy / load balancer ALPN configuration for HTTP/2.",
      expectedImprovement: "Better resource multiplexing and fewer parallel TCP/TLS connections in browsers.",
      evidence: "HTTP/2 probe did not confirm h2 negotiation."
    });
  }

  if (
    categories.has("packetLossPercent") ||
    categories.has("jitterMs") ||
    categories.has("averageRttMs") ||
    (measurements.packetLossPercent !== null && measurements.packetLossPercent > 2) ||
    (measurements.jitterMs !== null && measurements.jitterMs > 30) ||
    (measurements.averageRttMs !== null && measurements.averageRttMs > 150)
  ) {
    add({
      id: "check_network_stability",
      category: "Network Stability",
      priority: measurements.packetLossPercent > 5 ? "High" : "Medium",
      title: "Assess packet loss, RTT, and jitter stability",
      whatIsWrong: "ICMP probe metrics indicate elevated latency, variance (jitter), or packet drops.",
      whyRelevant: "Packet loss triggers TCP retransmissions, sharply degrading throughput and response consistency.",
      whatToInvestigate: "Compare wired vs Wi-Fi connectivity, test from another ISP/network, and verify whether ICMP rate-limiting is affecting probes.",
      expectedImprovement: "Fewer TCP retransmissions and smoother interactive application latency.",
      evidence: [
        measurements.packetLossPercent === null ? null : `${measurements.packetLossPercent}% packet loss`,
        measurements.averageRttMs === null ? null : `${measurements.averageRttMs} ms avg RTT`,
        measurements.jitterMs === null ? null : `${measurements.jitterMs} ms jitter`
      ].filter(Boolean).join("; ")
    });
  }

  if (categories.has("http_server_error") || (context?.http?.statusCode >= 500)) {
    add({
      id: "check_server_error",
      category: "Server Error",
      priority: "High",
      title: "Inspect origin server health for HTTP 5xx error",
      whatIsWrong: `The target returned HTTP ${context.http.statusCode}.`,
      whyRelevant: "5xx codes indicate the server or an upstream proxy encountered a failure processing the request.",
      whatToInvestigate: "Check application error logs, upstream dependencies, and recent deployments on the destination host.",
      expectedImprovement: "Restoration of successful 2xx responses.",
      evidence: `Target returned HTTP ${context.http.statusCode}.`
    });
  }

  if (context?.path?.timedOutHopCount > 0) {
    add({
      id: "review_traceroute",
      category: "Routing",
      priority: "Low",
      title: "Compare network path from a second vantage point",
      whatIsWrong: `${context.path.timedOutHopCount} intermediate traceroute hop(s) did not reply to probes.`,
      whyRelevant: "Silent hops often indicate ICMP probe filtering by routers, but comparing across networks helps rule out path anomalies.",
      whatToInvestigate: "Run a diagnostic from a different network or use a remote probe agent if configured.",
      expectedImprovement: "Clearer isolation of whether latency originates on the local ISP or transit path.",
      evidence: `${context.path.timedOutHopCount} traceroute hop(s) timed out.`
    });
  }

  if (!recommendations.length) {
    add({
      id: "repeat_diagnosis",
      category: "Baseline",
      priority: "Low",
      title: "Collect additional baseline runs over time",
      whatIsWrong: "No diagnostic threshold was exceeded during this single run.",
      whyRelevant: "Establishing a multi-sample historical baseline enables automatic statistical anomaly detection.",
      whatToInvestigate: "Add this URL to periodic Monitoring or re-run when users report slowdowns.",
      expectedImprovement: "Earlier detection of latency regressions and intermittent failures.",
      evidence: "All available measured metrics were within configured thresholds."
    });
  }

  return recommendations;
}

module.exports = { createRecommendations };
