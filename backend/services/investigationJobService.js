const crypto = require("node:crypto");
const { performance } = require("node:perf_hooks");
const { runDiagnosis } = require("./diagnosisService");
const { analyzeDiagnosis } = require("./intelligenceService");
const { maxHistoryRecords } = require("./intelligenceConfig");
const { explainDiagnosis } = require("./aiService");
const { getSameTargetHistory, saveDiagnosis } = require("./dbService");
const { dispatchWebhookAlerts } = require("./monitorService");

const JOB_TTL_MS = 30 * 60 * 1000;
const INVESTIGATION_CEILING_MS = Number(process.env.NED_INVESTIGATION_TIMEOUT_MS) || 45_000;

const jobs = new Map();

const pruner = setInterval(() => {
  const cutoff = Date.now() - JOB_TTL_MS;
  for (const [id, job] of jobs.entries()) {
    if (job.status !== "RUNNING" && job.createdAtMs < cutoff) {
      jobs.delete(id);
    }
  }
}, 60_000);
pruner.unref();

const WORKFLOW_NODE_KEYS = [
  "network_health",
  "validation",
  "dns",
  "network_diagnostics",
  "protocol_diagnostics",
  "analysis"
];

const SUBCHECK_KEYS = ["tcp", "tls", "http", "ping", "traceroute", "http2", "http3"];

function createInitialNodes() {
  const nodes = {};
  for (const key of [...WORKFLOW_NODE_KEYS, ...SUBCHECK_KEYS]) {
    nodes[key] = {
      status: "PENDING",
      detail: "Waiting",
      startedAt: null,
      completedAt: null,
      durationMs: null,
      error: null
    };
  }
  return nodes;
}

function mergeSameTargetHistory(targetUrl, clientHistory) {
  const dbHistory = getSameTargetHistory(targetUrl, null, maxHistoryRecords);
  const supplied = Array.isArray(clientHistory)
    ? clientHistory.slice(0, maxHistoryRecords)
    : [];

  const seen = new Set();
  const merged = [];

  for (const item of [...dbHistory, ...supplied]) {
    if (!item || typeof item !== "object") continue;
    const key = item.id || `${item.targetUrl || ""}:${item.checkedAt || item.timestamp || ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
    if (merged.length >= maxHistoryRecords) break;
  }

  return merged;
}

function computeSummaryCounts(nodes) {
  const counts = {
    success: 0,
    warning: 0,
    failed: 0,
    skipped: 0,
    pending: 0,
    running: 0
  };

  for (const key of WORKFLOW_NODE_KEYS) {
    const st = String(nodes[key]?.status || "PENDING").toLowerCase();
    if (counts[st] !== undefined) counts[st] += 1;
  }

  const subCounts = {
    success: 0,
    warning: 0,
    failed: 0,
    skipped: 0
  };
  for (const key of SUBCHECK_KEYS) {
    const st = String(nodes[key]?.status || "PENDING").toLowerCase();
    if (subCounts[st] !== undefined) subCounts[st] += 1;
  }

  return {
    nodes: counts,
    checks: subCounts,
    hasWarningsOnly: (counts.failed + subCounts.failed) === 0 && (counts.warning + subCounts.warning) > 0
  };
}

function computeOverallJobStatus(nodes, diagnosis) {
  if (nodes.validation?.status === "FAILED" || nodes.dns?.status === "FAILED") {
    return "FAILED";
  }
  if (nodes.network_health?.status === "FAILED" && diagnosis?.skipped) {
    return "FAILED";
  }

  const statuses = WORKFLOW_NODE_KEYS.map((k) => nodes[k]?.status);
  const checkStatuses = SUBCHECK_KEYS.map((k) => nodes[k]?.status);
  const allStatuses = [...statuses, ...checkStatuses];

  const hasSuccess = allStatuses.includes("SUCCESS");
  const hasFailOrWarn = allStatuses.includes("FAILED") || allStatuses.includes("WARNING");

  if (!hasSuccess && allStatuses.includes("FAILED")) return "FAILED";
  if (hasFailOrWarn) return "PARTIAL_SUCCESS";
  return "COMPLETED";
}

function recordNodeEvent(job, stage, status, detail, extra = {}) {
  const nowIso = new Date().toISOString();
  const current = job.nodes[stage] || {
    status: "PENDING",
    detail: "Waiting",
    startedAt: null,
    completedAt: null,
    durationMs: null,
    error: null
  };

  const normalizedStatus = String(status || "PENDING").toUpperCase();
  const isTerminal = ["SUCCESS", "WARNING", "FAILED", "SKIPPED"].includes(normalizedStatus);

  job.nodes[stage] = {
    ...current,
    status: normalizedStatus,
    detail: detail ?? current.detail,
    startedAt: normalizedStatus === "RUNNING" ? (current.startedAt || nowIso) : current.startedAt,
    completedAt: isTerminal ? nowIso : current.completedAt,
    durationMs: extra.durationMs ?? current.durationMs,
    error: extra.error !== undefined ? extra.error : (normalizedStatus === "FAILED" ? detail : current.error)
  };

  const evt = {
    seq: ++job.seq,
    jobId: job.id,
    stage,
    parent: extra.parent || null,
    status: normalizedStatus,
    detail: detail || "",
    durationMs: extra.durationMs ?? null,
    error: extra.error ?? null,
    timestamp: nowIso
  };
  job.events.push(evt);
  broadcast(job, "progress", evt);
}

function broadcast(job, eventName, payload) {
  for (const listener of job.subscribers) {
    try {
      listener(eventName, payload);
    } catch {
      // Listener errors should never break job execution
    }
  }
}

function settleRemainingNodes(job, reason) {
  for (const key of [...WORKFLOW_NODE_KEYS, ...SUBCHECK_KEYS]) {
    const st = job.nodes[key]?.status;
    if (st === "PENDING" || st === "RUNNING") {
      recordNodeEvent(
        job,
        key,
        st === "RUNNING" ? "FAILED" : "SKIPPED",
        reason || "Investigation stopped before stage completed."
      );
    }
  }
}

function serializeJobSnapshot(job) {
  return {
    jobId: job.id,
    targetUrl: job.targetUrl,
    status: job.status,
    startedAt: job.startedAt,
    completedAt: job.completedAt,
    durationMs: job.durationMs,
    nodes: job.nodes,
    summary: job.summary,
    error: job.error,
    result: job.result
  };
}

function startInvestigationJob(body) {
  const { url, pingCount, maxHops, previousDiagnoses, browserMetrics, includeRemote } = body || {};
  const id = crypto.randomUUID();
  const startedPerf = performance.now();
  const abortController = new AbortController();

  const job = {
    id,
    targetUrl: url.trim(),
    status: "RUNNING",
    createdAtMs: Date.now(),
    startedAt: new Date().toISOString(),
    completedAt: null,
    durationMs: null,
    nodes: createInitialNodes(),
    events: [],
    seq: 0,
    summary: null,
    error: null,
    result: null,
    subscribers: new Set(),
    abortController
  };

  jobs.set(id, job);

  const ceilingTimer = setTimeout(() => {
    if (job.status === "RUNNING") {
      job.error = `Investigation exceeded overall ${INVESTIGATION_CEILING_MS} ms ceiling timeout.`;
      abortController.abort();
    }
  }, INVESTIGATION_CEILING_MS);
  ceilingTimer.unref();

  (async () => {
    try {
      const diagnosis = await runDiagnosis(job.targetUrl, {
        pingCount: Number(pingCount),
        maxHops: Number(maxHops),
        browserMetrics: browserMetrics && typeof browserMetrics === "object" ? browserMetrics : null,
        includeRemote: Boolean(includeRemote),
        signal: abortController.signal,
        onProgress: (stage, status, detail, extra) => {
          recordNodeEvent(job, stage, status, detail, extra);
        }
      });

      if (abortController.signal.aborted && job.status === "CANCELLED") {
        settleRemainingNodes(job, "Investigation was cancelled.");
        job.completedAt = new Date().toISOString();
        job.durationMs = Number((performance.now() - startedPerf).toFixed(2));
        job.summary = computeSummaryCounts(job.nodes);
        broadcast(job, "job_error", {
          jobId: job.id,
          status: "CANCELLED",
          error: "Investigation was cancelled.",
          durationMs: job.durationMs,
          summary: job.summary
        });
        return;
      }

      // NODE 4: Intelligence & AI Diagnosis
      const analysisStarted = performance.now();
      recordNodeEvent(
        job,
        "analysis",
        "RUNNING",
        "Aggregating evidence, deterministic rules, anomalies, and AI explanation"
      );

      const history = mergeSameTargetHistory(diagnosis.targetUrl || job.targetUrl, previousDiagnoses);
      let analysisStatus = "SUCCESS";
      let analysisError = null;

      try {
        diagnosis.intelligence = analyzeDiagnosis(diagnosis, history);
      } catch (error) {
        console.error("Intelligence analysis failed:", error.message);
        analysisStatus = "WARNING";
        analysisError = "Deterministic intelligence analysis partially failed.";
        diagnosis.intelligence = {
          generatedAt: new Date().toISOString(),
          assessment: "Intelligence analysis unavailable",
          metrics: {},
          bottlenecks: [],
          anomalies: [],
          networkPath: {
            destinationIp: diagnosis?.traceroute?.targetIp || null,
            destinationResponded: false,
            respondingHopCount: 0,
            timedOutHopCount: 0,
            observations: []
          },
          rootCauses: [],
          comparison: {
            recordsCompared: 0,
            comparedWithTimestamp: null,
            metrics: []
          },
          trend: [],
          notes: [],
          error: analysisError
        };
      }

      try {
        diagnosis.aiExplanation = await explainDiagnosis(diagnosis);
      } catch (error) {
        console.error("AI explanation failed:", error.message);
        if (analysisStatus === "SUCCESS") analysisStatus = "WARNING";
      }

      const totalMs = Number((performance.now() - startedPerf).toFixed(2));
      const analysisMs = Number((performance.now() - analysisStarted).toFixed(2));

      recordNodeEvent(
        job,
        "analysis",
        analysisStatus,
        diagnosis.intelligence?.assessment || "Diagnostic report generated",
        { durationMs: analysisMs, error: analysisError }
      );

      // Guarantee every node is in a terminal state before saving
      settleRemainingNodes(job, "Stage bypassed due to upstream condition.");

      const summary = computeSummaryCounts(job.nodes);
      const finalStatus = computeOverallJobStatus(job.nodes, diagnosis);

      diagnosis.investigationMeta = {
        jobId: job.id,
        status: finalStatus,
        startedAt: job.startedAt,
        completedAt: new Date().toISOString(),
        durationMs: totalMs,
        nodes: job.nodes,
        summary
      };

      const saved = saveDiagnosis(diagnosis);

      if (saved.intelligence?.anomalies?.length) {
        dispatchWebhookAlerts(saved.id, saved.targetUrl, saved.intelligence.anomalies).catch(() => {});
      }

      job.status = finalStatus;
      job.completedAt = diagnosis.investigationMeta.completedAt;
      job.durationMs = totalMs;
      job.summary = summary;
      job.result = saved;

      broadcast(job, "result", saved);
    } catch (error) {
      console.error("Investigation job failed:", error.message);
      settleRemainingNodes(job, error.message || "Investigation encountered an error.");
      job.status = "FAILED";
      job.error = error.message || "The diagnosis could not be completed.";
      job.completedAt = new Date().toISOString();
      job.durationMs = Number((performance.now() - startedPerf).toFixed(2));
      job.summary = computeSummaryCounts(job.nodes);
      broadcast(job, "job_error", {
        jobId: job.id,
        status: "FAILED",
        error: job.error,
        durationMs: job.durationMs,
        summary: job.summary
      });
    } finally {
      clearTimeout(ceilingTimer);
    }
  })();

  return job;
}

function getJob(jobId) {
  return jobs.get(jobId) || null;
}

function cancelJob(jobId) {
  const job = jobs.get(jobId);
  if (!job) return null;
  if (job.status === "RUNNING") {
    job.status = "CANCELLED";
    job.abortController.abort();
  }
  return job;
}

function subscribeToJobStream(job, res, afterSeq = 0) {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Accel-Buffering", "no");
  res.flushHeaders?.();

  let closed = false;

  const writeSse = (eventName, data) => {
    if (closed || res.writableEnded) return;
    res.write(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  // Send initial job descriptor so client can persist jobId immediately for refresh/reconnect
  writeSse("job", {
    jobId: job.id,
    targetUrl: job.targetUrl,
    status: job.status,
    startedAt: job.startedAt,
    nodes: job.nodes
  });

  // Replay any events after afterSeq
  for (const evt of job.events) {
    if (evt.seq > afterSeq) {
      writeSse("progress", evt);
    }
  }

  // If already finished, deliver terminal event and end stream cleanly
  if (job.status !== "RUNNING") {
    if (job.result) {
      writeSse("result", job.result);
    } else {
      writeSse("job_error", {
        jobId: job.id,
        status: job.status,
        error: job.error || "Investigation did not complete.",
        durationMs: job.durationMs,
        summary: job.summary
      });
    }
    res.end();
    return;
  }

  const heartbeat = setInterval(() => {
    if (!closed && !res.writableEnded) {
      res.write(`: heartbeat ${Date.now()}\n\n`);
    }
  }, 5000);
  heartbeat.unref();

  const onEvent = (eventName, payload) => {
    writeSse(eventName, payload);
    if (eventName === "result" || eventName === "job_error") {
      cleanup();
      if (!res.writableEnded) res.end();
    }
  };

  const cleanup = () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    job.subscribers.delete(onEvent);
  };

  job.subscribers.add(onEvent);

  // IMPORTANT: Listen to `res.on("close")`, NOT `req.on("close")`, because Node 24
  // emits `req` close immediately once the POST body has been read.
  res.on("close", cleanup);
}

module.exports = {
  cancelJob,
  getJob,
  serializeJobSnapshot,
  startInvestigationJob,
  subscribeToJobStream
};
