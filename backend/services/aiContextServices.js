const { readMetrics } = require("./intelligenceService");

const MAX_CAUSES = 12;
const MAX_PATH_OBSERVATIONS = 20;

function cleanText(value, maxLength = 500) {
  if (typeof value !== "string") return null;

  return value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);
}

function safeTarget(value) {
  if (typeof value !== "string") return null;

  try {
    const url = new URL(value);
    url.username = "";
    url.password = "";
    url.search = "";
    url.hash = "";
    return `${url.protocol}//${url.host}${url.pathname}`.slice(0, 300);
  } catch {
    return null;
  }
}

function numericOrNull(value) {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function safeCauses(items) {
  if (!Array.isArray(items)) return [];

  return items.slice(0, MAX_CAUSES).map((item, index) => ({
    id: cleanText(item?.category, 100) || `cause_${index + 1}`,
    issue: cleanText(item?.issue, 160),
    severity: cleanText(item?.severity, 30),
    confidence: cleanText(item?.confidence, 30),
    evidence: cleanText(item?.evidence, 400),
    explanation: cleanText(item?.explanation, 400),
    nextStep: cleanText(item?.nextStep, 300)
  }));
}

function createDiagnosisContext(diagnosis) {
  if (!diagnosis || typeof diagnosis !== "object") {
    return {
      hasDiagnosis: false,
      target: null,
      measurements: {},
      http: {},
      cdnCache: null,
      protocols: null,
      coldWarmHttp: null,
      coldWarmDns: null,
      perspective: null,
      deterministicFindings: [],
      anomalies: [],
      path: { destinationIp: null, observations: [] },
      comparisons: [],
      recommendations: []
    };
  }

  const metrics = diagnosis.intelligence?.metrics || readMetrics(diagnosis);
  const causes = safeCauses(
    diagnosis.intelligence?.rootCauses || diagnosis.rootCauses
  );
  const bottlenecks = safeCauses(diagnosis.intelligence?.bottlenecks);
  const anomalies = safeCauses(diagnosis.intelligence?.anomalies);

  const pathObservations = Array.isArray(diagnosis.intelligence?.networkPath?.observations)
    ? diagnosis.intelligence.networkPath.observations
        .slice(0, MAX_PATH_OBSERVATIONS)
        .map((item) => ({
          type: cleanText(item?.type, 80),
          evidence: cleanText(item?.evidence, 350),
          explanation: cleanText(item?.explanation, 350)
        }))
    : [];

  const comparisons = Array.isArray(diagnosis.intelligence?.comparison?.metrics)
    ? diagnosis.intelligence.comparison.metrics.slice(0, 12).map((item) => ({
        label: cleanText(item?.label, 80),
        previous: numericOrNull(item?.previous),
        current: numericOrNull(item?.current),
        change: numericOrNull(item?.change),
        percentChange: numericOrNull(item?.percentChange),
        assessment: cleanText(item?.assessment, 30),
        unit: cleanText(item?.unit, 20)
      }))
    : [];

  return {
    hasDiagnosis: true,
    target: safeTarget(diagnosis.targetUrl),
    checkedAt: cleanText(diagnosis.checkedAt, 80),
    assessment: cleanText(diagnosis.intelligence?.assessment, 200),
    healthScore: diagnosis.intelligence?.healthScore?.available
      ? {
          score: numericOrNull(diagnosis.intelligence.healthScore.score),
          grade: cleanText(diagnosis.intelligence.healthScore.grade, 5),
          status: cleanText(diagnosis.intelligence.healthScore.status, 40)
        }
      : null,
    primaryBottleneck: diagnosis.intelligence?.primaryBottleneck
      ? {
          category: cleanText(diagnosis.intelligence.primaryBottleneck.category, 80),
          issue: cleanText(diagnosis.intelligence.primaryBottleneck.issue, 160),
          severity: cleanText(diagnosis.intelligence.primaryBottleneck.severity, 30)
        }
      : null,
    measurements: {
      dnsMs: numericOrNull(metrics.dnsMs),
      tcpMs: numericOrNull(metrics.tcpMs),
      tlsMs: numericOrNull(metrics.tlsMs),
      ttfbMs: numericOrNull(metrics.ttfbMs),
      contentTransferMs: numericOrNull(metrics.contentTransferMs),
      totalHttpMs: numericOrNull(metrics.totalHttpMs),
      averageRttMs: numericOrNull(metrics.averageRttMs),
      jitterMs: numericOrNull(metrics.jitterMs),
      packetLossPercent: numericOrNull(metrics.packetLossPercent)
    },
    http: {
      statusCode: Number.isInteger(diagnosis.http?.statusCode)
        ? diagnosis.http.statusCode
        : Number.isInteger(metrics.httpStatus)
          ? metrics.httpStatus
          : null,
      protocolVersion: cleanText(diagnosis.http?.protocolVersion, 30),
      responseSizeBytes: numericOrNull(diagnosis.http?.responseSizeBytes),
      errorCode: cleanText(diagnosis.http?.errorCode, 80),
      error: cleanText(diagnosis.http?.error, 300)
    },
    cdnCache: diagnosis.http?.cdnCache
      ? {
          cdnDetected: Boolean(diagnosis.http.cdnCache.cdn?.detected),
          cdnProvider: cleanText(diagnosis.http.cdnCache.cdn?.provider, 80),
          cacheStatus: cleanText(diagnosis.http.cdnCache.cache?.status, 40),
          cacheLabel: cleanText(diagnosis.http.cdnCache.cache?.label, 80),
          cacheConfidence: cleanText(diagnosis.http.cdnCache.cache?.confidence, 20),
          explanation: cleanText(diagnosis.http.cdnCache.cache?.explanation, 300)
        }
      : null,
    protocols: diagnosis.protocols
      ? {
          http2Supported: diagnosis.protocols.http2?.supported ?? null,
          http2TtfbMs: numericOrNull(diagnosis.protocols.http2?.ttfbMs),
          http3Advertised: Boolean(diagnosis.protocols.http3?.advertisedViaAltSvc),
          http3Measured: Boolean(diagnosis.protocols.http3?.measured),
          http3Supported: diagnosis.protocols.http3?.supported ?? null
        }
      : null,
    coldWarmDns: diagnosis.dns?.coldWarmComparison?.available
      ? {
          coldDurationMs: numericOrNull(diagnosis.dns.coldWarmComparison.coldDurationMs),
          warmDurationMs: numericOrNull(diagnosis.dns.coldWarmComparison.warmDurationMs),
          cacheObserved: Boolean(diagnosis.dns.coldWarmComparison.cacheObserved)
        }
      : null,
    coldWarmHttp: diagnosis.http?.coldWarm?.available
      ? {
          coldTotalMs: numericOrNull(diagnosis.http.coldWarm.cold?.totalDurationMs),
          warmTotalMs: numericOrNull(diagnosis.http.coldWarm.warm?.totalDurationMs),
          coldTtfbMs: numericOrNull(diagnosis.http.coldWarm.cold?.ttfbMs),
          warmTtfbMs: numericOrNull(diagnosis.http.coldWarm.warm?.ttfbMs)
        }
      : null,
    perspective: diagnosis.perspectiveComparison?.available
      ? {
          differences: (diagnosis.perspectiveComparison.differences || []).slice(0, 5)
        }
      : null,
    deterministicFindings: [...causes, ...bottlenecks].slice(0, MAX_CAUSES),
    anomalies,
    path: {
      destinationIp: cleanText(diagnosis.intelligence?.networkPath?.destinationIp, 80),
      destinationResponded:
        typeof diagnosis.intelligence?.networkPath?.destinationResponded === "boolean"
          ? diagnosis.intelligence.networkPath.destinationResponded
          : null,
      respondingHopCount: numericOrNull(
        diagnosis.intelligence?.networkPath?.respondingHopCount
      ),
      timedOutHopCount: numericOrNull(
        diagnosis.intelligence?.networkPath?.timedOutHopCount
      ),
      observations: pathObservations
    },
    comparisons,
    recommendations: []
  };
}

module.exports = {
  cleanText,
  createDiagnosisContext,
  safeTarget
};
