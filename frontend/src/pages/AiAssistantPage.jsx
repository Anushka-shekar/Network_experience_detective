import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Bot,
  Check,
  Copy,
  Eraser,
  ExternalLink,
  Link2,
  LoaderCircle,
  MessageSquarePlus,
  Send,
  Settings2,
  Trash2,
  Unlink
} from "lucide-react";
import MarkdownMessage from "../components/MarkdownMessage";
import {
  askAiAssistantSession,
  clearAiSessionMessages,
  createAiSession,
  deleteAiSession,
  getAiSessionMessages,
  getHistory,
  getHistoryItem,
  listAiSessions
} from "../services/api";

const MODES = [
  { key: "beginner", label: "Beginner Mode", desc: "Plain English & analogies" },
  { key: "technical", label: "Technical Mode", desc: "Protocol depth & metrics" },
  { key: "investigation", label: "Investigation Mode", desc: "Evidence & action steps" }
];

const INVESTIGATION_STARTERS = [
  "Why is this website slow?",
  "Which stage is causing the biggest delay?",
  "Explain the DNS, TCP, and TLS results.",
  "Why was HTTP/3 skipped or warned?",
  "Explain the complete investigation in simple English.",
  "What should I fix first?"
];

const GENERAL_STARTERS = [
  "What is DNS?",
  "What is the difference between bandwidth and throughput?",
  "Explain TTFB with a simple analogy.",
  "What is jitter and how is it different from latency?",
  "What is traceroute and why do hops show * * *?",
  "What is SSRF and why does NED block private IPs?"
];

export default function AiAssistantPage({
  aiStatus,
  activeDiagnosis,
  onSelectDiagnosis,
  onNavigate
}) {
  const [sessions, setSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [attachedDiagnosis, setAttachedDiagnosis] = useState(activeDiagnosis || null);
  const [storedRuns, setStoredRuns] = useState([]);
  const [mode, setMode] = useState(activeDiagnosis ? "investigation" : "beginner");
  const [question, setQuestion] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [copiedId, setCopiedId] = useState(null);

  const messagesEndRef = useRef(null);
  const llmConfigured = Boolean(aiStatus?.configured);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const refreshSessions = useCallback(async () => {
    try {
      const data = await listAiSessions();
      setSessions(data.items || []);
    } catch {
      // Surface only when user actively interacts
    }
  }, []);

  useEffect(() => {
    refreshSessions();
    getHistory({ limit: 30 })
      .then((res) => setStoredRuns(res.items || []))
      .catch(() => {});
  }, [refreshSessions]);

  // Sync incoming activeDiagnosis when launched via "Ask NED AI"
  useEffect(() => {
    if (activeDiagnosis?.id) {
      setAttachedDiagnosis(activeDiagnosis);
      setMode((prev) => (prev === "beginner" ? "investigation" : prev));
    }
  }, [activeDiagnosis]);

  async function openSession(session) {
    setError("");
    setActiveSessionId(session.id);
    if (session.mode && MODES.some((m) => m.key === session.mode)) {
      setMode(session.mode);
    }
    try {
      const data = await getAiSessionMessages(session.id);
      setMessages(data.items || []);
      if (session.diagnosisId) {
        try {
          const diag = await getHistoryItem(session.diagnosisId);
          setAttachedDiagnosis(diag || null);
        } catch {
          setAttachedDiagnosis(null);
        }
      } else {
        setAttachedDiagnosis(null);
      }
    } catch (err) {
      setError(err.response?.data?.error || err.message || "Could not load chat history.");
    }
  }

  async function handleNewConversation(diagOverride = undefined) {
    setError("");
    const targetDiag = diagOverride !== undefined ? diagOverride : attachedDiagnosis;
    try {
      const created = await createAiSession({
        diagnosisId: targetDiag?.id || null,
        targetUrl: targetDiag?.targetUrl || null,
        title: targetDiag?.targetUrl ? `Chat: ${targetDiag.targetUrl}` : "General Networking Chat",
        mode: targetDiag ? "investigation" : mode
      });
      setActiveSessionId(created.id);
      setMessages([]);
      setAttachedDiagnosis(targetDiag || null);
      await refreshSessions();
      return created;
    } catch (err) {
      setError(err.response?.data?.error || err.message || "Could not create a new conversation.");
      return null;
    }
  }

  async function handleClearMessages() {
    if (!activeSessionId) {
      setMessages([]);
      return;
    }
    setError("");
    try {
      await clearAiSessionMessages(activeSessionId);
      setMessages([]);
      await refreshSessions();
    } catch (err) {
      setError(err.response?.data?.error || err.message || "Could not clear conversation.");
    }
  }

  async function handleDeleteSession(id) {
    setError("");
    try {
      await deleteAiSession(id);
      if (activeSessionId === id) {
        setActiveSessionId(null);
        setMessages([]);
      }
      await refreshSessions();
    } catch (err) {
      setError(err.response?.data?.error || err.message || "Could not delete conversation.");
    }
  }

  async function handleAttachSelect(diagnosisId) {
    setError("");
    if (!diagnosisId) {
      setAttachedDiagnosis(null);
      setActiveSessionId(null);
      setMessages([]);
      return;
    }
    try {
      const diag = await getHistoryItem(diagnosisId);
      setAttachedDiagnosis(diag);
      setMode("investigation");
      await handleNewConversation(diag);
    } catch (err) {
      setError(err.response?.data?.error || err.message || "Could not load selected investigation.");
    }
  }

  async function handleSend(textOverride) {
    const q = (textOverride ?? question).trim();
    if (!q || sending) return;

    setError("");
    setSending(true);
    if (textOverride === undefined) setQuestion("");

    let sessionId = activeSessionId;
    if (!sessionId) {
      const created = await handleNewConversation(attachedDiagnosis);
      if (!created) {
        setSending(false);
        return;
      }
      sessionId = created.id;
    }

    const optimistic = {
      id: `local-u-${Date.now()}`,
      role: "user",
      mode,
      content: q
    };
    setMessages((prev) => [...prev, optimistic]);

    try {
      const reply = await askAiAssistantSession({
        question: q,
        sessionId,
        diagnosis: attachedDiagnosis,
        diagnosisId: attachedDiagnosis?.id || null,
        mode,
        // Never silently disguise hardcoded answers as a live LLM when unconfigured.
        allowFallback: false
      });

      if (!reply.available) {
        setError(reply.message || reply.providerMessage || "AI provider is not configured or unavailable.");
        setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
        if (textOverride === undefined) setQuestion(q);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `local-a-${Date.now()}`,
            role: "assistant",
            mode,
            provider: reply.provider,
            content: reply.text
          }
        ]);
        await refreshSessions();
      }
    } catch (err) {
      setError(err.response?.data?.error || err.message || "Failed to contact AI assistant.");
      setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      if (textOverride === undefined) setQuestion(q);
    } finally {
      setSending(false);
    }
  }

  function handleCopy(id, content) {
    navigator.clipboard?.writeText(content).catch(() => {});
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1500);
  }

  const starters = attachedDiagnosis ? INVESTIGATION_STARTERS : GENERAL_STARTERS;

  return (
    <div className="grid gap-5 lg:grid-cols-12">
      {/* Left Sidebar: Conversation Sessions */}
      <aside className="panel flex flex-col p-4 lg:col-span-3">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink">Conversations</h3>
          <button
            type="button"
            onClick={() => handleNewConversation(attachedDiagnosis)}
            className="inline-flex items-center gap-1 rounded-md border border-accent/40 bg-accent/10 px-2.5 py-1 text-[11px] font-medium text-accent transition hover:bg-accent/20"
          >
            <MessageSquarePlus size={13} />
            New
          </button>
        </div>

        <div className="max-h-[460px] flex-1 space-y-1.5 overflow-y-auto pr-0.5">
          {sessions.length === 0 ? (
            <p className="py-6 text-center text-[11px] text-muted">
              No saved chat sessions yet. Ask a question to start.
            </p>
          ) : (
            sessions.map((s) => {
              const active = s.id === activeSessionId;
              return (
                <div
                  key={s.id}
                  className={`group flex items-start justify-between gap-1.5 rounded-lg border px-2.5 py-2 transition ${
                    active
                      ? "border-accent/40 bg-accent/10"
                      : "border-line bg-elevated hover:border-accent/30"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => openSession(s)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-xs font-medium text-ink">{s.title}</p>
                    <p className="mt-0.5 truncate font-mono-ui text-[10px] text-muted">
                      {s.targetUrl ? `Linked: ${s.targetUrl}` : "General Learning"} · {s.messageCount} msgs
                    </p>
                  </button>
                  <button
                    type="button"
                    aria-label="Delete conversation"
                    onClick={() => handleDeleteSession(s.id)}
                    className="rounded p-1 text-muted opacity-70 hover:text-rose-400 hover:opacity-100"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Conversational Panel */}
      <section className="panel flex min-h-[600px] flex-col p-5 lg:col-span-9">
        {/* Top Bar: Context & Mode */}
        <div className="space-y-3 border-b border-line pb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-accent/30 bg-accent/10 text-accent">
                <Bot size={18} />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-ink">NED AI Network Engineer</h2>
                <p className="text-[11px] text-muted">
                  {llmConfigured
                    ? `Live LLM: ${aiStatus.provider} (${aiStatus.model || "default"})`
                    : "No external LLM configured — see setup guide below"}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {MODES.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  title={m.desc}
                  onClick={() => setMode(m.key)}
                  className={`rounded-lg border px-2.5 py-1.5 text-[11px] transition ${
                    mode === m.key
                      ? "border-accent bg-accent/15 font-medium text-accent"
                      : "border-line bg-elevated text-muted hover:text-ink"
                  }`}
                >
                  {m.label}
                </button>
              ))}
              <button
                type="button"
                onClick={handleClearMessages}
                title="Clear messages"
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-elevated px-2.5 py-1.5 text-[11px] text-muted hover:text-ink"
              >
                <Eraser size={12} />
                Clear
              </button>
            </div>
          </div>

          {/* Attached Investigation Bar */}
          <div className="panel-inset flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
            <div className="flex min-w-0 items-center gap-2">
              {attachedDiagnosis ? (
                <>
                  <Link2 size={14} className="shrink-0 text-accent" />
                  <span className="truncate font-mono-ui text-ink" title={attachedDiagnosis.targetUrl}>
                    {attachedDiagnosis.targetUrl}
                  </span>
                  {attachedDiagnosis.http?.statusCode != null && (
                    <span className="rounded border border-line bg-panel px-1.5 py-0.5 font-mono-ui text-[10px] text-subtle">
                      HTTP {attachedDiagnosis.http.statusCode}
                    </span>
                  )}
                  {attachedDiagnosis.intelligence?.healthScore?.available && (
                    <span className="rounded border border-accent/30 bg-accent/10 px-1.5 py-0.5 font-mono-ui text-[10px] text-accent">
                      Score {attachedDiagnosis.intelligence.healthScore.score}/100
                    </span>
                  )}
                  {attachedDiagnosis.id && (
                    <button
                      type="button"
                      onClick={() => onSelectDiagnosis?.(attachedDiagnosis)}
                      className="inline-flex items-center gap-1 text-[10px] text-accent hover:underline"
                    >
                      <ExternalLink size={11} />
                      View Report
                    </button>
                  )}
                </>
              ) : (
                <span className="text-muted">
                  General Computer Networks Learning Mode (no investigation attached).
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <select
                aria-label="Attach investigation context"
                value={attachedDiagnosis?.id || ""}
                onChange={(e) => handleAttachSelect(e.target.value)}
                className="h-7 max-w-[210px] rounded-md border border-line bg-panel px-2 text-[11px] text-ink"
              >
                <option value="">General learning (detach)</option>
                {storedRuns.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.targetUrl} ({new Date(r.checkedAt).toLocaleDateString()})
                  </option>
                ))}
              </select>
              {attachedDiagnosis && (
                <button
                  type="button"
                  title="Detach investigation"
                  onClick={() => handleAttachSelect("")}
                  className="rounded-md border border-line p-1 text-muted hover:text-ink"
                >
                  <Unlink size={12} />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Clear Setup Banner when NO AI Provider is Configured */}
        {!llmConfigured && (
          <div className="mt-4 rounded-xl border border-amber-400/35 bg-amber-400/10 p-4 text-xs">
            <div className="flex items-start gap-2.5">
              <AlertTriangle size={17} className="mt-0.5 shrink-0 text-amber-400" />
              <div className="space-y-1.5">
                <p className="font-semibold text-ink">AI Provider Not Configured — Live Conversational AI Requires a Provider</p>
                <p className="leading-relaxed text-subtle">
                  NED does not simulate a fake chatbot with hardcoded answers. To enable live investigation-aware and general networking conversations, configure one of these providers in <code className="font-mono-ui text-ink">backend/.env</code> and restart the backend:
                </p>
                <pre className="mt-1 overflow-x-auto rounded-lg border border-line bg-canvas p-2.5 font-mono-ui text-[10.5px] text-ink">
{`# Option 1: OpenAI
AI_PROVIDER=openai
AI_MODEL=gpt-4o-mini
OPENAI_API_KEY=your_key_here

# Option 2: Google Gemini
AI_PROVIDER=gemini
AI_MODEL=gemini-2.0-flash
GEMINI_API_KEY=your_key_here

# Option 3: Local Ollama (free, private)
AI_PROVIDER=ollama
AI_MODEL=llama3.1
OLLAMA_URL=http://127.0.0.1:11434`}
                </pre>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onNavigate?.("learn")}
                    className="inline-flex items-center gap-1 rounded-md border border-line bg-panel px-2.5 py-1 text-[11px] text-ink hover:border-accent/40"
                  >
                    Browse Learn NED Guide
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate?.("settings")}
                    className="inline-flex items-center gap-1 rounded-md border border-line bg-panel px-2.5 py-1 text-[11px] text-subtle hover:text-ink"
                  >
                    <Settings2 size={12} />
                    View AI Settings
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Messages Stream */}
        <div className="panel-inset my-4 flex-1 space-y-3 overflow-y-auto p-4">
          {messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center py-8 text-center">
              <Bot size={26} className="mb-2 text-accent opacity-80" />
              <p className="text-sm font-medium text-ink">
                {attachedDiagnosis
                  ? "Ask anything about this investigation"
                  : "Ask any Computer Networks question"}
              </p>
              <p className="mt-1 max-w-md text-xs text-muted">
                {attachedDiagnosis
                  ? "I have access to DNS, TCP, TLS, HTTP, waterfall timings, ICMP ping, traceroute hops, protocol checks, warnings, skipped checks, and root-cause evidence."
                  : "Switch between Beginner, Technical, and Investigation modes at any time. I remember follow-up context across your conversation."}
              </p>

              <div className="mt-4 flex max-w-2xl flex-wrap justify-center gap-1.5">
                {starters.map((s) => (
                  <button
                    key={s}
                    type="button"
                    disabled={sending}
                    onClick={() => handleSend(s)}
                    className="rounded-full border border-line bg-panel px-3 py-1.5 text-[11px] text-subtle transition hover:border-accent/40 hover:text-ink disabled:opacity-50"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-xl px-4 py-3 ${
                    m.role === "user"
                      ? "ml-auto max-w-[85%] border border-accent/25 bg-accent/10 text-ink"
                      : "mr-auto max-w-[92%] border border-line bg-panel text-subtle"
                  }`}
                >
                  <div className="mb-1.5 flex items-center justify-between gap-3 text-[10px] uppercase tracking-wider text-muted">
                    <span>
                      {m.role === "user"
                        ? "You"
                        : `NED AI · ${m.mode || mode}${m.provider ? ` (${m.provider})` : ""}`}
                    </span>
                    {m.role === "assistant" && (
                      <button
                        type="button"
                        onClick={() => handleCopy(m.id, m.content)}
                        className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-[10px] normal-case text-muted hover:text-ink"
                      >
                        {copiedId === m.id ? <Check size={11} className="text-emerald-400" /> : <Copy size={11} />}
                        {copiedId === m.id ? "Copied" : "Copy"}
                      </button>
                    )}
                  </div>
                  {m.role === "assistant" ? (
                    <MarkdownMessage content={m.content} />
                  ) : (
                    <p className="whitespace-pre-wrap text-xs leading-relaxed">{m.content}</p>
                  )}
                </div>
              ))}
              {sending && (
                <div className="mr-auto flex items-center gap-2 rounded-xl border border-line bg-panel px-4 py-3 text-xs text-muted">
                  <LoaderCircle size={14} className="animate-spin text-accent" />
                  Thinking with {attachedDiagnosis ? "investigation evidence" : "networking context"}…
                </div>
              )}
              <div ref={messagesEndRef} />
            </>
          )}
        </div>

        {error && (
          <p role="alert" className="mb-2 rounded-lg border border-rose-400/30 bg-rose-400/10 px-3 py-2 text-xs text-rose-400">
            {error}
          </p>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex gap-2"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            disabled={sending}
            placeholder={
              attachedDiagnosis
                ? "Ask why it's slow, explain a warning, or ask follow-up questions…"
                : "Ask about DNS, TCP, TLS, HTTP/3, TTFB, packet loss, or traceroute…"
            }
            className="h-11 flex-1 rounded-lg border border-line bg-elevated px-3.5 text-xs text-ink placeholder:text-muted disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={sending || !question.trim()}
            style={{ color: "var(--accent-fg)", backgroundColor: "var(--accent)" }}
            className="inline-flex h-11 items-center gap-1.5 rounded-lg px-5 text-xs font-semibold transition hover:opacity-90 disabled:opacity-50"
          >
            {sending ? <LoaderCircle size={14} className="animate-spin" /> : <Send size={14} />}
            Send
          </button>
        </form>
      </section>
    </div>
  );
}
