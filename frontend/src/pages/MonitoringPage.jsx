import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BellOff,
  BellRing,
  LoaderCircle,
  Pause,
  Play,
  Plus,
  Trash2
} from "lucide-react";
import {
  createMonitor,
  deleteMonitor,
  getAnomalies,
  getMonitors,
  runMonitorNow,
  toggleMonitor
} from "../services/api";

export default function MonitoringPage({ onOpenDiagnosisById }) {
  const [monitors, setMonitors] = useState([]);
  const [anomalies, setAnomalies] = useState([]);
  const [notificationStatus, setNotificationStatus] = useState(null);
  const [url, setUrl] = useState("");
  const [intervalMinutes, setIntervalMinutes] = useState(15);
  const [error, setError] = useState("");
  const [runningId, setRunningId] = useState(null);

  const loadAll = useCallback(async () => {
    try {
      const [mData, aData] = await Promise.all([getMonitors(), getAnomalies({ limit: 40 })]);
      setMonitors(mData.items || []);
      setNotificationStatus(mData.notificationStatus || aData.notificationStatus || null);
      setAnomalies(aData.items || []);
      setError("");
    } catch (err) {
      setError(err.response?.data?.error || err.message || "Could not load monitoring data.");
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleAdd(e) {
    e.preventDefault();
    setError("");
    try {
      await createMonitor(url.trim(), Number(intervalMinutes));
      setUrl("");
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error || err.message || "Could not add monitored URL.");
    }
  }

  async function handleRunNow(id) {
    setRunningId(id);
    try {
      await runMonitorNow(id);
      await loadAll();
    } catch (err) {
      setError(err.response?.data?.error || err.message || "Monitor run failed.");
    } finally {
      setRunningId(null);
    }
  }

  return (
    <div className="space-y-5">
      <section
        className={`panel flex items-start gap-3 p-4 ${
          notificationStatus?.configured
            ? "border-emerald-400/30 bg-emerald-400/5"
            : "border-amber-400/30 bg-amber-400/5"
        }`}
      >
        {notificationStatus?.configured ? (
          <BellRing size={18} className="mt-0.5 shrink-0 text-emerald-400" />
        ) : (
          <BellOff size={18} className="mt-0.5 shrink-0 text-amber-400" />
        )}
        <div className="text-xs">
          <p className="font-semibold text-ink">
            {notificationStatus?.configured
              ? `External Alert Channel Active (${notificationStatus.channel})`
              : "Alert Notification Channel Not Configured"}
          </p>
          <p className="mt-0.5 text-muted">
            {notificationStatus?.note ||
              "Anomalies are recorded in the SQLite log below. Configure NED_ALERT_WEBHOOK_URL to dispatch external alerts."}
          </p>
        </div>
      </section>

      <section className="panel p-5">
        <h2 className="text-sm font-semibold text-ink">Periodic Target Monitoring</h2>
        <p className="mt-1 text-xs text-muted">
          Schedule recurring diagnostic runs for saved URLs to build baselines and detect latency or failure anomalies.
        </p>

        <form onSubmit={handleAdd} className="mt-4 flex flex-col gap-2.5 sm:flex-row">
          <input
            type="url"
            required
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://example.com"
            className="h-10 flex-1 rounded-lg border border-line bg-elevated px-3 text-xs text-ink placeholder:text-muted"
          />
          <select
            aria-label="Interval"
            value={intervalMinutes}
            onChange={(e) => setIntervalMinutes(e.target.value)}
            className="h-10 rounded-lg border border-line bg-elevated px-3 text-xs text-ink"
          >
            <option value={5}>Every 5 min</option>
            <option value={15}>Every 15 min</option>
            <option value={30}>Every 30 min</option>
            <option value={60}>Every 60 min</option>
          </select>
          <button
            type="submit"
            style={{ color: "var(--accent-fg)", backgroundColor: "var(--accent)" }}
            className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg px-4 text-xs font-semibold hover:opacity-90"
          >
            <Plus size={14} />
            Add Target
          </button>
        </form>
        {error && <p className="mt-2 text-xs text-rose-400">{error}</p>}

        <div className="mt-4 space-y-2">
          {monitors.length === 0 ? (
            <p className="py-6 text-center text-xs text-muted">
              No periodic targets saved yet.
            </p>
          ) : (
            monitors.map((m) => (
              <div
                key={m.id}
                className="panel-inset flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate font-mono-ui text-xs text-ink">{m.targetUrl}</p>
                  <p className="mt-0.5 text-[11px] text-muted">
                    Every {m.intervalMinutes}m · {m.enabled ? "Active" : "Paused"} · Last:{" "}
                    {m.lastCheckedAt ? new Date(m.lastCheckedAt).toLocaleString() : "Never"}
                    {m.lastStatus ? ` (${m.lastStatus})` : ""}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={runningId === m.id}
                    onClick={() => handleRunNow(m.id)}
                    className="inline-flex items-center gap-1 rounded-md border border-line bg-panel px-2.5 py-1 text-[11px] text-ink hover:border-accent/40"
                  >
                    {runningId === m.id ? <LoaderCircle size={12} className="animate-spin" /> : <Play size={12} />}
                    Run now
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleMonitor(m.id, !m.enabled).then(loadAll)}
                    className="inline-flex items-center gap-1 rounded-md border border-line bg-panel px-2.5 py-1 text-[11px] text-subtle hover:text-ink"
                  >
                    {m.enabled ? <Pause size={12} /> : <Play size={12} />}
                    {m.enabled ? "Pause" : "Resume"}
                  </button>
                  <button
                    type="button"
                    aria-label="Delete monitor"
                    onClick={() => deleteMonitor(m.id).then(loadAll)}
                    className="rounded-md border border-line p-1.5 text-muted hover:text-rose-400"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      <section className="panel overflow-hidden p-5">
        <div className="mb-3 flex items-center gap-2">
          <AlertTriangle size={16} className="text-rose-400" />
          <h3 className="text-sm font-semibold text-ink">Statistical Anomaly Log</h3>
        </div>

        {anomalies.length === 0 ? (
          <p className="py-8 text-center text-xs text-muted">
            No anomalies detected yet. Anomalies trigger automatically when a metric deviates significantly from its same-target baseline.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-xs">
              <thead className="border-b border-line text-[10px] uppercase text-muted">
                <tr>
                  <th className="px-3 py-2.5">Detected at</th>
                  <th className="px-3 py-2.5">Target</th>
                  <th className="px-3 py-2.5">Metric</th>
                  <th className="px-3 py-2.5">Baseline → Current</th>
                  <th className="px-3 py-2.5">Deviation</th>
                  <th className="px-3 py-2.5">Severity</th>
                  <th className="px-3 py-2.5">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {anomalies.map((a) => (
                  <tr key={a.id} className="hover:bg-elevated/60">
                    <td className="px-3 py-2.5 text-[11px] text-muted">
                      {new Date(a.detectedAt).toLocaleString()}
                    </td>
                    <td className="max-w-[180px] truncate px-3 py-2.5 font-mono-ui text-ink">
                      {a.diagnosisId ? (
                        <button
                          type="button"
                          onClick={() => onOpenDiagnosisById(a.diagnosisId)}
                          className="text-accent hover:underline"
                        >
                          {a.targetUrl}
                        </button>
                      ) : (
                        a.targetUrl
                      )}
                    </td>
                    <td className="px-3 py-2.5 font-mono-ui text-subtle">{a.metric}</td>
                    <td className="px-3 py-2.5 font-mono-ui text-ink">
                      {a.baselineValue ?? "—"} → {a.currentValue ?? "—"}
                    </td>
                    <td className="px-3 py-2.5 font-mono-ui text-rose-400">
                      {a.percentDeviation == null ? "—" : `+${a.percentDeviation}%`}
                    </td>
                    <td className="px-3 py-2.5">
                      <span className="rounded border border-rose-400/30 bg-rose-400/10 px-2 py-0.5 text-[10px] text-rose-400">
                        {a.severity}
                      </span>
                    </td>
                    <td className="max-w-[240px] px-3 py-2.5 text-[11px] text-muted">
                      {a.explanation}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
