import { useMemo, useState } from "react";
import {
  Activity,
  ArrowRight,
  BookOpen,
  Bot,
  ChevronDown,
  ChevronRight,
  Compass,
  FlaskConical,
  HelpCircle,
  Layers,
  Lightbulb,
  Lock,
  Play,
  Search,
  ShieldCheck,
  Sparkles,
  Wifi
} from "lucide-react";
import {
  COMMON_PROBLEMS,
  CONCEPT_CATEGORIES,
  NETWORK_CONCEPTS,
  PIPELINE_STEPS,
  RESULT_INTERPRETATION_GUIDE,
  SAMPLE_DEMO
} from "../data/learningContent";

const STEP_ICONS = {
  input: Search,
  network_health: Wifi,
  validation: Lock,
  dns: Compass,
  network_diagnostics: Activity,
  protocol_diagnostics: Layers,
  analysis: ShieldCheck,
  ai: Bot,
  reports: FlaskConical
};

export default function LearnNedPage({ onNavigate }) {
  const [activeStep, setActiveStep] = useState(1);
  const [category, setCategory] = useState("All");
  const [conceptQuery, setConceptQuery] = useState("");
  const [openConceptId, setOpenConceptId] = useState("dns");
  const [demoStep, setDemoStep] = useState(3);

  const selectedPipelineStep = PIPELINE_STEPS.find((s) => s.step === activeStep) || PIPELINE_STEPS[0];

  const filteredConcepts = useMemo(() => {
    const q = conceptQuery.trim().toLowerCase();
    return NETWORK_CONCEPTS.filter((c) => {
      if (category !== "All" && c.category !== category) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.simple.toLowerCase().includes(q) ||
        c.technical.toLowerCase().includes(q)
      );
    });
  }, [category, conceptQuery]);

  const activeDemoPhase = SAMPLE_DEMO.phases[demoStep] || SAMPLE_DEMO.phases[0];

  return (
    <div className="space-y-6">
      {/* 1. Hero / Introduction */}
      <section className="panel grid-bg overflow-hidden p-6 sm:p-8">
        <div className="max-w-3xl">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-accent">
            <BookOpen size={12} />
            Interactive Learning Center
          </span>
          <h2 className="mt-3 text-xl font-semibold tracking-tight text-ink sm:text-2xl">
            Find out <span className="text-accent">why</span> an application is slow—not just that it is slow.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-subtle">
            &ldquo;When you open a website and it takes a long time to load, do you know whether the problem is your internet connection, DNS, the network route, or the server? NED investigates these different stages to help identify where the delay occurs.&rdquo;
          </p>
          <p className="mt-2.5 text-xs leading-relaxed text-muted">
            Ordinary speed tests only measure how big your internet pipe is. <strong className="text-ink">Network Experience Detective (NED)</strong> tests every stage of a real request—from your local link through DNS, TCP, TLS, HTTP, protocols, ICMP latency, and network hops—then turns those real measurements into clear, evidence-backed explanations.
          </p>

          <div className="mt-5 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => onNavigate?.("investigate")}
              style={{ color: "var(--accent-fg)", backgroundColor: "var(--accent)" }}
              className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold transition hover:opacity-90"
            >
              <Play size={13} />
              Run a Real Investigation
            </button>
            <button
              type="button"
              onClick={() => onNavigate?.("assistant")}
              className="inline-flex items-center gap-2 rounded-lg border border-line bg-elevated px-4 py-2 text-xs font-medium text-ink transition hover:border-accent/40"
            >
              <Bot size={14} className="text-accent" />
              Ask NED AI Tutor
            </button>
          </div>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-3">
          <div className="panel-inset p-3.5">
            <p className="text-[11px] font-semibold text-ink">Who is it for?</p>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Beginners learning how the internet works, developers debugging slow APIs, and students/engineers analyzing real network behavior.
            </p>
          </div>
          <div className="panel-inset p-3.5">
            <p className="text-[11px] font-semibold text-ink">What problem does it solve?</p>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Replaces fragmented CLI output (ping, traceroute, DNS, curl) with one unified, persistent, evidence-first diagnostic report.
            </p>
          </div>
          <div className="panel-inset p-3.5">
            <p className="text-[11px] font-semibold text-ink">Why is it trustworthy?</p>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Never invents missing data, never confuses an HTTP 404 with a network outage, and clearly separates confirmed observations from possible causes.
            </p>
          </div>
        </div>
      </section>

      {/* 2. Why NED Is Needed */}
      <section className="panel p-5 sm:p-6">
        <div className="mb-4 flex items-center gap-2">
          <HelpCircle size={17} className="text-accent" />
          <div>
            <h3 className="text-sm font-semibold text-ink">Why Network Troubleshooting Is Hard</h3>
            <p className="text-xs text-muted">
              All nine problems below look like &ldquo;this site is slow&rdquo; to an ordinary visitor—but each has a completely different fix.
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {COMMON_PROBLEMS.map((p) => (
            <article key={p.title} className="panel-inset p-3.5 transition hover:border-accent/30">
              <p className="text-xs font-semibold text-ink">{p.title}</p>
              <p className="mt-1 text-[11px] leading-relaxed text-muted">{p.detail}</p>
            </article>
          ))}
        </div>
      </section>

      {/* 3. Interactive 9-Step Pipeline */}
      <section className="panel p-5 sm:p-6">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-ink">How NED Works — Step by Step</h3>
          <p className="mt-0.5 text-xs text-muted">
            Click any stage below to inspect what actually happens inside NED&apos;s diagnostic engine.
          </p>
        </div>

        <div className="dot-grid-bg overflow-x-auto rounded-xl border border-line bg-canvas/60 p-4">
          <div className="flex min-w-max items-center gap-2">
            {PIPELINE_STEPS.map((st, idx) => {
              const Icon = STEP_ICONS[st.key] || Activity;
              const selected = st.step === activeStep;
              return (
                <div key={st.key} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveStep(st.step)}
                    className={`flex w-[142px] flex-col rounded-xl border p-3 text-left transition ${
                      selected
                        ? "border-accent bg-accent/10 shadow-glow"
                        : "border-line bg-panel hover:border-accent/40"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono-ui text-[10px] text-muted">STEP {st.step}</span>
                      <Icon size={14} className={selected ? "text-accent" : "text-muted"} />
                    </div>
                    <p className="mt-2 text-xs font-semibold text-ink">{st.title}</p>
                    <p className="mt-0.5 text-[10px] text-muted">{st.short}</p>
                  </button>
                  {idx < PIPELINE_STEPS.length - 1 && (
                    <ArrowRight size={14} className="shrink-0 text-muted" />
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="panel-inset mt-4 grid gap-4 p-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono-ui text-[10px] uppercase text-accent">
                Step {selectedPipelineStep.step} of {PIPELINE_STEPS.length}
              </span>
              <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[10px] text-emerald-400">
                {selectedPipelineStep.actualStatus}
              </span>
            </div>
            <h4 className="mt-1.5 text-sm font-semibold text-ink">{selectedPipelineStep.title}</h4>
            <p className="mt-1.5 text-xs leading-relaxed text-subtle">
              {selectedPipelineStep.description}
            </p>
          </div>
          <div className="rounded-lg border border-line bg-panel p-3">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">Under the Hood</p>
            <p className="mt-1.5 text-[11px] leading-relaxed text-subtle">
              {selectedPipelineStep.whatHappens}
            </p>
          </div>
        </div>
      </section>

      {/* 4. Interactive Guided Demonstration (Clearly Labeled Sample Data) */}
      <section className="panel p-5 sm:p-6">
        <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <Sparkles size={16} className="text-amber-400" />
              <h3 className="text-sm font-semibold text-ink">Guided Walkthrough: Diagnosing a Slow Website</h3>
              <span className="rounded-full border border-amber-400/40 bg-amber-400/10 px-2.5 py-0.5 text-[10px] font-semibold text-amber-400">
                {SAMPLE_DEMO.banner}
              </span>
            </div>
            <p className="mt-1 text-xs text-muted">
              Hypothetical endpoint <code className="font-mono-ui text-ink">{SAMPLE_DEMO.targetUrl}</code> (HTTP {SAMPLE_DEMO.healthScore ? SAMPLE_DEMO.httpStatus : "—"} · Total {SAMPLE_DEMO.totalMs} ms · Sample score {SAMPLE_DEMO.healthScore}/100). Click any stage bar to see how NED reasons.
            </p>
          </div>
        </div>

        <div className="space-y-2.5">
          {SAMPLE_DEMO.phases.map((phase, idx) => {
            const pct = Math.max(2.5, (phase.ms / SAMPLE_DEMO.totalMs) * 100);
            const selected = idx === demoStep;
            return (
              <button
                type="button"
                key={phase.key}
                onClick={() => setDemoStep(idx)}
                className={`grid w-full grid-cols-1 items-center gap-2 rounded-lg border px-3 py-2 text-left transition sm:grid-cols-12 ${
                  selected
                    ? "border-accent bg-accent/10"
                    : "border-line bg-elevated hover:border-accent/30"
                }`}
              >
                <div className="flex items-center justify-between gap-2 sm:col-span-3">
                  <span className="text-xs font-medium text-ink">{phase.label}</span>
                  <span className={`rounded px-1.5 py-0.5 text-[9px] font-medium ${
                    phase.status === "WARNING" ? "bg-amber-400/15 text-amber-400" : "bg-emerald-400/15 text-emerald-400"
                  }`}>
                    {phase.status}
                  </span>
                </div>
                <div className="h-4 overflow-hidden rounded bg-panel sm:col-span-7">
                  <div className={`h-full rounded ${phase.color}`} style={{ width: `${pct}%` }} />
                </div>
                <div className="text-right font-mono-ui text-xs text-ink sm:col-span-2">
                  {phase.ms} ms
                </div>
              </button>
            );
          })}
        </div>

        <div className="panel-inset mt-3 flex items-start gap-2.5 p-3.5 text-xs">
          <Lightbulb size={16} className="mt-0.5 shrink-0 text-amber-400" />
          <div>
            <p className="font-semibold text-ink">
              Stage Interpretation: {activeDemoPhase.label} ({activeDemoPhase.ms} ms)
            </p>
            <p className="mt-1 leading-relaxed text-subtle">{activeDemoPhase.explanation}</p>
            <p className="mt-1.5 text-[10px] text-muted">
              Remember: this walkthrough uses clearly labeled sample data for learning. Use the Investigate tab to run real live measurements.
            </p>
          </div>
        </div>
      </section>

      {/* 5. Understanding Network Concepts (20 concepts) */}
      <section className="panel p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-ink">
              Understanding Computer Network Concepts ({NETWORK_CONCEPTS.length})
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              Simple definitions, real-world analogies, technical depth, and how NED actually measures each concept.
            </p>
          </div>
          <label className="relative flex items-center">
            <Search size={14} className="pointer-events-none absolute left-3 text-muted" />
            <input
              type="text"
              value={conceptQuery}
              onChange={(e) => setConceptQuery(e.target.value)}
              placeholder="Search concepts (DNS, TTFB, SSRF…)"
              className="h-9 w-64 max-w-full rounded-lg border border-line bg-elevated pl-9 pr-3 text-xs text-ink placeholder:text-muted"
            />
          </label>
        </div>

        <div className="mb-4 flex flex-wrap gap-1.5">
          {CONCEPT_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-full border px-3 py-1 text-[11px] transition ${
                category === cat
                  ? "border-accent bg-accent/15 font-medium text-accent"
                  : "border-line bg-elevated text-muted hover:text-ink"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="space-y-2">
          {filteredConcepts.map((c) => {
            const open = openConceptId === c.id;
            return (
              <div key={c.id} className="overflow-hidden rounded-xl border border-line bg-elevated">
                <button
                  type="button"
                  onClick={() => setOpenConceptId(open ? null : c.id)}
                  aria-expanded={open}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-panel/60"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-ink">{c.name}</span>
                      <span className="rounded border border-line bg-panel px-1.5 py-0.5 text-[9px] text-muted">
                        {c.category}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-muted">{c.simple}</p>
                  </div>
                  {open ? <ChevronDown size={15} className="shrink-0 text-muted" /> : <ChevronRight size={15} className="shrink-0 text-muted" />}
                </button>

                {open && (
                  <div className="grid gap-3 border-t border-line bg-panel/60 p-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-accent">Simple Definition</p>
                      <p className="mt-1 leading-relaxed text-ink">{c.simple}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-400">Real-World Analogy</p>
                      <p className="mt-1 leading-relaxed text-subtle">{c.analogy}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-sky-400">Technical Explanation</p>
                      <p className="mt-1 leading-relaxed text-subtle">{c.technical}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">Why It Matters in NED</p>
                      <p className="mt-1 leading-relaxed text-subtle">{c.whyInNed}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">How NED Measures It</p>
                      <p className="mt-1 leading-relaxed text-subtle">{c.howNedMeasures}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">Practical Example</p>
                      <p className="mt-1 rounded border border-line bg-elevated px-2.5 py-1.5 font-mono-ui text-[11px] text-ink">
                        {c.example}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {filteredConcepts.length === 0 && (
            <p className="py-6 text-center text-xs text-muted">
              No networking concepts match &ldquo;{conceptQuery}&rdquo;.
            </p>
          )}
        </div>
      </section>

      {/* 6. Understanding Investigation Results */}
      <section className="panel p-5 sm:p-6">
        <h3 className="text-sm font-semibold text-ink">How to Interpret Investigation Results</h3>
        <p className="mt-0.5 text-xs text-muted">
          There are no universal &ldquo;good&rdquo; millisecond numbers—acceptable latency depends on distance, network type, server workload, and whether content is cached.
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {RESULT_INTERPRETATION_GUIDE.map((item) => (
            <article key={item.topic} className="panel-inset p-3.5">
              <p className="text-xs font-semibold text-accent">{item.topic}</p>
              <p className="mt-1.5 text-[11px] leading-relaxed text-subtle">{item.body}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
