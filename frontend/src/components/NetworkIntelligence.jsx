import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  CircleHelp,
  GitBranch,
  Network
} from "lucide-react";

function MetricValue({ value, unit }) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return <span className="text-muted">Unavailable</span>;
  }

  return <span className="font-mono-ui text-slate-100">{value}{unit}</span>;
}

function ComparisonIcon({ assessment }) {
  if (assessment === "improved") return <ArrowDown size={14} className="text-accent" />;
  if (assessment === "worsened") return <ArrowUp size={14} className="text-rose-300" />;
  if (assessment === "stable") return <CheckCircle2 size={14} className="text-sky-300" />;
  return <CircleHelp size={14} className="text-muted" />;
}

function FindingList({ title, emptyText, items, icon: Icon, tone = "default" }) {
  return (
    <section className="rounded-xl border border-line bg-[#0c1220]/60 p-4">
      <div className="mb-3 flex items-center gap-2">
        <Icon size={15} className={tone === "warning" ? "text-amber-300" : "text-accent"} />
        <h3 className="text-xs font-semibold text-slate-100">{title}</h3>
        <span className="ml-auto rounded-md border border-line px-1.5 py-0.5 text-[10px] text-muted">
          {items.length}
        </span>
      </div>

      {items.length ? (
        <div className="space-y-3">
          {items.map((item, index) => (
            <article
              key={`${item.metric || item.issue}-${index}`}
              className="border-t border-line pt-3 first:border-0 first:pt-0"
            >
              <p className={`text-xs font-medium ${tone === "warning" ? "text-amber-200" : "text-slate-100"}`}>
                {item.issue}
              </p>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
                {item.evidence}
              </p>
              {item.explanation && (
                <p className="mt-1 text-[11px] leading-relaxed text-muted">
                  {item.explanation}
                </p>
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

  const path = intelligence.networkPath || {};
  const observations = path.observations || [];
  const comparisons = intelligence.comparison?.metrics || [];

  return (
    <section className="panel space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Network size={17} className="text-accent" />
            <h2 className="text-sm font-semibold text-white">Network intelligence</h2>
          </div>
          <p className="mt-1.5 text-xs text-muted">
            Deterministic analysis of measured diagnostics and same-session history.
          </p>
        </div>
        <span className="rounded-full border border-line bg-white/[0.03] px-2.5 py-1 text-[10px] text-slate-300">
          {intelligence.assessment || "Assessment unavailable"}
        </span>
      </div>

      {intelligence.error && (
        <p role="status" className="rounded-lg border border-amber-400/20 bg-amber-400/[0.06] p-3 text-xs text-amber-200">
          {intelligence.error}
        </p>
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        <FindingList
          title="Potential bottlenecks"
          emptyText="No measured value exceeded its configured threshold."
          items={intelligence.bottlenecks || []}
          icon={AlertTriangle}
          tone="warning"
        />
        <FindingList
          title="Measurement anomalies"
          emptyText="No anomaly was detected. Anomaly detection needs enough previous same-target measurements."
          items={intelligence.anomalies || []}
          icon={ActivityIcon}
        />
      </div>

      <section className="rounded-xl border border-line bg-[#0c1220]/60 p-4">
        <div className="mb-3 flex items-center gap-2">
          <GitBranch size={15} className="text-sky-300" />
          <h3 className="text-xs font-semibold text-slate-100">Network path observations</h3>
          <span className="ml-auto text-[10px] text-muted">
            Destination {path.destinationIp || "unavailable"}
          </span>
        </div>

        <p className="mb-3 text-[10px] text-muted">
          {path.respondingHopCount ?? 0} responding hops · {path.timedOutHopCount ?? 0} timed-out hops
        </p>

        {observations.length ? (
          <ul className="space-y-2">
            {observations.map((item, index) => (
              <li key={`${item.type}-${index}`} className="text-[11px] leading-relaxed text-slate-300">
                <span className="mr-1.5 text-sky-300">•</span>
                {item.evidence}
                {item.explanation ? ` ${item.explanation}` : ""}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[11px] text-muted">No path observations are available.</p>
        )}
      </section>

      <section className="overflow-hidden rounded-xl border border-line bg-[#0c1220]/60">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
          <div>
            <h3 className="text-xs font-semibold text-slate-100">Historical performance comparison</h3>
            <p className="mt-1 text-[10px] text-muted">
              {intelligence.comparison?.recordsConsidered
                ? `Compared with ${intelligence.comparison.recordsConsidered} earlier same-target session record(s).`
                : "A comparison appears after an earlier diagnosis of the same URL."}
            </p>
          </div>
          {intelligence.comparison?.comparedWithTimestamp && (
            <span className="text-[10px] text-muted">
              Previous: {new Date(intelligence.comparison.comparedWithTimestamp).toLocaleString()}
            </span>
          )}
        </div>

        {comparisons.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-xs">
              <thead className="text-[10px] uppercase text-muted">
                <tr>
                  <th className="px-4 py-3">Measurement</th>
                  <th className="px-4 py-3">Previous</th>
                  <th className="px-4 py-3">Current</th>
                  <th className="px-4 py-3">Change</th>
                  <th className="px-4 py-3">Assessment</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {comparisons.map((item) => (
                  <tr key={item.metric}>
                    <td className="px-4 py-3 text-slate-200">{item.label}</td>
                    <td className="px-4 py-3">
                      <MetricValue value={item.previous} unit={item.unit} />
                    </td>
                    <td className="px-4 py-3">
                      <MetricValue value={item.current} unit={item.unit} />
                    </td>
                    <td className="px-4 py-3 text-slate-300">
                      {item.change === null ? "—" : `${item.change > 0 ? "+" : ""}${item.change}${item.unit}`}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1.5 capitalize text-slate-300">
                        <ComparisonIcon assessment={item.assessment} />
                        {item.assessment}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="px-4 py-4 text-[11px] text-muted">
            No earlier diagnosis of this target is available in this browser session.
          </p>
        )}
      </section>

      {intelligence.notes?.length > 0 && (
        <ul className="space-y-1 text-[10px] leading-relaxed text-muted">
          {intelligence.notes.map((note, index) => <li key={index}>• {note}</li>)}
        </ul>
      )}
    </section>
  );
}

function ActivityIcon(props) {
  return <AlertTriangle {...props} />;
}