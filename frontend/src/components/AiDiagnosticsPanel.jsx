import { useState } from "react";
import {
  Bot,
  CheckCircle2,
  FlaskConical,
  Lightbulb,
  LoaderCircle,
  ShieldAlert
} from "lucide-react";

export default function AiDiagnosticsPanel({
  diagnosis,
  onRunInvestigation,
  investigating,
  investigationError
}) {
  const [level, setLevel] = useState("simple");
  const ai = diagnosis?.aiExplanation;
  const inv = diagnosis?.investigationReport;

  if (!diagnosis) return null;

  const confidenceBadge = (conf) => {
    const tone = conf === "High"
      ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-400"
      : conf === "Medium"
        ? "border-amber-400/30 bg-amber-400/10 text-amber-400"
        : "border-line bg-elevated text-muted";
    return (
      <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${tone}`}>
        Confidence: {conf || "Medium"}
      </span>
    );
  };

  return (
    <section className="panel space-y-4 p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Bot size={18} className="text-accent" />
            <h2 className="text-sm font-semibold text-ink">
              Evidence-First AI Diagnostic Analysis
            </h2>
            <span className="rounded-md border border-line bg-elevated px-2 py-0.5 text-[10px] text-muted">
              {ai?.aiEnhanced ? `LLM: ${ai.provider}` : "Deterministic Evidence Engine"}
            </span>
          </div>
          <p className="mt-1 text-xs text-muted">
            Every conclusion cites actual measured values. Switch between beginner-friendly and technical explanations.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-lg border border-line bg-elevated p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setLevel("simple")}
              className={`rounded-md px-3 py-1 transition ${
                level === "simple" ? "bg-panel font-medium text-ink shadow-sm" : "text-muted hover:text-ink"
              }`}
            >
              Simple
            </button>
            <button
              type="button"
              onClick={() => setLevel("technical")}
              className={`rounded-md px-3 py-1 transition ${
                level === "technical" ? "bg-panel font-medium text-ink shadow-sm" : "text-muted hover:text-ink"
              }`}
            >
              Technical
            </button>
          </div>

          <button
            type="button"
            disabled={investigating}
            onClick={() => onRunInvestigation(diagnosis)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/10 px-3 py-1.5 text-xs font-medium text-accent transition hover:bg-accent/20 disabled:opacity-50"
          >
            {investigating ? (
              <>
                <LoaderCircle size={14} className="animate-spin" />
                Investigating…
              </>
            ) : (
              <>
                <FlaskConical size={14} />
                Run AI Deep Check
              </>
            )}
          </button>
        </div>
      </div>

      {investigationError && (
        <p role="alert" className="rounded-lg border border-rose-400/30 bg-rose-400/10 px-3 py-2 text-xs text-rose-400">
          {investigationError}
        </p>
      )}

      {ai?.providerMessage && !ai.aiEnhanced && (
        <p className="rounded-lg border border-line bg-elevated px-3 py-2 text-[11px] text-muted">
          {ai.providerMessage}
        </p>
      )}

      {ai ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="panel-inset p-4 lg:col-span-2">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-accent">
                {level === "simple" ? "Plain-English Explanation" : "Technical Root-Cause Reasoning"}
              </p>
              {confidenceBadge(ai.structured?.confidence)}
            </div>

            <p className="text-sm leading-relaxed text-ink">
              {level === "simple"
                ? ai.simpleExplanation || ai.explanation
                : ai.technicalExplanation}
            </p>

            <div className="mt-4 space-y-2 border-t border-line pt-3 text-xs">
              <p className="text-subtle">
                <strong className="text-ink">Suspected bottleneck:</strong>{" "}
                {ai.structured?.suspectedBottleneck || "See deterministic findings"}
              </p>

              {ai.structured?.supportingMeasurements?.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-medium text-ink">Evidence:</span>
                  {ai.structured.supportingMeasurements.map((item, idx) => (
                    <span
                      key={idx}
                      className="rounded-md border border-line bg-panel px-2 py-0.5 font-mono-ui text-[11px] text-subtle"
                    >
                      {item}
                    </span>
                  ))}
                </div>
              )}

              {ai.structured?.alternativeExplanations?.length > 0 && (
                <div>
                  <span className="font-medium text-ink">Alternative explanations:</span>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-muted">
                    {ai.structured.alternativeExplanations.map((alt, idx) => (
                      <li key={idx}>{alt}</li>
                    ))}
                  </ul>
                </div>
              )}

              {ai.structured?.recommendedNextTest && (
                <p className="text-accent">
                  <strong>Recommended next test:</strong> {ai.structured.recommendedNextTest}
                </p>
              )}
            </div>
          </div>

          <div className="panel-inset p-4">
            <div className="mb-2 flex items-center gap-2">
              <Lightbulb size={15} className="text-amber-400" />
              <h3 className="text-xs font-semibold text-ink">Advisory Recommendations</h3>
            </div>
            <div className="space-y-3">
              {(ai.recommendations || []).slice(0, 4).map((rec) => (
                <article key={rec.id} className="border-t border-line pt-2.5 first:border-0 first:pt-0">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-medium text-ink">{rec.title}</p>
                    <span className="rounded border border-line px-1.5 py-0.5 text-[9px] text-muted">
                      {rec.priority || "Advisory"}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-subtle">{rec.whatIsWrong}</p>
                  <p className="mt-1 text-[11px] text-muted">
                    <strong>Check:</strong> {rec.whatToInvestigate}
                  </p>
                  <p className="mt-1 text-[10px] text-accent">
                    <strong>Expected:</strong> {rec.expectedImprovement}
                  </p>
                </article>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted">AI explanation is unavailable for this record.</p>
      )}

      {inv && (
        <div className="panel-inset space-y-3 border-accent/30 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldAlert size={15} className="text-accent" />
              <h3 className="text-xs font-semibold text-ink">
                AI Investigation Agent Report ({inv.boundedSteps}/{inv.maxStepsAllowed || 3} bounded steps)
              </h3>
            </div>
            {confidenceBadge(inv.confidence)}
          </div>

          <p className="text-xs leading-relaxed text-ink">{inv.report}</p>

          {inv.steps?.length > 0 && (
            <div className="grid gap-2 sm:grid-cols-3">
              {inv.steps.map((s) => (
                <div key={s.step} className="rounded-lg border border-line bg-panel p-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-medium text-ink">
                    <CheckCircle2 size={13} className="text-emerald-400" />
                    Step {s.step}: {s.action}
                  </div>
                  <p className="mt-1 text-[11px] text-muted">{s.summary}</p>
                </div>
              ))}
            </div>
          )}

          {inv.deltas?.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {inv.deltas.map((d) => (
                <span
                  key={d.metric}
                  className="rounded-md border border-line bg-panel px-2.5 py-1 font-mono-ui text-[11px] text-subtle"
                >
                  {d.metric}: {d.initial}{d.unit} → {d.followup}{d.unit} ({d.delta > 0 ? "+" : ""}{d.delta}{d.unit})
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
