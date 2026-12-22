import {
  AlertTriangle,
  GitBranch,
  Network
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

function AssessmentBadge({ assessment }) {
  const value = String(assessment || "").toLowerCase();
  const tone = /dns|local network problem|internet connectivity problem|connectivity issue|connectivity problem|server issue|server error|significant issue/.test(value)
    ? "border-rose-400/30 bg-rose-400/10 text-rose-400"
    : /http redirect/.test(value)
      ? "border-sky-400/30 bg-sky-400/10 text-sky-400"
      : /potential|http client error|limited connectivity|inconclusive/.test(value)
        ? "border-amber-400/30 bg-amber-400/10 text-amber-400"
        : /insufficient/.test(value)
          ? "border-line bg-elevated text-muted"
          : "border-emerald-400/30 bg-emerald-400/10 text-emerald-400";

  return (
    <span className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${tone}`}>
      {assessment || "Assessment unavailable"}
    </span>
  );
}

function FindingCard({ title, icon: Icon, items, emptyText, warning = false }) {
  return (
    <section className="panel-inset p-4">
      <div className="mb-3 flex items-center gap-2">
        <Icon size={15} className={warning ? "text-amber-400" : "text-accent"} />
        <h3 className="text-xs font-semibold text-ink">{title}</h3>
        <span className="ml-auto rounded-md border border-line px-1.5 py-0.5 text-[10px] text-muted">
          {items.length}
        </span>
      </div>

      {items.length ? (
        <div className="space-y-3">
          {items.map((item, index) => (
            <article key={`${item.category || item.issue}-${index}`} className="border-t border-line pt-3 first:border-0 first:pt-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-medium text-ink">{item.issue}</p>
                {item.severity && (
                  <span className="rounded border border-line px-1.5 py-0.5 text-[9px] text-muted">
                    {item.severity}
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-subtle">{item.evidence}</p>
              {item.explanation && (
                <p className="mt-1 text-[11px] leading-relaxed text-muted">{item.explanation}</p>
              )}
              {item.nextStep && (
                <p className="mt-1 text-[11px] leading-relaxed text-accent">Next: {item.nextStep}</p>
              )}
            </article>
          ))}
        </div>
      ) : (
        <p className="text-[11px] leading-relaxed text-muted">{emptyText}</p>
      )}
    </section>
  );
}

function NetworkPath({ path }) {
  const observations = path?.observations || [];

  return (
    <section className="panel-inset p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <GitBranch size={15} className="text-sky-400" />
        <h3 className="text-xs font-semibold text-ink">Network path observations</h3>
        <span className="ml-auto text-[10px] text-muted">
          Destination: {path?.destinationIp || "Unavailable"}
        </span>
      </div>

      <p className="mb-3 text-[11px] text-muted">
        {path?.respondingHopCount ?? 0} responding · {path?.timedOutHopCount ?? 0} non-responsive ·{" "}
        {path?.destinationResponded === true
          ? "destination responded"
          : path?.destinationResponded === false
            ? "destination response not confirmed"
            : "reachability unavailable"}
      </p>

      {observations.length ? (
        <ul className="space-y-1.5">
          {observations.map((item, index) => (
            <li key={`${item.type}-${index}`} className="text-[11px] leading-relaxed text-subtle">
              <span className={item.severity === "High" ? "text-rose-400" : "text-sky-400"}>• </span>
              {item.evidence}
              {item.explanation ? ` ${item.explanation}` : ""}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[11px] text-muted">No path observations are available.</p>
      )}
    </section>
  );
}

function PerformanceTrend({ trend, targetUrl }) {
  const data = Array.isArray(trend) ? trend : [];
  const hasAnyValues = data.some((record) =>
    ["dnsMs", "tcpMs", "tlsMs", "ttfbMs", "totalHttpMs"].some(
      (key) => typeof record[key] === "number" && Number.isFinite(record[key])
    )
  );

  return (
    <section className="panel-inset p-4">
      <div className="mb-3">
        <h3 className="text-xs font-semibold text-ink">Same-target historical trend</h3>
        <p className="mt-1 break-all text-[10px] text-muted">
          {targetUrl ? `Target: ${targetUrl}. ` : ""}
          Actual stored measurements only; missing values remain gaps.
        </p>
      </div>

      {!hasAnyValues || data.length < 2 ? (
        <div className="flex h-[170px] items-center justify-center text-xs text-muted">
          Run this URL again to plot same-target trends.
        </div>
      ) : (
        <>
          <div className="h-[210px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 5" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "var(--chart-tick)", fontSize: 9 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(_v, index) => `#${index + 1}`}
                />
                <YAxis tick={{ fill: "var(--chart-tick)", fontSize: 9 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    background: "var(--tooltip-bg)",
                    border: "1px solid var(--tooltip-border)",
                    borderRadius: 9,
                    color: "var(--text-primary)",
                    fontSize: 11
                  }}
                  formatter={(value, name) => [value == null ? "Unavailable" : `${value} ms`, name]}
                />
                <Line dataKey="dnsMs" name="DNS" stroke="#34d399" connectNulls={false} dot={false} />
                <Line dataKey="tcpMs" name="TCP" stroke="#38bdf8" connectNulls={false} dot={false} />
                <Line dataKey="tlsMs" name="TLS" stroke="#a78bfa" connectNulls={false} dot={false} />
                <Line dataKey="ttfbMs" name="TTFB" stroke="#fbbf24" connectNulls={false} dot={false} />
                <Line dataKey="totalHttpMs" name="Total HTTP" stroke="#fb7185" strokeWidth={2} connectNulls={false} dot />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex flex-wrap gap-3 text-[10px]">
            <span className="text-emerald-400">● DNS</span>
            <span className="text-sky-400">● TCP</span>
            <span className="text-violet-400">● TLS</span>
            <span className="text-amber-400">● TTFB</span>
            <span className="text-rose-400">● Total HTTP</span>
          </div>
        </>
      )}
    </section>
  );
}

function ComparisonTable({ comparison }) {
  const rows = comparison?.metrics || [];

  return (
    <section className="panel-inset overflow-hidden">
      <div className="border-b border-line px-4 py-3">
        <h3 className="text-xs font-semibold text-ink">Previous same-target comparison</h3>
        <p className="mt-1 text-[10px] text-muted">
          {comparison?.recordsCompared
            ? `Compared against the previous of ${comparison.recordsCompared} earlier record(s).`
            : "A comparison appears after a second run of this target."}
        </p>
      </div>

      {rows.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead className="text-[10px] uppercase text-muted">
              <tr className="border-b border-line">
                <th className="px-4 py-2.5">Measurement</th>
                <th className="px-4 py-2.5">Previous</th>
                <th className="px-4 py-2.5">Current</th>
                <th className="px-4 py-2.5">Change</th>
                <th className="px-4 py-2.5">Trend</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((row) => (
                <tr key={row.metric}>
                  <td className="px-4 py-2.5 text-ink">{row.label}</td>
                  <td className="px-4 py-2.5 font-mono-ui text-subtle">
                    {row.previous == null ? "Unavailable" : `${row.previous}${row.unit}`}
                  </td>
                  <td className="px-4 py-2.5 font-mono-ui text-subtle">
                    {row.current == null ? "Unavailable" : `${row.current}${row.unit}`}
                  </td>
                  <td className="px-4 py-2.5 font-mono-ui text-subtle">
                    {row.change == null ? "—" : `${row.change > 0 ? "+" : ""}${row.change}${row.unit}`}
                  </td>
                  <td className="px-4 py-2.5 capitalize text-subtle">{row.assessment}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="px-4 py-4 text-[11px] text-muted">
          No earlier same-target measurements exist yet.
        </p>
      )}
    </section>
  );
}

export default function NetworkIntelligence({ intelligence }) {
  if (!intelligence) return null;

  const bottlenecks = intelligence.bottlenecks || [];
  const anomalies = intelligence.anomalies || [];
  const rootCauses = intelligence.rootCauses || [];

  return (
    <section className="panel space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Network size={17} className="text-accent" />
            <h2 className="text-sm font-semibold text-ink">Deterministic Intelligence &amp; Baselines</h2>
          </div>
          <p className="mt-1 text-xs text-muted">
            Rule-based bottleneck analysis, statistical anomaly detection, and same-target comparisons.
          </p>
        </div>
        <AssessmentBadge assessment={intelligence.assessment} />
      </div>

      {intelligence.error && (
        <p role="status" className="rounded-lg border border-amber-400/30 bg-amber-400/10 p-3 text-xs text-amber-400">
          {intelligence.error}
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <FindingCard
          title="Potential bottlenecks"
          icon={AlertTriangle}
          items={bottlenecks}
          warning
          emptyText="No measured value exceeded its configured threshold."
        />
        <FindingCard
          title="Statistical anomalies"
          icon={AlertTriangle}
          items={anomalies}
          emptyText="Anomaly detection compares against >= 3 earlier same-target measurements."
        />
      </div>

      <NetworkPath path={intelligence.networkPath} />
      <ComparisonTable comparison={intelligence.comparison} />
      <PerformanceTrend trend={intelligence.trend} targetUrl={intelligence.targetUrl} />

      <section className="panel-inset p-4">
        <h3 className="mb-3 text-xs font-semibold text-ink">Deterministic Root-Cause Candidates</h3>
        <div className="space-y-3">
          {rootCauses.map((cause, index) => (
            <article key={`${cause.category}-${index}`} className="border-t border-line pt-3 first:border-0 first:pt-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-medium text-ink">{cause.issue}</p>
                {cause.severity && (
                  <span className="rounded border border-line px-1.5 py-0.5 text-[9px] text-muted">
                    Severity: {cause.severity}
                  </span>
                )}
                {cause.confidence && (
                  <span className="rounded border border-line px-1.5 py-0.5 text-[9px] text-accent">
                    Confidence: {cause.confidence}
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-subtle">{cause.evidence}</p>
              <p className="mt-1 text-[11px] leading-relaxed text-muted">{cause.explanation}</p>
              {cause.nextStep && (
                <p className="mt-1 text-[11px] leading-relaxed text-accent">Next: {cause.nextStep}</p>
              )}
            </article>
          ))}
        </div>
      </section>
    </section>
  );
}
