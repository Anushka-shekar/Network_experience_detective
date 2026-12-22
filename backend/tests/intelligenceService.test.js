const test = require("node:test");
const assert = require("node:assert/strict");
const {
  analyzeDiagnosis,
  calculateJitter,
  readMetrics
} = require("../services/intelligenceService");
const { classify } = require("../services/diagnosisService");

// SYNTHETIC TEST FIXTURE — only for deterministic rule testing.
function fixture(overrides = {}) {
  return {
    targetUrl: "https://example.test/api",
    checkedAt: "2026-01-01T00:00:00.000Z",
    dns: { success: true, durationMs: 30 },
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
      rttsMs: [20, 24, 22, 26],
      averageRttMs: 23,
      packetLossPercent: 0
    },
    traceroute: {
      targetIp: "203.0.113.8",
      hops: [
        { hop: 1, ipAddress: "192.0.2.1", timeout: false, responseTimeMs: 2 },
        { hop: 2, ipAddress: "192.0.2.2", timeout: false, responseTimeMs: 10 },
        { hop: 3, ipAddress: "203.0.113.8", timeout: false, responseTimeMs: 25 }
      ]
    },
    ...overrides
  };
}

test("healthy synthetic measurements do not exceed configured thresholds", () => {
  const result = analyzeDiagnosis(fixture(), []);

  assert.equal(result.assessment, "No clear bottleneck detected");
  assert.equal(result.bottlenecks.length, 0);
  assert.equal(result.anomalies.length, 0);
});

test("high DNS and TTFB measurements are identified without blaming the server for TTFB", () => {
  const diagnosis = fixture({
    dns: { success: true, durationMs: 220 },
    http: {
      success: true,
      statusCode: 200,
      dnsDurationMs: 220,
      tcpConnectionMs: 40,
      tlsHandshakeMs: 50,
      ttfbMs: 800,
      totalDurationMs: 1000
    }
  });

  const result = analyzeDiagnosis(diagnosis, []);

  assert.ok(result.bottlenecks.some((item) => item.category === "dnsMs"));
  assert.ok(result.bottlenecks.some((item) => item.category === "ttfbMs"));
  assert.ok(!result.rootCauses.some((item) => item.category === "possible_server_response_delay"));
});

test("jitter uses consecutive actual RTT measurements", () => {
  assert.equal(calculateJitter([10, 20, 15]), 7.5);
  assert.equal(calculateJitter([10]), null);
  assert.equal(calculateJitter(null), null);
});

test("packet loss and jitter findings use supplied ping values", () => {
  const result = analyzeDiagnosis(
    fixture({
      ping: {
        rttsMs: [10, 60, 15, 80],
        averageRttMs: 41.25,
        packetLossPercent: 5
      }
    }),
    []
  );

  assert.ok(result.bottlenecks.some((item) => item.category === "packetLossPercent"));
  assert.ok(result.bottlenecks.some((item) => item.category === "jitterMs"));
});

test("intermediate timeouts are observations and not a confirmed failure", () => {
  const result = analyzeDiagnosis(
    fixture({
      traceroute: {
        targetIp: "203.0.113.8",
        hops: [
          { hop: 1, ipAddress: "192.0.2.1", timeout: false, responseTimeMs: 3 },
          { hop: 2, ipAddress: null, timeout: true, responseTimeMs: null },
          { hop: 3, ipAddress: "203.0.113.8", timeout: false, responseTimeMs: 25 }
        ]
      }
    }),
    []
  );

  assert.equal(result.networkPath.respondingHopCount, 2);
  assert.equal(result.networkPath.timedOutHopCount, 1);
  assert.equal(result.networkPath.destinationResponded, true);
  assert.ok(result.networkPath.observations.some((item) => item.type === "intermediate_timeouts"));
});

test("destination not observed is not asserted to be unreachable", () => {
  const result = analyzeDiagnosis(
    fixture({
      traceroute: {
        targetIp: "203.0.113.8",
        hops: [{ hop: 1, ipAddress: "192.0.2.1", timeout: false, responseTimeMs: 4 }]
      }
    }),
    []
  );

  assert.equal(result.networkPath.destinationResponded, false);
  assert.ok(result.networkPath.observations.some((item) =>
    item.evidence.includes("does not prove the destination is unreachable")
  ));
});

test("missing measurements remain null and are excluded from bottleneck checks", () => {
  const diagnosis = fixture({
    dns: { success: false, durationMs: null },
    tcp: { available: false, success: null, durationMs: null },
    tls: { available: false, applicable: false, success: null },
    http: { statusCode: null, ttfbMs: null, totalDurationMs: null },
    ping: { averageRttMs: null, packetLossPercent: null, rttsMs: [] },
    traceroute: { hops: [] }
  });

  const metrics = readMetrics(diagnosis);
  const result = analyzeDiagnosis(diagnosis, []);

  assert.equal(metrics.dnsMs, null);
  assert.equal(metrics.tcpMs, null);
  assert.equal(metrics.tlsMs, null);
  assert.equal(metrics.ttfbMs, null);
  assert.equal(metrics.jitterMs, null);
  assert.equal(result.assessment, "DNS resolution issue detected");
  assert.ok(result.rootCauses.some((item) => item.category === "dns_failure"));
  assert.ok(!result.rootCauses.some((item) =>
    item.category === "tcp_failure" || item.category === "tls_failure"
  ));
});

test("historical comparison uses same-target actual records", () => {
  const previous = fixture({
    checkedAt: "2025-12-31T23:00:00.000Z",
    dns: { success: true, durationMs: 100 },
    http: { statusCode: 200, ttfbMs: 300, totalDurationMs: 900 }
  });

  const current = fixture({
    dns: { success: true, durationMs: 50 },
    http: { statusCode: 200, ttfbMs: 200, totalDurationMs: 500 }
  });

  const result = analyzeDiagnosis(current, [previous]);
  const dnsChange = result.comparison.metrics.find((item) => item.metric === "dnsMs");

  assert.equal(dnsChange.assessment, "improved");
  assert.equal(dnsChange.previous, 100);
  assert.equal(dnsChange.current, 50);
  assert.equal(result.trend.length, 2);
});

test("different target history is excluded", () => {
  const result = analyzeDiagnosis(
    fixture(),
    [fixture({ targetUrl: "https://other.example.test/" })]
  );

  assert.equal(result.comparison.recordsCompared, 0);
  assert.equal(result.comparison.metrics.length, 0);
  assert.equal(result.trend.length, 1);
});

test("HTTP 3xx is identified as a redirect, not a network or server failure", () => {
  const result = analyzeDiagnosis(
    fixture({
      http: {
        statusCode: 301,
        location: "https://example.test/new-path",
        ttfbMs: 90,
        totalDurationMs: 200
      }
    }),
    []
  );

  assert.ok(!result.bottlenecks.some((item) => item.category === "http_server_error"));
  assert.ok(result.rootCauses.some((item) => item.category === "http_redirect"));
  assert.ok(result.rootCauses.some((item) => item.evidence.includes("https://example.test/new-path")));
  assert.equal(result.assessment, "HTTP redirect response");
  assert.ok(!result.rootCauses.some((item) =>
    ["tcp_failure", "tls_failure"].includes(item.category)
  ));
});

test("HTTP 5xx is a server response, not a network connection failure", () => {
  const result = analyzeDiagnosis(
    fixture({ http: { statusCode: 503, ttfbMs: 90, totalDurationMs: 200 } }),
    []
  );

  assert.ok(result.rootCauses.some((item) => item.category === "http_server_error"));
  assert.ok(!result.rootCauses.some((item) =>
    ["dns_failure", "tcp_failure", "tls_failure"].includes(item.category)
  ));
  assert.equal(result.assessment, "HTTP server error response");
});

test("limited external connectivity prevents a healthy overall assessment", () => {
  const result = analyzeDiagnosis(
    fixture({
      networkHealth: {
        status: "Limited connectivity",
        remoteDiagnosisReliable: true,
        note: "One independent internet endpoint did not respond."
      }
    }),
    []
  );

  assert.equal(result.assessment, "Limited connectivity detected");
  assert.ok(result.rootCauses.some((item) => item.category === "network_health_issue"));
});

test("HTTP responses do not become transport failures in the Phase 2 diagnosis", () => {
  const findings = classify({
    networkHealth: { status: "Healthy", remoteDiagnosisReliable: true },
    dns: { success: true, durationMs: 12 },
    tcp: { success: true, durationMs: 20 },
    tls: { applicable: false, success: null },
    ping: { success: true, averageRttMs: 10, packetLossPercent: 0 },
    traceroute: { hops: [] },
    http: { success: false, statusCode: 302, location: "https://example.test/new" }
  });

  assert.ok(findings.some((item) => item.issue === "HTTP redirect response"));
  assert.ok(findings.some((item) => item.evidence.includes("https://example.test/new")));
  assert.ok(!findings.some((item) => /connection failure|TLS handshake failure/i.test(item.issue)));
});

test("no successful diagnostic measurements are reported as insufficient evidence", () => {
  const findings = classify({
    networkHealth: { status: "Healthy", remoteDiagnosisReliable: true },
    dns: { available: false, success: null },
    tcp: { available: false, success: null },
    tls: { available: false, success: null },
    ping: { available: false, averageRttMs: null, packetLossPercent: null },
    traceroute: { available: false, hops: [] },
    http: { available: false, statusCode: null, ttfbMs: null, totalDurationMs: null }
  });

  assert.equal(findings[0].issue, "Insufficient measurement data");
  assert.match(findings[0].evidence, /no usable/i);
});

test("HTTP 404 is a client response and not a network connection failure", () => {
  const result = analyzeDiagnosis(
    fixture({ http: { statusCode: 404, ttfbMs: 90, totalDurationMs: 200 } }),
    []
  );

  assert.ok(result.rootCauses.some((item) => item.category === "http_client_error"));
  assert.ok(!result.rootCauses.some((item) =>
    ["dns_failure", "tcp_failure", "tls_failure"].includes(item.category)
  ));
  assert.equal(result.assessment, "HTTP client error response");
});

test("a failed DNS measurement overrides an otherwise empty threshold assessment", () => {
  const result = analyzeDiagnosis(
    fixture({
      dns: {
        success: false,
        available: true,
        errorCode: "ENOTFOUND",
        error: "getaddrinfo ENOTFOUND unknown.invalid",
        durationMs: 10
      },
      tcp: { available: false, success: null },
      tls: { available: false, success: null },
      http: { statusCode: null, ttfbMs: null, totalDurationMs: null },
      ping: { averageRttMs: null, packetLossPercent: null, rttsMs: [] }
    }),
    []
  );

  assert.equal(result.assessment, "DNS resolution issue detected");
  assert.equal(result.rootCauses.filter((item) => item.category === "dns_failure").length, 1);
  assert.ok(!result.rootCauses.some((item) =>
    ["tcp_failure", "tls_failure"].includes(item.category)
  ));
});
