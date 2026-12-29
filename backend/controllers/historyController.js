const {
  deleteDiagnosis,
  getDashboardStats,
  getDiagnosisById,
  listAnomalyAlerts,
  listDiagnoses
} = require("../services/dbService");
const { readMetrics, normalizedTarget } = require("../services/intelligenceService");
const { getNotificationStatus } = require("../services/monitorService");
const { buildJsonReport, buildPdfReportBuffer } = require("../services/reportService");

function getDashboard(req, res) {
  const { targetUrl, status, from, to } = req.query;
  const stats = getDashboardStats({ targetUrl, status, from, to });
  const notificationStatus = getNotificationStatus();
  return res.json({ ...stats, notificationStatus });
}

function getHistory(req, res) {
  const { search, targetUrl, status, from, to, limit, offset } = req.query;
  const data = listDiagnoses({ search, targetUrl, status, from, to, limit, offset });
  return res.json(data);
}

function getHistoryItem(req, res) {
  const item = getDiagnosisById(req.params.id);
  if (!item) {
    return res.status(404).json({ error: "Diagnosis record not found." });
  }
  return res.json(item);
}

function removeHistoryItem(req, res) {
  const deleted = deleteDiagnosis(req.params.id);
  if (!deleted) {
    return res.status(404).json({ error: "Diagnosis record not found." });
  }
  return res.json({ deleted: true });
}

function compareRuns(req, res) {
  const { idA, idB } = req.query;
  if (!idA || !idB) {
    return res.status(400).json({ error: "Both idA and idB query parameters are required." });
  }

  const runA = getDiagnosisById(idA);
  const runB = getDiagnosisById(idB);
  if (!runA || !runB) {
    return res.status(404).json({ error: "One or both diagnosis records were not found." });
  }

  const metricsA = readMetrics(runA);
  const metricsB = readMetrics(runB);

  const defs = [
    { key: "dnsMs", label: "DNS lookup", unit: "ms" },
    { key: "tcpMs", label: "TCP connection", unit: "ms" },
    { key: "tlsMs", label: "TLS handshake", unit: "ms" },
    { key: "ttfbMs", label: "TTFB", unit: "ms" },
    { key: "contentTransferMs", label: "Content transfer", unit: "ms" },
    { key: "totalHttpMs", label: "Total HTTP", unit: "ms" },
    { key: "averageRttMs", label: "Ping Avg RTT", unit: "ms" },
    { key: "packetLossPercent", label: "Packet loss", unit: "%" },
    { key: "jitterMs", label: "Jitter", unit: "ms" }
  ];

  const comparison = defs.map((d) => {
    const valA = metricsA[d.key];
    const valB = metricsB[d.key];
    const delta = valA !== null && valB !== null ? Number((valB - valA).toFixed(2)) : null;
    const percentChange =
      valA !== null && valB !== null && valA !== 0
        ? Number((((valB - valA) / Math.abs(valA)) * 100).toFixed(1))
        : null;
    return {
      metric: d.key,
      label: d.label,
      unit: d.unit,
      baselineValue: valA,
      targetValue: valB,
      delta,
      percentChange
    };
  });

  const sameTarget = normalizedTarget(runA.targetUrl) === normalizedTarget(runB.targetUrl);

  return res.json({
    baseline: runA,
    target: runB,
    sameTarget,
    limitationNote: sameTarget
      ? null
      : "These runs target different URLs. Direct latency deltas reflect differences between distinct endpoints and test conditions.",
    comparison
  });
}

function escapeCsv(val) {
  if (val === null || val === undefined) return "";
  const str = String(val);
  // Mitigate CSV formula injection in spreadsheet tools
  const safe = /^[=+\-@]/.test(str) ? `'${str}` : str;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function exportHistory(req, res) {
  const { search, targetUrl, status, from, to, format } = req.query;
  const { items } = listDiagnoses({ search, targetUrl, status, from, to, limit: 200, offset: 0 });

  if (format === "json") {
    res.setHeader("Content-Disposition", 'attachment; filename="ned-diagnostics-export.json"');
    return res.json(items);
  }

  const headers = [
    "id",
    "checkedAt",
    "targetUrl",
    "httpStatus",
    "assessment",
    "dnsMs",
    "tcpMs",
    "tlsMs",
    "ttfbMs",
    "totalHttpMs",
    "avgRttMs",
    "packetLossPercent",
    "jitterMs",
    "cdnProvider",
    "cacheStatus",
    "anomaliesCount"
  ];

  const lines = [headers.join(",")];
  for (const item of items) {
    const m = item.intelligence?.metrics || readMetrics(item);
    lines.push([
      item.id,
      item.checkedAt,
      item.targetUrl,
      item.http?.statusCode ?? "",
      item.intelligence?.assessment ?? item.rootCauses?.[0]?.issue ?? "",
      m.dnsMs ?? "",
      m.tcpMs ?? "",
      m.tlsMs ?? "",
      m.ttfbMs ?? "",
      m.totalHttpMs ?? "",
      m.averageRttMs ?? "",
      m.packetLossPercent ?? "",
      m.jitterMs ?? "",
      item.http?.cdnCache?.cdn?.provider ?? "",
      item.http?.cdnCache?.cache?.label ?? "",
      item.intelligence?.anomalies?.length ?? 0
    ].map(escapeCsv).join(","));
  }

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", 'attachment; filename="ned-diagnostics-export.csv"');
  return res.send(lines.join("\n"));
}

function getAnomalies(req, res) {
  const { targetUrl, limit } = req.query;
  const items = listAnomalyAlerts({ targetUrl, limit });
  const notificationStatus = getNotificationStatus();
  return res.json({ items, notificationStatus });
}

function getInvestigationReport(req, res) {
  const item = getDiagnosisById(req.params.id);
  if (!item) {
    return res.status(404).json({ error: "Diagnosis record not found." });
  }

  const format = String(req.query.format || "json").toLowerCase();
  const safeId = String(item.id || req.params.id).replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40) || "report";

  if (format === "pdf") {
    const buffer = buildPdfReportBuffer(item);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="ned-report-${safeId}.pdf"`);
    return res.send(buffer);
  }

  res.setHeader("Content-Disposition", `attachment; filename="ned-report-${safeId}.json"`);
  return res.json(buildJsonReport(item));
}

module.exports = {
  compareRuns,
  exportHistory,
  getAnomalies,
  getDashboard,
  getHistory,
  getHistoryItem,
  getInvestigationReport,
  removeHistoryItem
};
