const test = require("node:test");
const assert = require("node:assert/strict");
const { analyzeDiagnosis } = require("../services/intelligenceService");

// SYNTHETIC TEST FIXTURE — used only to verify deterministic intelligence rules.
function fixture(overrides = {}) {
  return {
    targetUrl: "https://example.test/api",
    checkedAt: "2026-01-01T00:00:00.000Z",
    dns: { success: true, durationMs: 30, addresses: [{ address: "203.0.113.8", family: 4 }] },
    tcp: { success: true, durationMs: 45 },
    tls: { success: true, applicable: true, durationMs: 60 },
    http: {
      success: true,
      statusCode: 200,
      dnsDurationMs: 30,
      tcpConnectionMs: 45,
      tlsHandshakeMs: 60,
      ttfbMs: 120,
      totalDurationMs: 350
    },
    ping: {
      success: true,
      averageRttMs: 25,
      packetLossPercent: 0
    },
    traceroute: {
      targetIp: "203.0.113.8",
      hops: [
        { hop: 1, timeout: false, responseTimeMs: 2 },
        { hop: 2, timeout: false, responseTimeMs: 10 }
      ]
    },
    ...overrides
  };
}

test("healthy measurements do not create bottleneck findings", () => {
  const result = analyzeDiagnosis(fixture(), []);

  assert.equal(result.assessment, "No configured bottleneck thresholds exceeded");
  assert.equal(result.bottlenecks.length, 0);
  assert.equal(result.anomalies.length, 0);
});

test("high DNS duration is tied to its measured evidence", () => {
  const result = analyzeDiagnosis(
    fixture({ dns: { success: true, durationMs: 900 } }),
    []
  );

  assert.ok(result.bottlenecks.some((item) => item.metric === "dnsMs"));
  assert.match(
    result.bottlenecks.find((item) => item.metric === "dnsMs").evidence,
    /900ms/
  );
});

test("packet loss is detected from the supplied measurement", () => {
  const result = analyzeDiagnosis(
    fixture({ ping: { averageRttMs: 40, packetLossPercent: 25 } }),
    []
  );

  assert.ok(result.bottlenecks.some((item) => item.metric === "packetLossPercent"));
});

test("traceroute timeouts are observations, not confirmed route failures", () => {
  const result = analyzeDiagnosis(
    fixture({
      traceroute: {
        targetIp: "203.0.113.8",
        hops: [
          { hop: 1, timeout: true, responseTimeMs: null },
          { hop: 2, timeout: true, responseTimeMs: null }
        ]
      }
    }),
    []
  );

  assert.equal(result.networkPath.timedOutHopCount, 2);
  assert.ok(result.networkPath.observations.some((item) => item.type === "inconclusive"));
});

test("missing measurements remain unavailable and are not treated as zero", () => {
  const result = analyzeDiagnosis(
    fixture({
      dns: { success: false, durationMs: null },
      tcp: { success: false, durationMs: null },
      tls: { applicable: false },
      http: { ttfbMs: null, totalDurationMs: null },
      ping: { averageRttMs: null, packetLossPercent: null },
      traceroute: { hops: [] }
    }),
    []
  );

  assert.equal(result.metrics.dnsMs, null);
  assert.equal(result.metrics.tcpMs, null);
  assert.equal(result.metrics.ttfbMs, null);
  assert.equal(result.metrics.packetLossPercent, null);
  assert.equal(result.assessment, "Insufficient measurements");
});

test("same-target history produces an actual measurement comparison", () => {
  const previous = fixture({
    checkedAt: "2025-12-31T23:00:00.000Z",
    dns: { success: true, durationMs: 100 },
    http: { ttfbMs: 300, totalDurationMs: 900 }
  });

  const result = analyzeDiagnosis(
    fixture({
      dns: { success: true, durationMs: 50 },
      http: { ttfbMs: 200, totalDurationMs: 500 }
    }),
    [previous]
  );

  const dnsComparison = result.comparison.metrics.find((item) => item.metric === "dnsMs");
  assert.equal(dnsComparison.assessment, "improved");
  assert.equal(dnsComparison.previous, 100);
  assert.equal(dnsComparison.current, 50);
});

test("history from a different URL is not used for comparison", () => {
  const otherTarget = fixture({ targetUrl: "https://different.test/" });
  const result = analyzeDiagnosis(fixture(), [otherTarget]);

  assert.equal(result.comparison.recordsConsidered, 0);
  assert.equal(result.comparison.metrics.length, 0);
});