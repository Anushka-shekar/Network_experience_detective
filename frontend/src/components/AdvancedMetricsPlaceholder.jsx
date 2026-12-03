import { Activity, Compass, Network, Radio } from "lucide-react";

const metrics = [
  { label: "DNS resolution", icon: Compass },
  { label: "Packet loss", icon: Radio },
  { label: "Ping / latency", icon: Activity },
  { label: "Network hops", icon: Network }
];

export default function AdvancedMetricsPlaceholder() {
  return (
    <section className="panel p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-white">Advanced network metrics</p>
          <p className="mt-1.5 text-xs text-muted">
            Reserved for future diagnosis capabilities.
          </p>
        </div>
        <span className="rounded-md border border-line px-2.5 py-1 text-[10px] text-muted">
          Not measured in Phase 1
        </span>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {metrics.map(({ label, icon: Icon }) => (
          <div
            key={label}
            className="flex items-center gap-2.5 rounded-lg border border-dashed border-line bg-[#0c1220]/50 px-3 py-3"
          >
            <Icon size={15} className="shrink-0 text-[#657188]" />
            <span className="text-xs text-[#8d99ad]">{label}</span>
            <span className="ml-auto text-[10px] text-[#657188]">—</span>
          </div>
        ))}
      </div>
    </section>
  );
}