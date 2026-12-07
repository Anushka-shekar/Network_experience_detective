import {
  Activity,
  CheckCircle2,
  Clock3,
  Gauge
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
        const cause =
          item.intelligence?.rootCauses?.[0]?.issue ||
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
              <p className="mt-1 truncate text-[10px] text-slate-400">{cause}</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function normalizeTarget(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    url.hash = "";
    url.protocol = url.protocol.toLowerCase();
    url.hostname = url.hostname.toLowerCase();
    return url.href.replace(/\/$/, "");
  } catch {
    return String(value).trim();
  }
}

function PerformanceTrend({ history, targetUrl }) {
  const target = normalizeTarget(targetUrl);
  const sameTargetHistory = target
    ? history.filter((item) => normalizeTarget(item.targetUrl) === target)
    : [];

  const data = [...sameTargetHistory]
    .slice(0, 12)
    .reverse()
    .map((item, index) => ({
      label: item.checkedAt || item.timestamp || `Diagnosis ${index + 1}`,
      dnsMs: item.intelligence?.metrics?.dnsMs ?? item.dns?.durationMs ?? item.http?.dnsDurationMs ?? null,
      tcpMs: item.intelligence?.metrics?.tcpMs ?? item.tcp?.durationMs ?? item.http?.tcpConnectionMs ?? null,
      tlsMs: item.intelligence?.metrics?.tlsMs ?? item.tls?.durationMs ?? item.http?.tlsHandshakeMs ?? null,
      ttfbMs: item.intelligence?.metrics?.ttfbMs ?? item.http?.ttfbMs ?? null,
      totalHttpMs: item.intelligence?.metrics?.totalHttpMs ?? item.http?.totalDurationMs ?? null
    }))
    .filter((item) =>
      item.totalHttpMs !== null || item.dnsMs !== null || item.tcpMs !== null
    );

  const hasData = data.some((row) =>
    ["dnsMs", "tcpMs", "tlsMs", "ttfbMs", "totalHttpMs"].some(
      (key) => typeof row[key] === "number" && Number.isFinite(row[key])
    )
  );

  return (
    <section className="panel overflow-hidden">
      <div className="px-5 pt-5">
        <p className="text-sm font-semibold text-white">Network performance trend</p>
        <p className="mt-1 text-xs text-muted">
          {targetUrl ? `Same-target history: ${targetUrl}. ` : "Run a diagnosis to select a target. "}
          Actual measurements only; missing values remain gaps and timings can overlap.
        </p>
      </div>
      <div className="h-[230px] px-2 pb-3 pt-5">
        {!hasData ? (
          <div className="flex h-full items-center justify-center text-xs text-muted">
            More diagnoses with available measurements are needed for a trend.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 5, right: 18, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#222c40" strokeDasharray="3 5" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fill: "#8490a6", fontSize: 9 }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(_value, index) => `#${index + 1}`}
              />
              <YAxis tick={{ fill: "#8490a6", fontSize: 10 }} axisLine={false} tickLine={false} />
              <Tooltip
                contentStyle={{
                  background: "#11182a",
                  border: "1px solid #303b50",
                  borderRadius: 9,
                  color: "#edf1f8",
                  fontSize: 10
                }}
                formatter={(value, name) => [value == null ? "Unavailable" : `${value} ms`, name]}
                labelFormatter={(label) => label}
              />
              <Line dataKey="dnsMs" name="DNS" stroke="#72e0c0" connectNulls={false} dot={false} />
              <Line dataKey="tcpMs" name="TCP" stroke="#60a5fa" connectNulls={false} dot={false} />
              <Line dataKey="tlsMs" name="TLS" stroke="#c084fc" connectNulls={false} dot={false} />
              <Line dataKey="ttfbMs" name="TTFB" stroke="#fbbf24" connectNulls={false} dot={false} />
              <Line dataKey="totalHttpMs" name="Total HTTP" stroke="#fb7185" strokeWidth={2} connectNulls={false} dot />
            </LineChart>
          </ResponsiveContainer>
        )}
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
  const successfulCount = history.filter((item) => item.http?.success).length;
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
              value={history.length ? `${successfulCount} / ${history.length}` : "—"}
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
                  History remains in this browser session and clears on reload.
                </p>
              </div>
              <HistoryPanel history={history} />
            </section>
          ) : activeView === "settings" ? (
            <section className="panel p-5">
              <p className="text-sm font-semibold text-white">Intelligence thresholds</p>
              <p className="mt-2 text-xs leading-relaxed text-muted">
                Configure backend thresholds with NED_THRESHOLD_* and NED_ANOMALY_* environment variables.
                Missing measurements are excluded rather than treated as zero.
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
              <PerformanceTrend history={history} targetUrl={latestResult?.targetUrl} />

              <section className="panel overflow-hidden">
                <div className="flex items-center justify-between border-b border-line px-5 py-4">
                  <div>
                    <p className="text-sm font-semibold text-white">Latest diagnosis</p>
                    <p className="mt-1 text-xs text-muted">Recent results from this session</p>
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
            <p role="status" className="text-[10px] text-muted">
              Backend health is unavailable. This alone does not mean the device is offline.
            </p>
          )}

          {networkHealthLoading && !networkHealth && (
            <p role="status" className="text-[10px] text-muted">Loading network health…</p>
          )}
        </div>
      </div>
    </main>
  );
}