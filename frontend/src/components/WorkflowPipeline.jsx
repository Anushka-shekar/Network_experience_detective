import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Circle,
  Compass,
  Flag,
  Layers,
  LoaderCircle,
  Lock,
  ShieldCheck,
  SkipForward,
  StopCircle,
  X,
  XCircle
} from "lucide-react";

const STATUS_META = {
  PENDING: {
    label: "PENDING",
    border: "border-line",
    bg: "bg-elevated",
    badge: "border-line bg-panel text-muted",
    iconColor: "text-muted",
    stroke: "#64748b"
  },
  RUNNING: {
    label: "RUNNING",
    border: "border-cyan-400/70 shadow-[0_0_20px_rgba(34,211,238,0.16)]",
    bg: "bg-cyan-500/[0.06]",
    badge: "border-cyan-400/40 bg-cyan-400/10 text-cyan-300",
    iconColor: "text-cyan-400",
    stroke: "#22d3ee"
  },
  SUCCESS: {
    label: "SUCCESS",
    border: "border-emerald-400/50",
    bg: "bg-emerald-500/[0.04]",
    badge: "border-emerald-400/40 bg-emerald-400/10 text-emerald-400",
    iconColor: "text-emerald-400",
    stroke: "#34d399"
  },
  WARNING: {
    label: "WARNING",
    border: "border-amber-400/50",
    bg: "bg-amber-500/[0.05]",
    badge: "border-amber-400/40 bg-amber-400/10 text-amber-400",
    iconColor: "text-amber-400",
    stroke: "#fbbf24"
  },
  FAILED: {
    label: "FAILED",
    border: "border-rose-400/60",
    bg: "bg-rose-500/[0.06]",
    badge: "border-rose-400/40 bg-rose-400/10 text-rose-400",
    iconColor: "text-rose-400",
    stroke: "#fb7185"
  },
  SKIPPED: {
    label: "SKIPPED",
    border: "border-line border-dashed opacity-75",
    bg: "bg-elevated/60",
    badge: "border-line bg-panel text-muted",
    iconColor: "text-muted",
    stroke: "#475569"
  }
};

function getMeta(status) {
  return STATUS_META[String(status || "PENDING").toUpperCase()] || STATUS_META.PENDING;
}

function StatusIcon({ status, size = 14 }) {
  const st = String(status || "PENDING").toUpperCase();
  if (st === "RUNNING") return <LoaderCircle size={size} className="animate-spin text-cyan-400" />;
  if (st === "SUCCESS") return <CheckCircle2 size={size} className="text-emerald-400" />;
  if (st === "WARNING") return <AlertTriangle size={size} className="text-amber-400" />;
  if (st === "FAILED") return <XCircle size={size} className="text-rose-400" />;
  if (st === "SKIPPED") return <SkipForward size={size} className="text-muted" />;
  return <Circle size={size - 1} className="text-muted" />;
}

function formatDuration(ms) {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return null;
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

function ArrowConnector({ sourceStatus, targetStatus }) {
  const src = String(sourceStatus || "PENDING").toUpperCase();
  const tgt = String(targetStatus || "PENDING").toUpperCase();
  const active = tgt === "RUNNING" || (src === "RUNNING");
  const color = tgt === "FAILED" || src === "FAILED"
    ? "#fb7185"
    : tgt === "WARNING"
      ? "#fbbf24"
      : active
        ? "#22d3ee"
        : src === "SUCCESS" || src === "WARNING"
          ? "#34d399"
          : "#475569";

  return (
    <div className="flex shrink-0 items-center self-center" aria-hidden="true">
      <svg width="38" height="24" viewBox="0 0 38 24" className="overflow-visible">
        <line
          x1="0"
          y1="12"
          x2="30"
          y2="12"
          stroke={color}
          strokeWidth="2"
          className={active ? "workflow-flow-active" : ""}
        />
        <polygon points="30,7 38,12 30,17" fill={color} />
      </svg>
    </div>
  );
}

function ForkConnector({ dnsStatus, branchAStatus, branchBStatus }) {
  const colorA = branchAStatus === "RUNNING"
    ? "#22d3ee"
    : branchAStatus === "FAILED"
      ? "#fb7185"
      : branchAStatus === "WARNING"
        ? "#fbbf24"
        : branchAStatus === "SUCCESS"
          ? "#34d399"
          : dnsStatus === "SUCCESS" || dnsStatus === "WARNING"
            ? "#34d399"
            : "#475569";

  const colorB = branchBStatus === "RUNNING"
    ? "#22d3ee"
    : branchBStatus === "FAILED"
      ? "#fb7185"
      : branchBStatus === "WARNING"
        ? "#fbbf24"
        : branchBStatus === "SUCCESS"
          ? "#34d399"
          : dnsStatus === "SUCCESS" || dnsStatus === "WARNING"
            ? "#34d399"
            : "#475569";

  return (
    <div className="flex shrink-0 items-center self-center" aria-hidden="true">
      <svg width="46" height="170" viewBox="0 0 46 170" className="overflow-visible">
        <path
          d="M 0 85 C 22 85, 22 36, 40 36"
          fill="none"
          stroke={colorA}
          strokeWidth="2"
          className={branchAStatus === "RUNNING" ? "workflow-flow-active" : ""}
        />
        <polygon points="38,31 46,36 38,41" fill={colorA} />

        <path
          d="M 0 85 C 22 85, 22 134, 40 134"
          fill="none"
          stroke={colorB}
          strokeWidth="2"
          className={branchBStatus === "RUNNING" ? "workflow-flow-active" : ""}
        />
        <polygon points="38,129 46,134 38,139" fill={colorB} />
      </svg>
    </div>
  );
}

function MergeConnector({ branchAStatus, branchBStatus, analysisStatus }) {
  const colorA = branchAStatus === "FAILED"
    ? "#fb7185"
    : branchAStatus === "WARNING"
      ? "#fbbf24"
      : branchAStatus === "SUCCESS"
        ? "#34d399"
        : branchAStatus === "RUNNING"
          ? "#22d3ee"
          : "#475569";

  const colorB = branchBStatus === "FAILED"
    ? "#fb7185"
    : branchBStatus === "WARNING"
      ? "#fbbf24"
      : branchBStatus === "SUCCESS"
        ? "#34d399"
        : branchBStatus === "RUNNING"
          ? "#22d3ee"
          : "#475569";

  const arrowColor = analysisStatus === "RUNNING"
    ? "#22d3ee"
    : analysisStatus === "SUCCESS"
      ? "#34d399"
      : analysisStatus === "FAILED"
        ? "#fb7185"
        : colorA;

  return (
    <div className="flex shrink-0 items-center self-center" aria-hidden="true">
      <svg width="46" height="170" viewBox="0 0 46 170" className="overflow-visible">
        <path
          d="M 0 36 C 22 36, 22 85, 38 85"
          fill="none"
          stroke={colorA}
          strokeWidth="2"
          className={analysisStatus === "RUNNING" ? "workflow-flow-active" : ""}
        />
        <path
          d="M 0 134 C 22 134, 22 85, 38 85"
          fill="none"
          stroke={colorB}
          strokeWidth="2"
          className={analysisStatus === "RUNNING" ? "workflow-flow-active" : ""}
        />
        <polygon points="38,80 46,85 38,90" fill={arrowColor} />
      </svg>
    </div>
  );
}

function WorkflowNodeCard({
  id,
  stepLabel,
  title,
  subtitle,
  icon: Icon,
  node,
  selected,
  onSelect,
  children,
  widthClass = "w-[214px]"
}) {
  const status = String(node?.status || "PENDING").toUpperCase();
  const meta = getMeta(status);
  const dur = formatDuration(node?.durationMs);

  return (
    <button
      type="button"
      onClick={() => onSelect(id)}
      aria-pressed={selected}
      className={`group relative flex shrink-0 flex-col rounded-xl border p-3.5 text-left transition ${widthClass} ${meta.border} ${meta.bg} ${
        selected ? "ring-2 ring-accent ring-offset-2 ring-offset-canvas" : "hover:border-accent/50"
      }`}
    >
      {status === "RUNNING" && (
        <span className="pointer-events-none absolute -right-1 -top-1 flex h-3 w-3">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-cyan-400 opacity-75" />
          <span className="relative inline-flex h-3 w-3 rounded-full bg-cyan-400" />
        </span>
      )}

      <div className="flex items-center justify-between gap-2">
        <span className="font-mono-ui text-[10px] uppercase tracking-wider text-muted">
          {stepLabel}
        </span>
        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-semibold ${meta.badge}`}>
          <StatusIcon status={status} size={11} />
          {meta.label}
        </span>
      </div>

      <div className="mt-2 flex items-center gap-2">
        <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line bg-panel ${meta.iconColor}`}>
          <Icon size={15} />
        </div>
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-ink">{title}</p>
          <p className="truncate text-[10px] text-muted">{subtitle}</p>
        </div>
      </div>

      {children && <div className="mt-2.5">{children}</div>}

      <div className="mt-2.5 flex items-center justify-between gap-2 border-t border-line/70 pt-2 text-[10px]">
        <span className="truncate text-subtle" title={node?.detail}>
          {node?.detail || "Waiting"}
        </span>
        {dur && (
          <span className="shrink-0 font-mono-ui text-muted">{dur}</span>
        )}
      </div>
    </button>
  );
}

function SubCheckPill({ label, node }) {
  const st = String(node?.status || "PENDING").toUpperCase();
  const meta = getMeta(st);
  return (
    <span
      title={`${label}: ${st}${node?.detail ? ` — ${node.detail}` : ""}`}
      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono-ui text-[9px] ${meta.badge}`}
    >
      <StatusIcon status={st} size={10} />
      {label}
    </span>
  );
}

function NodeInspector({ selectedId, nodes, diagnosis, jobMeta, onClose }) {
  if (!selectedId) return null;

  const titles = {
    network_health: "Node 1: Local & Internet Health",
    validation: "Node 2: URL & SSRF Validation",
    dns: "Node 3: DNS Investigation",
    network_diagnostics: "Branch A: Network Diagnostics",
    protocol_diagnostics: "Branch B: Protocol Diagnostics",
    analysis: "Node 4: Intelligence & AI Diagnosis",
    terminal: "Investigation Completion Summary"
  };

  const node = selectedId === "terminal"
    ? {
        status: jobMeta?.status === "FAILED"
          ? "FAILED"
          : jobMeta?.status === "PARTIAL_SUCCESS"
            ? "WARNING"
            : jobMeta?.status === "COMPLETED"
              ? "SUCCESS"
              : "RUNNING",
        detail: `Investigation ${jobMeta?.status || "RUNNING"}`,
        durationMs: jobMeta?.durationMs
      }
    : nodes?.[selectedId];

  const meta = getMeta(node?.status);

  return (
    <div className="mt-4 rounded-xl border border-line bg-elevated p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <div className="flex items-center gap-2">
          <StatusIcon status={node?.status} size={16} />
          <h4 className="text-xs font-semibold text-ink">{titles[selectedId] || selectedId}</h4>
          <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${meta.badge}`}>
            {meta.label}
          </span>
          {formatDuration(node?.durationMs) && (
            <span className="font-mono-ui text-[11px] text-muted">
              {formatDuration(node.durationMs)}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close node inspector"
          className="rounded-md p-1 text-muted hover:bg-panel hover:text-ink"
        >
          <X size={14} />
        </button>
      </div>

      <div className="mt-3 space-y-2 text-xs text-subtle">
        <p><strong className="text-ink">Status detail:</strong> {node?.detail || "—"}</p>
        {node?.error && (
          <p className={node?.status === "FAILED" ? "text-rose-400" : "text-amber-400"}>
            <strong>{node?.status === "FAILED" ? "Error:" : "Warning:"}</strong> {node.error}
          </p>
        )}

        {selectedId === "network_health" && diagnosis?.networkHealth && (
          <div className="grid gap-2 pt-1 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-line bg-panel p-2.5">
              <p className="text-[10px] uppercase text-muted">Overall Health</p>
              <p className="mt-1 font-medium text-ink">{diagnosis.networkHealth.status}</p>
            </div>
            <div className="rounded-lg border border-line bg-panel p-2.5">
              <p className="text-[10px] uppercase text-muted">Default Gateway</p>
              <p className="mt-1 font-mono-ui text-ink">
                {diagnosis.networkHealth.defaultGateway?.address || "Unavailable"}
              </p>
              <p className="mt-0.5 text-[10px] text-muted">
                {diagnosis.networkHealth.gatewayCheck?.reachable === true
                  ? "ICMP replied"
                  : diagnosis.networkHealth.gatewayCheck?.reachable === false
                    ? "No ICMP reply"
                    : "Not checked"}
              </p>
            </div>
            <div className="rounded-lg border border-line bg-panel p-2.5">
              <p className="text-[10px] uppercase text-muted">DNS Probe</p>
              <p className="mt-1 font-mono-ui text-ink">
                {diagnosis.networkHealth.dnsConnectivity?.ok
                  ? `${diagnosis.networkHealth.dnsConnectivity.durationMs} ms`
                  : "Failed"}
              </p>
            </div>
            <div className="rounded-lg border border-line bg-panel p-2.5">
              <p className="text-[10px] uppercase text-muted">Internet Checks</p>
              <p className="mt-1 font-mono-ui text-ink">
                {diagnosis.networkHealth.internetConnectivity?.successfulChecks ?? 0}/
                {diagnosis.networkHealth.internetConnectivity?.totalChecks ?? 0} passed
              </p>
            </div>
          </div>
        )}

        {selectedId === "dns" && diagnosis?.dns && (
          <div className="grid gap-2 pt-1 sm:grid-cols-3">
            <div className="rounded-lg border border-line bg-panel p-2.5">
              <p className="text-[10px] uppercase text-muted">IPv4 (A)</p>
              <p className="mt-1 font-mono-ui text-ink">
                {diagnosis.dns.ipv4?.length ? diagnosis.dns.ipv4.join(", ") : "None"}
              </p>
            </div>
            <div className="rounded-lg border border-line bg-panel p-2.5">
              <p className="text-[10px] uppercase text-muted">IPv6 (AAAA)</p>
              <p className="mt-1 font-mono-ui text-ink">
                {diagnosis.dns.ipv6?.length ? diagnosis.dns.ipv6.join(", ") : "None"}
              </p>
            </div>
            <div className="rounded-lg border border-line bg-panel p-2.5">
              <p className="text-[10px] uppercase text-muted">Cold / Warm DNS</p>
              <p className="mt-1 font-mono-ui text-ink">
                {diagnosis.dns.coldWarmComparison?.available
                  ? `${diagnosis.dns.coldWarmComparison.coldDurationMs} ms → ${diagnosis.dns.coldWarmComparison.warmDurationMs} ms`
                  : `${diagnosis.dns.durationMs ?? "—"} ms`}
              </p>
            </div>
          </div>
        )}

        {selectedId === "network_diagnostics" && (
          <div className="grid gap-2 pt-1 sm:grid-cols-2 lg:grid-cols-5">
            {["tcp", "tls", "http", "ping", "traceroute"].map((key) => {
              const sub = nodes?.[key];
              const m = getMeta(sub?.status);
              const subDur = formatDuration(sub?.durationMs);
              return (
                <div key={key} className="rounded-lg border border-line bg-panel p-2.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono-ui text-[10px] uppercase text-ink">{key}</span>
                    <span className={`rounded border px-1.5 py-0.5 text-[9px] ${m.badge}`}>
                      {m.label}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-muted">{sub?.detail || "—"}</p>
                  {subDur && (
                    <p className="mt-1 font-mono-ui text-[10px] text-subtle">Duration: {subDur}</p>
                  )}
                  {sub?.error && sub?.status === "FAILED" && (
                    <p className="mt-1 text-[10px] text-rose-400">{sub.error}</p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {selectedId === "protocol_diagnostics" && (
          <div className="grid gap-2 pt-1 sm:grid-cols-2">
            {["http2", "http3"].map((key) => {
              const sub = nodes?.[key];
              const m = getMeta(sub?.status);
              const protoData = diagnosis?.protocols?.[key];
              const subDur = formatDuration(sub?.durationMs);
              return (
                <div key={key} className="rounded-lg border border-line bg-panel p-2.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono-ui text-[10px] uppercase text-ink">{key}</span>
                    <span className={`rounded border px-1.5 py-0.5 text-[9px] ${m.badge}`}>
                      {m.label}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-muted">{sub?.detail || "—"}</p>
                  {subDur && key === "http2" && (
                    <p className="mt-1 font-mono-ui text-[10px] text-subtle">Duration: {subDur}</p>
                  )}
                  {protoData?.reason && (
                    <p className="mt-1 text-[10px] leading-snug text-subtle">{protoData.reason}</p>
                  )}
                  {key === "http3" && protoData?.altSvcHeader && (
                    <p className="mt-1 break-all font-mono-ui text-[10px] text-accent">
                      Alt-Svc: {protoData.altSvcHeader}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {selectedId === "analysis" && diagnosis?.intelligence && (
          <div className="space-y-2 rounded-lg border border-line bg-panel p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-medium text-ink">
                Assessment: {diagnosis.intelligence.assessment}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                {diagnosis.intelligence.healthScore?.available && (
                  <span className="rounded border border-accent/30 bg-accent/10 px-2 py-0.5 font-mono-ui text-accent">
                    Score {diagnosis.intelligence.healthScore.score}/100 ({diagnosis.intelligence.healthScore.grade})
                  </span>
                )}
                <span className="rounded border border-line bg-elevated px-2 py-0.5 text-muted">
                  {diagnosis.aiExplanation?.aiEnhanced
                    ? `LLM: ${diagnosis.aiExplanation.provider}`
                    : "Deterministic Evidence Engine"}
                </span>
              </div>
            </div>
            {diagnosis.intelligence.primaryBottleneck && (
              <p className="text-[11px] text-amber-400">
                Primary bottleneck: {diagnosis.intelligence.primaryBottleneck.issue} ({diagnosis.intelligence.primaryBottleneck.evidence})
              </p>
            )}
            {diagnosis.aiExplanation?.simpleExplanation && (
              <p className="text-subtle">{diagnosis.aiExplanation.simpleExplanation}</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default function WorkflowPipeline({
  stageState,
  active,
  jobMeta,
  diagnosis,
  onCancel
}) {
  const [selectedNodeId, setSelectedNodeId] = useState(null);
  const [elapsedMs, setElapsedMs] = useState(0);

  // Merge live stageState with persisted diagnosis.investigationMeta if viewing a saved run
  const nodes = Object.keys(stageState || {}).length
    ? stageState
    : diagnosis?.investigationMeta?.nodes || {};
  const effectiveJob = jobMeta?.status ? jobMeta : diagnosis?.investigationMeta || null;

  useEffect(() => {
    if (!active || !effectiveJob?.startedAt) {
      setElapsedMs(effectiveJob?.durationMs || 0);
      return;
    }
    const startMs = new Date(effectiveJob.startedAt).getTime();
    const tick = () => setElapsedMs(Math.max(0, Date.now() - startMs));
    tick();
    const id = window.setInterval(tick, 200);
    return () => window.clearInterval(id);
  }, [active, effectiveJob?.startedAt, effectiveJob?.durationMs]);

  if (!active && !Object.keys(nodes).length) return null;

  const node1 = nodes.network_health || { status: "PENDING", detail: "Waiting" };
  const node2 = nodes.validation || { status: "PENDING", detail: "Waiting" };
  const node3 = nodes.dns || { status: "PENDING", detail: "Waiting" };
  const branchA = nodes.network_diagnostics || { status: "PENDING", detail: "Waiting" };
  const branchB = nodes.protocol_diagnostics || { status: "PENDING", detail: "Waiting" };
  const node4 = nodes.analysis || { status: "PENDING", detail: "Waiting" };

  const summary = effectiveJob?.summary;
  const counts = summary
    ? {
        success: (summary.nodes?.success || 0) + (summary.checks?.success || 0),
        warning: (summary.nodes?.warning || 0) + (summary.checks?.warning || 0),
        failed: (summary.nodes?.failed || 0) + (summary.checks?.failed || 0),
        skipped: (summary.nodes?.skipped || 0) + (summary.checks?.skipped || 0)
      }
    : null;

  const overallStatus = active
    ? "RUNNING"
    : effectiveJob?.status || (diagnosis?.error ? "FAILED" : "COMPLETED");

  const terminalNodeStatus = overallStatus === "RUNNING"
    ? "PENDING"
    : overallStatus === "FAILED" || overallStatus === "CANCELLED"
      ? "FAILED"
      : overallStatus === "PARTIAL_SUCCESS"
        ? "WARNING"
        : "SUCCESS";

  const terminalNode = {
    status: terminalNodeStatus,
    detail: active
      ? "Awaiting branches & AI report"
      : overallStatus === "PARTIAL_SUCCESS"
        ? (summary?.hasWarningsOnly || (counts && counts.failed === 0))
          ? "Completed with warnings (no fatal failures)"
          : "Completed with partial failures"
        : overallStatus === "FAILED"
          ? "Investigation failed"
          : overallStatus === "CANCELLED"
            ? "Investigation cancelled"
            : "All diagnostics completed",
    durationMs: active ? elapsedMs : effectiveJob?.durationMs
  };

  const overallBadgeTone = overallStatus === "RUNNING"
    ? "border-cyan-400/40 bg-cyan-400/10 text-cyan-300"
    : overallStatus === "COMPLETED"
      ? "border-emerald-400/40 bg-emerald-400/10 text-emerald-400"
      : overallStatus === "PARTIAL_SUCCESS"
        ? "border-amber-400/40 bg-amber-400/10 text-amber-400"
        : "border-rose-400/40 bg-rose-400/10 text-rose-400";

  return (
    <section className="panel p-4 sm:p-5" aria-live="polite">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink">
            Execution Workflow Pipeline
          </h3>
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${overallBadgeTone}`}>
            {overallStatus === "RUNNING" && <LoaderCircle size={11} className="animate-spin" />}
            {overallStatus.replace("_", " ")}
          </span>
          {effectiveJob?.jobId && (
            <span className="rounded border border-line bg-elevated px-2 py-0.5 font-mono-ui text-[10px] text-muted">
              ID: {effectiveJob.jobId.slice(0, 8)}
            </span>
          )}
          {(active || effectiveJob?.durationMs != null) && (
            <span className="font-mono-ui text-[11px] text-subtle">
              Total: {formatDuration(active ? elapsedMs : effectiveJob?.durationMs)}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {counts && (
            <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono-ui">
              <span className="rounded border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-emerald-400">
                {counts.success} success
              </span>
              {counts.warning > 0 && (
                <span className="rounded border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-amber-400">
                  {counts.warning} warning
                </span>
              )}
              {counts.failed > 0 && (
                <span className="rounded border border-rose-400/30 bg-rose-400/10 px-2 py-0.5 text-rose-400">
                  {counts.failed} failed
                </span>
              )}
              {counts.skipped > 0 && (
                <span className="rounded border border-line bg-elevated px-2 py-0.5 text-muted">
                  {counts.skipped} skipped
                </span>
              )}
            </div>
          )}

          {active && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-400/10 px-2.5 py-1 text-[11px] font-medium text-rose-400 hover:bg-rose-400/20"
            >
              <StopCircle size={13} />
              Cancel
            </button>
          )}
        </div>
      </div>

      {/* Horizontal n8n-style connected workflow canvas */}
      <div className="dot-grid-bg overflow-x-auto rounded-xl border border-line bg-canvas/60 p-4 sm:p-5">
        <div className="flex min-w-max items-center">
          <WorkflowNodeCard
            id="network_health"
            stepLabel="Node 1"
            title="Local & Internet Health"
            subtitle="Interfaces · Gateway · DNS · Net"
            icon={ShieldCheck}
            node={node1}
            selected={selectedNodeId === "network_health"}
            onSelect={setSelectedNodeId}
          />

          <ArrowConnector sourceStatus={node1.status} targetStatus={node2.status} />

          <WorkflowNodeCard
            id="validation"
            stepLabel="Node 2"
            title="URL & SSRF Validation"
            subtitle="Syntax · SSRF · Public target"
            icon={Lock}
            node={node2}
            selected={selectedNodeId === "validation"}
            onSelect={setSelectedNodeId}
          />

          <ArrowConnector sourceStatus={node2.status} targetStatus={node3.status} />

          <WorkflowNodeCard
            id="dns"
            stepLabel="Node 3"
            title="DNS Investigation"
            subtitle="A / AAAA · Timing · Warm lookup"
            icon={Compass}
            node={node3}
            selected={selectedNodeId === "dns"}
            onSelect={setSelectedNodeId}
          />

          <ForkConnector
            dnsStatus={node3.status}
            branchAStatus={branchA.status}
            branchBStatus={branchB.status}
          />

          {/* Parallel Execution Branches */}
          <div className="flex flex-col gap-3">
            <div className="text-center font-mono-ui text-[9px] uppercase tracking-[0.2em] text-muted">
              Parallel Execution
            </div>
            <WorkflowNodeCard
              id="network_diagnostics"
              stepLabel="Branch A"
              title="Network Diagnostics"
              subtitle="TCP · TLS · HTTP · Ping · Trace"
              icon={Activity}
              node={branchA}
              selected={selectedNodeId === "network_diagnostics"}
              onSelect={setSelectedNodeId}
              widthClass="w-[268px]"
            >
              <div className="flex flex-wrap gap-1">
                <SubCheckPill label="TCP" node={nodes.tcp} />
                <SubCheckPill label="TLS" node={nodes.tls} />
                <SubCheckPill label="HTTP" node={nodes.http} />
                <SubCheckPill label="Ping" node={nodes.ping} />
                <SubCheckPill label="Trace" node={nodes.traceroute} />
              </div>
            </WorkflowNodeCard>

            <WorkflowNodeCard
              id="protocol_diagnostics"
              stepLabel="Branch B"
              title="Protocol Diagnostics"
              subtitle="HTTP/2 ALPN · HTTP/3 capability"
              icon={Layers}
              node={branchB}
              selected={selectedNodeId === "protocol_diagnostics"}
              onSelect={setSelectedNodeId}
              widthClass="w-[268px]"
            >
              <div className="flex flex-wrap gap-1">
                <SubCheckPill label="HTTP/2" node={nodes.http2} />
                <SubCheckPill label="HTTP/3" node={nodes.http3} />
              </div>
            </WorkflowNodeCard>
          </div>

          <MergeConnector
            branchAStatus={branchA.status}
            branchBStatus={branchB.status}
            analysisStatus={node4.status}
          />

          <WorkflowNodeCard
            id="analysis"
            stepLabel="Node 4"
            title="Intelligence & AI"
            subtitle="Evidence rules · Root cause · AI"
            icon={Bot}
            node={node4}
            selected={selectedNodeId === "analysis"}
            onSelect={setSelectedNodeId}
          />

          <ArrowConnector sourceStatus={node4.status} targetStatus={terminalNode.status} />

          <WorkflowNodeCard
            id="terminal"
            stepLabel="Complete"
            title={overallStatus === "RUNNING" ? "Awaiting Completion" : overallStatus.replace("_", " ")}
            subtitle="Final diagnostic report"
            icon={Flag}
            node={terminalNode}
            selected={selectedNodeId === "terminal"}
            onSelect={setSelectedNodeId}
            widthClass="w-[196px]"
          />
        </div>
      </div>

      <p className="mt-2 text-[11px] text-muted">
        Click any workflow node to inspect its timing, status, and diagnostic evidence.
      </p>

      <NodeInspector
        selectedId={selectedNodeId}
        nodes={nodes}
        diagnosis={diagnosis}
        jobMeta={effectiveJob}
        onClose={() => setSelectedNodeId(null)}
      />
    </section>
  );
}
