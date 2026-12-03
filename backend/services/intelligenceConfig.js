function positiveNumber(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
}

function positiveInteger(name, fallback) {
  const value = Number(process.env[name]);
  return Number.isInteger(value) && value >= 1 ? value : fallback;
}

module.exports = Object.freeze({
  thresholds: Object.freeze({
    dnsMs: positiveNumber("NED_THRESHOLD_DNS_MS", 500),
    tcpMs: positiveNumber("NED_THRESHOLD_TCP_MS", 500),
    tlsMs: positiveNumber("NED_THRESHOLD_TLS_MS", 700),
    ttfbMs: positiveNumber("NED_THRESHOLD_TTFB_MS", 1500),
    totalHttpMs: positiveNumber("NED_THRESHOLD_HTTP_TOTAL_MS", 3000),
    averageRttMs: positiveNumber("NED_THRESHOLD_AVG_RTT_MS", 150),
    packetLossPercent: positiveNumber("NED_THRESHOLD_PACKET_LOSS_PERCENT", 10),
    hopIncreaseMs: positiveNumber("NED_THRESHOLD_HOP_INCREASE_MS", 100)
  }),

  anomaly: Object.freeze({
    minimumHistorySamples: positiveInteger("NED_ANOMALY_MIN_SAMPLES", 3),
    increaseRatio: positiveNumber("NED_ANOMALY_INCREASE_RATIO", 1.5),
    minimumDurationIncreaseMs: positiveNumber("NED_ANOMALY_MIN_DURATION_INCREASE_MS", 100),
    minimumPacketLossIncreasePercent: positiveNumber("NED_ANOMALY_MIN_PACKET_LOSS_INCREASE_PERCENT", 2),
    comparisonTolerancePercent: positiveNumber("NED_COMPARISON_TOLERANCE_PERCENT", 10)
  }),

  maxHistoryRecords: positiveInteger("NED_INTELLIGENCE_MAX_HISTORY", 50)
});