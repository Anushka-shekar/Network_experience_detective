const config = require("./intelligenceConfig");

function validMeasurement(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

function firstMeasurement(...values) {
  for (const value of values) {
    const valid = validMeasurement(value);
    if (valid !== null) return valid;
  }
  return null;
}

function normalizedTarget(value) {
  if (typeof value !== "string" || !value.trim()) return null;

  try {
    const url = new URL(value);
    url.hash = "";
    const path = url.pathname.replace(/\/+$/, "") || "/";
    // Hosts are case-insensitive; URL paths and query strings may not be.
    return `${url.protocol.toLowerCase()}//${url.host.toLowerCase()}${path}${url.search}`;
  } catch {
    return value.trim().toLowerCase();
  }
}

function calculateJitter(rtts) {
  if (!Array.isArray(rtts)) return null;

  const values = rtts.map(validMeasurement).filter((value) => value !== null);
  if (values.length < 2) return null;

  const differences = [];
  for (let index = 1; index < values.length; index += 1) {
    differences.push(Math.abs(values[index] - values[index - 1]));
  }

  return Number(
    (differences.reduce((sum, value) => sum + value, 0) / differences.length).toFixed(2)
  );
}

function readMetrics(diagnosis) {
  const jitter = calculateJitter(diagnosis?.ping?.rttsMs);

  return {
    dnsMs: firstMeasurement(
      diagnosis?.dns?.durationMs,
      diagnosis?.http?.dnsDurationMs
    ),
    tcpMs: firstMeasurement(
      diagnosis?.tcp?.durationMs,
      diagnosis?.http?.tcpConnectionMs
    ),
    tlsMs: diagnosis?.tls?.applicable === false
      ? null
      : firstMeasurement(
          diagnosis?.tls?.durationMs,
          diagnosis?.http?.tlsHandshakeMs
        ),
    ttfbMs: firstMeasurement(diagnosis?.http?.ttfbMs),
    contentTransferMs: firstMeasurement(diagnosis?.http?.contentTransferMs),
    totalHttpMs: firstMeasurement(diagnosis?.http?.totalDurationMs),
    averageRttMs: firstMeasurement(diagnosis?.ping?.averageRttMs),
    packetLossPercent: firstMeasurement(diagnosis?.ping?.packetLossPercent),
    jitterMs: jitter,
    httpStatus: Number.isInteger(diagnosis?.http?.statusCode)
      ? diagnosis.http.statusCode
      : null
  };
}

function median(values) {
  const sorted = values
    .map(validMeasurement)
    .filter((value) => value !== null)
    .sort((a, b) => a - b);

  if (!sorted.length) return null;

  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

function computeStats(values) {
  const valid = values.map(validMeasurement).filter((v) => v !== null);
  if (!valid.length) return { count: 0, mean: null, median: null, stdDev: null };
  const mean = valid.reduce((a, b) => a + b, 0) / valid.length;
  const variance = valid.reduce((sum, v) => sum + (v - mean) ** 2, 0) / valid.length;
  return {
    count: valid.length,
    mean: Number(mean.toFixed(2)),
    median: Number(median(valid).toFixed(2)),
    stdDev: Number(Math.sqrt(variance).toFixed(2))
  };
}

const METRICS = [
  { key: "dnsMs", label: "DNS lookup", unit: "ms", lowerIsBetter: true, threshold: config.thresholds.dnsMs },
  { key: "tcpMs", label: "TCP connection", unit: "ms", lowerIsBetter: true, threshold: config.thresholds.tcpMs },
  { key: "tlsMs", label: "TLS handshake", unit: "ms", lowerIsBetter: true, threshold: config.thresholds.tlsMs },
  { key: "ttfbMs", label: "TTFB", unit: "ms", lowerIsBetter: true, threshold: config.thresholds.ttfbMs },
  { key: "totalHttpMs", label: "Total HTTP request", unit: "ms", lowerIsBetter: true, threshold: config.thresholds.totalHttpMs },
  { key: "averageRttMs", label: "Average RTT", unit: "ms", lowerIsBetter: true, threshold: config.thresholds.averageRttMs },
  { key: "packetLossPercent", label: "Packet loss", unit: "%", lowerIsBetter: true, threshold: config.thresholds.packetLossPercent },
  { key: "jitterMs", label: "RTT jitter", unit: "ms", lowerIsBetter: true, threshold: config.thresholds.jitterMs }
];

function getSameTargetHistory(current, history) {
  const target = normalizedTarget(current?.targetUrl);
  if (!target || !Array.isArray(history)) return [];

  return history
    .filter((item) => normalizedTarget(item?.targetUrl) === target)
    .slice(0, config.maxHistoryRecords);
}

function createBottlenecks(diagnosis, metrics) {
  const findings = [];

  for (const metric of METRICS) {
    const value = metrics[metric.key];
    if (value === null || value <= metric.threshold) continue;

    let explanation = `${metric.label} exceeded the configured ${metric.threshold}${metric.unit} threshold.`;

    if (metric.key === "ttfbMs") {
      explanation = "The first response byte arrived slowly. Server processing, an upstream service, and network delay can all contribute; this measurement alone cannot isolate which one.";
    } else if (metric.key === "totalHttpMs") {
      explanation = "The full HTTP request exceeded the configured threshold. Total request duration overlaps with other phases and must not be calculated by adding them.";
    } else if (metric.key === "packetLossPercent") {
      explanation = "Some ICMP probes did not receive replies. Firewalls can filter ICMP, so compare this with other measurements.";
    } else if (metric.key === "jitterMs") {
      explanation = "Successive measured RTT values varied more than the configured threshold.";
    }

    findings.push({
      category: metric.key,
      issue: `Possible ${metric.label.toLowerCase()} bottleneck`,
      measuredValue: value,
      unit: metric.unit,
      threshold: metric.threshold,
      severity: value > metric.threshold * 2 ? "High" : "Medium",
      confidence: metric.key === "packetLossPercent" ? "Medium" : "High",
      evidence: `${metric.label} measured ${value}${metric.unit}; threshold is ${metric.threshold}${metric.unit}.`,
      explanation
    });
  }

  const dnsMs = metrics.dnsMs;
  const tcpMs = metrics.tcpMs;
  const tlsMs = metrics.tlsMs;
  const ttfbMs = metrics.ttfbMs;

  if (
    ttfbMs !== null &&
    ttfbMs > config.thresholds.ttfbMs &&
    (dnsMs === null || dnsMs <= config.thresholds.dnsMs) &&
    (tcpMs === null || tcpMs <= config.thresholds.tcpMs) &&
    (tlsMs === null || tlsMs <= config.thresholds.tlsMs)
  ) {
    findings.push({
      category: "possible_server_response_delay",
      issue: "Possible server or upstream response delay",
      measuredValue: ttfbMs,
      unit: "ms",
      threshold: config.thresholds.ttfbMs,
      severity: ttfbMs > config.thresholds.ttfbMs * 2 ? "High" : "Medium",
      confidence: "Medium",
      evidence: `TTFB was ${ttfbMs} ms while available DNS, TCP, and TLS timings did not exceed their configured thresholds.`,
      explanation: "This pattern can be consistent with server processing or an upstream dependency delay, but it does not prove a server fault."
    });
  }

  return findings;
}

function createAnomalies(currentMetrics, priorDiagnoses, detectedAt = new Date().toISOString()) {
  const anomalies = [];

  for (const metric of METRICS) {
    const current = currentMetrics[metric.key];
    if (current === null) continue;

    const previousValues = priorDiagnoses
      .map((diagnosis) => readMetrics(diagnosis)[metric.key])
      .filter((value) => value !== null);

    if (previousValues.length < config.anomaly.minimumHistorySamples) continue;

    const stats = computeStats(previousValues);
    const baseline = stats.median;
    if (baseline === null) continue;

    const delta = current - baseline;
    const minimumIncrease = metric.key === "packetLossPercent"
      ? config.anomaly.minimumPacketLossIncreasePercent
      : Math.max(
          config.anomaly.minimumDurationIncreaseMs,
          baseline * (config.anomaly.increaseRatio - 1)
        );

    const zScore = stats.stdDev && stats.stdDev > 0
      ? Number(((current - stats.mean) / stats.stdDev).toFixed(2))
      : null;

    if (delta < minimumIncrease) continue;

    const percentChange = baseline === 0
      ? null
      : Number(((delta / Math.abs(baseline)) * 100).toFixed(1));

    anomalies.push({
      category: metric.key,
      issue: `Increase in ${metric.label.toLowerCase()}`,
      previousValue: baseline,
      meanBaseline: stats.mean,
      stdDev: stats.stdDev,
      zScore,
      currentValue: current,
      change: Number(delta.toFixed(2)),
      percentChange,
      unit: metric.unit,
      detectedAt,
      severity: delta > minimumIncrease * 2 || (zScore !== null && zScore >= 3) ? "High" : "Medium",
      evidence: percentChange === null
        ? `${metric.label} changed from a historical median of 0${metric.unit} to ${current}${metric.unit}. Percentage change is undefined because the baseline is zero.`
        : `${metric.label} changed from a historical median of ${baseline}${metric.unit} to ${current}${metric.unit} (${percentChange > 0 ? "+" : ""}${percentChange}%).`,
      explanation: `The current value exceeded the anomaly rule using ${previousValues.length} previous same-target measurements.`
    });
  }

  // Detect repeated failures across recent same-target history.
  const currentFailed =
    currentMetrics.httpStatus === null || currentMetrics.httpStatus >= 500;
  if (currentFailed && priorDiagnoses.length >= 2) {
    const recentTwo = priorDiagnoses.slice(0, 2);
    const priorFailures = recentTwo.filter((d) => {
      const m = readMetrics(d);
      return m.httpStatus === null || m.httpStatus >= 500;
    }).length;
    if (priorFailures >= 2) {
      anomalies.push({
        category: "repeated_failure",
        issue: "Repeated target failures detected",
        previousValue: priorFailures,
        currentValue: priorFailures + 1,
        change: 1,
        percentChange: null,
        unit: "runs",
        detectedAt,
        severity: "High",
        evidence: `The last ${priorFailures + 1} consecutive runs for this target failed or returned HTTP 5xx.`,
        explanation: "Multiple consecutive failures indicate a persistent outage or misconfiguration rather than an isolated blip."
      });
    }
  }

  return anomalies;
}

function compareWithPrevious(currentMetrics, previousDiagnosis) {
  if (!previousDiagnosis) return [];

  const previousMetrics = readMetrics(previousDiagnosis);

  return METRICS.map((metric) => {
    const current = currentMetrics[metric.key];
    const previous = previousMetrics[metric.key];

    if (current === null || previous === null) {
      return {
        metric: metric.key,
        label: metric.label,
        unit: metric.unit,
        current,
        previous,
        change: null,
        percentChange: null,
        assessment: "unavailable"
      };
    }

    const change = current - previous;
    const tolerance = metric.key === "packetLossPercent"
      ? 1
      : Math.max(1, Math.abs(previous) * config.anomaly.stableTolerancePercent / 100);

    let assessment = "stable";
    if (Math.abs(change) > tolerance) {
      assessment = metric.lowerIsBetter
        ? change < 0 ? "improved" : "degraded"
        : change > 0 ? "improved" : "degraded";
    }

    return {
      metric: metric.key,
      label: metric.label,
      unit: metric.unit,
      current,
      previous,
      change: Number(change.toFixed(2)),
      percentChange: previous === 0
        ? null
        : Number(((change / Math.abs(previous)) * 100).toFixed(1)),
      assessment
    };
  });
}

function analyzeNetworkPath(traceroute) {
  const hops = Array.isArray(traceroute?.hops)
    ? [...traceroute.hops].sort((a, b) => Number(a.hop) - Number(b.hop))
    : [];

  const responding = hops.filter((hop) =>
    hop?.timeout !== true &&
    validMeasurement(hop?.responseTimeMs) !== null
  );

  const timedOut = hops.filter((hop) => hop?.timeout === true);
  const partialLossHops = hops.filter((hop) => hop?.classification === "partial_loss");
  const targetIp = traceroute?.targetIp || null;
  const destinationResponded = Boolean(
    targetIp &&
    responding.some((hop) => hop.ipAddress === targetIp)
  );
  const observations = [];

  if (!hops.length) {
    observations.push({
      type: "unavailable",
      severity: "Low",
      evidence: traceroute?.error || "No traceroute hop measurements are available."
    });
  } else {
    observations.push({
      type: "path_summary",
      severity: "Low",
      evidence: `${responding.length} responding hops and ${timedOut.length} non-responsive hops were returned.`
    });

    if (timedOut.length) {
      observations.push({
        type: "intermediate_timeouts",
        severity: "Low",
        evidence: "Traceroute probes timed out at one or more intermediate hops. Routers frequently filter ICMP/traceroute probes; silent hops are NOT classified as packet loss."
      });
    }

    if (partialLossHops.length) {
      observations.push({
        type: "partial_hop_loss",
        severity: "Medium",
        evidence: `${partialLossHops.length} hop(s) answered some probes while dropping others.`
      });
    }

    for (let index = 1; index < responding.length; index += 1) {
      const previous = responding[index - 1];
      const current = responding[index];
      const increase = current.responseTimeMs - previous.responseTimeMs;

      if (increase > config.thresholds.hopIncreaseMs) {
        observations.push({
          type: "latency_increase",
          severity: "Medium",
          fromHop: previous.hop,
          toHop: current.hop,
          increaseMs: Number(increase.toFixed(2)),
          evidence: `Measured hop RTT rose from ${previous.responseTimeMs} ms at hop ${previous.hop} to ${current.responseTimeMs} ms at hop ${current.hop}.`,
          explanation: "This indicates a possible latency jump along this segment of the observed path; it does not establish that either router caused end-to-end delay."
        });
      }
    }

    observations.push({
      type: "destination_reachability",
      severity: "Low",
      evidence: destinationResponded
        ? `A responding hop matched the resolved destination IP ${targetIp}.`
        : targetIp
          ? `The resolved destination IP is ${targetIp}, but traceroute did not confirm a response from that exact address. This does not prove the destination is unreachable.`
          : "The destination IP was not available, so destination reachability cannot be compared with the hop list."
    });
  }

  return {
    destinationIp: targetIp,
    destinationResponded,
    respondingHopCount: responding.length,
    timedOutHopCount: timedOut.length,
    partialLossHopCount: partialLossHops.length,
    observations
  };
}

function createRootCauses(diagnosis, metrics, bottlenecks, anomalies) {
  const causes = [];
  const health = diagnosis?.networkHealth;

  if (health && health.status !== "Healthy") {
    const healthIssue = health.status === "DNS problem"
      ? "DNS connectivity problem"
      : health.status === "Local network problem"
        ? "Local network problem"
        : health.status === "Limited connectivity"
          ? "Limited connectivity detected"
          : health.status === "No internet"
            ? "Internet connectivity problem"
            : "Network health is inconclusive";
    causes.push({
      category: health.remoteDiagnosisReliable === false
        ? "internet_connectivity"
        : "network_health_issue",
      issue: healthIssue,
      severity: health.status === "Inconclusive" || health.status === "Limited connectivity"
        ? "Medium"
        : "High",
      confidence: health.status === "Inconclusive" ? "Low" : "High",
      supportingMeasurements: [
        { metric: "networkHealthStatus", value: health.status, unit: "", threshold: "Healthy" }
      ],
      alternativeExplanations: [
        "Corporate proxies, VPNs, or ICMP filtering on the gateway can trigger partial pre-check warnings."
      ],
      evidence: health.note || `Network health pre-check reported ${health.status}.`,
      explanation: health.remoteDiagnosisReliable === false
        ? "External connectivity was not confirmed, so remote target measurements were skipped or cannot be interpreted reliably."
        : "The pre-check found a local, DNS, or partial connectivity issue even though some remote checks may have succeeded.",
      nextStep: "Review the interface, gateway, DNS connectivity, and individual internet endpoint checks above."
    });
  }

  if (diagnosis?.dns?.success === false && diagnosis?.dns?.available !== false) {
    causes.push({
      category: "dns_failure",
      issue: "DNS resolution failure",
      severity: diagnosis.dns.errorCode === "ENOTFOUND" ? "Medium" : "High",
      confidence: "High",
      supportingMeasurements: [
        { metric: "dnsErrorCode", value: diagnosis.dns.errorCode || "DNS_ERROR", unit: "", threshold: "resolved" },
        ...(metrics.dnsMs !== null ? [{ metric: "dnsMs", value: metrics.dnsMs, unit: "ms", threshold: config.thresholds.dnsMs }] : [])
      ],
      alternativeExplanations: [
        "The domain may be misspelled or unregistered (NXDOMAIN), or the configured DNS resolver may be unreachable."
      ],
      evidence: `${diagnosis.dns.errorCode || "DNS_ERROR"}: ${diagnosis.dns.error || "No DNS error details were returned."}`,
      explanation: "The target hostname did not produce a usable address. TCP and TLS results are not interpreted as failures when DNS did not provide a target IP.",
      nextStep: "Check the resolver response and retry after confirming the hostname and DNS service."
    });
  }

  if (diagnosis?.tcp?.success === false && diagnosis?.tcp?.available !== false) {
    causes.push({
      category: "tcp_failure",
      issue: diagnosis.tcp.failureType === "timeout" ? "TCP connection timeout" : "TCP connection failure",
      severity: "High",
      confidence: "High",
      supportingMeasurements: [
        { metric: "tcpError", value: diagnosis.tcp.errorCode || "TCP_ERROR", unit: "", threshold: "connected" },
        ...(metrics.tcpMs !== null ? [{ metric: "tcpMs", value: metrics.tcpMs, unit: "ms", threshold: config.thresholds.tcpMs }] : [])
      ],
      alternativeExplanations: [
        "The destination service may not be listening on the requested port, or a firewall along the route may be dropping SYN packets."
      ],
      evidence: `${diagnosis.tcp.errorCode || "TCP_ERROR"}: ${diagnosis.tcp.error || "TCP connection failed."}`,
      explanation: "A TCP connection to the resolved target address and port did not complete.",
      nextStep: "Check the target port, destination firewall, local firewall, and route."
    });
  }

  if (
    diagnosis?.tls?.success === false &&
    diagnosis?.tls?.available !== false &&
    diagnosis?.tls?.failureStage !== "tcp" &&
    diagnosis?.tcp?.success !== false
  ) {
    causes.push({
      category: "tls_failure",
      issue: "TLS handshake failure",
      severity: "High",
      confidence: "High",
      supportingMeasurements: [
        { metric: "tlsError", value: diagnosis.tls.error || "TLS_ERROR", unit: "", threshold: "verified" }
      ],
      alternativeExplanations: [
        "An expired/mismatched certificate, unsupported TLS version, or intercepting proxy can cause TLS negotiation to fail."
      ],
      evidence: `${diagnosis.tls.errorCode || "TLS_ERROR"}: ${diagnosis.tls.error || "TLS handshake failed."}`,
      explanation: "The HTTPS TLS negotiation failed after the connection attempt.",
      nextStep: "Check certificate validity, TLS compatibility, and any proxy or TLS inspection."
    });
  }

  const httpErrorText = `${diagnosis?.http?.errorCode || ""} ${diagnosis?.http?.error || ""}`;
  if (metrics.httpStatus === null && /timeout|timed out|ECONNABORTED|ETIMEDOUT/i.test(httpErrorText)) {
    causes.push({
      category: "http_timeout",
      issue: "HTTP request timeout",
      severity: "High",
      confidence: "Medium",
      supportingMeasurements: [
        ...(metrics.tcpMs !== null ? [{ metric: "tcpMs", value: metrics.tcpMs, unit: "ms", threshold: config.thresholds.tcpMs }] : []),
        ...(metrics.totalHttpMs !== null ? [{ metric: "totalHttpMs", value: metrics.totalHttpMs, unit: "ms", threshold: config.thresholds.totalHttpMs }] : [])
      ],
      alternativeExplanations: [
        "The server accepted the connection but stalled before sending headers, or heavy packet loss slowed the HTTP exchange."
      ],
      evidence: httpErrorText.trim() || "The HTTP request timed out before returning a status.",
      explanation: "No HTTP response status arrived before the request timed out. This evidence alone does not distinguish network delay from destination processing delay.",
      nextStep: "Compare the TCP and TLS phase measurements, then retry the request."
    });
  } else if (
    metrics.httpStatus === null &&
    !causes.some((cause) => cause.category === "tcp_failure") &&
    /ECONNREFUSED|ECONNRESET|EHOSTUNREACH|ENETUNREACH/i.test(httpErrorText)
  ) {
    causes.push({
      category: "http_connection_error",
      issue: "HTTP request connection error",
      severity: "High",
      confidence: "Medium",
      supportingMeasurements: [
        { metric: "httpError", value: httpErrorText.trim(), unit: "", threshold: "HTTP response" }
      ],
      alternativeExplanations: [
        "The server or an intermediary may reset HTTP connections even after an initial TCP handshake."
      ],
      evidence: httpErrorText.trim(),
      explanation: "The HTTP request could not establish or maintain its connection and did not receive an HTTP status.",
      nextStep: "Compare the separate TCP check and retry to determine whether the connection error persists."
    });
  } else if (
    metrics.httpStatus === null &&
    !causes.some((cause) => cause.category === "tls_failure") &&
    /TLS certificate validation failed|CERT_HAS_EXPIRED|DEPTH_ZERO_SELF_SIGNED_CERT/i.test(httpErrorText)
  ) {
    causes.push({
      category: "tls_failure",
      issue: "TLS certificate validation failure",
      severity: "High",
      confidence: "High",
      supportingMeasurements: [
        { metric: "httpError", value: httpErrorText.trim(), unit: "", threshold: "valid certificate" }
      ],
      alternativeExplanations: [
        "Check local system clock accuracy in addition to server certificate expiration."
      ],
      evidence: httpErrorText.trim(),
      explanation: "The HTTPS request failed certificate validation before receiving an HTTP status.",
      nextStep: "Check the certificate chain, expiration date, and local system clock."
    });
  }

  const status = metrics.httpStatus;
  if (status !== null && status >= 500) {
    causes.push({
      category: "http_server_error",
      issue: "HTTP server error response",
      severity: "High",
      confidence: "High",
      supportingMeasurements: [
        { metric: "httpStatus", value: status, unit: "", threshold: "2xx/3xx" }
      ],
      alternativeExplanations: [
        "An upstream gateway, reverse proxy, or overloaded origin backend may have returned the 5xx status."
      ],
      evidence: `The target returned HTTP ${status}.`,
      explanation: "The target or an upstream service returned a 5xx response.",
      nextStep: "Check the destination service health and server-side logs."
    });
  } else if (status !== null && status >= 400) {
    causes.push({
      category: "http_client_error",
      issue: "HTTP client error response",
      severity: "Low",
      confidence: "High",
      supportingMeasurements: [
        { metric: "httpStatus", value: status, unit: "", threshold: "2xx/3xx" }
      ],
      alternativeExplanations: [
        "The endpoint path may not exist (404), require authentication (401/403), or reject the automated User-Agent."
      ],
      evidence: `The target returned HTTP ${status}.`,
      explanation: "A 4xx status is an HTTP response and is not a DNS, TCP, or TLS connection failure.",
      nextStep: "Check the requested path, method, and any required authentication."
    });
  } else if (status !== null && status >= 300) {
    causes.push({
      category: "http_redirect",
      issue: "HTTP redirect response",
      severity: "Low",
      confidence: "High",
      supportingMeasurements: [
        { metric: "httpStatus", value: status, unit: "", threshold: "2xx" }
      ],
      alternativeExplanations: [
        "Redirects from http:// to https:// or apex domain to www are normal web configuration."
      ],
      evidence: `The target returned HTTP ${status}.${diagnosis?.http?.location ? ` Location: ${diagnosis.http.location}` : " No Location header was returned."}`,
      explanation: "A 3xx status is an HTTP response instructing the client to use or consider another resource. It confirms that an HTTP server responded; it is not a network connection failure.",
      nextStep: "Check the Location header and confirm whether the redirect destination is expected."
    });
  }

  if (diagnosis?.tls?.certificate?.expired === true && !causes.some((c) => c.category === "tls_failure")) {
    causes.push({
      category: "tls_cert_expired",
      issue: "TLS certificate has expired",
      severity: "High",
      confidence: "High",
      supportingMeasurements: [
        { metric: "tlsCertValidTo", value: diagnosis.tls.certificate.validTo || "expired", unit: "", threshold: "valid" }
      ],
      alternativeExplanations: ["Verify local system clock accuracy."],
      evidence: `Certificate expired on ${diagnosis.tls.certificate.validTo || "unknown date"}.`,
      explanation: "The server presented an expired X.509 certificate.",
      nextStep: "Renew and deploy a valid TLS certificate on the target server."
    });
  } else if (diagnosis?.tls?.certificate?.expiringSoon === true) {
    causes.push({
      category: "tls_cert_expiring",
      issue: "TLS certificate expiring soon",
      severity: "Medium",
      confidence: "High",
      supportingMeasurements: [
        { metric: "tlsCertDaysRemaining", value: diagnosis.tls.certificate.daysUntilExpiry, unit: "days", threshold: 30 }
      ],
      alternativeExplanations: ["Automated certificate renewal (e.g., ACME/Let's Encrypt) may renew shortly before expiration."],
      evidence: `Certificate expires in ${diagnosis.tls.certificate.daysUntilExpiry} day(s) (${diagnosis.tls.certificate.validTo || ""}).`,
      explanation: "The server TLS certificate is within 30 days of expiring.",
      nextStep: "Confirm automated certificate renewal is working properly."
    });
  }

  for (const item of bottlenecks) {
    causes.push({
      category: item.category,
      issue: item.issue,
      severity: item.severity,
      confidence: item.confidence || "Medium",
      supportingMeasurements: [
        { metric: item.category, value: item.measuredValue, unit: item.unit, threshold: item.threshold }
      ],
      alternativeExplanations: [
        item.category === "possible_server_response_delay"
          ? "CDN cache miss, cold serverless/origin worker, or database query latency can elevate TTFB."
          : "Transient network congestion or background load on the host can affect single-point timings."
      ],
      evidence: item.evidence,
      explanation: item.explanation,
      nextStep: item.category === "possible_server_response_delay"
        ? "Compare repeated requests and inspect server processing and upstream dependencies."
        : "Repeat the diagnosis and compare the same measurement across networks or times."
    });
  }

  for (const item of anomalies) {
    causes.push({
      category: `anomaly_${item.category}`,
      issue: item.issue,
      severity: item.severity,
      confidence: "Medium",
      supportingMeasurements: [
        { metric: item.category, value: item.currentValue, unit: item.unit, threshold: item.previousValue }
      ],
      alternativeExplanations: [
        "Time-of-day traffic variations or route changes can shift latency relative to earlier runs."
      ],
      evidence: item.evidence,
      explanation: item.explanation,
      nextStep: "Repeat the diagnosis to determine whether the change persists."
    });
  }

  if (!causes.length) {
    const invalidCause = (diagnosis?.rootCauses || []).find(
      (c) => c?.issue === "Invalid or blocked URL"
    );
    if (invalidCause) {
      causes.push({
        category: "invalid_url",
        issue: invalidCause.issue,
        severity: "Low",
        confidence: "High",
        supportingMeasurements: [],
        alternativeExplanations: [],
        evidence: invalidCause.evidence,
        explanation: invalidCause.explanation,
        nextStep: invalidCause.nextStep
      });
    } else {
      const empty = Object.values(metrics).every((value) => value === null);
      causes.push({
        category: empty ? "insufficient_data" : "no_clear_bottleneck",
        issue: empty
          ? "Insufficient measurement data"
          : "No clear bottleneck detected",
        severity: "Low",
        confidence: empty ? "Low" : "Medium",
        supportingMeasurements: [],
        alternativeExplanations: [
          empty
            ? "Measurements could not be collected due to an upstream error or skipped probes."
            : "Intermittent slowdowns may not appear in a single probe run, or the delay may occur inside browser JS/rendering rather than the network."
        ],
        evidence: empty
          ? "No usable performance measurements were returned."
          : "Available measurements did not exceed configured thresholds.",
        explanation: "A single diagnosis is a point-in-time observation and may not capture intermittent behavior.",
        nextStep: "Run more diagnoses of the same target to build a comparable baseline."
      });
    }
  }

  return causes;
}

function buildTrend(current, priorDiagnoses) {
  const records = [...priorDiagnoses]
    .slice(0, config.maxTrendRecords - 1)
    .reverse()
    .concat(current);

  return records.map((diagnosis, index) => {
    const metrics = readMetrics(diagnosis);
    return {
      label: diagnosis?.checkedAt || diagnosis?.timestamp || `Diagnosis ${index + 1}`,
      dnsMs: metrics.dnsMs,
      tcpMs: metrics.tcpMs,
      tlsMs: metrics.tlsMs,
      ttfbMs: metrics.ttfbMs,
      totalHttpMs: metrics.totalHttpMs,
      averageRttMs: metrics.averageRttMs,
      packetLossPercent: metrics.packetLossPercent,
      jitterMs: metrics.jitterMs
    };
  });
}

function computeBaselines(priorDiagnoses) {
  const baselines = {};
  for (const metric of METRICS) {
    const values = priorDiagnoses
      .map((d) => readMetrics(d)[metric.key])
      .filter((v) => v !== null);
    if (values.length) {
      baselines[metric.key] = computeStats(values);
    }
  }
  return baselines;
}

function classifyObservationType(category) {
  if (["dns_failure", "tcp_failure", "tls_failure", "http_server_error", "http_client_error", "http_redirect", "invalid_url"].includes(category)) {
    return "confirmed_observation";
  }
  if (["insufficient_data", "network_health_issue", "no_clear_bottleneck"].includes(category)) {
    return "inconclusive";
  }
  return "possible_cause";
}

function detectRouteChanges(currentTraceroute, priorDiagnoses = []) {
  const currentHops = Array.isArray(currentTraceroute?.hops)
    ? currentTraceroute.hops
        .filter((h) => !h.timeout && h.ipAddress)
        .sort((a, b) => Number(a.hop) - Number(b.hop))
    : [];

  if (!currentHops.length) {
    return {
      compared: false,
      changed: null,
      reason: "Current run has no responding traceroute hops to compare."
    };
  }

  const previous = priorDiagnoses.find((d) =>
    Array.isArray(d?.traceroute?.hops) &&
    d.traceroute.hops.some((h) => !h.timeout && h.ipAddress)
  );

  if (!previous) {
    return {
      compared: false,
      changed: null,
      reason: "No earlier same-target run with responding traceroute hops is available."
    };
  }

  const prevHops = previous.traceroute.hops
    .filter((h) => !h.timeout && h.ipAddress)
    .sort((a, b) => Number(a.hop) - Number(b.hop));

  const currentIps = currentHops.map((h) => h.ipAddress);
  const prevIps = prevHops.map((h) => h.ipAddress);
  const currentSet = new Set(currentIps);
  const prevSet = new Set(prevIps);

  const addedHops = currentIps.filter((ip) => !prevSet.has(ip));
  const removedHops = prevIps.filter((ip) => !currentSet.has(ip));
  const changed = addedHops.length > 0 || removedHops.length > 0;

  return {
    compared: true,
    changed,
    previousCheckedAt: previous.checkedAt || previous.timestamp || null,
    addedHops,
    removedHops,
    summary: changed
      ? `Observed path differs from prior run (${addedHops.length} new hop IP(s), ${removedHops.length} hop IP(s) no longer seen). Route changes alone do not confirm a fault.`
      : "Responding traceroute hop IPs match the prior same-target run."
  };
}

function identifyPrimaryBottleneck(bottlenecks = [], rootCauses = []) {
  const highFailure = rootCauses.find((c) =>
    ["dns_failure", "tcp_failure", "tls_failure", "http_timeout", "http_connection_error", "http_server_error", "internet_connectivity"].includes(c.category)
  );
  if (highFailure) {
    return {
      category: highFailure.category,
      issue: highFailure.issue,
      severity: highFailure.severity,
      confidence: highFailure.confidence,
      evidence: highFailure.evidence,
      source: "failure"
    };
  }

  if (!bottlenecks.length) return null;

  const ranked = [...bottlenecks].sort((a, b) => {
    const ratioA = a.threshold > 0 ? a.measuredValue / a.threshold : 0;
    const ratioB = b.threshold > 0 ? b.measuredValue / b.threshold : 0;
    return ratioB - ratioA;
  });

  const top = ranked[0];
  return {
    category: top.category,
    issue: top.issue,
    severity: top.severity,
    confidence: top.confidence,
    measuredValue: top.measuredValue,
    unit: top.unit,
    threshold: top.threshold,
    evidence: top.evidence,
    source: "threshold"
  };
}

function computeHealthScore(diagnosis, metrics, bottlenecks = [], anomalies = [], rootCauses = []) {
  const measurableKeys = [
    "dnsMs",
    "tcpMs",
    "tlsMs",
    "ttfbMs",
    "totalHttpMs",
    "averageRttMs",
    "packetLossPercent",
    "jitterMs"
  ];
  const metricsEvaluated = measurableKeys.filter((k) => metrics[k] !== null).length;
  const hasDefinitiveFailure = rootCauses.some((c) =>
    ["dns_failure", "tcp_failure", "tls_failure", "http_timeout", "http_connection_error", "http_server_error", "internet_connectivity"].includes(c.category)
  );

  if (metricsEvaluated < 2 && !hasDefinitiveFailure && metrics.httpStatus === null) {
    return {
      available: false,
      score: null,
      grade: null,
      status: "Insufficient Data",
      metricsEvaluated,
      deductions: [],
      reason: "Fewer than 2 measurable metrics were collected and no definitive failure was observed, so a health score is not invented."
    };
  }

  let score = 100;
  const deductions = [];
  const deduct = (points, reason, category) => {
    if (points <= 0) return;
    score = Math.max(0, score - points);
    deductions.push({ points, reason, category });
  };

  for (const cause of rootCauses) {
    if (cause.category === "dns_failure") deduct(45, cause.issue, cause.category);
    else if (cause.category === "tcp_failure") deduct(45, cause.issue, cause.category);
    else if (cause.category === "tls_failure") deduct(40, cause.issue, cause.category);
    else if (cause.category === "http_timeout" || cause.category === "http_connection_error") deduct(40, cause.issue, cause.category);
    else if (cause.category === "http_server_error") deduct(35, cause.issue, cause.category);
    else if (cause.category === "http_client_error") deduct(10, `${cause.issue} (HTTP response received, not a network failure)`, cause.category);
    else if (cause.category === "internet_connectivity") deduct(30, cause.issue, cause.category);
    else if (cause.category === "network_health_issue" && diagnosis?.networkHealth?.status === "Limited connectivity") {
      deduct(5, "Host pre-check reported limited connectivity", cause.category);
    }
  }

  if (diagnosis?.tls?.certificate?.expired === true) {
    deduct(35, "TLS certificate has expired", "tls_cert_expired");
  } else if (diagnosis?.tls?.certificate?.expiringSoon === true) {
    deduct(10, `TLS certificate expires in ${diagnosis.tls.certificate.daysUntilExpiry} day(s)`, "tls_cert_expiring");
  }

  for (const b of bottlenecks) {
    if (b.category === "possible_server_response_delay") continue; // Avoid double-counting ttfbMs
    const isHigh = b.severity === "High";
    const weight = ["ttfbMs", "packetLossPercent", "totalHttpMs"].includes(b.category)
      ? (isHigh ? 20 : 10)
      : (isHigh ? 14 : 7);
    deduct(weight, `${b.issue} (${b.measuredValue}${b.unit} vs ${b.threshold}${b.unit} threshold)`, b.category);
  }

  for (const a of anomalies) {
    deduct(a.severity === "High" ? 10 : 5, `Anomaly: ${a.issue}`, `anomaly_${a.category}`);
  }

  const finalScore = Math.max(0, Math.min(100, Math.round(score)));
  const grade = finalScore >= 90 ? "A" : finalScore >= 75 ? "B" : finalScore >= 60 ? "C" : finalScore >= 40 ? "D" : "F";
  const status = finalScore >= 90 ? "Healthy" : finalScore >= 75 ? "Good" : finalScore >= 60 ? "Fair" : finalScore >= 40 ? "Degraded" : "Critical";

  return {
    available: true,
    score: finalScore,
    grade,
    status,
    metricsEvaluated,
    deductions,
    reason: null
  };
}

function detectRecurringIssues(currentRootCauses, priorDiagnoses = []) {
  const recent = priorDiagnoses.slice(0, 5);
  if (recent.length < 2) return [];

  const counts = new Map();
  for (const cause of currentRootCauses) {
    if (["no_clear_bottleneck", "insufficient_data", "invalid_url", "http_redirect"].includes(cause.category)) {
      continue;
    }
    counts.set(cause.category, { issue: cause.issue, count: 1 });
  }

  for (const run of recent) {
    const runCategories = new Set(
      (run?.intelligence?.rootCauses || []).map((c) => c.category).filter(Boolean)
    );
    for (const [cat, entry] of counts.entries()) {
      if (runCategories.has(cat)) entry.count += 1;
    }
  }

  return [...counts.entries()]
    .filter(([, entry]) => entry.count >= 2)
    .map(([category, entry]) => ({
      category,
      issue: entry.issue,
      occurrences: entry.count,
      windowSize: recent.length + 1
    }))
    .sort((a, b) => b.occurrences - a.occurrences);
}

function analyzeDiagnosis(diagnosis, history = []) {
  const metrics = readMetrics(diagnosis);
  const target = normalizedTarget(diagnosis?.targetUrl);
  const sameTargetHistory = getSameTargetHistory(diagnosis, history);
  const priorDiagnoses = sameTargetHistory.slice(0, config.maxHistoryRecords);

  const bottlenecks = createBottlenecks(diagnosis, metrics);
  const anomalies = createAnomalies(metrics, priorDiagnoses, diagnosis?.checkedAt || new Date().toISOString());
  const networkPath = analyzeNetworkPath(diagnosis?.traceroute);
  const routeChanges = detectRouteChanges(diagnosis?.traceroute, priorDiagnoses);
  const rawRootCauses = createRootCauses(diagnosis, metrics, bottlenecks, anomalies);
  const rootCauses = rawRootCauses.map((cause) => ({
    ...cause,
    observationType: cause.observationType || classifyObservationType(cause.category)
  }));
  const primaryBottleneck = identifyPrimaryBottleneck(bottlenecks, rootCauses);
  const healthScore = computeHealthScore(diagnosis, metrics, bottlenecks, anomalies, rootCauses);
  const recurringIssues = detectRecurringIssues(rootCauses, priorDiagnoses);

  const measurementCount = Object.values(metrics)
    .filter((value) => value !== null)
    .length;

  const networkHealthCause = rootCauses.find((cause) => cause.category === "network_health_issue");
  const assessment = rootCauses.some((cause) => cause.category === "dns_failure")
    ? "DNS resolution issue detected"
    : networkHealthCause?.issue === "DNS connectivity problem"
      ? "DNS connectivity issue detected"
      : networkHealthCause?.issue === "Limited connectivity detected"
        ? "Limited connectivity detected"
        : networkHealthCause?.issue === "Network health is inconclusive"
          ? "Network health inconclusive"
      : rootCauses.some((cause) => cause.category === "http_timeout")
        ? "HTTP request timeout detected"
          : rootCauses.some((cause) => ["tcp_failure", "tls_failure", "internet_connectivity", "network_health_issue"].includes(cause.category))
            ? "Connectivity issue detected"
            : rootCauses.some((cause) => cause.category === "http_server_error")
              ? "HTTP server error response"
              : rootCauses.some((cause) => cause.category === "http_client_error")
                ? "HTTP client error response"
                : rootCauses.some((cause) => cause.category === "http_redirect")
                  ? "HTTP redirect response"
                  : rootCauses.some((cause) => cause.severity === "High")
                    ? "Significant issue detected"
                    : bottlenecks.length || anomalies.length
                      ? "Potential performance issue detected"
                      : measurementCount === 0
                        ? "Insufficient measurement data"
                        : "No clear bottleneck detected";

  const previous = priorDiagnoses[0] || null;

  return {
    generatedAt: new Date().toISOString(),
    assessment,
    targetUrl: target,
    thresholds: config.thresholds,
    metrics,
    healthScore,
    primaryBottleneck,
    recurringIssues,
    baselines: computeBaselines(priorDiagnoses),
    bottlenecks,
    anomalies,
    networkPath: {
      ...networkPath,
      routeChanges
    },
    rootCauses,
    comparison: {
      recordsCompared: priorDiagnoses.length,
      comparedWithTimestamp: previous?.checkedAt || previous?.timestamp || null,
      metrics: compareWithPrevious(metrics, previous)
    },
    trend: buildTrend(diagnosis, priorDiagnoses),
    notes: [
      "Unavailable measurements are excluded from analysis, not treated as zero.",
      "TTFB and total request duration overlap with other phases and are not added together.",
      "Intermediate traceroute timeouts or latency increases do not prove a router is faulty.",
      "Health scores are computed deterministically from configured thresholds and only reported when sufficient measurements exist."
    ]
  };
}

module.exports = {
  analyzeDiagnosis,
  calculateJitter,
  computeHealthScore,
  detectRouteChanges,
  normalizedTarget,
  readMetrics
};
