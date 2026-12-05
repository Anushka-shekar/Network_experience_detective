function numberFromEnv(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

function integerFromEnv(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value >= 1 ? value : fallback;
}

module.exports = Object.freeze({
  thresholds: Object.freeze({
    dnsMs: numberFromEnv("NED_THRESHOLD_DNS_MS", 150),
    tcpMs: numberFromEnv("NED_THRESHOLD_TCP_MS", 200),
    tlsMs: numberFromEnv("NED_THRESHOLD_TLS_MS", 250),
    ttfbMs: numberFromEnv("NED_THRESHOLD_TTFB_MS", 500),
    totalHttpMs: numberFromEnv("NED_THRESHOLD_HTTP_TOTAL_MS", 3000),
    averageRttMs: numberFromEnv("NED_THRESHOLD_AVG_RTT_MS", 150),
    packetLossPercent: numberFromEnv("NED_THRESHOLD_PACKET_LOSS_PERCENT", 2),
    jitterMs: numberFromEnv("NED_THRESHOLD_JITTER_MS", 30),
    hopIncreaseMs: numberFromEnv("NED_THRESHOLD_HOP_INCREASE_MS", 100)
  }),

  anomaly: Object.freeze({
    minimumHistorySamples: integerFromEnv("NED_ANOMALY_MIN_SAMPLES", 3),
    increaseRatio: numberFromEnv("NED_ANOMALY_INCREASE_RATIO", 1.5),
    minimumDurationIncreaseMs: numberFromEnv("NED_ANOMALY_MIN_DURATION_INCREASE_MS", 100),
    minimumPacketLossIncreasePercent: numberFromEnv(
      "NED_ANOMALY_MIN_PACKET_LOSS_INCREASE_PERCENT",
      2
    ),
    stableTolerancePercent: numberFromEnv(
      "NED_COMPARISON_TOLERANCE_PERCENT",
      10
    )
  }),

  maxHistoryRecords: integerFromEnv("NED_INTELLIGENCE_MAX_HISTORY", 50),
  maxTrendRecords: integerFromEnv("NED_INTELLIGENCE_MAX_TREND_RECORDS", 12)
});