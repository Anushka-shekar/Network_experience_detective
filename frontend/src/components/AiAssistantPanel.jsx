import { useEffect, useState } from "react";
import { LoaderCircle, MessageSquare, Send } from "lucide-react";
import { askAiAssistant, getAiChatHistory } from "../services/api";

const SUGGESTED_QUESTIONS = [
  "Why is my website slow?",
  "Explain my latest diagnostic report",
  "How can I improve this website's performance?",
  "What does TTFB mean?",
  "What is packet loss?",
  "What is a CDN?"
];

export default function AiAssistantPanel({ diagnosis }) {
  const [messages, setMessages] = useState([]);
  const [question, setQuestion] = useState("");
  const [mode, setMode] = useState("simple");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    setError("");
    if (!diagnosis?.id) {
      setMessages([]);
      return;
    }
    getAiChatHistory(diagnosis.id)
      .then((res) => {
        if (active && Array.isArray(res?.items)) {
          setMessages(res.items);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [diagnosis?.id]);

  async function sendQuestion(text) {
    const q = (text || question).trim();
    if (!q || !diagnosis || sending) return;

    setError("");
    setSending(true);
    if (!text) setQuestion("");

    const optimisticUser = {
      id: `local-${Date.now()}`,
      role: "user",
      mode,
      content: q
    };
    setMessages((prev) => [...prev, optimisticUser]);

    try {
      const reply = await askAiAssistant(q, diagnosis, mode);
      if (!reply.available) {
        setError(reply.message || "Assistant could not answer.");
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `local-ai-${Date.now()}`,
            role: "assistant",
            mode,
            provider: reply.provider,
            content: reply.text
          }
        ]);
      }
    } catch (err) {
      setError(err.message || "Failed to contact AI assistant.");
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="panel flex flex-col p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <div className="flex items-center gap-2">
          <MessageSquare size={16} className="text-accent" />
          <div>
            <h3 className="text-sm font-semibold text-ink">AI Network Assistant</h3>
            <p className="text-[11px] text-muted">
              Ask about metrics, networking concepts, or this investigation&apos;s evidence.
            </p>
          </div>
        </div>

        <div className="inline-flex rounded-lg border border-line bg-elevated p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setMode("simple")}
            className={`rounded-md px-2.5 py-1 ${
              mode === "simple" ? "bg-panel font-medium text-ink" : "text-muted hover:text-ink"
            }`}
          >
            Simple mode
          </button>
          <button
            type="button"
            onClick={() => setMode("technical")}
            className={`rounded-md px-2.5 py-1 ${
              mode === "technical" ? "bg-panel font-medium text-ink" : "text-muted hover:text-ink"
            }`}
          >
            Technical mode
          </button>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap gap-1.5">
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={!diagnosis || sending}
            onClick={() => sendQuestion(q)}
            className="rounded-full border border-line bg-elevated px-2.5 py-1 text-[11px] text-subtle transition hover:border-accent/40 hover:text-ink disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      <div className="panel-inset mb-3 max-h-[300px] min-h-[140px] space-y-2.5 overflow-y-auto p-3">
        {!diagnosis ? (
          <p className="py-8 text-center text-xs text-muted">
            Run an investigation to ask context-aware questions about its measurements.
          </p>
        ) : messages.length === 0 ? (
          <p className="py-8 text-center text-xs text-muted">
            Click a suggested question above or ask anything about{" "}
            <span className="font-mono-ui text-ink">{diagnosis.targetUrl}</span>.
          </p>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-lg px-3 py-2 text-xs leading-relaxed ${
                m.role === "user"
                  ? "ml-8 border border-accent/25 bg-accent/10 text-ink"
                  : "mr-8 border border-line bg-panel text-subtle"
              }`}
            >
              <div className="mb-1 flex items-center justify-between text-[10px] uppercase tracking-wider text-muted">
                <span>{m.role === "user" ? "You" : `Assistant (${m.mode || mode})`}</span>
                {m.provider && <span>{m.provider}</span>}
              </div>
              <p className="whitespace-pre-line">{m.content}</p>
            </div>
          ))
        )}
      </div>

      {error && <p className="mb-2 text-xs text-rose-400">{error}</p>}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendQuestion();
        }}
        className="flex gap-2"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={!diagnosis || sending}
          placeholder={diagnosis ? "Ask why it's slow, what TTFB means, or how to optimize…" : "Run an investigation first"}
          className="h-10 flex-1 rounded-lg border border-line bg-elevated px-3 text-xs text-ink placeholder:text-muted disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!diagnosis || sending || !question.trim()}
          style={{ color: "var(--accent-fg)", backgroundColor: "var(--accent)" }}
          className="inline-flex h-10 items-center gap-1.5 rounded-lg px-4 text-xs font-semibold transition hover:opacity-90 disabled:opacity-50"
        >
          {sending ? <LoaderCircle size={14} className="animate-spin" /> : <Send size={14} />}
          Ask
        </button>
      </form>
    </section>
  );
}
