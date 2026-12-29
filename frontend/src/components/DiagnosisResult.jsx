import { useState } from "react";
import {
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  FileJson,
  Globe2,
  Laptop,
  Layers,
  Network,
  Radio,
  Server,
  ShieldCheck,
  XCircle
} from "lucide-react";
import { getInvestigationReportUrl } from "../services/api";
import InfoTooltip from "./InfoTooltip";
import RequestWaterfall from "./RequestWaterfall";

function formatTimestamp(timestamp) {
  if (!timestamp) return "—";
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? timestamp : date.toLocaleString();
}

function formatBytes(bytes) {
  if (bytes === null || bytes === undefined) return "Unavailable";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function Value({ value, suffix = "" }) {
  return (
    <span className="font-mono-ui text-sm text-ink">
      {value === null || value === undefined ? "Unavailable" : `${value}${suffix}`}
    </span>
  );
}

function ExpandablePanel({ title, subtitle, icon: Icon, badge, defaultOpen = true, children }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="panel overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-5 py-4 text-left transition hover:bg-elevated"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          {Icon && <Icon size={17} className="shrink-0 text-accent" />}
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">{title}</p>
            {subtitle && <p className="truncate text-xs text-muted">{subtitle}</p>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {badge}
          {open ? <ChevronDown size={16} className="text-muted" /> : <ChevronRight size={16} className="text-muted" />}
        </div>
      </button>
      {open && <div className="border-t border-line p-5">{children}</div>}
    </section>
  );
}

function familyLookupLabel(name, lookup, addresses, resolver) {
  if (lookup?.status === "resolved") {
    const values = lookup.addresses?.map((record) => record.address) || addresses || [];
    return `${name} resolved (${lookup.durationMs ?? "—"} ms)${values.length ? `: ${values.join(", ")}` : ""}`;
  }
  if (lookup?.status === "no_record") return `No ${name} record available`;
  if (lookup?.status === "lookup_failed") {
    return `${name} lookup failed (${lookup.errorCode || "DNS_ERROR"}): ${lookup.error || "Resolver lookup failed."}`;
  }
  if (lookup?.status === "not_applicable") return `${name} lookup not applicable to this IP literal`;
  if (Array.isArray(addresses) && addresses.length) return `${name} resolved: ${addresses.join(", ")}`;
  return resolver === "literal"
    ? `${name} lookup not applicable to this IP literal`
    : `${name} lookup status unavailable`;
}

function networkHealthMeaning(status) {
  switch (status) {
    case "Healthy":
      return "The configured gateway, DNS, and independent internet checks succeeded.";
    case "Limited connectivity":
      return "Some external or gateway checks failed while at least one internet check succeeded.";
    case "Local network problem":
      return "No active local interface or reachable gateway was confirmed.";
    case "No internet":
      return "The local network may be present, but external internet checks did not succeed.";
    case "DNS problem":
      return "The pre-check could not confirm DNS connectivity.";
    default:
      return "The available pre-checks could not determine network health confidently.";
  }
}

export default function DiagnosisResult({ result, onAskAi }) {
  if (!result) {
    return (
      <div className="panel flex min-h-[190px] flex-col items-center justify-center px-6 text-center">
        <Globe2 size={22} className="mb-3 text-muted" />
        <p className="text-sm font-medium text-ink">No investigation loaded</p>
        <p className="mt-1 text-xs text-muted">
          Enter a public URL above or pick a recent run from History to inspect measurements.
        </p>
      </div>
    );
  }

  const http = result.http || {};
  const dns = result.dns || {};
  const ping = result.ping || {};
  const tcp = result.tcp || {};
  const tls = result.tls || {};
  const health = result.networkHealth || {};
  const protocols = result.protocols || null;
  const cdnCache = http.cdnCache || null;
  const coldWarmHttp = http.coldWarm || null;
  const perspective = result.perspectiveComparison || null;

  const statusCode = Number.isInteger(http.statusCode) ? http.statusCode : null;
  const httpClass = statusCode === null ? null : Math.floor(statusCode / 100);

  const responseLabel = httpClass === 2
    ? "Successful HTTP response"
    : httpClass === 3
      ? "HTTP redirect response"
      : httpClass === 4
        ? "HTTP client error"
        : httpClass === 5
          ? "HTTP server error"
          : result.skipped
            ? "Remote checks skipped"
            : dns.success === false
              ? "DNS resolution error"
              : tcp.success === false
                ? "TCP connection error"
                : tls.success === false
                  ? "TLS handshake error"
                  : /timeout|timed out/i.test(http.error || "")
                    ? "HTTP request timeout"
                    : "No HTTP response";

  const statusExplanation = httpClass === 2
    ? "The server returned a successful 2xx response."
    : httpClass === 3
      ? "The server returned a 3xx redirect. This is an HTTP response, not a connection failure."
      : httpClass === 4
        ? "The server returned a 4xx client error. DNS, TCP, and HTTP connectivity still succeeded."
        : httpClass === 5
          ? "The server returned a 5xx server error after receiving the request."
          : http.error || dns.error || tcp.error || tls.error || "No HTTP status was received.";

  const maxHopLatency = Math.max(
    1,
    ...(result.traceroute?.hops || []).map((h) => h.responseTimeMs || 0)
  );

  return (
    <div className="space-y-4">
      <section className="panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">Target Diagnostic Summary</p>
            <p className="mt-1 break-all font-mono-ui text-xs text-muted">{result.targetUrl}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {result.intelligence?.healthScore?.available && (
              <span
                className={`rounded-full border px-3 py-1 font-mono-ui text-xs font-semibold ${
                  result.intelligence.healthScore.score >= 85
                    ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-400"
                    : result.intelligence.healthScore.score >= 60
                      ? "border-amber-400/30 bg-amber-400/10 text-amber-400"
                      : "border-rose-400/30 bg-rose-400/10 text-rose-400"
                }`}
                title="Explainable score derived from measured metrics and configured thresholds"
              >
                Health {result.intelligence.healthScore.score}/100 ({result.intelligence.healthScore.grade})
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                httpClass === 2
                  ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-400"
                  : httpClass === 3
                    ? "border-sky-400/30 bg-sky-400/10 text-sky-400"
                    : httpClass === 4
                      ? "border-amber-400/30 bg-amber-400/10 text-amber-400"
                      : "border-rose-400/30 bg-rose-400/10 text-rose-400"
              }`}
            >
              {httpClass >= 2 && httpClass <= 5 ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
              {responseLabel}
            </span>
            {result.id && (
              <div className="no-print flex items-center gap-1.5">
                {onAskAi && (
                  <button
                    type="button"
                    onClick={() => onAskAi(result)}
                    className="inline-flex items-center gap-1 rounded-lg border border-accent/40 bg-accent/10 px-2.5 py-1 text-[11px] font-medium text-accent transition hover:bg-accent/20"
                  >
                    <Bot size={12} />
                    Ask NED AI
                  </button>
                )}
                <a
                  href={getInvestigationReportUrl(result.id, "pdf")}
                  className="inline-flex items-center gap-1 rounded-lg border border-line bg-elevated px-2.5 py-1 text-[11px] text-ink transition hover:border-accent/40"
                >
                  <Download size={12} />
                  PDF
                </a>
                <a
                  href={getInvestigationReportUrl(result.id, "json")}
                  className="inline-flex items-center gap-1 rounded-lg border border-line bg-elevated px-2.5 py-1 text-[11px] text-ink transition hover:border-accent/40"
                >
                  <FileJson size={12} />
                  JSON
                </a>
              </div>
            )}
          </div>
        </div>

        <div className="grid gap-0 sm:grid-cols-2 lg:grid-cols-5">
          <div className="border-b border-line p-4 lg:border-b-0 lg:border-r">
            <p className="text-[11px] uppercase tracking-wider text-muted">HTTP status</p>
            <p className="mt-1.5 text-xl font-semibold text-ink">{http.statusCode ?? "—"}</p>
            <p className="mt-1 text-[11px] text-muted">{statusExplanation}</p>
            {httpClass === 3 && (
              <p className="mt-1.5 break-all text-[11px] text-sky-400">
                Location: {http.location || "No Location header"}
                {http.redirectSafety && !http.redirectSafety.safe && (
                  <span className="ml-1 rounded bg-rose-400/15 px-1.5 py-0.5 text-[10px] text-rose-400">
                    Blocked target ({http.redirectSafety.reason})
                  </span>
                )}
              </p>
            )}
          </div>
          <div className="border-b border-line p-4 lg:border-b-0 lg:border-r">
            <p className="text-[11px] uppercase tracking-wider text-muted">
              TTFB
              <InfoTooltip text="Time to First Byte: elapsed time from request start until first response byte arrives." />
            </p>
            <p className="mt-1.5 text-xl font-semibold text-ink">
              {http.ttfbMs == null ? "Unavailable" : `${http.ttfbMs} ms`}
            </p>
            <p className="mt-1 text-[11px] text-muted">First response byte</p>
          </div>
          <div className="border-b border-line p-4 lg:border-b-0 lg:border-r">
            <p className="text-[11px] uppercase tracking-wider text-muted">Content transfer</p>
            <p className="mt-1.5 text-xl font-semibold text-ink">
              {http.contentTransferMs == null ? "Unavailable" : `${http.contentTransferMs} ms`}
            </p>
            <p className="mt-1 text-[11px] text-muted">Size: {formatBytes(http.responseSizeBytes)}</p>
          </div>
          <div className="border-b border-line p-4 lg:border-b-0 lg:border-r">
            <p className="text-[11px] uppercase tracking-wider text-muted">Total HTTP</p>
            <p className="mt-1.5 text-xl font-semibold text-ink">
              {http.totalDurationMs == null ? "Unavailable" : `${http.totalDurationMs} ms`}
            </p>
            <p className="mt-1 text-[11px] text-muted">
              {http.protocolVersion || "HTTP"} {http.alpnProtocol ? `(ALPN: ${http.alpnProtocol})` : ""}
            </p>
          </div>
          <div className="p-4">
            <p className="text-[11px] uppercase tracking-wider text-muted">Measured at</p>
            <p className="mt-1.5 text-xs font-medium text-ink">{formatTimestamp(result.checkedAt)}</p>
            <p className="mt-1 text-[11px] text-muted">
              CDN: {cdnCache?.cdn?.provider || "Unconfirmed"}
            </p>
          </div>
        </div>
      </section>

      <RequestWaterfall result={result} />

      <ExpandablePanel
        title="DNS, TCP & TLS Connection Phases"
        subtitle={`Resolved IP: ${ping.targetIp || dns.ipv4?.[0] || "Unavailable"} · Classification: ${dns.classification || "unknown"}`}
        icon={Server}
        defaultOpen
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="panel-inset p-3.5">
            <p className="text-[11px] text-muted">
              DNS lookup
              <InfoTooltip text="Time taken to translate the hostname into IPv4/IPv6 addresses via the OS resolver." />
            </p>
            <p className="mt-1"><Value value={dns.durationMs} suffix=" ms" /></p>
            <p className="mt-1 text-[11px] text-subtle">
              {dns.success ? "Resolved" : `${dns.errorCode || "DNS_ERROR"}: ${dns.error || "Failed"}`}
            </p>
          </div>
          <div className="panel-inset p-3.5">
            <p className="text-[11px] text-muted">
              TCP handshake
              <InfoTooltip text="Three-way SYN/SYN-ACK/ACK setup time to the destination port." />
            </p>
            <p className="mt-1"><Value value={tcp.durationMs ?? http.tcpConnectionMs} suffix=" ms" /></p>
            <p className="mt-1 text-[11px] text-subtle">
              {tcp.success === true ? `Port ${tcp.targetPort || "—"} connected` : tcp.error || "Unavailable"}
            </p>
          </div>
          <div className="panel-inset p-3.5">
            <p className="text-[11px] text-muted">
              TLS handshake
              <InfoTooltip text="Encrypted HTTPS negotiation and certificate verification time." />
            </p>
            <p className="mt-1">
              <Value
                value={tls.applicable === false ? "Not applicable (HTTP)" : tls.durationMs ?? http.tlsHandshakeMs}
                suffix={tls.applicable === false ? "" : " ms"}
              />
            </p>
            <p className="mt-1 text-[11px] text-subtle">
              {tls.applicable === false
                ? "Plaintext HTTP"
                : tls.protocol || http.tlsVersion || tls.error || "Unavailable"}
            </p>
          </div>
          <div className="panel-inset p-3.5">
            <p className="text-[11px] text-muted">DNS Cold vs Warm</p>
            <p className="mt-1 font-mono-ui text-sm text-ink">
              {dns.coldWarmComparison?.available
                ? `${dns.coldWarmComparison.coldDurationMs} → ${dns.coldWarmComparison.warmDurationMs} ms`
                : "Unavailable"}
            </p>
            <p className="mt-1 text-[11px] text-subtle">
              {dns.coldWarmComparison?.available
                ? dns.coldWarmComparison.cacheObserved
                  ? "Local OS resolver cache speedup observed"
                  : "No large OS cache speedup observed"
                : dns.coldWarmComparison?.reason || "Not applicable"}
            </p>
          </div>
        </div>

        <div className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
          <div className="panel-inset p-3">
            <p className="text-[11px] font-medium text-ink">IPv4 &amp; IPv6 Resolution</p>
            <p className="mt-1.5 break-words text-[11px] text-subtle">
              {familyLookupLabel("IPv4 (A)", dns.ipv4Lookup, dns.ipv4, dns.resolver)}
            </p>
            <p className="mt-1 break-words text-[11px] text-subtle">
              {familyLookupLabel("IPv6 (AAAA)", dns.ipv6Lookup, dns.ipv6, dns.resolver)}
            </p>
          </div>
          <div className="panel-inset p-3">
            <p className="text-[11px] font-medium text-ink">DNS Record &amp; TLS Certificate Details</p>
            <p className="mt-1.5 text-[11px] text-subtle">
              CNAME: {dns.recordDetails?.cnameChain?.length ? dns.recordDetails.cnameChain.join(" → ") : "None / Unavailable"}
              {dns.recordDetails?.ipv4TtlSeconds != null ? ` · TTL: ${dns.recordDetails.ipv4TtlSeconds}s` : ""}
            </p>
            <p className="mt-1 break-words text-[11px] text-subtle">
              {tls.certificate
                ? `Cert CN: ${tls.certificate.subject?.CN || "—"} · Issuer: ${tls.certificate.issuer?.O || tls.certificate.issuer?.CN || "—"} · Valid to ${tls.certificate.validTo}${tls.certificate.daysUntilExpiry != null ? ` (${tls.certificate.daysUntilExpiry}d left)` : ""}`
                : "TLS certificate details unavailable."}
            </p>
          </div>
        </div>
      </ExpandablePanel>

      <ExpandablePanel
        title="HTTP Protocols, Cold/Warm Comparison & CDN / Cache Intelligence"
        subtitle={`Cache: ${cdnCache?.cache?.label || "Indeterminate"} · HTTP/2: ${protocols?.http2?.supported === true ? "Supported" : protocols?.http2?.supported === false ? "Unsupported" : "Unavailable"}`}
        icon={Layers}
        defaultOpen
      >
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="panel-inset p-4">
            <h4 className="text-xs font-semibold text-ink">Protocol Support Matrix</h4>
            <div className="mt-3 space-y-2.5 text-xs">
              <div className="flex items-center justify-between border-b border-line pb-2">
                <span className="text-subtle">HTTP/1.1</span>
                <span className="font-mono-ui text-ink">
                  {protocols?.http1?.supported
                    ? `HTTP ${protocols.http1.statusCode} · ${protocols.http1.totalDurationMs} ms`
                    : protocols?.http1?.reason || "Unavailable"}
                </span>
              </div>
              <div className="flex items-center justify-between border-b border-line pb-2">
                <span className="text-subtle">HTTP/2 (ALPN h2)</span>
                <span className={`font-mono-ui ${protocols?.http2?.supported ? "text-emerald-400" : "text-muted"}`}>
                  {protocols?.http2?.supported
                    ? `Supported · TTFB ${protocols.http2.ttfbMs} ms`
                    : protocols?.http2?.reason || "Unsupported / Unavailable"}
                </span>
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <span className="text-subtle">HTTP/3 (QUIC)</span>
                  <span className="font-mono-ui text-amber-400">
                    {protocols?.http3?.measured
                      ? protocols.http3.supported
                        ? `Supported · ${protocols.http3.totalDurationMs} ms`
                        : "Handshake failed"
                      : protocols?.http3?.advertisedViaAltSvc
                        ? "Advertised (Alt-Svc), unprobed"
                        : "Probe unavailable"}
                  </span>
                </div>
                {protocols?.http3?.reason && (
                  <p className="mt-1 text-[10px] leading-snug text-muted">{protocols.http3.reason}</p>
                )}
              </div>
            </div>
          </div>

          <div className="panel-inset p-4">
            <h4 className="text-xs font-semibold text-ink">CDN &amp; Cache Behavior</h4>
            <div className="mt-3 space-y-2 text-xs">
              <p className="text-subtle">
                <strong className="text-ink">CDN provider:</strong>{" "}
                {cdnCache?.cdn?.detected
                  ? `${cdnCache.cdn.provider} (${cdnCache.cdn.confidence} confidence)`
                  : "No definitive CDN signature detected"}
              </p>
              <p className="text-subtle">
                <strong className="text-ink">Cache status:</strong>{" "}
                {cdnCache?.cache?.label || "Indeterminate"}{" "}
                {cdnCache?.cache?.confidence ? `(${cdnCache.cache.confidence} confidence)` : ""}
              </p>
              <p className="text-[11px] leading-relaxed text-muted">
                {cdnCache?.cache?.explanation || "Cache headers were not available."}
              </p>
              {cdnCache?.cache?.evidence?.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {cdnCache.cache.evidence.map((ev, i) => (
                    <span
                      key={i}
                      className="rounded border border-line bg-panel px-1.5 py-0.5 font-mono-ui text-[10px] text-subtle"
                    >
                      {ev}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="panel-inset p-4">
            <h4 className="text-xs font-semibold text-ink">Cold vs Warm HTTP Request</h4>
            {coldWarmHttp?.available ? (
              <div className="mt-3 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted">Cold TTFB / Total:</span>
                  <span className="font-mono-ui text-ink">
                    {coldWarmHttp.cold.ttfbMs ?? "—"} / {coldWarmHttp.cold.totalDurationMs ?? "—"} ms
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">Warm TTFB / Total:</span>
                  <span className="font-mono-ui text-ink">
                    {coldWarmHttp.warm.ttfbMs ?? "—"} / {coldWarmHttp.warm.totalDurationMs ?? "—"} ms
                  </span>
                </div>
                <div className="flex justify-between border-t border-line pt-2">
                  <span className="text-muted">Total delta:</span>
                  <span className="font-mono-ui text-accent">
                    {coldWarmHttp.totalDeltaMs > 0 ? "+" : ""}{coldWarmHttp.totalDeltaMs} ms
                  </span>
                </div>
                <p className="text-[10px] leading-snug text-muted">{coldWarmHttp.note}</p>
              </div>
            ) : (
              <p className="mt-3 text-xs text-muted">
                {coldWarmHttp?.reason || "Cold/warm HTTP comparison is unavailable."}
              </p>
            )}
          </div>
        </div>

        {http.headers && Object.keys(http.headers).length > 0 && (
          <details className="mt-4 rounded-lg border border-line bg-elevated p-3">
            <summary className="cursor-pointer text-xs font-medium text-ink">
              Inspect measured HTTP response headers ({Object.keys(http.headers).length})
            </summary>
            <div className="mt-2.5 grid gap-1.5 font-mono-ui text-[11px] sm:grid-cols-2">
              {Object.entries(http.headers).map(([k, v]) => (
                <div key={k} className="truncate rounded border border-line bg-panel px-2.5 py-1.5" title={`${k}: ${v}`}>
                  <span className="text-accent">{k}:</span> <span className="text-subtle">{v}</span>
                </div>
              ))}
            </div>
          </details>
        )}
      </ExpandablePanel>

      <ExpandablePanel
        title="Browser vs Server-Side Perspective"
        subtitle="Distinguishes client browser telemetry from backend probe host measurements"
        icon={Laptop}
        defaultOpen={false}
      >
        {perspective?.available ? (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="panel-inset p-3">
                <p className="text-[10px] uppercase text-muted">Browser Online / Link</p>
                <p className="mt-1 text-xs font-medium text-ink">
                  {perspective.browserObserved?.online === true ? "Online" : "Offline"}
                  {perspective.browserObserved?.effectiveType
                    ? ` · ${perspective.browserObserved.effectiveType}`
                    : ""}
                </p>
                <p className="mt-1 text-[11px] text-muted">
                  Est. RTT: {perspective.browserObserved?.rttEstimateMs ?? "Unavailable"} ms
                </p>
              </div>
              <div className="panel-inset p-3">
                <p className="text-[10px] uppercase text-muted">Browser Direct Probe</p>
                <p className="mt-1 font-mono-ui text-xs text-ink">
                  {perspective.browserObserved?.browserProbe?.durationMs != null
                    ? `${perspective.browserObserved.browserProbe.durationMs} ms`
                    : "Unavailable"}
                </p>
                <p className="mt-1 text-[11px] text-muted">
                  {perspective.browserObserved?.browserProbe?.corsBlocked
                    ? "CORS-restricted (expected for 3rd-party sites)"
                    : perspective.browserObserved?.browserProbe?.reachable
                      ? "Reachable from browser"
                      : perspective.browserObserved?.browserProbe?.error || "Not attempted"}
                </p>
              </div>
              <div className="panel-inset p-3">
                <p className="text-[10px] uppercase text-muted">Backend Probe Total</p>
                <p className="mt-1 font-mono-ui text-xs text-ink">
                  {perspective.backendObserved?.totalHttpMs != null
                    ? `${perspective.backendObserved.totalHttpMs} ms`
                    : "Unavailable"}
                </p>
                <p className="mt-1 text-[11px] text-muted">
                  DNS {perspective.backendObserved?.dnsMs ?? "—"} · TCP {perspective.backendObserved?.tcpMs ?? "—"} ms
                </p>
              </div>
              <div className="panel-inset p-3">
                <p className="text-[10px] uppercase text-muted">Remote Vantage Agents</p>
                <p className="mt-1 text-xs font-medium text-ink">
                  {result.remoteAgents?.configured
                    ? `${result.remoteAgents.agents?.length || 0} queried`
                    : "Not configured"}
                </p>
                <p className="mt-1 text-[11px] text-muted">
                  {result.remoteAgents?.note || "No remote probes configured"}
                </p>
              </div>
            </div>

            {perspective.differences?.length > 0 && (
              <div className="space-y-2">
                {perspective.differences.map((d, idx) => (
                  <div key={idx} className="rounded-lg border border-line bg-elevated p-3 text-xs">
                    <p className="font-medium text-ink">{d.aspect}</p>
                    <p className="mt-1 text-subtle">{d.interpretation}</p>
                  </div>
                ))}
              </div>
            )}

            <ul className="space-y-1 text-[11px] text-muted">
              {(perspective.limitations || []).map((lim, i) => (
                <li key={i}>• {lim}</li>
              ))}
            </ul>
          </div>
        ) : (
          <p className="text-xs text-muted">
            Browser perspective telemetry was not attached to this run.
          </p>
        )}
      </ExpandablePanel>

      <ExpandablePanel
        title="Network Health Pre-check & Ping Stability"
        subtitle={`Host status: ${health.status || "Unavailable"} · Avg RTT: ${ping.averageRttMs ?? "—"} ms · Packet loss: ${ping.packetLossPercent ?? "—"}%`}
        icon={Radio}
        defaultOpen={false}
      >
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs text-subtle">{networkHealthMeaning(health.status)}</p>
            {health.note && <p className="mt-1 text-xs text-amber-400">{health.note}</p>}
          </div>
          <ShieldCheck size={18} className="shrink-0 text-accent" />
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="panel-inset p-3">
            <p className="text-[10px] uppercase text-muted">Local interfaces</p>
            <p className="mt-1.5 text-xs text-ink">
              {health.interfaces?.length
                ? health.interfaces.map((i) => `${i.name}: ${i.address}`).join(", ")
                : "None detected"}
            </p>
          </div>
          <div className="panel-inset p-3">
            <p className="text-[10px] uppercase text-muted">Default gateway</p>
            <p className="mt-1.5 text-xs text-ink">{health.defaultGateway?.address || "Unavailable"}</p>
            <p className="mt-0.5 text-[10px] text-muted">
              {health.gatewayCheck?.reachable === true ? "Ping replied" : health.gatewayCheck?.reachable === false ? "No ping reply" : "Not checked"}
            </p>
          </div>
          <div className="panel-inset p-3">
            <p className="text-[10px] uppercase text-muted">Ping Min / Avg / Max</p>
            <p className="mt-1.5 font-mono-ui text-xs text-ink">
              {ping.minRttMs ?? "—"} / {ping.averageRttMs ?? "—"} / {ping.maxRttMs ?? "—"} ms
            </p>
            <p className="mt-0.5 text-[10px] text-muted">
              {ping.probesReceived ?? 0}/{ping.probesSent ?? 0} replies
            </p>
          </div>
          <div className="panel-inset p-3">
            <p className="text-[10px] uppercase text-muted">Packet Loss &amp; Jitter</p>
            <p className="mt-1.5 font-mono-ui text-xs text-ink">
              {ping.packetLossPercent ?? "Unavailable"}% loss · {result.intelligence?.metrics?.jitterMs ?? "Unavailable"} ms jitter
            </p>
            <p className="mt-0.5 text-[10px] text-muted">{ping.error || "ICMP echo probe"}</p>
          </div>
        </div>
      </ExpandablePanel>

      <ExpandablePanel
        title="Network Route & Traceroute Visualization"
        subtitle={result.traceroute?.error || "Non-responsive hops indicate ICMP filtering and are not classified as packet loss."}
        icon={Network}
        defaultOpen
      >
        {result.traceroute?.tcpTraceroute && !result.traceroute.tcpTraceroute.supported && (
          <p className="mb-3 rounded-lg border border-line bg-elevated px-3 py-2 text-[11px] text-muted">
            {result.traceroute.tcpTraceroute.reason}
          </p>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs">
            <thead className="text-[10px] uppercase text-muted">
              <tr className="border-b border-line">
                <th className="px-3 py-2.5">Hop</th>
                <th className="px-3 py-2.5">IP &amp; Reverse DNS</th>
                <th className="px-3 py-2.5">ASN / ISP</th>
                <th className="px-3 py-2.5">Latency bar</th>
                <th className="px-3 py-2.5">Avg RTT</th>
                <th className="px-3 py-2.5">Classification</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {result.traceroute?.hops?.length ? (
                result.traceroute.hops.map((hop) => {
                  const pct = hop.responseTimeMs != null
                    ? Math.max(6, Math.min(100, Math.round((hop.responseTimeMs / maxHopLatency) * 100)))
                    : 0;
                  return (
                    <tr key={hop.hop} className="hover:bg-elevated/60">
                      <td className="px-3 py-2.5 font-mono-ui text-ink">{hop.hop}</td>
                      <td className="px-3 py-2.5">
                        <p className="font-mono-ui text-ink">{hop.ipAddress || "* * *"}</p>
                        {hop.hostname && <p className="text-[10px] text-muted">{hop.hostname}</p>}
                      </td>
                      <td className="px-3 py-2.5 text-[11px] text-subtle">
                        {hop.asn ? `${hop.asn}${hop.isp ? ` · ${hop.isp}` : ""}` : "Unavailable"}
                      </td>
                      <td className="w-36 px-3 py-2.5">
                        {hop.responseTimeMs != null ? (
                          <div className="h-2 w-full overflow-hidden rounded-full bg-elevated">
                            <div
                              className={`h-full rounded-full ${
                                hop.latencySpike ? "bg-amber-400" : "bg-accent"
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        ) : (
                          <span className="text-[10px] text-muted">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono-ui text-ink">
                        {hop.responseTimeMs == null ? "—" : `${hop.responseTimeMs} ms`}
                        {hop.latencySpike && (
                          <span className="ml-1.5 rounded bg-amber-400/15 px-1.5 py-0.5 text-[9px] text-amber-400">
                            +{hop.deltaFromPreviousMs} ms spike
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] ${
                            hop.classification === "destination"
                              ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-400"
                              : hop.classification === "unresponsive_hop"
                                ? "border-line bg-elevated text-muted"
                                : hop.classification === "partial_loss"
                                  ? "border-amber-400/30 bg-amber-400/10 text-amber-400"
                                  : "border-sky-400/30 bg-sky-400/10 text-sky-400"
                          }`}
                        >
                          {hop.status}
                        </span>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan="6" className="px-3 py-6 text-center text-muted">
                    No traceroute hop measurements returned.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </ExpandablePanel>
    </div>
  );
}
