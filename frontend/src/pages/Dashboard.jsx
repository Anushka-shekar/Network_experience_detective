import { RefreshCw } from "lucide-react";
import AiAssistantPanel from "../components/AiAssistantPanel";
import AiDiagnosticsPanel from "../components/AiDiagnosticsPanel";
import DiagnosisForm from "../components/DiagnosisForm";
import DiagnosisResult from "../components/DiagnosisResult";
import InvestigationProgress from "../components/InvestigationProgress";
import NetworkIntelligence from "../components/NetworkIntelligence";
import AiAssistantPage from "./AiAssistantPage";
import HistoryPage from "./HistoryPage";
import LearnNedPage from "./LearnNedPage";
import MonitoringPage from "./MonitoringPage";
import OverviewPage from "./OverviewPage";

const VIEW_TITLES = {
  dashboard: {
    badge: "Network Observability",
    title: "Observability Overview",
    subtitle: "Historical baselines, performance trends, bottlenecks, and AI diagnostic summaries."
  },
  investigate: {
    badge: "Active Diagnostics",
    title: "URL & Endpoint Investigation",
    subtitle: "Inspect DNS, TCP, TLS, HTTP/2, CDN caching, route hops, browser vs server telemetry, and AI reasoning."
  },
  history: {
    badge: "Audit & Comparison",
    title: "Diagnosis History & Diff",
    subtitle: "Search stored investigations, compare two runs side-by-side, and export reports."
  },
  monitoring: {
    badge: "Continuous Detection",
    title: "Predictive Monitoring & Anomalies",
    subtitle: "Schedule recurring checks and review statistical baseline deviations."
  },
  learn: {
    badge: "Learning Center",
    title: "Learn NED & Computer Networks",
    subtitle: "Understand how NED investigates slow applications, core networking concepts, and how to read results."
  },
  assistant: {
    badge: "Conversational AI",
    title: "NED AI Assistant",
    subtitle: "Ask dynamic follow-up questions about an active investigation or learn Computer Networks interactively."
  },
  settings: {
    badge: "Platform Configuration",
    title: "Diagnostics & AI Configuration",
    subtitle: "Threshold defaults, AI provider status, SSRF rules, and telemetry notes."
  }
};

export default function Dashboard({
  activeView,
  aiStatus,
  backendOnline,
  dashboardFilters,
  dashboardLoading,
  dashboardStats,
  historyRefreshToken,
  investigating,
  investigationError,
  jobMeta,
  latestResult,
  loading,
  networkHealth,
  stageState,
  onAnalyze,
  onAskAi,
  onCancelInvestigation,
  onFiltersChange,
  onNavigate,
  onOpenDiagnosis,
  onOpenDiagnosisById,
  onRetryHealth,
  onRunAiInvestigation
}) {
  const meta = VIEW_TITLES[activeView] || VIEW_TITLES.dashboard;

  return (
    <main className="min-w-0 flex-1">
      <header className="no-print flex flex-wrap items-center justify-between gap-4 border-b border-line px-5 py-3.5 sm:px-8 lg:px-10">
        <p className="text-[11px] uppercase tracking-[0.18em] text-muted">
          NED / {activeView}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRetryHealth}
            className="inline-flex items-center gap-1.5 rounded-full border border-line bg-elevated px-3 py-1.5 text-[11px] text-subtle transition hover:border-accent/40 hover:text-ink"
          >
            <RefreshCw size={12} />
            Refresh health
          </button>
        </div>
      </header>

      <div className="mx-auto max-w-[1440px] px-5 py-6 sm:px-8 sm:py-8 lg:px-10">
        <div className="mb-6">
          <span className="rounded-md border border-accent/25 bg-accent/10 px-2.5 py-1 text-[10px] font-medium uppercase tracking-wider text-accent">
            {meta.badge}
          </span>
          <h1 className="mt-2.5 text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">
            {meta.title}
          </h1>
          <p className="mt-1 text-sm text-muted">{meta.subtitle}</p>
        </div>

        {!backendOnline && (
          <div role="status" className="mb-5 rounded-xl border border-rose-400/30 bg-rose-400/10 p-3.5 text-xs text-rose-400">
            Backend API is currently unreachable. Start the Express server on port 5000 to run live diagnostics and load persisted history.
          </div>
        )}

        {activeView === "dashboard" && (
          <OverviewPage
            stats={dashboardStats}
            loading={dashboardLoading}
            filters={dashboardFilters}
            onFiltersChange={onFiltersChange}
            networkHealth={networkHealth}
            onSelectDiagnosis={onOpenDiagnosisById}
            onStartNew={() => onNavigate("investigate")}
          />
        )}

        {activeView === "investigate" && (
          <div className="space-y-5">
            <DiagnosisForm
              onAnalyze={onAnalyze}
              loading={loading}
              initialUrl={latestResult?.targetUrl || ""}
            />
            <InvestigationProgress
              stageState={stageState}
              active={loading}
              jobMeta={jobMeta}
              diagnosis={latestResult}
              onCancel={onCancelInvestigation}
            />
            <AiDiagnosticsPanel
              diagnosis={latestResult}
              onRunInvestigation={onRunAiInvestigation}
              investigating={investigating}
              investigationError={investigationError}
            />
            <div className="grid gap-5 xl:grid-cols-3">
              <div className="space-y-5 xl:col-span-2">
                <DiagnosisResult result={latestResult} onAskAi={onAskAi} />
                <NetworkIntelligence intelligence={latestResult?.intelligence} />
              </div>
              <div className="xl:col-span-1">
                <div className="xl:sticky xl:top-6">
                  <AiAssistantPanel diagnosis={latestResult} />
                </div>
              </div>
            </div>
          </div>
        )}

        {activeView === "history" && (
          <HistoryPage
            onOpenDiagnosis={onOpenDiagnosis}
            refreshToken={historyRefreshToken}
          />
        )}

        {activeView === "monitoring" && (
          <MonitoringPage onOpenDiagnosisById={onOpenDiagnosisById} />
        )}

        {activeView === "learn" && (
          <LearnNedPage onNavigate={onNavigate} />
        )}

        {activeView === "assistant" && (
          <AiAssistantPage
            aiStatus={aiStatus}
            activeDiagnosis={latestResult}
            onSelectDiagnosis={onOpenDiagnosis}
            onNavigate={onNavigate}
          />
        )}

        {activeView === "settings" && (
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="panel space-y-3 p-5">
              <h2 className="text-sm font-semibold text-ink">AI Provider Integration</h2>
              <p className="text-xs leading-relaxed text-muted">
                Active mode:{" "}
                <strong className="text-ink">
                  {aiStatus?.configured ? `${aiStatus.provider} (${aiStatus.model || "default"})` : "Deterministic Evidence Engine"}
                </strong>
              </p>
              <p className="text-xs leading-relaxed text-muted">
                {aiStatus?.message ||
                  "Configure AI_PROVIDER (openai, gemini, or ollama), AI_MODEL, and provider API keys in backend/.env."}
              </p>
            </section>

            <section className="panel space-y-3 p-5">
              <h2 className="text-sm font-semibold text-ink">Thresholds, Security &amp; Persistence</h2>
              <ul className="space-y-1.5 text-xs text-muted">
                <li>• Default thresholds: DNS 150ms, TCP 200ms, TLS 250ms, TTFB 500ms, HTTP 3000ms, Loss 2%, Jitter 30ms.</li>
                <li>• Override thresholds in <code className="font-mono-ui text-ink">backend/.env</code> with <code className="font-mono-ui text-ink">NED_THRESHOLD_*</code> and <code className="font-mono-ui text-ink">NED_ANOMALY_*</code>.</li>
                <li>• SSRF protection blocks localhost, private/reserved IPv4 &amp; IPv6 ranges, and pins resolved IPs during probes.</li>
                <li>• All diagnostic runs, alerts, monitors, and assistant conversations persist in SQLite (<code className="font-mono-ui text-ink">backend/data/ned.sqlite</code>).</li>
              </ul>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
