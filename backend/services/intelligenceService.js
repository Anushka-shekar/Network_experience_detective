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
      evidence: `${metric.label} measured ${value}${metric.unit}; threshold is ${metric.threshold}${metric.unit}.`,
      explanation
    });
  }

  // HTTP response classes are reported as root causes, not performance bottlenecks.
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
      evidence: `TTFB was ${ttfbMs} ms while available DNS, TCP, and TLS timings did not exceed their configured thresholds.`,
      explanation: "This pattern can be consistent with server processing or an upstream dependency delay, but it does not prove a server fault."
    });
  }

  return findings;
}

function createAnomalies(currentMetrics, priorDiagnoses) {
  const anomalies = [];

  for (const metric of METRICS) {
    const current = currentMetrics[metric.key];
    if (current === null) continue;

    const previousValues = priorDiagnoses
      .map((diagnosis) => readMetrics(diagnosis)[metric.key])
      .filter((value) => value !== null);

    if (previousValues.length < config.anomaly.minimumHistorySamples) continue;

    const baseline = median(previousValues);
    if (baseline === null) continue;

    const delta = current - baseline;
    const minimumIncrease = metric.key === "packetLossPercent"
      ? config.anomaly.minimumPacketLossIncreasePercent
      : Math.max(
          config.anomaly.minimumDurationIncreaseMs,
          baseline * (config.anomaly.increaseRatio - 1)
        );

    if (delta < minimumIncrease) continue;

    const percentChange = baseline === 0
      ? null
      : Number(((delta / Math.abs(baseline)) * 100).toFixed(1));

    anomalies.push({
      category: metric.key,
      issue: `Increase in ${metric.label.toLowerCase()}`,
      previousValue: Number(baseline.toFixed(2)),
      currentValue: current,
      change: Number(delta.toFixed(2)),
      percentChange,
      unit: metric.unit,
      severity: delta > minimumIncrease * 2 ? "High" : "Medium",
      evidence: percentChange === null
        ? `${metric.label} changed from a historical median of 0${metric.unit} to ${current}${metric.unit}. Percentage change is undefined because the baseline is zero.`
        : `${metric.label} changed from a historical median of ${Number(baseline.toFixed(2))}${metric.unit} to ${current}${metric.unit} (${percentChange > 0 ? "+" : ""}${percentChange}%).`,
      explanation: `The current value exceeded the anomaly rule using ${previousValues.length} previous same-target measurements.`
    });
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
      evidence: `${responding.length} responding hops and ${timedOut.length} timed-out hops were returned.`
    });

    if (timedOut.length) {
      observations.push({
        type: "intermediate_timeouts",
        severity: "Low",
        evidence: "Traceroute probes timed out at one or more hops. Routers may filter these probes; timeouts alone do not confirm a network failure."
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
          explanation: "This indicates a possible latency increase along this part of the observed path; it does not establish that either router caused end-to-end delay."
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
    observations
  };
}

function createRootCauses(diagnosis, metrics, bottlenecks, anomalies) {
  const causes = [];
  const health = diagnosis?.networkHealth;

  if (health?.remoteDiagnosisReliable === false) {
    causes.push({
      category: "internet_connectivity",
      issue: "External connectivity could not be confirmed",
      severity: "High",
      evidence: health.note || "External connectivity pre-check failed.",
      explanation: "The target measurements may be unavailable because external connectivity was not confirmed.",
      nextStep: "Check the local network, gateway, DNS configuration, and any VPN or firewall."
    });
  }

  if (diagnosis?.dns?.success === false && diagnosis?.dns?.available !== false) {
    causes.push({
      category: "dns_failure",
      issue: "DNS resolution failure",
      severity: diagnosis.dns.errorCode === "ENOTFOUND" ? "Medium" : "High",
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
      evidence: `${diagnosis.tls.errorCode || "TLS_ERROR"}: ${diagnosis.tls.error || "TLS handshake failed."}`,
      explanation: "The HTTPS TLS negotiation failed after the connection attempt.",
      nextStep: "Check certificate validity, TLS compatibility, and any proxy or TLS inspection."
    });
  }

  const status = metrics.httpStatus;
  if (status !== null && status >= 500) {
    causes.push({
      category: "http_server_error",
      issue: "HTTP server error response",
      severity: "High",
      evidence: `The target returned HTTP ${status}.`,
      explanation: "The target or an upstream service returned a 5xx response.",
      nextStep: "Check the destination service health and server-side logs."
    });
  } else if (status !== null && status >= 400) {
    causes.push({
      category: "http_client_error",
      issue: "HTTP client error response",
      severity: "Low",
      evidence: `The target returned HTTP ${status}.`,
      explanation: "A 4xx status is an HTTP response and is not a DNS, TCP, or TLS connection failure.",
      nextStep: "Check the requested path, method, and any required authentication."
    });
  } else if (status !== null && status >= 300) {
    causes.push({
      category: "http_redirect",
      issue: "HTTP redirect response",
      severity: "Low",
      evidence: `The target returned HTTP ${status}.`,
      explanation: "A 3xx status is an HTTP response instructing the client to use or consider another resource. It confirms that an HTTP server responded; it is not a network connection failure.",
      nextStep: "Check the Location header and confirm whether the redirect destination is expected."
    });
  }

  for (const item of bottlenecks) {
    causes.push({
      category: item.category,
      issue: item.issue,
      severity: item.severity,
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
      evidence: item.evidence,
      explanation: item.explanation,
      nextStep: "Repeat the diagnosis to determine whether the change persists."
    });
  }

  if (!causes.length) {
    causes.push({
      category: "no_clear_bottleneck",
      issue: Object.values(metrics).every((value) => value === null)
        ? "Insufficient measurement data"
        : "No clear bottleneck detected",
      severity: "Low",
      evidence: Object.values(metrics).every((value) => value === null)
        ? "No usable performance measurements were returned."
        : "Available measurements did not exceed configured thresholds.",
      explanation: "A single diagnosis is a point-in-time observation and may not capture intermittent behavior.",
      nextStep: "Run more diagnoses of the same target to build a comparable baseline."
    });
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

function analyzeDiagnosis(diagnosis, history = []) {
  const metrics = readMetrics(diagnosis);
  const target = normalizedTarget(diagnosis?.targetUrl);
  const sameTargetHistory = getSameTargetHistory(diagnosis, history);
  const priorDiagnoses = sameTargetHistory.slice(0, config.maxHistoryRecords);

  const bottlenecks = createBottlenecks(diagnosis, metrics);
  const anomalies = createAnomalies(metrics, priorDiagnoses);
  const networkPath = analyzeNetworkPath(diagnosis?.traceroute);
  const rootCauses = createRootCauses(diagnosis, metrics, bottlenecks, anomalies);
  const measurementCount = Object.values(metrics)
    .filter((value) => value !== null)
    .length;

  const assessment = rootCauses.some((cause) => cause.category === "dns_failure")
    ? "DNS resolution issue detected"
    : rootCauses.some((cause) => ["tcp_failure", "tls_failure", "internet_connectivity"].includes(cause.category))
      ? "Connectivity issue detected"
      : rootCauses.some((cause) => cause.category === "http_server_error")
        ? "HTTP server issue detected"
        : rootCauses.some((cause) => cause.category === "http_client_error" || cause.category === "http_redirect")
          ? "HTTP response requires attention"
          : rootCauses.some((cause) => cause.severity === "High")
            ? "Significant issue detected"
            : bottlenecks.length || anomalies.length
              ? "Potential performance issue detected"
              : measurementCount === 0
                ? "Insufficient measurement data"
                : "No configured bottleneck threshold exceeded";

  const previous = priorDiagnoses[0] || null;

  return {
    generatedAt: new Date().toISOString(),
    assessment,
    targetUrl: target,
    thresholds: config.thresholds,
    metrics,
    bottlenecks,
    anomalies,
    networkPath,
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
      "Intermediate traceroute timeouts or latency increases do not prove a router is faulty."
    ]
  };
}

module.exports = {
  analyzeDiagnosis,
  calculateJitter,
  normalizedTarget,
  readMetrics
};