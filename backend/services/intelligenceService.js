const config = require("./intelligenceConfig");

const METRIC_DEFINITIONS = [
  {
    key: "dnsMs",
    label: "DNS lookup",
    unit: "ms",
    lowerIsBetter: true,
    threshold: config.thresholds.dnsMs,
    read: (d) => firstNumber(d?.dns?.durationMs, d?.http?.dnsDurationMs)
  },
  {
    key: "tcpMs",
    label: "TCP connection",
    unit: "ms",
    lowerIsBetter: true,
    threshold: config.thresholds.tcpMs,
    read: (d) => firstNumber(d?.tcp?.durationMs, d?.http?.tcpConnectionMs)
  },
  {
    key: "tlsMs",
    label: "TLS handshake",
    unit: "ms",
    lowerIsBetter: true,
    threshold: config.thresholds.tlsMs,
    read: (d) => {
      if (d?.tls?.applicable === false) return null;
      return firstNumber(d?.tls?.durationMs, d?.http?.tlsHandshakeMs);
    }
  },
  {
    key: "ttfbMs",
    label: "TTFB",
    unit: "ms",
    lowerIsBetter: true,
    threshold: config.thresholds.ttfbMs,
    read: (d) => firstNumber(d?.http?.ttfbMs)
  },
  {
    key: "totalHttpMs",
    label: "Total HTTP request",
    unit: "ms",
    lowerIsBetter: true,
    threshold: config.thresholds.totalHttpMs,
    read: (d) => firstNumber(d?.http?.totalDurationMs)
  },
  {
    key: "averageRttMs",
    label: "Average RTT",
    unit: "ms",
    lowerIsBetter: true,
    threshold: config.thresholds.averageRttMs,
    read: (d) => firstNumber(d?.ping?.averageRttMs)
  },
  {
    key: "packetLossPercent",
    label: "Packet loss",
    unit: "%",
    lowerIsBetter: true,
    threshold: config.thresholds.packetLossPercent,
    read: (d) => firstNumber(d?.ping?.packetLossPercent)
  }
];

function firstNumber(...values) {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
      return value;
    }
  }
  return null;
}

function normalizedTarget(value) {
  if (typeof value !== "string" || !value.trim()) return null;

  try {
    const url = new URL(value);
    url.hash = "";
    return `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, "")}${url.search}`.toLowerCase();
  } catch {
    return value.trim().toLowerCase();
  }
}

function getMetrics(diagnosis) {
  return Object.fromEntries(
    METRIC_DEFINITIONS.map((definition) => [
      definition.key,
      definition.read(diagnosis)
    ])
  );
}

function sameTargetHistory(current, history) {
  const target = normalizedTarget(current?.targetUrl);
  if (!target || !Array.isArray(history)) return [];

  return history
    .filter((item) => normalizedTarget(item?.targetUrl) === target)
    .slice(0, config.maxHistoryRecords);
}

function median(values) {
  const valid = values
    .filter((value) => typeof value === "number" && Number.isFinite(value))
    .sort((a, b) => a - b);

  if (!valid.length) return null;

  const middle = Math.floor(valid.length / 2);
  return valid.length % 2
    ? valid[middle]
    : (valid[middle - 1] + valid[middle]) / 2;
}

function makeBottlenecks(metrics) {
  const findings = [];

  for (const definition of METRIC_DEFINITIONS) {
    const value = metrics[definition.key];
    if (value === null || value <= definition.threshold) continue;

    let explanation;
    if (definition.key === "ttfbMs") {
      explanation = "The first response byte arrived slowly. This can reflect server processing, an upstream dependency, or network delay; this measurement alone cannot isolate which one.";
    } else if (definition.key === "totalHttpMs") {
      explanation = "The complete HTTP request took longer than the configured threshold. Total duration includes multiple phases and is not the sum of the other measurements.";
    } else if (definition.key === "packetLossPercent") {
      explanation = "Some ping probes did not receive replies. Firewalls may filter ICMP, so compare with other measurements before concluding the link is unstable.";
    } else {
      explanation = `${definition.label} exceeded its configured threshold.`;
    }

    findings.push({
      issue: `Possible ${definition.label.toLowerCase()} bottleneck`,
      metric: definition.key,
      value,
      unit: definition.unit,
      threshold: definition.threshold,
      evidence: `${definition.label} measured ${value}${definition.unit}; configured threshold is ${definition.threshold}${definition.unit}.`,
      explanation,
      confidence: "possible"
    });
  }

  return findings;
}

function makeAnomalies(metrics, priorDiagnoses) {
  const alerts = [];

  for (const definition of METRIC_DEFINITIONS) {
    const currentValue = metrics[definition.key];
    if (currentValue === null) continue;

    const historicalValues = priorDiagnoses
      .map((item) => definition.read(item))
      .filter((value) => value !== null);

    if (historicalValues.length < config.anomaly.minimumHistorySamples) continue;

    const baseline = median(historicalValues);
    if (baseline === null) continue;

    const increase = currentValue - baseline;
    const minimumIncrease = definition.key === "packetLossPercent"
      ? config.anomaly.minimumPacketLossIncreasePercent
      : Math.max(
          config.anomaly.minimumDurationIncreaseMs,
          baseline * (config.anomaly.increaseRatio - 1)
        );

    if (increase < minimumIncrease) continue;

    alerts.push({
      issue: `Unusual increase in ${definition.label.toLowerCase()}`,
      metric: definition.key,
      currentValue,
      baselineValue: Number(baseline.toFixed(2)),
      increase: Number(increase.toFixed(2)),
      unit: definition.unit,
      evidence: `Current value is ${currentValue}${definition.unit}; median of ${historicalValues.length} previous same-target measurements is ${Number(baseline.toFixed(2))}${definition.unit}.`,
      explanation: "This measurement is higher than the recent same-target baseline by the configured anomaly rule."
    });
  }

  return alerts;
}

function makeComparisons(metrics, previousDiagnosis) {
  if (!previousDiagnosis) return [];

  return METRIC_DEFINITIONS.map((definition) => {
    const current = metrics[definition.key];
    const previous = definition.read(previousDiagnosis);

    if (current === null || previous === null) {
      return {
        metric: definition.key,
        label: definition.label,
        unit: definition.unit,
        current,
        previous,
        change: null,
        percentChange: null,
        assessment: "unavailable",
        evidence: "A current or previous measurement is unavailable."
      };
    }

    const change = current - previous;
    const tolerance = definition.key === "packetLossPercent"
      ? 1
      : Math.max(1, Math.abs(previous) * config.anomaly.comparisonTolerancePercent / 100);

    let assessment = "stable";
    if (Math.abs(change) > tolerance) {
      const improved = definition.lowerIsBetter ? change < 0 : change > 0;
      assessment = improved ? "improved" : "worsened";
    }

    return {
      metric: definition.key,
      label: definition.label,
      unit: definition.unit,
      current,
      previous,
      change: Number(change.toFixed(2)),
      percentChange: previous === 0
        ? null
        : Number(((change / Math.abs(previous)) * 100).toFixed(1)),
      assessment,
      evidence: `${definition.label}: previous ${previous}${definition.unit}, current ${current}${definition.unit}; ${assessment}.`
    };
  });
}

function analyzePath(traceroute) {
  const hops = Array.isArray(traceroute?.hops) ? traceroute.hops : [];
  const responding = hops.filter((hop) =>
    hop &&
    hop.timeout !== true &&
    typeof hop.responseTimeMs === "number" &&
    Number.isFinite(hop.responseTimeMs) &&
    hop.responseTimeMs >= 0
  );
  const timedOut = hops.filter((hop) => hop?.timeout === true);
  const observations = [];

  if (!hops.length) {
    return {
      destinationIp: traceroute?.targetIp || null,
      respondingHopCount: 0,
      timedOutHopCount: 0,
      observations: [{
        type: "unavailable",
        evidence: traceroute?.error || "No traceroute hop measurements are available."
      }]
    };
  }

  if (responding.length) {
    observations.push({
      type: "responding_hops",
      evidence: `${responding.length} of ${hops.length} reported hops returned a response.`
    });
  }

  if (timedOut.length) {
    observations.push({
      type: "timeouts",
      evidence: `${timedOut.length} reported hops timed out. Routers can filter traceroute probes; a timeout does not confirm a broken route.`
    });
  }

  for (let index = 1; index < responding.length; index += 1) {
    const previous = responding[index - 1];
    const current = responding[index];
    const delta = current.responseTimeMs - previous.responseTimeMs;

    if (delta > config.thresholds.hopIncreaseMs) {
      observations.push({
        type: "possible_latency_increase",
        fromHop: previous.hop,
        toHop: current.hop,
        increaseMs: Number(delta.toFixed(2)),
        evidence: `RTT rose from ${previous.responseTimeMs} ms at responding hop ${previous.hop} to ${current.responseTimeMs} ms at responding hop ${current.hop}.`,
        explanation: "This is a path observation, not proof that the intermediate hop caused end-to-end delay."
      });
    }
  }

  if (!responding.length && timedOut.length) {
    observations.push({
      type: "inconclusive",
      evidence: "No hops responded. Probe filtering or traceroute restrictions may explain the result."
    });
  }

  return {
    destinationIp: traceroute?.targetIp || null,
    respondingHopCount: responding.length,
    timedOutHopCount: timedOut.length,
    observations
  };
}

function analyzeDiagnosis(diagnosis, history = []) {
  const metrics = getMetrics(diagnosis);
  const sameTarget = sameTargetHistory(diagnosis, history);
  const priorDiagnoses = sameTarget.slice(0, config.maxHistoryRecords);
  const latestPrevious = priorDiagnoses[0] || null;
  const bottlenecks = makeBottlenecks(metrics);
  const anomalies = makeAnomalies(metrics, priorDiagnoses);
  const path = analyzePath(diagnosis?.traceroute);

  const measuredCount = Object.values(metrics).filter((value) => value !== null).length;
  const assessment = measuredCount === 0
    ? "Insufficient measurements"
    : bottlenecks.length || anomalies.length
      ? "Potential performance issues detected"
      : "No configured bottleneck thresholds exceeded";

  return {
    generatedAt: new Date().toISOString(),
    assessment,
    thresholds: config.thresholds,
    metrics,
    bottlenecks,
    anomalies,
    networkPath: path,
    comparison: {
      comparedWithTimestamp: latestPrevious?.checkedAt || latestPrevious?.timestamp || null,
      recordsConsidered: priorDiagnoses.length,
      metrics: makeComparisons(metrics, latestPrevious)
    },
    notes: [
      "Unavailable measurements are omitted from threshold checks and comparisons.",
      "Traceroute timeouts and high intermediate-hop RTTs are observations, not proof of a fault at that hop.",
      "TTFB and total request duration overlap with other phases and must not be added together."
    ]
  };
}

module.exports = {
  analyzeDiagnosis,
  getMetrics,
  normalizedTarget
};