import {
  Activity,
  BellRing,
  BookOpen,
  Bot,
  Clock3,
  Cpu,
  LayoutDashboard,
  Moon,
  Search,
  Settings2,
  Sun
} from "lucide-react";

const navigation = [
  { label: "Overview", icon: LayoutDashboard, view: "dashboard" },
  { label: "Investigate", icon: Search, view: "investigate" },
  { label: "History & Compare", icon: Clock3, view: "history" },
  { label: "Monitoring", icon: BellRing, view: "monitoring" },
  { label: "Learn NED", icon: BookOpen, view: "learn" },
  { label: "AI Assistant", icon: Bot, view: "assistant" },
  { label: "Settings", icon: Settings2, view: "settings" }
];

export default function Sidebar({
  activeView,
  onNavigate,
  backendOnline,
  aiStatus,
  theme,
  onToggleTheme
}) {
  return (
    <aside
      style={{ backgroundColor: "var(--bg-sidebar)" }}
      className="no-print flex w-full shrink-0 flex-col border-b border-line lg:min-h-screen lg:w-[252px] lg:border-b-0 lg:border-r"
    >
      <div className="flex items-center justify-between px-5 py-4 lg:px-6 lg:py-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-accent/30 bg-accent/10 text-accent">
            <Activity size={20} />
          </div>
          <div>
            <p className="text-sm font-semibold tracking-tight text-ink">NED</p>
            <p className="mt-0.5 text-[10px] uppercase tracking-[0.18em] text-muted">
              Observability
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
          className="rounded-lg border border-line p-2 text-muted transition hover:bg-elevated hover:text-ink"
        >
          {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
        </button>
      </div>

      <div className="px-4 pb-4">
        <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted">
          Platform
        </p>
        <nav aria-label="Main navigation" className="flex gap-1 overflow-x-auto lg:flex-col">
          {navigation.map(({ label, icon: Icon, view }) => {
            const active = activeView === view;
            return (
              <button
                type="button"
                key={view}
                onClick={() => onNavigate(view)}
                aria-current={active ? "page" : undefined}
                className={`flex min-w-max items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm transition ${
                  active
                    ? "border border-accent/25 bg-accent/10 font-medium text-ink"
                    : "border border-transparent text-muted hover:bg-elevated hover:text-ink"
                }`}
              >
                <Icon size={17} className={active ? "text-accent" : "text-muted"} />
                <span>{label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      <div className="mt-auto hidden space-y-3 px-4 pb-5 lg:block">
        <div className="rounded-xl border border-line bg-elevated p-3">
          <div className="mb-1.5 flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                backendOnline ? "bg-accent shadow-glow" : "bg-rose-400"
              }`}
            />
            <span className="text-xs font-medium text-ink">
              {backendOnline ? "Engine API online" : "Engine API offline"}
            </span>
          </div>
          <p className="text-[11px] leading-relaxed text-muted">
            {backendOnline
              ? "SQLite persistence & diagnostic probes ready."
              : "Start the Express backend to run diagnostics."}
          </p>
        </div>

        <div className="rounded-xl border border-line bg-elevated p-3">
          <div className="mb-1 flex items-center gap-2">
            <Cpu size={14} className="text-accent" />
            <span className="text-xs font-medium text-ink">AI Diagnostics</span>
          </div>
          <p className="text-[11px] leading-relaxed text-muted">
            {aiStatus?.configured
              ? `Connected: ${aiStatus.provider} (${aiStatus.model || "default"})`
              : "Deterministic evidence engine active (LLM optional)."}
          </p>
        </div>
      </div>
    </aside>
  );
}
