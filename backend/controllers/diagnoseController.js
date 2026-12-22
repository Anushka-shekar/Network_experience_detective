const {
  cancelJob,
  getJob,
  serializeJobSnapshot,
  startInvestigationJob,
  subscribeToJobStream
} = require("../services/investigationJobService");

function getHealth(_req, res) {
  res.json({
    status: "ok",
    service: "Network Experience Detective API",
    timestamp: new Date().toISOString()
  });
}

async function getNetworkHealth(_req, res) {
  try {
    const { runNetworkHealthCheck } = require("../services/networkHealthService");
    return res.json(await runNetworkHealthCheck());
  } catch (error) {
    console.error("Network health check failed:", error.message);
    return res.status(200).json({
      status: "Inconclusive",
      hasActiveInterface: false,
      interfaces: [],
      defaultGateway: { address: null, error: "Gateway information unavailable." },
      gatewayCheck: { checked: false, reachable: null, error: "Gateway check unavailable." },
      dnsConnectivity: {
        ok: false,
        addresses: [],
        durationMs: null,
        errorCode: "HEALTH_CHECK_FAILED",
        error: "DNS health check unavailable."
      },
      internetConnectivity: {
        available: false,
        successfulChecks: 0,
        totalChecks: 0,
        checks: []
      },
      remoteDiagnosisReliable: false,
      note: "Network health could not be determined."
    });
  }
}

function waitForJobCompletion(job) {
  return new Promise((resolve, reject) => {
    if (job.status !== "RUNNING") {
      if (job.result) return resolve(job.result);
      return reject(new Error(job.error || "Diagnosis failed."));
    }

    const listener = (eventName, payload) => {
      if (eventName === "result") {
        job.subscribers.delete(listener);
        resolve(payload);
      } else if (eventName === "job_error") {
        job.subscribers.delete(listener);
        reject(new Error(payload.error || "Diagnosis failed."));
      }
    };
    job.subscribers.add(listener);
  });
}

async function postDiagnosis(req, res) {
  const { url } = req.body || {};

  if (typeof url !== "string" || !url.trim()) {
    return res.status(400).json({ error: "Provide a URL as a non-empty string." });
  }

  try {
    const job = startInvestigationJob(req.body);
    const saved = await waitForJobCompletion(job);
    return res.json(saved);
  } catch (error) {
    console.error("Diagnosis orchestration failed:", error.message);
    return res.status(500).json({
      error: "The diagnosis could not be completed. Check the backend logs."
    });
  }
}

function postDiagnosisStream(req, res) {
  const { url } = req.body || {};

  if (typeof url !== "string" || !url.trim()) {
    return res.status(400).json({ error: "Provide a URL as a non-empty string." });
  }

  const job = startInvestigationJob(req.body);
  subscribeToJobStream(job, res, 0);
}

function postStartJob(req, res) {
  const { url } = req.body || {};
  if (typeof url !== "string" || !url.trim()) {
    return res.status(400).json({ error: "Provide a URL as a non-empty string." });
  }
  const job = startInvestigationJob(req.body);
  return res.status(202).json(serializeJobSnapshot(job));
}

function getJobStatus(req, res) {
  const job = getJob(req.params.jobId);
  if (!job) {
    return res.status(404).json({ error: "Investigation job not found or expired." });
  }
  return res.json(serializeJobSnapshot(job));
}

function getJobStream(req, res) {
  const job = getJob(req.params.jobId);
  if (!job) {
    return res.status(404).json({ error: "Investigation job not found or expired." });
  }
  const afterSeq = Number(req.query.afterSeq) || 0;
  subscribeToJobStream(job, res, afterSeq);
}

function postCancelJob(req, res) {
  const job = cancelJob(req.params.jobId);
  if (!job) {
    return res.status(404).json({ error: "Investigation job not found." });
  }
  return res.json({ jobId: job.id, status: job.status });
}

module.exports = {
  getHealth,
  getJobStatus,
  getJobStream,
  getNetworkHealth,
  postCancelJob,
  postDiagnosis,
  postDiagnosisStream,
  postStartJob
};
