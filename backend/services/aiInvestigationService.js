const { validateTargetUrl, resolvePublicTarget } = require("./ipSafety");
const { lookupHostname } = require("./dnsService");
const { checkTcpConnection } = require("./tcpService");
const { measureHttp } = require("./httpTimingService");
const { pingTarget } = require("./pingService");
const { analyzeProtocols } = require("./protocolService");
const { readMetrics } = require("./intelligenceService");
const { callProvider, sanitizeDiagnosis } = require("./aiService");
const config = require("./intelligenceConfig");

const MAX_FOLLOWUP_TESTS = 2;

const ALLOWED_TESTS = {
  dns_recheck: "Repeat OS DNS lookup to compare cold vs warm resolution stability",
  tcp_reprobe: "Repeat direct TCP handshake probe to verify connection latency",
  http_warm_recheck: "Send a follow-up HTTP GET request to check TTFB & cache repeatability",
  ping_extended: "Send 6 ICMP echo probes to evaluate jitter and packet loss consistency",
  http2_reprobe: "Verify HTTP/2 ALPN negotiation timing"
};

function selectFollowupTestsDeterministic(diagnosis) {
  const metrics = readMetrics(diagnosis);
  const selected = [];

  if (metrics.dnsMs !== null && metrics.dnsMs > config.thresholds.dnsMs * 0.7) {
    selected.push({
      test: "dns_recheck",
      reason: `Initial DNS lookup (${metrics.dnsMs} ms) was elevated or near threshold (${config.thresholds.dnsMs} ms).`
    });
  }

  if (
    diagnosis?.http?.statusCode != null &&
    (metrics.ttfbMs === null || metrics.ttfbMs > config.thresholds.ttfbMs * 0.6)
  ) {
    selected.push({
      test: "http_warm_recheck",
      reason: `TTFB (${metrics.ttfbMs ?? "n/a"} ms) warrants checking whether repeat HTTP requests improve.`
    });
  }

  if (
    metrics.tcpMs !== null &&
    metrics.tcpMs > config.thresholds.tcpMs * 0.7 &&
    selected.length < MAX_FOLLOWUP_TESTS
  ) {
    selected.push({
      test: "tcp_reprobe",
      reason: `TCP handshake (${metrics.tcpMs} ms) was elevated; re-probing verifies consistency.`
    });
  }

  if (
    (metrics.packetLossPercent > 0 || metrics.jitterMs > config.thresholds.jitterMs) &&
    selected.length < MAX_FOLLOWUP_TESTS
  ) {
    selected.push({
      test: "ping_extended",
      reason: "Initial ICMP probes showed packet loss or elevated jitter."
    });
  }

  if (!selected.length && diagnosis?.http?.statusCode != null) {
    selected.push({
      test: "http_warm_recheck",
      reason: "Verify repeat HTTP response stability for comparison."
    });
  }

  return selected.slice(0, MAX_FOLLOWUP_TESTS);
}

async function selectFollowupTests(diagnosis) {
  const fallback = selectFollowupTestsDeterministic(diagnosis);
  const sanitized = sanitizeDiagnosis(diagnosis);
  if (!sanitized) return fallback;

  const llmResp = await callProvider(
    `Select up to ${MAX_FOLLOWUP_TESTS} follow-up diagnostic tests from this strict allowlist: ${JSON.stringify(ALLOWED_TESTS)}.
Return ONLY JSON array: [{"test": "<allowlist_key>", "reason": "<short evidence-backed reason>"}].
Diagnosis JSON:
${JSON.stringify(sanitized)}`
  );

  if (!llmResp.available) return fallback;

  try {
    const cleaned = llmResp.text.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const parsed = JSON.parse(cleaned);
    if (!Array.isArray(parsed)) return fallback;

    const validated = [];
    for (const item of parsed) {
      if (item && typeof item.test === "string" && ALLOWED_TESTS[item.test]) {
        if (!validated.some((v) => v.test === item.test)) {
          validated.push({
            test: item.test,
            reason: String(item.reason || ALLOWED_TESTS[item.test]).slice(0, 300)
          });
        }
      }
      if (validated.length >= MAX_FOLLOWUP_TESTS) break;
    }
    return validated.length ? validated : fallback;
  } catch {
    return fallback;
  }
}

async function runAiInvestigation(diagnosis) {
  if (!diagnosis || typeof diagnosis !== "object" || !diagnosis.targetUrl) {
    throw new Error("A completed diagnosis with targetUrl is required.");
  }

  const steps = [];
  const initialMetrics = readMetrics(diagnosis);

  steps.push({
    step: 1,
    action: "inspect_initial_measurements",
    summary: `Reviewed initial diagnosis for ${diagnosis.targetUrl} (assessment: ${diagnosis.intelligence?.assessment || "unknown"}).`
  });

  let validated;
  let safeTarget;
  try {
    validated = validateTargetUrl(diagnosis.targetUrl);
    safeTarget = await resolvePublicTarget(validated.hostname);
  } catch (error) {
    steps.push({
      step: 2,
      action: "safety_validation_halted",
      summary: `Follow-up active probes halted by SSRF/target validation: ${error.message}`
    });
    return {
      completedAt: new Date().toISOString(),
      boundedSteps: steps.length,
      steps,
      followupMeasurements: {},
      deltas: [],
      updatedAssessment: diagnosis.intelligence?.assessment || "Target validation blocked follow-up probes",
      confidence: "Low",
      report: `Investigation stopped safely: ${error.message}`
    };
  }

  const plannedTests = await selectFollowupTests(diagnosis);
  steps.push({
    step: 2,
    action: "select_followup_tests",
    plannedTests,
    summary: `Selected ${plannedTests.length} bounded follow-up check(s): ${plannedTests.map((t) => t.test).join(", ") || "none"}.`
  });

  const target = safeTarget.selected;
  const port = Number(validated.url.port) || (validated.url.protocol === "https:" ? 443 : 80);
  const followupMeasurements = {};

  for (const item of plannedTests) {
    if (item.test === "dns_recheck") {
      followupMeasurements.dns = await lookupHostname(validated.hostname);
    } else if (item.test === "tcp_reprobe") {
      followupMeasurements.tcp = await checkTcpConnection(target.address, port);
    } else if (item.test === "http_warm_recheck") {
      followupMeasurements.http = await measureHttp(
        validated.url,
        target.address,
        target.family,
        initialMetrics.dnsMs
      );
    } else if (item.test === "ping_extended") {
      followupMeasurements.ping = await pingTarget(target.address, 6);
    } else if (item.test === "http2_reprobe") {
      followupMeasurements.protocols = await analyzeProtocols(
        validated.url,
        target.address,
        port,
        diagnosis.http
      );
    }
  }

  const deltas = [];
  if (followupMeasurements.dns?.durationMs != null && initialMetrics.dnsMs != null) {
    deltas.push({
      metric: "DNS lookup",
      initial: initialMetrics.dnsMs,
      followup: followupMeasurements.dns.durationMs,
      unit: "ms",
      delta: Number((followupMeasurements.dns.durationMs - initialMetrics.dnsMs).toFixed(2))
    });
  }
  if (followupMeasurements.tcp?.durationMs != null && initialMetrics.tcpMs != null) {
    deltas.push({
      metric: "TCP connection",
      initial: initialMetrics.tcpMs,
      followup: followupMeasurements.tcp.durationMs,
      unit: "ms",
      delta: Number((followupMeasurements.tcp.durationMs - initialMetrics.tcpMs).toFixed(2))
    });
  }
  if (followupMeasurements.http?.ttfbMs != null && initialMetrics.ttfbMs != null) {
    deltas.push({
      metric: "TTFB",
      initial: initialMetrics.ttfbMs,
      followup: followupMeasurements.http.ttfbMs,
      unit: "ms",
      delta: Number((followupMeasurements.http.ttfbMs - initialMetrics.ttfbMs).toFixed(2))
    });
  }
  if (followupMeasurements.http?.totalDurationMs != null && initialMetrics.totalHttpMs != null) {
    deltas.push({
      metric: "Total HTTP",
      initial: initialMetrics.totalHttpMs,
      followup: followupMeasurements.http.totalDurationMs,
      unit: "ms",
      delta: Number((followupMeasurements.http.totalDurationMs - initialMetrics.totalHttpMs).toFixed(2))
    });
  }
  if (followupMeasurements.ping?.averageRttMs != null && initialMetrics.averageRttMs != null) {
    deltas.push({
      metric: "Ping Avg RTT",
      initial: initialMetrics.averageRttMs,
      followup: followupMeasurements.ping.averageRttMs,
      unit: "ms",
      delta: Number((followupMeasurements.ping.averageRttMs - initialMetrics.averageRttMs).toFixed(2))
    });
  }

  steps.push({
    step: 3,
    action: "compare_and_conclude",
    deltas,
    summary: deltas.length
      ? `Completed follow-up checks and computed ${deltas.length} metric comparison(s).`
      : "Follow-up checks executed; no comparable numeric deltas were produced."
  });

  const deltaSummary = deltas
    .map((d) => `${d.metric}: ${d.initial}${d.unit} -> ${d.followup}${d.unit} (${d.delta > 0 ? "+" : ""}${d.delta}${d.unit})`)
    .join("; ");

  const llmSummary = await callProvider(
    `Summarize this bounded follow-up investigation in 3 concise sentences. Cite ONLY actual measurements and deltas.
Initial assessment: ${diagnosis.intelligence?.assessment || "unknown"}
Planned tests: ${JSON.stringify(plannedTests)}
Deltas: ${JSON.stringify(deltas)}`
  );

  const fallbackReport = deltas.length
    ? `Follow-up verification ran ${plannedTests.map((t) => t.test).join(", ")}. Measured changes: ${deltaSummary}. Initial assessment remains: ${diagnosis.intelligence?.assessment || "see findings"}.`
    : `Follow-up verification ran ${plannedTests.map((t) => t.test).join(", ")}, confirming consistent target behavior (${diagnosis.intelligence?.assessment || "no change"}).`;

  return {
    completedAt: new Date().toISOString(),
    boundedSteps: steps.length,
    maxStepsAllowed: 3,
    steps,
    followupMeasurements,
    deltas,
    updatedAssessment: diagnosis.intelligence?.assessment || "Investigation complete",
    confidence: deltas.length ? "High" : "Medium",
    aiEnhanced: llmSummary.available,
    provider: llmSummary.available ? llmSummary.provider : "deterministic",
    report: llmSummary.available ? llmSummary.text : fallbackReport
  };
}

module.exports = {
  ALLOWED_TESTS,
  runAiInvestigation
};
