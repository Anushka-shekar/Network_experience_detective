import InfoTooltip from "./InfoTooltip";

export default function MetricCard({
  label,
  value,
  detail,
  tooltip,
  icon: Icon,
  accent = "mint",
  loading = false
}) {
  const accentClasses = {
    mint: "bg-emerald-400/10 text-emerald-400",
    blue: "bg-sky-400/10 text-sky-400",
    violet: "bg-violet-400/10 text-violet-400",
    amber: "bg-amber-400/10 text-amber-400",
    rose: "bg-rose-400/10 text-rose-400"
  };

  if (loading) {
    return (
      <article className="panel animate-pulse p-4 sm:p-5">
        <div className="h-3 w-24 rounded bg-line" />
        <div className="mt-4 h-7 w-20 rounded bg-line" />
        <div className="mt-3 h-2.5 w-32 rounded bg-line" />
      </article>
    );
  }

  return (
    <article className="panel p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center text-xs font-medium text-muted">
            <span className="truncate">{label}</span>
            {tooltip && <InfoTooltip text={tooltip} />}
          </p>
          <p className="mt-2.5 text-2xl font-semibold tracking-tight text-ink">{value}</p>
        </div>
        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
            accentClasses[accent] || accentClasses.mint
          }`}
        >
          <Icon size={17} />
        </div>
      </div>
      <p className="mt-2.5 text-[11px] text-muted">{detail}</p>
    </article>
  );
}
