export default function MetricCard({
  label,
  value,
  detail,
  icon: Icon,
  accent = "mint"
}) {
  const accentClasses = {
    mint: "bg-accent/10 text-accent",
    blue: "bg-sky-400/10 text-sky-300",
    violet: "bg-violet-400/10 text-violet-300",
    amber: "bg-amber-400/10 text-amber-300"
  };

  return (
    <article className="panel p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-muted">{label}</p>
          <p className="mt-3 text-2xl font-semibold tracking-tight text-white">{value}</p>
        </div>
        <div
          className={`flex h-9 w-9 items-center justify-center rounded-lg ${
            accentClasses[accent] || accentClasses.mint
          }`}
        >
          <Icon size={17} />
        </div>
      </div>
      <p className="mt-3 text-[11px] text-[#7f8ba0]">{detail}</p>
    </article>
  );
}