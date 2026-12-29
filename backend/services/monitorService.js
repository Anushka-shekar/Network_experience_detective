const axios = require("axios");
const { runDiagnosis } = require("./diagnosisService");
const { analyzeDiagnosis } = require("./intelligenceService");
const {
  getDueMonitors,
  getSameTargetHistory,
  listAnomalyAlerts,
  markAlertNotified,
  saveDiagnosis,
  updateMonitorRun
} = require("./dbService");
const { resolvePublicTarget, validateTargetUrl } = require("./ipSafety");

let schedulerTimer = null;
let runningCycle = false;

function getNotificationStatus() {
  const webhookUrl = process.env.NED_ALERT_WEBHOOK_URL?.trim() || null;
  if (!webhookUrl) {
    return {
      configured: false,
      channel: null,
      note: "No notification channel is configured. Set NED_ALERT_WEBHOOK_URL in backend/.env to enable real webhook alerts."
    };
  }
  try {
    validateTargetUrl(webhookUrl);
    return {
      configured: true,
      channel: "webhook",
      note: "Webhook notification channel is configured for High/Medium anomalies."
    };
  } catch (err) {
    return {
      configured: false,
      channel: null,
      note: `Configured NED_ALERT_WEBHOOK_URL is invalid (${err.message}). Notifications remain inactive.`
    };
  }
}

async function dispatchWebhookAlerts(diagnosisId, targetUrl, anomalies) {
  const status = getNotificationStatus();
  if (!status.configured || !anomalies.length) return;

  const webhookUrl = process.env.NED_ALERT_WEBHOOK_URL.trim();
  const alerts = listAnomalyAlerts({ targetUrl, limit: anomalies.length });

  try {
    const validated = validateTargetUrl(webhookUrl);
    await resolvePublicTarget(validated.hostname);
    await axios.post(
      validated.url.href,
      {
        event: "ned.anomaly_detected",
        diagnosisId,
        targetUrl,
        detectedAt: new Date().toISOString(),
        anomalies
      },
      { timeout: 5000, maxRedirects: 0 }
    );
    for (const a of alerts.filter((x) => x.diagnosisId === diagnosisId)) {
      markAlertNotified(a.id, "webhook");
    }
  } catch (error) {
    console.error("Anomaly webhook dispatch failed:", error.message);
  }
}

async function runMonitorOnce(monitor) {
  const history = getSameTargetHistory(monitor.target_url || monitor.targetUrl, null, 50);
  const url = monitor.target_url || monitor.targetUrl;
  const interval = monitor.interval_minutes || monitor.intervalMinutes || 15;

  const diagnosis = await runDiagnosis(url, { pingCount: 4, maxHops: 10 });
  diagnosis.intelligence = analyzeDiagnosis(diagnosis, history);
  const saved = saveDiagnosis(diagnosis);

  const statusText = diagnosis.http?.statusCode
    ? `HTTP ${diagnosis.http.statusCode} · ${diagnosis.intelligence?.assessment || "OK"}`
    : diagnosis.intelligence?.assessment || "Failed";

  updateMonitorRun(monitor.id, statusText, saved.id, interval);

  if (diagnosis.intelligence?.anomalies?.length) {
    await dispatchWebhookAlerts(saved.id, url, diagnosis.intelligence.anomalies);
  }

  return saved;
}

async function processDueMonitors() {
  if (runningCycle) return;
  runningCycle = true;
  try {
    const due = getDueMonitors();
    for (const monitor of due) {
      try {
        await runMonitorOnce(monitor);
      } catch (err) {
        console.error(`Scheduled monitor run failed for ${monitor.target_url}:`, err.message);
      }
    }
  } finally {
    runningCycle = false;
  }
}

function startMonitorScheduler() {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(processDueMonitors, 60_000);
  schedulerTimer.unref();
}

function stopMonitorScheduler() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}

module.exports = {
  dispatchWebhookAlerts,
  getNotificationStatus,
  processDueMonitors,
  runMonitorOnce,
  startMonitorScheduler,
  stopMonitorScheduler
};
