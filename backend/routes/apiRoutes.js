const express = require("express");
const {
  getHealth,
  getJobStatus,
  getJobStream,
  getNetworkHealth,
  postCancelJob,
  postDiagnosis,
  postDiagnosisStream,
  postStartJob
} = require("../controllers/diagnoseController");
const {
  compareRuns,
  exportHistory,
  getAnomalies,
  getDashboard,
  getHistory,
  getHistoryItem,
  getInvestigationReport,
  removeHistoryItem
} = require("../controllers/historyController");
const {
  createMonitor,
  getMonitors,
  removeMonitor,
  toggleMonitor,
  triggerMonitorNow
} = require("../controllers/monitorController");
const { createRateLimiter } = require("../services/securityMiddleware");
const aiRoutes = require("./aiRoutes");

const router = express.Router();

const windowMs = Number(process.env.NED_RATE_LIMIT_WINDOW_MS) || 60_000;
const diagnoseLimiter = createRateLimiter({
  windowMs,
  max: Number(process.env.NED_RATE_LIMIT_MAX_DIAGNOSE) || 25,
  name: "diagnose"
});
const apiLimiter = createRateLimiter({
  windowMs,
  max: Number(process.env.NED_RATE_LIMIT_MAX_API) || 120,
  name: "api"
});

router.get("/health", getHealth);
router.get("/network-health", apiLimiter, getNetworkHealth);
router.post("/diagnose", diagnoseLimiter, postDiagnosis);
router.post("/diagnose/stream", diagnoseLimiter, postDiagnosisStream);

router.post("/diagnose/jobs", diagnoseLimiter, postStartJob);
router.get("/diagnose/jobs/:jobId", apiLimiter, getJobStatus);
router.get("/diagnose/jobs/:jobId/stream", apiLimiter, getJobStream);
router.post("/diagnose/jobs/:jobId/cancel", apiLimiter, postCancelJob);

router.get("/dashboard/stats", apiLimiter, getDashboard);
router.get("/history", apiLimiter, getHistory);
router.get("/history/compare", apiLimiter, compareRuns);
router.get("/history/export", apiLimiter, exportHistory);
router.get("/history/:id", apiLimiter, getHistoryItem);
router.get("/history/:id/report", apiLimiter, getInvestigationReport);
router.delete("/history/:id", apiLimiter, removeHistoryItem);
router.get("/anomalies", apiLimiter, getAnomalies);

router.get("/monitors", apiLimiter, getMonitors);
router.post("/monitors", apiLimiter, createMonitor);
router.patch("/monitors/:id", apiLimiter, toggleMonitor);
router.post("/monitors/:id/run", diagnoseLimiter, triggerMonitorNow);
router.delete("/monitors/:id", apiLimiter, removeMonitor);

router.use("/ai", aiRoutes);

module.exports = router;
