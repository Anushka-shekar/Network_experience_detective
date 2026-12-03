import { ArrowUpRight, LoaderCircle, Link2 } from "lucide-react";
import { useState } from "react";

export default function DiagnosisForm({ onAnalyze, loading }) {
  const [url, setUrl] = useState("");
  const [validationError, setValidationError] = useState("");

  function handleSubmit(event) {
    event.preventDefault();
    setValidationError("");

    const value = url.trim();
    let parsed;

    try {
      parsed = new URL(value);
    } catch {
      setValidationError("Enter a complete URL, including https:// or http://.");
      return;
    }

    if (!["http:", "https:"].includes(parsed.protocol)) {
      setValidationError("Only HTTP and HTTPS URLs are supported.");
      return;
    }

    onAnalyze(value);
  }

  return (
    <form onSubmit={handleSubmit} className="panel grid-bg p-5 sm:p-6">
      <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" />
            <p className="text-sm font-semibold text-white">Run a diagnosis</p>
          </div>
          <p className="mt-1.5 text-xs text-muted">
            Measure the total time for one HTTP GET request.
          </p>
        </div>
        <span className="w-fit rounded-md border border-line bg-[#0c1220]/80 px-2.5 py-1 font-mono-ui text-[10px] text-[#9ba8bc]">
          HTTP / HTTPS
        </span>
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <label className="relative flex min-w-0 flex-1 items-center">
          <Link2 size={17} className="absolute left-4 text-[#7f8ba0]" />
          <span className="sr-only">Website or API URL</span>
          <input
            type="url"
            inputMode="url"
            placeholder="https://api.example.com/health"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            disabled={loading}
            className="h-12 w-full rounded-lg border border-line bg-[#0c1220] pl-11 pr-4 text-sm text-white placeholder:text-[#657188] disabled:opacity-60"
          />
        </label>
        <button
          type="submit"
          disabled={loading}
          className="flex h-12 items-center justify-center gap-2 rounded-lg bg-accent px-5 text-sm font-semibold text-[#071512] transition hover:bg-[#8cebd1] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading ? (
            <>
              <LoaderCircle size={16} className="animate-spin" />
              Analyzing
            </>
          ) : (
            <>
              Analyze
              <ArrowUpRight size={16} />
            </>
          )}
        </button>
      </div>

      {validationError && (
        <p role="alert" className="mt-3 text-xs text-rose-300">
          {validationError}
        </p>
      )}

      <p className="mt-3 text-[11px] leading-relaxed text-[#758198]">
        This phase measures one HTTP request’s total elapsed time. DNS timing,
        packet loss, ping, and network hops are not measured.
      </p>
    </form>
  );
}