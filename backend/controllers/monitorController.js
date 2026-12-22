const { validateTargetUrl } = require("../services/ipSafety");
const {
  deleteMonitor,
  listMonitors,
  setMonitorEnabled,
  upsertMonitor
} = require("../services/dbService");
const { getNotificationStatus, runMonitorOnce } = require("../services/monitorService");

function getMonitors(_req, res) {
  return res.json({
    items: listMonitors(),
    notificationStatus: getNotificationStatus()
  });
}

function createMonitor(req, res) {
  const { url, intervalMinutes } = req.body || {};
  if (typeof url !== "string" || !url.trim()) {
    return res.status(400).json({ error: "A valid URL is required." });
  }

  try {
    const validated = validateTargetUrl(url.trim());
    const created = upsertMonitor(validated.url.href, intervalMinutes);
    return res.status(201).json(created);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
}

function toggleMonitor(req, res) {
  const { id } = req.params;
  const enabled = Boolean(req.body?.enabled);
  const updated = setMonitorEnabled(id, enabled);
  if (!updated) {
    return res.status(404).json({ error: "Monitored target not found." });
  }
  return res.json(updated);
}

async function triggerMonitorNow(req, res) {
  const { id } = req.params;
  const monitor = listMonitors().find((m) => m.id === id);
  if (!monitor) {
    return res.status(404).json({ error: "Monitored target not found." });
  }

  try {
    const diagnosis = await runMonitorOnce(monitor);
    return res.json({ monitorId: id, diagnosis });
  } catch (error) {
    return res.status(500).json({ error: error.message || "Monitor run failed." });
  }
}

function removeMonitor(req, res) {
  const deleted = deleteMonitor(req.params.id);
  if (!deleted) {
    return res.status(404).json({ error: "Monitored target not found." });
  }
  return res.json({ deleted: true });
}

module.exports = {
  createMonitor,
  getMonitors,
  removeMonitor,
  toggleMonitor,
  triggerMonitorNow
};
