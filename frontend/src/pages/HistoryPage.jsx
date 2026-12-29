import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  Download,
  ExternalLink,
  FileJson,
  Printer,
  Search,
  Trash2
} from "lucide-react";
import {
  compareRuns,
  deleteHistoryItem,
  getExportUrl,
  getHistory,
  getInvestigationReportUrl
} from "../services/api";

export default function HistoryPage({ onOpenDiagnosis, refreshToken }) {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const [selectedIds, setSelectedIds] = useState([]);
  const [comparison, setComparison] = useState(null);
  const [compareError, setCompareError] = useState("");
  const [loadError, setLoadError] = useState("");

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getHistory({
        search: search || undefined,
        status: status !== "all" ? status : undefined,
        from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
        to: to ? new Date(`${to}T23:59:59`).toISOString() : undefined,
        limit: 100
      });
      setItems(data.items || []);
      setTotal(data.total || 0);
      setLoadError("");
    } catch (err) {
      setItems([]);
      setLoadError(err.response?.data?.error || err.message || "Could not load investigation history.");
    } finally {
      setLoading(false);
    }
  }, [search, status, from, to]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory, refreshToken]);

  function toggleSelect(id) {
    setCompareError("");
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 2) return [prev[1], id];
      return [...prev, id];
    });
  }

  async function handleCompare() {
    if (selectedIds.length !== 2) return;
    setCompareError("");
    try {
      const res = await compareRuns(selectedIds[0], selectedIds[1]);
      setComparison(res);
    } catch (err) {
      setCompareError(err.message || "Comparison failed.");
    }
  }

  async function handleDelete(id) {
    try {
      setLoadError("");
      await deleteHistoryItem(id);
      setSelectedIds((prev) => prev.filter((x) => x !== id));
      await loadHistory();
    } catch (err) {
      setLoadError(err.response?.data?.error || err.message || "Failed to delete investigation record.");
    }
  }

  return (
    <div className="space-y-5">
      <section className="panel p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-ink">Investigation History &amp; Run Comparison</h2>
            <p className="mt-1 text-xs text-muted">
              Persistent SQLite archive ({total} stored runs). Select any two runs to compare metrics side-by-side.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href={getExportUrl({
                search,
                status,
                from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
                to: to ? new Date(`${to}T23:59:59`).toISOString() : undefined
              }, "csv")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-elevated px-3 py-1.5 text-xs text-ink hover:border-accent/40"
            >
              <Download size={13} />
              Export CSV
            </a>
            <a
              href={getExportUrl({
                search,
                status,
                from: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
                to: to ? new Date(`${to}T23:59:59`).toISOString() : undefined
              }, "json")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-elevated px-3 py-1.5 text-xs text-ink hover:border-accent/40"
            >
              <FileJson size={13} />
              Export JSON
            </a>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-elevated px-3 py-1.5 text-xs text-ink hover:border-accent/40"
            >
              <Printer size={13} />
              Print View
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
          <label className="relative flex items-center lg:col-span-2">
            <Search size={14} className="pointer-events-none absolute left-3 text-muted" />
            <input
              type="text"
              placeholder="Search by URL or assessment…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-9 w-full rounded-lg border border-line bg-elevated pl-9 pr-3 text-xs text-ink placeholder:text-muted"
            />
          </label>
          <select
            aria-label="Filter status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="h-9 rounded-lg border border-line bg-elevated px-3 text-xs text-ink"
          >
            <option value="all">All statuses</option>
            <option value="success">Success (2xx / 3xx)</option>
            <option value="failed">Failures / 4xx / 5xx</option>
            <option value="anomaly">Anomalies only</option>
          </select>
          <input
            type="date"
            aria-label="From date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="h-9 rounded-lg border border-line bg-elevated px-3 text-xs text-ink"
          />
          <input
            type="date"
            aria-label="To date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="h-9 rounded-lg border border-line bg-elevated px-3 text-xs text-ink"
          />
        </div>

        {selectedIds.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-accent/30 bg-accent/10 px-3 py-2 text-xs">
            <span className="text-ink">
              {selectedIds.length === 1
                ? "Select 1 more run to compare."
                : "2 runs selected for side-by-side comparison."}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={selectedIds.length !== 2}
                onClick={handleCompare}
                style={{ color: "var(--accent-fg)", backgroundColor: "var(--accent)" }}
                className="inline-flex items-center gap-1.5 rounded-md px-3 py-1 font-semibold disabled:opacity-40"
              >
                <ArrowLeftRight size={13} />
                Compare Selected
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedIds([]);
                  setComparison(null);
                }}
                className="rounded-md border border-line bg-panel px-2.5 py-1 text-muted hover:text-ink"
              >
                Clear
              </button>
            </div>
          </div>
        )}
        {compareError && <p className="mt-2 text-xs text-rose-400">{compareError}</p>}
        {loadError && <p role="alert" className="mt-2 text-xs text-rose-400">{loadError}</p>}
      </section>

      {comparison && (
        <section className="panel overflow-hidden p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-ink">Side-by-Side Comparison</h3>
              <p className="mt-0.5 text-[11px] text-muted">
                Baseline: <span className="font-mono-ui">{comparison.baseline.targetUrl}</span> ({new Date(comparison.baseline.checkedAt).toLocaleString()})
                {" vs "}
                Target: <span className="font-mono-ui">{comparison.target.targetUrl}</span> ({new Date(comparison.target.checkedAt).toLocaleString()})
              </p>
            </div>
          </div>

          {comparison.sameTarget === false && comparison.limitationNote && (
            <div className="mb-3 flex items-start gap-2 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-400">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>{comparison.limitationNote}</span>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full min-w-[540px] text-left text-xs">
              <thead className="text-[10px] uppercase text-muted">
                <tr className="border-b border-line">
                  <th className="px-3 py-2">Metric</th>
                  <th className="px-3 py-2">Run A</th>
                  <th className="px-3 py-2">Run B</th>
                  <th className="px-3 py-2">Delta</th>
                  <th className="px-3 py-2">% Change</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {comparison.comparison.map((row) => (
                  <tr key={row.metric}>
                    <td className="px-3 py-2 font-medium text-ink">{row.label}</td>
                    <td className="px-3 py-2 font-mono-ui text-subtle">
                      {row.baselineValue == null ? "Unavailable" : `${row.baselineValue} ${row.unit}`}
                    </td>
                    <td className="px-3 py-2 font-mono-ui text-subtle">
                      {row.targetValue == null ? "Unavailable" : `${row.targetValue} ${row.unit}`}
                    </td>
                    <td className={`px-3 py-2 font-mono-ui ${
                      row.delta == null ? "text-muted" : row.delta > 0 ? "text-rose-400" : row.delta < 0 ? "text-emerald-400" : "text-subtle"
                    }`}>
                      {row.delta == null ? "—" : `${row.delta > 0 ? "+" : ""}${row.delta} ${row.unit}`}
                    </td>
                    <td className="px-3 py-2 font-mono-ui text-muted">
                      {row.percentChange == null ? "—" : `${row.percentChange > 0 ? "+" : ""}${row.percentChange}%`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="panel overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[740px] text-left text-xs">
            <thead className="border-b border-line text-[10px] uppercase text-muted">
              <tr>
                <th className="px-4 py-3">Compare</th>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Target URL</th>
                <th className="px-4 py-3">HTTP</th>
                <th className="px-4 py-3">DNS / TCP / TTFB</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Assessment</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {loading ? (
                <tr>
                  <td colSpan="8" className="px-4 py-8 text-center text-muted">
                    Loading stored investigations…
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan="8" className="px-4 py-8 text-center text-muted">
                    No investigations match your filters.
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const m = item.intelligence?.metrics || {};
                  const checked = selectedIds.includes(item.id);
                  return (
                    <tr key={item.id} className="hover:bg-elevated/60">
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          aria-label={`Select ${item.targetUrl} for comparison`}
                          checked={checked}
                          onChange={() => toggleSelect(item.id)}
                        />
                      </td>
                      <td className="px-4 py-3 text-[11px] text-muted">
                        {new Date(item.checkedAt).toLocaleString()}
                      </td>
                      <td className="max-w-[230px] truncate px-4 py-3 font-mono-ui text-ink" title={item.targetUrl}>
                        {item.targetUrl}
                      </td>
                      <td className="px-4 py-3 font-mono-ui text-subtle">
                        {item.http?.statusCode ?? "Err"}
                      </td>
                      <td className="px-4 py-3 font-mono-ui text-[11px] text-subtle">
                        {m.dnsMs ?? "—"} / {m.tcpMs ?? "—"} / {m.ttfbMs ?? "—"} ms
                      </td>
                      <td className="px-4 py-3 font-mono-ui text-ink">
                        {m.totalHttpMs == null ? "—" : `${m.totalHttpMs} ms`}
                      </td>
                      <td className="max-w-[190px] truncate px-4 py-3 text-subtle">
                        {item.intelligence?.assessment || item.rootCauses?.[0]?.issue || "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <a
                            href={getInvestigationReportUrl(item.id, "pdf")}
                            title="Download PDF report"
                            className="inline-flex items-center gap-1 rounded-md border border-line bg-elevated px-2 py-1 text-[11px] text-subtle hover:border-accent/40 hover:text-ink"
                          >
                            <Download size={12} />
                            PDF
                          </a>
                          <button
                            type="button"
                            onClick={() => onOpenDiagnosis(item)}
                            className="inline-flex items-center gap-1 rounded-md border border-line bg-elevated px-2.5 py-1 text-[11px] text-ink hover:border-accent/40"
                          >
                            <ExternalLink size={12} />
                            Inspect
                          </button>
                          <button
                            type="button"
                            aria-label="Delete record"
                            onClick={() => handleDelete(item.id)}
                            className="rounded-md border border-line p-1 text-muted hover:border-rose-400/40 hover:text-rose-400"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
