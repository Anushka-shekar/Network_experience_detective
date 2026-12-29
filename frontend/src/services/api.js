import axios from "axios";

const BASE_URL = import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api";

const api = axios.create({
  baseURL: BASE_URL,
  timeout: 90000,
  headers: { "Content-Type": "application/json" }
});

export async function checkHealth() {
  const response = await api.get("/health");
  return response.data;
}

export async function getNetworkHealth() {
  const response = await api.get("/network-health");
  return response.data;
}

function compactHistoryRecord(record) {
  return {
    id: record.id,
    targetUrl: record.targetUrl,
    checkedAt: record.checkedAt || record.timestamp || null,
    dns: { durationMs: record.dns?.durationMs ?? null },
    tcp: { durationMs: record.tcp?.durationMs ?? null },
    tls: {
      applicable: record.tls?.applicable,
      durationMs: record.tls?.durationMs ?? null
    },
    http: {
      statusCode: record.http?.statusCode ?? null,
      dnsDurationMs: record.http?.dnsDurationMs ?? null,
      tcpConnectionMs: record.http?.tcpConnectionMs ?? null,
      tlsHandshakeMs: record.http?.tlsHandshakeMs ?? null,
      ttfbMs: record.http?.ttfbMs ?? null,
      totalDurationMs: record.http?.totalDurationMs ?? null
    },
    ping: {
      rttsMs: Array.isArray(record.ping?.rttsMs) ? record.ping.rttsMs : [],
      averageRttMs: record.ping?.averageRttMs ?? null,
      packetLossPercent: record.ping?.packetLossPercent ?? null
    },
    traceroute: {
      targetIp: record.traceroute?.targetIp ?? null,
      hops: Array.isArray(record.traceroute?.hops)
        ? record.traceroute.hops.slice(0, 30).map((hop) => ({
            hop: hop.hop,
            ipAddress: hop.ipAddress ?? null,
            timeout: hop.timeout === true,
            responseTimeMs: hop.responseTimeMs ?? null
          }))
        : []
    }
  };
}

export async function diagnoseUrl(url, options = {}, previousDiagnoses = []) {
  try {
    const history = Array.isArray(previousDiagnoses)
      ? previousDiagnoses.slice(0, 50).map(compactHistoryRecord)
      : [];

    const response = await api.post("/diagnose", {
      url,
      pingCount: options.pingCount ?? 4,
      maxHops: options.maxHops ?? 12,
      browserMetrics: options.browserMetrics || null,
      includeRemote: Boolean(options.includeRemote),
      previousDiagnoses: history
    });

    return response.data;
  } catch (error) {
    if (error.response?.data) return error.response.data;

    throw new Error(
      error.code === "ECONNABORTED"
        ? "The diagnosis service request timed out."
        : error.message || "Could not connect to the diagnosis service."
    );
  }
}

async function consumeSseResponse(response, { onJob, onProgress, onResult, onJobError }, tracker) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const chunks = buffer.split(/\r?\n\r?\n/);
    buffer = chunks.pop() || "";

    for (const chunk of chunks) {
      const lines = chunk.split(/\r?\n/);
      let eventType = "message";
      const dataLines = [];

      for (const line of lines) {
        if (!line || line.startsWith(":")) continue;
        if (line.startsWith("event:")) eventType = line.slice(6).trim();
        else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
      }

      if (!dataLines.length) continue;
      const dataStr = dataLines.join("\n");
      try {
        const parsed = JSON.parse(dataStr);
        if (eventType === "job") {
          tracker.jobId = parsed.jobId;
          onJob?.(parsed);
        } else if (eventType === "progress") {
          if (typeof parsed.seq === "number" && parsed.seq <= tracker.lastSeq) continue;
          if (typeof parsed.seq === "number") tracker.lastSeq = parsed.seq;
          onProgress?.(parsed);
        } else if (eventType === "result") {
          tracker.result = parsed;
          onResult?.(parsed);
        } else if (eventType === "job_error") {
          tracker.jobError = parsed;
          onJobError?.(parsed);
        }
      } catch {
        // Ignore malformed SSE fragment
      }
    }
  }
}

export async function getInvestigationJob(jobId) {
  const response = await api.get(`/diagnose/jobs/${encodeURIComponent(jobId)}`);
  return response.data;
}

export async function cancelInvestigationJob(jobId) {
  const response = await api.post(`/diagnose/jobs/${encodeURIComponent(jobId)}/cancel`);
  return response.data;
}

export async function resumeInvestigationJob({ jobId, signal, onJob, onProgress }) {
  const tracker = { jobId, lastSeq: 0, result: null, jobError: null };

  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (signal?.aborted) throw new DOMException("Aborted", "AbortError");

    try {
      const res = await fetch(
        `${BASE_URL}/diagnose/jobs/${encodeURIComponent(jobId)}/stream?afterSeq=${tracker.lastSeq}`,
        { method: "GET", signal }
      );
      if (res.status === 404) {
        return { expired: true };
      }
      if (!res.ok || !res.body) {
        throw new Error(`Stream reconnect failed with HTTP ${res.status}`);
      }
      await consumeSseResponse(res, { onJob, onProgress }, tracker);
      if (tracker.result) return { result: tracker.result };
      if (tracker.jobError) return { jobError: tracker.jobError };
    } catch (err) {
      if (err?.name === "AbortError") throw err;
    }

    // Check snapshot fallback before retrying SSE
    try {
      const snap = await getInvestigationJob(jobId);
      onJob?.(snap);
      if (snap.status !== "RUNNING") {
        if (snap.result) return { result: snap.result };
        return { jobError: snap };
      }
    } catch (snapErr) {
      if (snapErr?.response?.status === 404) return { expired: true };
    }

    await new Promise((r) => setTimeout(r, 800));
  }

  throw new Error("Lost connection to active investigation stream.");
}

export async function diagnoseUrlStream(
  url,
  options = {},
  previousDiagnoses = [],
  onProgress = () => {},
  extras = {}
) {
  const history = Array.isArray(previousDiagnoses)
    ? previousDiagnoses.slice(0, 50).map(compactHistoryRecord)
    : [];

  const tracker = { jobId: null, lastSeq: 0, result: null, jobError: null };
  const signal = extras.signal;
  const onJob = extras.onJob;

  try {
    const response = await fetch(`${BASE_URL}/diagnose/stream`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        url,
        pingCount: options.pingCount ?? 4,
        maxHops: options.maxHops ?? 12,
        browserMetrics: options.browserMetrics || null,
        includeRemote: Boolean(options.includeRemote),
        previousDiagnoses: history
      })
    });

    if (!response.ok || !response.body) {
      const errBody = await response.json().catch(() => null);
      if (errBody?.error) {
        throw new Error(errBody.error);
      }
      throw new Error(`Diagnosis stream failed with status ${response.status}.`);
    }

    await consumeSseResponse(response, { onJob, onProgress }, tracker);

    if (tracker.result) return tracker.result;
    if (tracker.jobError) {
      throw new Error(tracker.jobError.error || "Investigation did not complete.");
    }
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    // If stream dropped after receiving jobId, reconnect to the SAME job instead of starting a duplicate
    if (tracker.jobId) {
      const resumed = await resumeInvestigationJob({
        jobId: tracker.jobId,
        signal,
        onJob,
        onProgress
      });
      if (resumed.result) return resumed.result;
      if (resumed.jobError) {
        throw new Error(resumed.jobError.error || "Investigation did not complete.");
      }
    }
    throw err;
  }

  throw new Error("Diagnosis stream ended without a result.");
}

export async function getDashboardStats(filters = {}) {
  const response = await api.get("/dashboard/stats", { params: filters });
  return response.data;
}

export async function getHistory(filters = {}) {
  const response = await api.get("/history", { params: filters });
  return response.data;
}

export async function getHistoryItem(id) {
  const response = await api.get(`/history/${encodeURIComponent(id)}`);
  return response.data;
}

export async function deleteHistoryItem(id) {
  const response = await api.delete(`/history/${encodeURIComponent(id)}`);
  return response.data;
}

export async function compareRuns(idA, idB) {
  const response = await api.get("/history/compare", { params: { idA, idB } });
  return response.data;
}

export function getExportUrl(filters = {}, format = "csv") {
  const params = new URLSearchParams();
  Object.entries({ ...filters, format }).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "" && v !== "all") {
      params.set(k, String(v));
    }
  });
  return `${BASE_URL}/history/export?${params.toString()}`;
}

export function getInvestigationReportUrl(id, format = "pdf") {
  return `${BASE_URL}/history/${encodeURIComponent(id)}/report?format=${encodeURIComponent(format)}`;
}

export async function getAnomalies(filters = {}) {
  const response = await api.get("/anomalies", { params: filters });
  return response.data;
}

export async function getMonitors() {
  const response = await api.get("/monitors");
  return response.data;
}

export async function createMonitor(url, intervalMinutes = 15) {
  const response = await api.post("/monitors", { url, intervalMinutes });
  return response.data;
}

export async function toggleMonitor(id, enabled) {
  const response = await api.patch(`/monitors/${encodeURIComponent(id)}`, { enabled });
  return response.data;
}

export async function runMonitorNow(id) {
  const response = await api.post(`/monitors/${encodeURIComponent(id)}/run`);
  return response.data;
}

export async function deleteMonitor(id) {
  const response = await api.delete(`/monitors/${encodeURIComponent(id)}`);
  return response.data;
}

export async function getAiStatus() {
  const response = await api.get("/ai/status");
  return response.data;
}

export async function explainDiagnosisApi(diagnosis) {
  const response = await api.post("/ai/explain", { diagnosis });
  return response.data;
}

export async function investigateDiagnosisApi(diagnosis) {
  const response = await api.post("/ai/investigate", { diagnosis });
  return response.data;
}

export async function askAiAssistant(question, diagnosis, mode = "simple") {
  const response = await api.post("/ai/chat", {
    question,
    diagnosis,
    diagnosisId: diagnosis?.id,
    mode
  });
  return response.data;
}

export async function getAiChatHistory(diagnosisId) {
  const response = await api.get(`/ai/chat/${encodeURIComponent(diagnosisId)}`);
  return response.data;
}

export async function listAiSessions() {
  const response = await api.get("/ai/sessions");
  return response.data;
}

export async function createAiSession(payload = {}) {
  const response = await api.post("/ai/sessions", payload);
  return response.data;
}

export async function getAiSessionMessages(sessionId) {
  const response = await api.get(`/ai/sessions/${encodeURIComponent(sessionId)}/messages`);
  return response.data;
}

export async function clearAiSessionMessages(sessionId) {
  const response = await api.delete(`/ai/sessions/${encodeURIComponent(sessionId)}/messages`);
  return response.data;
}

export async function deleteAiSession(sessionId) {
  const response = await api.delete(`/ai/sessions/${encodeURIComponent(sessionId)}`);
  return response.data;
}

export async function askAiAssistantSession({
  question,
  sessionId = null,
  diagnosis = null,
  diagnosisId = null,
  mode = "beginner",
  allowFallback = true
}) {
  const response = await api.post("/ai/chat", {
    question,
    sessionId,
    diagnosis,
    diagnosisId,
    mode,
    allowFallback
  });
  return response.data;
}
