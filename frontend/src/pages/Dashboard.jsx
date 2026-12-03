import {
  Activity,
  CheckCircle2,
  Clock3,
  Gauge,
  Server
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import DiagnosisForm from "../components/DiagnosisForm";
import DiagnosisResult from "../components/DiagnosisResult";
import MetricCard from "../components/MetricCard";
import NetworkIntelligence from "../components/NetworkIntelligence";

function formatTime(timestamp) {
  if (!timestamp) return "—";

  const date = new Date(timestamp);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function HistoryPanel({ history }) {
  if (!history.length) {
    return (
      <div className="flex min-h-[140px] flex-col items-center justify-center px-5 text-center">
        <Clock3 size={20} className="mb-2 text-[#66738a]" />
        <p className="text-xs text-muted">Your session diagnoses will appear here.</p>
      </div>
    );
  }

  return (
    <div className="divide-y divide-line">
      {history.slice(0, 10).map((item, index) => {
        const firstFinding =
          item.intelligence?.bottlenecks?.[0]?.issue ||
          item.intelligence?.anomalies?.[0]?.issue ||
          item.rootCauses?.[0]?.issue ||
          "No leading issue identified";

        return (
          <div key={`${item.checkedAt || item.timestamp}-${index}`} className="flex items-start gap-3 px-5 py-3">
            <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${item.http?.success ? "bg-accent" : "bg-rose-400"}`} />
            <div className="min-w-0 flex-1">
              <p className="truncate font-mono-ui text-[11px] text-slate-200">
                {item.targetUrl || "Unknown target"}
              </p>
              <p className="mt-1 text-[10px] text-muted">
                {formatTime(item.checkedAt || item.timestamp)} · HTTP {item.http?.statusCode ?? "—"} ·{" "}
                {item.http?.totalDurationMs == null ? "duration unavailable" : `${item.http.totalDurationMs} ms`}
              </p>
              <p className="mt-1 truncate text-[10px] text-slate-400">{firstFinding}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function TimingChart({ history }) {
  const data = history
    .slice(0, 10)
    .reverse()
    .map((item, index) => ({
      label: formatTime(item.checkedAt || item.timestamp) || String(index + 1),
      dns: item.http?.dnsDurationMs ?? item.dns?.durationMs ?? null,
      tcp: item.http?.tcpConnectionMs ?? item.tcp?.durationMs ?? null,
      tls: item.http?.tlsHandshakeMs ?? item.tls?.durationMs ?? null,
      ttfb: item.http?.ttfbMs ?? null,
      total: item.http?.totalDurationMs ?? null
    }))
    .filter((item) => item.total !== null);

  return (
    <section className="panel overflow-hidden">
      <div className="px-5 pt-5">
        <p className="text-sm font-semibold text-white">Network timing visualization</p>
        <p className="mt-1 text-xs text-muted">
          Actual measurements only. Timing phases can overlap and should not be summed.
        </p>
      </div>

      <div className="h-[230px] px-2 pb-3 pt-5">
        {!data.length ? (
          <div className="flex h-full items-center justify-center text-xs text-muted">
            Run a diagnosis with available timing measurements to populate this chart.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 5, right: 18, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#222c40" strokeDasharray="3 5" vertical={false} />
              <XAxis dataKey="label" tick={{ fill: "#8490a6", fontSize: 10 }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fill: "#8490a6", fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{
                  background: "#11182a",
                  border: "1px solid #303b50",
                  borderRadius: 9,
                  color: "#edf1f8",
                  fontSize: 11
                }}
                formatter={(value, name) => [`${value} ms`, name]}
              />
              <Line dataKey="dns" name="DNS" stroke="#72e0c0" connectNulls dot={false} />
              <Line dataKey="tcp" name="TCP" stroke="#60a5fa" connectNulls dot={false} />
              <Line dataKey="tls" name="TLS" stroke="#c084fc" connectNulls dot={false} />
              <Line dataKey="ttfb" name="TTFB" stroke="#fbbf24" connectNulls dot={false} />
              <Line dataKey="total" name="Total" stroke="#fb7185" strokeWidth={2} connectNulls dot />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="flex flex-wrap gap-3 px-5 pb-4 text-[10px] text-muted">
        <span className="text-[#72e0c0]">● DNS</span>
        <span className="text-[#60a5fa]">● TCP</span>
        <span className="text-[#c084fc]">● TLS</span>
        <span className="text-[#fbbf24]">● TTFB</span>
        <span className="text-[#fb7185]">● Total</span>
      </div>
    </section>
  );
}

export default function Dashboard({
  activeView,
  backendOnline,
  history,
  latestResult,
  loading,
  networkHealth,
  networkHealthLoading,
  onAnalyze,
  onNavigate,
  onRetryHealth
}) {
  const successCount = history.filter((item) => item.http?.success).length;
  const latestDuration = latestResult?.http?.totalDurationMs;

  const title = activeView === "history"
    ? "Diagnosis history"
    : activeView === "settings"
      ? "Settings"
      : "Network Experience Detective";

  return (
    <main className="min-w-0 flex-1">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-line px-5 py-4 sm:px-8 lg:px-10">
        <p className="text-[10px] uppercase tracking-[0.18em] text-[#7d899e]">
          Monitor / {activeView}
        </p>
        <button
          type="button"
          onClick={onRetryHealth}
          className="rounded-full border border-line bg-white/[0.025] px-3 py-1.5 text-[11px] text-slate-300 hover:bg-white/[0.06]"
        >
          Refresh network health
        </button>
      </header>

      <div className="mx-auto max-w-[1440px] px-5 py-7 sm:px-8 sm:py-9 lg:px-10">
        <div className="mb-7">
          <span className="rounded-md border border-accent/20 bg-accent/[0.07] px-2 py-1 text-[10px] uppercase tracking-wider text-accent">
            Phase 3 · Network intelligence
          </span>
          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-white sm:text-[30px]">
            {title}
          </h1>
          <p className="mt-2 text-sm text-muted">
            Understand what&apos;s slowing down your application.
          </p>
        </div>

        <div className="space-y-5">
          <DiagnosisForm onAnalyze={onAnalyze} loading={loading} />

          <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <MetricCard
              label="Diagnoses this session"
              value={history.length}
              detail="Actual completed diagnoses"
              icon={Activity}
            />
            <MetricCard
              label="Latest total request"
              value={latestDuration == null ? "—" : `${latestDuration} ms`}
              detail="Measured HTTP request duration"
              icon={Gauge}
              accent="blue"
            />
            <MetricCard
              label="Successful HTTP responses"
              value={history.length ? `${successCount} / ${history.length}` : "—"}
              detail="HTTP status in the 2xx range"
              icon={CheckCircle2}
              accent="violet"
            />
          </section>

          {activeView === "history" ? (
            <section className="panel overflow-hidden">
              <div className="border-b border-line px-5 py-4">
                <p className="text-sm font-semibold text-white">Session history</p>
                <p className="mt-1 text-xs text-muted">
                  History is held in memory and clears when this page is reloaded.
                </p>
              </div>
              <HistoryPanel history={history} />
            </section>
          ) : activeView === "settings" ? (
            <section className="panel p-5">
              <p className="text-sm font-semibold text-white">Intelligence thresholds</p>
              <p className="mt-2 text-xs leading-relaxed text-muted">
                Backend thresholds can be configured with the NED_THRESHOLD_* and
                NED_ANOMALY_* environment variables. Missing measurements are not
                treated as zero.
              </p>
            </section>
          ) : (
            <>
              {loading && (
                <div role="status" className="panel flex items-center gap-3 p-4 text-sm text-slate-200">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-accent border-r-transparent" />
                  Running network diagnostics and intelligence analysis…
                </div>
              )}

              <NetworkIntelligence intelligence={latestResult?.intelligence} />

              <DiagnosisResult result={latestResult} />

              <TimingChart history={history} />

              <section className="panel overflow-hidden">
                <div className="flex items-center justify-between border-b border-line px-5 py-4">
                  <div>
                    <p className="text-sm font-semibold text-white">Latest diagnosis</p>
                    <p className="mt-1 text-xs text-muted">
                      Recent results from this browser session
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate("history")}
                    className="text-xs font-medium text-accent hover:text-white"
                  >
                    View history
                  </button>
                </div>
                <HistoryPanel history={history} />
              </section>
            </>
          )}

          {!backendOnline && (
            <p className="text-[10px] text-muted" role="status">
              The backend health check is unavailable. Network measurements may be unavailable; this does not by itself mean the device is offline.
            </p>
          )}

          {networkHealthLoading && !networkHealth && (
            <p className="text-[10px] text-muted" role="status">
              Loading network health…
            </p>
          )}
        </div>
      </div>
    </main>
  );
}