import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock3,
  Cpu,
  Gauge,
  Globe2,
  Network,
  ShieldCheck,
  Zap
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import MetricCard from "../components/MetricCard";

function formatShortTime(ts) {
  if (!ts) return "—";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function fmtMs(val) {
  return val === null || val === undefined ? "—" : `${val} ms`;
}

export default function OverviewPage({
  stats,
  loading,
  filters,
  onFiltersChange,
  networkHealth,
  onSelectDiagnosis,
  onStartNew
}) {
  const averages = stats?.averages || {};
  const series = stats?.series || [];
  const targets = stats?.targets || [];
  const recentInvestigations = stats?.recentInvestigations || [];
  const topBottlenecks = stats?.topBottlenecks || [];
  const recentAnomalies = stats?.recentAnomalies || [];
  const latestAiSummaries = stats?.latestAiSummaries || [];

  const phaseComparisonData = [
    { phase: "DNS", ms: averages.dnsMs },
    { phase: "TCP", ms: averages.tcpMs },
    { phase: "TLS", ms: averages.tlsMs },
    { phase: "TTFB", ms: averages.ttfbMs },
    { phase: "Total HTTP", ms: averages.responseTimeMs }
  ].filter((d) => d.ms !== null && d.ms !== undefined);

  return (
    <div className="space-y-5">
      {/* Filter bar */}
      <section className="panel flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter by target URL"
            value={filters.targetUrl}
            onChange={(e) => onFiltersChange({ ...filters, targetUrl: e.target.value })}
            className="h-9 max-w-[240px] rounded-lg border border-line bg-elevated px-3 text-xs text-ink"
          >
            <option value="all">All targets (KPI summary)</option>
            {targets.map((t) => (
              <option key={t.normalizedTarget} value={t.targetUrl}>
                {t.targetUrl} ({t.runCount})
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by date range"
            value={filters.range}
            onChange={(e) => onFiltersChange({ ...filters, range: e.target.value })}
            className="h-9 rounded-lg border border-line bg-elevated px-3 text-xs text-ink"
          >
            <option value="24h">Last 24 hours</option>
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
            <option value="all">All stored dates</option>
          </select>

          <select
            aria-label="Filter by diagnostic status"
            value={filters.status}
            onChange={(e) => onFiltersChange({ ...filters, status: e.target.value })}
            className="h-9 rounded-lg border border-line bg-elevated px-3 text-xs text-ink"
          >
            <option value="all">All statuses</option>
            <option value="success">Successful (2xx / 3xx)</option>
            <option value="failed">Failed / 4xx / 5xx</option>
            <option value="anomaly">Anomalies only</option>
          </select>
        </div>

        <button
          type="button"
          onClick={onStartNew}
          style={{ color: "var(--accent-fg)", backgroundColor: "var(--accent)" }}
          className="rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-90"
        >
          + New Investigation
        </button>
      </section>

      {/* KPI Cards */}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          loading={loading}
          label="Total diagnostic runs"
          value={stats?.totalRuns ?? 0}
          detail={`${stats?.successfulRuns ?? 0} succeeded · ${stats?.failedRuns ?? 0} failed/error`}
          tooltip="Total investigations matching your active filters stored in SQLite."
          icon={Activity}
        />
        <MetricCard
          loading={loading}
          label="Avg response time"
          value={fmtMs(averages.responseTimeMs)}
          detail={`Success rate: ${stats?.totalRuns ? Math.round((stats.successfulRuns / stats.totalRuns) * 100) : 0}%`}
          tooltip="Average measured total HTTP duration across matching stored runs."
          icon={Gauge}
          accent="blue"
        />
        <MetricCard
          loading={loading}
          label="Avg DNS / TCP"
          value={`${fmtMs(averages.dnsMs)} / ${fmtMs(averages.tcpMs)}`}
          detail={`Avg TLS: ${fmtMs(averages.tlsMs)}`}
          tooltip="Average OS DNS resolution time and TCP 3-way handshake duration."
          icon={Network}
          accent="violet"
        />
        <MetricCard
          loading={loading}
          label="Avg Health & Host Status"
          value={averages.healthScore != null ? `${averages.healthScore}/100` : "—"}
          detail={`Avg TTFB: ${fmtMs(averages.ttfbMs)} · Host: ${networkHealth?.status || "Checking…"}`}
          tooltip="Average explainable network health score across recent stored runs (withheld when evidence is insufficient) plus the host connectivity pre-check status."
          icon={ShieldCheck}
          accent={averages.healthScore != null && averages.healthScore < 60 ? "rose" : networkHealth?.status === "Healthy" ? "mint" : "amber"}
        />
      </section>

      {/* Charts Row */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="panel p-5">
          <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-ink">Response-Time &amp; Phase Trends</h3>
              <p className="mt-0.5 text-[11px] text-muted">
                {stats?.activeSeriesTarget
                  ? `Isolated to ${stats.activeSeriesTarget} (never mixes unrelated URLs).`
                  : "Run an investigation to populate URL-specific trend data."}
              </p>
            </div>
          </div>

          <div className="h-[240px]">
            {series.length < 2 ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-xs text-muted">
                <Globe2 size={20} className="mb-2 opacity-60" />
                {series.length === 1
                  ? "1 run recorded for this target. Run it again to plot a trend line."
                  : "No stored time-series measurements for the selected filter."}
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={series} margin={{ top: 8, right: 14, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 5" vertical={false} />
                  <XAxis
                    dataKey="checkedAt"
                    tick={{ fill: "var(--chart-tick)", fontSize: 10 }}
                    tickFormatter={formatShortTime}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis tick={{ fill: "var(--chart-tick)", fontSize: 10 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      background: "var(--tooltip-bg)",
                      border: "1px solid var(--tooltip-border)",
                      borderRadius: 9,
                      color: "var(--text-primary)",
                      fontSize: 11
                    }}
                    formatter={(value, name) => [value == null ? "Unavailable" : `${value} ms`, name]}
                    labelFormatter={(label) => new Date(label).toLocaleString()}
                  />
                  <Line dataKey="dnsMs" name="DNS" stroke="#34d399" connectNulls={false} dot={false} />
                  <Line dataKey="tcpMs" name="TCP" stroke="#38bdf8" connectNulls={false} dot={false} />
                  <Line dataKey="tlsMs" name="TLS" stroke="#a78bfa" connectNulls={false} dot={false} />
                  <Line dataKey="ttfbMs" name="TTFB" stroke="#fbbf24" connectNulls={false} dot={false} />
                  <Line dataKey="totalHttpMs" name="Total HTTP" stroke="#fb7185" strokeWidth={2} connectNulls={false} dot />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="panel p-5">
          <div className="mb-3">
            <h3 className="text-sm font-semibold text-ink">DNS / TCP / TLS / TTFB Comparison</h3>
            <p className="mt-0.5 text-[11px] text-muted">
              Average measured millisecond duration per connection phase across filtered runs.
            </p>
          </div>

          <div className="h-[240px]">
            {phaseComparisonData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-muted">
                No phase timing averages available yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={phaseComparisonData} margin={{ top: 8, right: 14, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 5" vertical={false} />
                  <XAxis dataKey="phase" tick={{ fill: "var(--chart-tick)", fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: "var(--chart-tick)", fontSize: 10 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      background: "var(--tooltip-bg)",
                      border: "1px solid var(--tooltip-border)",
                      borderRadius: 9,
                      color: "var(--text-primary)",
                      fontSize: 11
                    }}
                    formatter={(val) => [`${val} ms`, "Average"]}
                  />
                  <Bar dataKey="ms" fill="#34d399" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>
      </div>

      {/* Packet Loss & Jitter + Bottlenecks */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="panel p-5">
          <div className="mb-3">
            <h3 className="text-sm font-semibold text-ink">Packet Loss &amp; Jitter Over Time</h3>
            <p className="mt-0.5 text-[11px] text-muted">
              Target-isolated ICMP stability ({stats?.activeSeriesTarget || "select a URL"}).
            </p>
          </div>
          <div className="h-[210px]">
            {series.length < 2 ? (
              <div className="flex h-full items-center justify-center text-xs text-muted">
                Run at least 2 probes for a URL to chart packet loss and jitter.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={series} margin={{ top: 8, right: 14, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 5" vertical={false} />
                  <XAxis
                    dataKey="checkedAt"
                    tick={{ fill: "var(--chart-tick)", fontSize: 10 }}
                    tickFormatter={formatShortTime}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis tick={{ fill: "var(--chart-tick)", fontSize: 10 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      background: "var(--tooltip-bg)",
                      border: "1px solid var(--tooltip-border)",
                      borderRadius: 9,
                      color: "var(--text-primary)",
                      fontSize: 11
                    }}
                  />
                  <Line dataKey="jitterMs" name="Jitter (ms)" stroke="#38bdf8" connectNulls={false} dot />
                  <Line dataKey="packetLossPercent" name="Packet Loss (%)" stroke="#fb7185" connectNulls={false} dot />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </section>

        <section className="panel p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Zap size={16} className="text-amber-400" />
              <h3 className="text-sm font-semibold text-ink">Most Frequent Bottlenecks</h3>
            </div>
            <span className="text-[11px] text-muted">Last 60 runs</span>
          </div>

          {topBottlenecks.length ? (
            <div className="space-y-2.5">
              {topBottlenecks.map((b) => (
                <div key={b.issue} className="panel-inset flex items-center justify-between px-3.5 py-2.5">
                  <span className="text-xs font-medium text-ink">{b.issue}</span>
                  <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-0.5 font-mono-ui text-[11px] text-amber-400">
                    {b.count}x
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="flex h-[170px] items-center justify-center text-xs text-muted">
              No threshold bottlenecks recorded in recent runs.
            </div>
          )}
        </section>
      </div>

      {/* Anomalies + AI Summaries + Recent Investigations */}
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="panel p-5">
          <div className="mb-3 flex items-center gap-2">
            <AlertTriangle size={16} className="text-rose-400" />
            <h3 className="text-sm font-semibold text-ink">Detected Anomalies</h3>
          </div>
          {recentAnomalies.length ? (
            <div className="space-y-2.5">
              {recentAnomalies.slice(0, 5).map((a) => (
                <div key={a.id} className="panel-inset p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono-ui text-[11px] text-ink">{a.targetUrl}</span>
                    <span className="rounded border border-rose-400/30 bg-rose-400/10 px-1.5 py-0.5 text-[9px] text-rose-400">
                      {a.severity}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-subtle">{a.explanation}</p>
                </div>
              ))}
            </div>
          ) : (
            <p className="py-8 text-center text-xs text-muted">
              No statistical anomalies detected yet.
            </p>
          )}
        </section>

        <section className="panel p-5">
          <div className="mb-3 flex items-center gap-2">
            <Bot size={16} className="text-accent" />
            <h3 className="text-sm font-semibold text-ink">Latest AI Summaries</h3>
          </div>
          {latestAiSummaries.length ? (
            <div className="space-y-2.5">
              {latestAiSummaries.slice(0, 4).map((s) => (
                <button
                  type="button"
                  key={s.id}
                  onClick={() => onSelectDiagnosis(s.id)}
                  className="panel-inset block w-full p-3 text-left transition hover:border-accent/40"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono-ui text-[11px] text-accent">{s.targetUrl}</span>
                    <span className="inline-flex items-center gap-1 text-[9px] text-muted">
                      <Cpu size={10} /> {s.provider}
                    </span>
                  </div>
                  <p className="mt-1 line-clamp-3 text-[11px] leading-relaxed text-subtle">{s.summary}</p>
                </button>
              ))}
            </div>
          ) : (
            <p className="py-8 text-center text-xs text-muted">
              AI summaries appear automatically after investigations run.
            </p>
          )}
        </section>

        <section className="panel p-5">
          <div className="mb-3 flex items-center gap-2">
            <Clock3 size={16} className="text-sky-400" />
            <h3 className="text-sm font-semibold text-ink">Recent Investigations</h3>
          </div>
          {recentInvestigations.length ? (
            <div className="space-y-2">
              {recentInvestigations.slice(0, 6).map((r) => (
                <button
                  type="button"
                  key={r.id}
                  onClick={() => onSelectDiagnosis(r.id)}
                  className="panel-inset flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition hover:border-accent/40"
                >
                  <div className="min-w-0">
                    <p className="truncate font-mono-ui text-[11px] text-ink">{r.targetUrl}</p>
                    <p className="mt-0.5 text-[10px] text-muted">
                      {formatShortTime(r.checkedAt)} · HTTP {r.httpStatus ?? "—"} · {r.assessment || "Checked"}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <span className="font-mono-ui text-[11px] text-subtle">
                      {r.totalHttpMs == null ? "—" : `${r.totalHttpMs} ms`}
                    </span>
                    {r.statusClass === "2xx" ? (
                      <CheckCircle2 size={13} className="text-emerald-400" />
                    ) : (
                      <AlertTriangle size={13} className="text-amber-400" />
                    )}
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <p className="py-8 text-center text-xs text-muted">
              No stored investigations yet. Click + New Investigation to begin.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
