import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  CircleHelp,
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
  const tone = assessment?.includes("Significant")
    ? "border-rose-400/20 bg-rose-400/10 text-rose-200"
    : assessment?.includes("Potential")
      ? "border-amber-400/20 bg-amber-400/10 text-amber-200"
      : "border-accent/20 bg-accent/10 text-accent";

  return (
    <span className={`rounded-full border px-2.5 py-1 text-[10px] ${tone}`}>
      {assessment || "Assessment unavailable"}
    </span>
  );
}

function StatusIcon({ value }) {
  if (value === "improved") return <ArrowDown size={13} className="text-accent" />;
  if (value === "degraded") return <ArrowUp size={13} className="text-rose-300" />;
  if (value === "stable") return <CheckCircle2 size={13} className="text-sky-300" />;
  return <CircleHelp size={13} className="text-muted" />;
}

function FindingCard({ title, icon: Icon, items, emptyText, warning = false }) {
  return (
    <section className="rounded-xl border border-line bg-[#0c1220]/60 p-4">
      <div className="mb-3 flex items-center gap-2">
        <Icon size={15} className={warning ? "text-amber-300" : "text-accent"} />
        <h3 className="text-xs font-semibold text-slate-100">{title}</h3>
        <span className="ml-auto rounded-md border border-line px-1.5 py-0.5 text-[10px] text-muted">
          {items.length}
        </span>
      </div>

      {items.length ? (
        <div className="space-y-3">
          {items.map((item, index) => (
            <article key={`${item.category || item.issue}-${index}`} className="border-t border-line pt-3 first:border-0 first:pt-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-medium text-slate-100">{item.issue}</p>
                {item.severity && (
                  <span className="rounded border border-line px-1.5 py-0.5 text-[9px] text-muted">
                    {item.severity}
                  </span>
                )}
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-300">{item.evidence}</p>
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
    <section className="rounded-xl border border-line bg-[#0c1220]/60 p-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <GitBranch size={15} className="text-sky-300" />
        <h3 className="text-xs font-semibold text-slate-100">Network path observations</h3>
        <span className="ml-auto text-[10px] text-muted">
          Destination: {path?.destinationIp || "Unavailable"}
        </span>
      </div>

      <p className="mb-3 text-[10px] text-muted">
        {path?.respondingHopCount ?? 0} responding · {path?.timedOutHopCount ?? 0} timed out ·{" "}
        {path?.destinationResponded === true
          ? "destination responded"
          : path?.destinationResponded === false
            ? "destination response not confirmed"
            : "reachability unavailable"}
      </p>

      {observations.length ? (
        <ul className="space-y-2">
          {observations.map((item, index) => (
            <li key={`${item.type}-${index}`} className="text-[11px] leading-relaxed text-slate-300">
              <span className={item.severity === "High" ? "text-rose-300" : "text-sky-300"}>• </span>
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

function PerformanceTrend({ trend }) {
  const data = Array.isArray(trend) ? trend : [];
  const hasAnyValues = data.some((record) =>
    ["dnsMs", "tcpMs", "tlsMs", "ttfbMs", "totalHttpMs"].some(
      (key) => typeof record[key] === "number" && Number.isFinite(record[key])
    )
  );

  return (
    <section className="rounded-xl border border-line bg-[#0c1220]/60 p-4">
      <div className="mb-3">
        <h3 className="text-xs font-semibold text-slate-100">Historical performance trend</h3>
        <p className="mt-1 text-[10px] text-muted">
          Actual same-target session records. Missing values remain gaps.
        </p>
      </div>

      {!hasAnyValues ? (
        <div className="flex h-[180px] items-center justify-center text-xs text-muted">
          More same-target diagnoses are needed for a trend.
        </div>
      ) : (
        <>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#222c40" strokeDasharray="3 5" vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#8490a6", fontSize: 9 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(value, index) => `#${index + 1}`}
                />
                <YAxis tick={{ fill: "#8490a6", fontSize: 9 }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    background: "#11182a",
                    border: "1px solid #303b50",
                    borderRadius: 9,
                    color: "#edf1f8",
                    fontSize: 10
                  }}
                  formatter={(value, name) => [
                    value == null ? "Unavailable" : `${value} ms`,
                    name
                  ]}
                  labelFormatter={(label) => label}
                />
                <Line dataKey="dnsMs" name="DNS" stroke="#72e0c0" connectNulls={false} dot={false} />
                <Line dataKey="tcpMs" name="TCP" stroke="#60a5fa" connectNulls={false} dot={false} />
                <Line dataKey="tlsMs" name="TLS" stroke="#c084fc" connectNulls={false} dot={false} />
                <Line dataKey="ttfbMs" name="TTFB" stroke="#fbbf24" connectNulls={false} dot={false} />
                <Line dataKey="totalHttpMs" name="Total HTTP" stroke="#fb7185" connectNulls={false} dot />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-2 flex flex-wrap gap-3 text-[9px]">
            <span className="text-[#72e0c0]">● DNS</span>
            <span className="text-[#60a5fa]">● TCP</span>
            <span className="text-[#c084fc]">● TLS</span>
            <span className="text-[#fbbf24]">● TTFB</span>
            <span className="text-[#fb7185]">● Total HTTP</span>
          </div>
        </>
      )}
    </section>
  );
}

function ComparisonTable({ comparison }) {
  const rows = comparison?.metrics || [];

  return (
    <section className="overflow-hidden rounded-xl border border-line bg-[#0c1220]/60">
      <div className="border-b border-line px-4 py-3">
        <h3 className="text-xs font-semibold text-slate-100">Previous diagnosis comparison</h3>
        <p className="mt-1 text-[10px] text-muted">
          {comparison?.recordsCompared
            ? `Compared with the latest of ${comparison.recordsCompared} earlier same-target record(s).`
            : "A comparison appears after another diagnosis of this URL."}
        </p>
      </div>

      {rows.length ? (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-xs">
            <thead className="text-[10px] uppercase text-muted">
              <tr>
                <th className="px-4 py-3">Measurement</th>
                <th className="px-4 py-3">Previous</th>
                <th className="px-4 py-3">Current</th>
                <th className="px-4 py-3">Change</th>
                <th className="px-4 py-3">Trend</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((row) => (
                <tr key={row.metric}>
                  <td className="px-4 py-3 text-slate-200">{row.label}</td>
                  <td className="px-4 py-3 text-slate-300">
                    {row.previous == null ? "Unavailable" : `${row.previous}${row.unit}`}
                  </td>
                  <td className="px-4 py-3 text-slate-300">
                    {row.current == null ? "Unavailable" : `${row.current}${row.unit}`}
                  </td>
                  <td className="px-4 py-3 text-slate-300">
                    {row.change == null ? "—" : `${row.change > 0 ? "+" : ""}${row.change}${row.unit}`}
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1.5 capitalize text-slate-300">
                      {/* <StatusIcon value={row.assessment} /> */}
                      {row.assessment}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="px-4 py-4 text-[11px] text-muted">
          No earlier same-target measurements are available in this session.
        </p>
      )}
    </section>
  );
}

export default function NetworkIntelligence({ intelligence }) {
  if (!intelligence) {
    return (
      <section className="panel p-5">
        <div className="flex items-center gap-2">
          <Network size={17} className="text-accent" />
          <h2 className="text-sm font-semibold text-white">Network intelligence</h2>
        </div>
        <p className="mt-2 text-xs text-muted">
          Run a diagnosis to analyze measurements and compare this target with earlier session results.
        </p>
      </section>
    );
  }

  const bottlenecks = intelligence.bottlenecks || [];
  const anomalies = intelligence.anomalies || [];
  const rootCauses = intelligence.rootCauses || [];

  return (
    <section className="panel space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Network size={17} className="text-accent" />
            <h2 className="text-sm font-semibold text-white">Network intelligence</h2>
          </div>
          <p className="mt-1.5 text-xs text-muted">
            Deterministic analysis of actual measurements and same-target history.
          </p>
        </div>
        <AssessmentBadge assessment={intelligence.assessment} />
      </div>

      {intelligence.error && (
        <p role="status" className="rounded-lg border border-amber-400/20 bg-amber-400/[0.06] p-3 text-xs text-amber-200">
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
          title="Measurement anomalies"
          icon={AlertTriangle}
          items={anomalies}
          emptyText={`Anomaly detection requires at least ${intelligence.thresholds ? "the configured minimum" : "several"} previous same-target measurements.`}
        />
      </div>

      <NetworkPath path={intelligence.networkPath} />

      <ComparisonTable comparison={intelligence.comparison} />

      <PerformanceTrend trend={intelligence.trend} />

      <section className="rounded-xl border border-line bg-[#0c1220]/60 p-4">
        <h3 className="mb-3 text-xs font-semibold text-slate-100">Evidence-based diagnosis</h3>
        <div className="space-y-3">
          {rootCauses.map((cause, index) => (
            <article key={`${cause.category}-${index}`} className="border-t border-line pt-3 first:border-0 first:pt-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-medium text-slate-100">{cause.issue}</p>
                <span className="rounded border border-line px-1.5 py-0.5 text-[9px] text-muted">
                  {cause.severity}
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-300">{cause.evidence}</p>
              <p className="mt-1 text-[11px] leading-relaxed text-muted">{cause.explanation}</p>
              {cause.nextStep && (
                <p className="mt-1 text-[11px] leading-relaxed text-accent">Next: {cause.nextStep}</p>
              )}
            </article>
          ))}
        </div>
      </section>

      {intelligence.notes?.length > 0 && (
        <ul className="space-y-1 text-[10px] leading-relaxed text-muted">
          {intelligence.notes.map((note, index) => <li key={index}>• {note}</li>)}
        </ul>
      )}
    </section>
  );
}

//function StatusIcon({ value }) {
  //if (value === "improved") return <ArrowDown size={13} className="text-accent" />;
 // if (value === "degraded") return <ArrowUp size={13} className="text-rose-300" />;
  //if (value === "stable") return <CheckCircle2 size={13} className="text-sky-300" />;
  //return <CircleHelp size={13} className="text-muted" />;
//}