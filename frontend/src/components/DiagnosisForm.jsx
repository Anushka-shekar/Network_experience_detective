import { Link2, LoaderCircle, Play, SlidersHorizontal } from "lucide-react";
import { useEffect, useState } from "react";

const SAMPLE_TARGETS = [
  "https://example.com",
  "https://www.google.com",
  "https://github.com"
];

export default function DiagnosisForm({ onAnalyze, loading, initialUrl = "" }) {
  const [url, setUrl] = useState(initialUrl);
  const [validationError, setValidationError] = useState("");
  const [showOptions, setShowOptions] = useState(false);
  const [pingCount, setPingCount] = useState(4);
  const [maxHops, setMaxHops] = useState(12);
  const [includeRemote, setIncludeRemote] = useState(false);

  useEffect(() => {
    if (initialUrl) setUrl(initialUrl);
  }, [initialUrl]);

  function validateAndSubmit(targetValue) {
    setValidationError("");
    const value = targetValue.trim();

    if (!value) {
      setValidationError("Enter a URL to start an investigation.");
      return;
    }

    let parsed;
    try {
      parsed = new URL(value);
    } catch {
      setValidationError("Enter a valid absolute URL including https:// or http://.");
      return;
    }

    if (!["http:", "https:"].includes(parsed.protocol)) {
      setValidationError("Only HTTP and HTTPS protocols are supported.");
      return;
    }

    if (parsed.username || parsed.password) {
      setValidationError("URLs containing credentials are blocked for security.");
      return;
    }

    onAnalyze(parsed.href, {
      pingCount: Number(pingCount),
      maxHops: Number(maxHops),
      includeRemote
    });
  }

  function handleSubmit(event) {
    event.preventDefault();
    validateAndSubmit(url);
  }

  return (
    <form onSubmit={handleSubmit} className="panel grid-bg p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-accent" />
            <h2 className="text-sm font-semibold text-ink">URL &amp; API Endpoint Investigation</h2>
          </div>
          <p className="mt-1 text-xs text-muted">
            Executes DNS, TCP, TLS, HTTP (cold/warm &amp; headers), HTTP/2, Ping, Traceroute, browser comparison, and evidence-first AI analysis.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowOptions((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-elevated px-3 py-1.5 text-xs text-subtle hover:text-ink"
        >
          <SlidersHorizontal size={13} />
          Probe options
        </button>
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row">
        <label className="relative flex min-w-0 flex-1 items-center">
          <Link2 size={17} className="pointer-events-none absolute left-4 text-muted" />
          <span className="sr-only">Website or API endpoint URL</span>
          <input
            type="url"
            inputMode="url"
            placeholder="https://api.example.com/health"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            disabled={loading}
            className="h-12 w-full rounded-lg border border-line bg-elevated pl-11 pr-4 text-sm text-ink placeholder:text-muted disabled:opacity-60"
          />
        </label>
        <button
          type="submit"
          disabled={loading}
          style={{ color: "var(--accent-fg)", backgroundColor: "var(--accent)" }}
          className="flex h-12 shrink-0 items-center justify-center gap-2 rounded-lg px-6 text-sm font-semibold transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? (
            <>
              <LoaderCircle size={16} className="animate-spin" />
              Investigating…
            </>
          ) : (
            <>
              <Play size={15} />
              Start Investigation
            </>
          )}
        </button>
      </div>

      {showOptions && (
        <div className="mt-3 grid gap-3 rounded-lg border border-line bg-elevated p-3 sm:grid-cols-3">
          <label className="text-xs text-subtle">
            Ping probes (1–10)
            <input
              type="number"
              min={1}
              max={10}
              value={pingCount}
              onChange={(e) => setPingCount(e.target.value)}
              className="mt-1 block w-full rounded-md border border-line bg-panel px-2.5 py-1.5 text-xs text-ink"
            />
          </label>
          <label className="text-xs text-subtle">
            Max traceroute hops (1–20)
            <input
              type="number"
              min={1}
              max={20}
              value={maxHops}
              onChange={(e) => setMaxHops(e.target.value)}
              className="mt-1 block w-full rounded-md border border-line bg-panel px-2.5 py-1.5 text-xs text-ink"
            />
          </label>
          <label className="flex items-center gap-2 pt-4 text-xs text-subtle">
            <input
              type="checkbox"
              checked={includeRemote}
              onChange={(e) => setIncludeRemote(e.target.checked)}
              className="rounded border-line"
            />
            Query configured remote probe agent
          </label>
        </div>
      )}

      {validationError && (
        <p role="alert" className="mt-3 text-xs font-medium text-rose-400">
          {validationError}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-muted">
        <span>Quick targets:</span>
        {SAMPLE_TARGETS.map((sample) => (
          <button
            key={sample}
            type="button"
            disabled={loading}
            onClick={() => {
              setUrl(sample);
              validateAndSubmit(sample);
            }}
            className="rounded-md border border-line bg-elevated px-2 py-0.5 font-mono-ui text-[10px] text-subtle hover:border-accent/40 hover:text-ink disabled:opacity-50"
          >
            {sample}
          </button>
        ))}
      </div>
    </form>
  );
}
