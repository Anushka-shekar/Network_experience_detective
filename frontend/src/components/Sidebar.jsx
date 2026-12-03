import {
  Activity,
  ChevronDown,
  CircleHelp,
  Clock3,
  LayoutDashboard,
  Plus,
  Settings2,
  ShieldCheck
} from "lucide-react";

const navigation = [
  { label: "Dashboard", icon: LayoutDashboard, view: "dashboard" },
  { label: "New Diagnosis", icon: Plus, view: "new" },
  { label: "History", icon: Clock3, view: "history" },
  { label: "Settings", icon: Settings2, view: "settings" }
];

export default function Sidebar({ activeView, onNavigate, backendOnline }) {
  return (
    <aside className="flex w-full shrink-0 flex-col border-b border-line bg-[#0d1322] lg:min-h-screen lg:w-[246px] lg:border-b-0 lg:border-r">
      <div className="flex items-center justify-between px-5 py-5 lg:px-6 lg:py-7">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-accent/20 bg-accent/10 text-accent">
            <Activity size={21} />
          </div>
          <div>
            <p className="text-sm font-semibold tracking-tight text-white">NED</p>
            <p className="mt-0.5 text-[10px] uppercase tracking-[0.18em] text-muted">
              Network tools
            </p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Workspace menu"
          className="hidden rounded-lg p-2 text-muted hover:bg-white/5 lg:block"
        >
          <ChevronDown size={16} />
        </button>
      </div>

      <div className="px-4 pb-4 lg:px-4">
        <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#68748a]">
          Workspace
        </p>
        <nav aria-label="Main navigation" className="flex gap-1 overflow-x-auto lg:flex-col">
          {navigation.map(({ label, icon: Icon, view }) => (
            <button
              type="button"
              key={view}
              onClick={() => onNavigate(view)}
              className={`flex min-w-max items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition ${
                activeView === view
                  ? "bg-white/[0.07] font-medium text-white"
                  : "text-[#9aa5b8] hover:bg-white/[0.04] hover:text-white"
              }`}
            >
              <Icon
                size={17}
                className={activeView === view ? "text-accent" : "text-[#7e8aa0]"}
              />
              {label}
              {view === "history" && (
                <span className="ml-auto hidden rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-muted lg:inline">
                  local
                </span>
              )}
            </button>
          ))}
        </nav>
      </div>

      <div className="mt-auto hidden px-4 pb-5 lg:block">
        <div className="mb-4 rounded-xl border border-line bg-white/[0.025] p-3">
          <div className="mb-2 flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                backendOnline ? "bg-accent shadow-glow" : "bg-rose-400"
              }`}
            />
            <span className="text-xs font-medium text-slate-200">
              {backendOnline ? "API connected" : "API unavailable"}
            </span>
          </div>
          <p className="text-[11px] leading-relaxed text-muted">
            {backendOnline
              ? "Diagnosis service is responding."
              : "Start the backend to run diagnoses."}
          </p>
        </div>

        <div className="flex items-center gap-3 border-t border-line pt-4">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1c2940] text-accent">
            <ShieldCheck size={17} />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-medium text-slate-200">Local workspace</p>
            <p className="mt-0.5 text-[10px] text-muted">Phase 1 monitor</p>
          </div>
          <CircleHelp size={15} className="text-muted" />
        </div>
      </div>
    </aside>
  );
}