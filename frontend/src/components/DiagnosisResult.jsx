import {
  CheckCircle2,
  Clock3,
  Globe2,
  ShieldCheck,
  XCircle
} from "lucide-react";

function formatTimestamp(timestamp) {
  if (!timestamp) return "—";
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? timestamp : date.toLocaleString();
}

function Value({ value, suffix = "" }) {
  return (
    <span className="font-mono-ui text-sm text-slate-100">
      {value === null || value === undefined ? "Unavailable" : `${value}${suffix}`}
    </span>
  );
}

export default function DiagnosisResult({ result }) {
  if (!result) {
    return (
      <div className="panel flex min-h-[190px] flex-col items-center justify-center px-6 text-center">
        <Globe2 size={20} className="mb-3 text-muted" />
        <p className="text-sm font-medium text-slate-300">No diagnosis yet</p>
        <p className="mt-1 text-xs text-muted">Enter a public URL to start the network checks.</p>
      </div>
    );
  }

  const http = result.http || {};
  const dns = result.dns || {};
  const ping = result.ping || {};
  const tcp = result.tcp || {};
  const tls = result.tls || {};
  const health = result.networkHealth || {};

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
        ? "The server returned a 4xx client error. DNS, TCP, and HTTP connectivity may still be working."
        : httpClass === 5
          ? "The server returned a 5xx server error after receiving the request."
          : http.error || dns.error || tcp.error || tls.error || "No HTTP status was received.";

  return (
    <div className="space-y-5">
      <section className="panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white">Latest diagnosis</p>
            <p className="mt-1 break-all font-mono-ui text-[11px] text-muted">{result.targetUrl}</p>
          </div>
          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] ${
            httpClass === 2
              ? "border-accent/20 bg-accent/10 text-accent"
              : "border-rose-400/20 bg-rose-400/10 text-rose-300"
          }`}>
            {httpClass === 2 || httpClass === 3 || httpClass === 4 || httpClass === 5
              ? <CheckCircle2 size={13} />
              : <XCircle size={13} />}
            {responseLabel}
          </span>
        </div>

        <div className="grid gap-0 sm:grid-cols-3">
          <div className="border-b border-line p-5 sm:border-b-0 sm:border-r">
            <p className="text-[11px] uppercase tracking-wider text-muted">HTTP status</p>
            <p className="mt-2 text-xl font-semibold text-white">{http.statusCode ?? "—"}</p>
            <p className="mt-1 text-[11px] text-muted">{statusExplanation}</p>
          </div>
          <div className="border-b border-line p-5 sm:border-b-0 sm:border-r">
            <p className="text-[11px] uppercase tracking-wider text-muted">TTFB</p>
            <p className="mt-2 text-xl font-semibold text-white">
              {http.ttfbMs == null ? "—" : `${http.ttfbMs} ms`}
            </p>
            <p className="mt-1 text-[11px] text-muted">Request start to first response bytes</p>
          </div>
          <div className="p-5">
            <p className="text-[11px] uppercase tracking-wider text-muted">Total request</p>
            <p className="mt-2 text-xl font-semibold text-white">
              {http.totalDurationMs == null ? "—" : `${http.totalDurationMs} ms`}
            </p>
            <p className="mt-1 text-[11px] text-muted">{formatTimestamp(result.checkedAt)}</p>
          </div>
        </div>
      </section>

      <section className="panel p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold text-white">Network health pre-check</p>
            <p className="mt-1 text-xs text-muted">
              Status: <strong className="text-slate-200">{health.status || "Unavailable"}</strong>
            </p>
          </div>
          <ShieldCheck size={18} className="text-accent" />
        </div>
        {health.note && <p className="mb-3 text-xs text-amber-200">{health.note}</p>}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-line p-3">
            <p className="text-[10px] uppercase text-muted">Local interfaces</p>
            <p className="mt-2 text-xs text-slate-200">
              {health.interfaces?.length
                ? health.interfaces.map((item) => `${item.name}: ${item.address}`).join(", ")
                : "None detected"}
            </p>
          </div>
          <div className="rounded-lg border border-line p-3">
            <p className="text-[10px] uppercase text-muted">Default gateway</p>
            <p className="mt-2 text-xs text-slate-200">{health.defaultGateway?.address || "Unavailable"}</p>
            <p className="mt-1 text-[10px] text-muted">
              {health.gatewayCheck?.reachable === true ? "Ping replied" : health.gatewayCheck?.reachable === false ? "No ping reply" : "Not checked"}
            </p>
          </div>
          <div className="rounded-lg border border-line p-3">
            <p className="text-[10px] uppercase text-muted">Internet checks</p>
            <p className="mt-2 text-xs text-slate-200">
              {health.internetConnectivity
                ? `${health.internetConnectivity.successfulChecks}/${health.internetConnectivity.totalChecks} succeeded`
                : "Unavailable"}
            </p>
          </div>
          <div className="rounded-lg border border-line p-3">
            <p className="text-[10px] uppercase text-muted">DNS connectivity</p>
            <p className="mt-2 text-xs text-slate-200">
              {health.dnsConnectivity?.ok
                ? `${health.dnsConnectivity.durationMs} ms`
                : health.dnsConnectivity?.error || "Unavailable"}
            </p>
          </div>
        </div>
        {health.interfaces?.map((item) => (
          <p key={`${item.name}-${item.address}`} className="mt-2 text-[10px] text-muted">
            Interface {item.name} · local IP {item.address}
          </p>
        ))}
      </section>

      <section className="panel p-5">
        <p className="mb-4 text-sm font-semibold text-white">Connection analysis</p>
        <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <p className="text-[10px] text-muted">DNS lookup</p>
            <Value value={dns.durationMs} suffix=" ms" />
            <p className="mt-1 break-words text-[10px] text-muted">
              {dns.success === true
                ? "Resolved"
                : dns.success === false
                  ? `${dns.errorCode || "DNS error"}: ${dns.error || "Lookup failed"}`
                  : "Unavailable"}
            </p>
          </div>
          <div><p className="text-[10px] text-muted">IPv4</p><Value value={dns.ipv4?.join(", ") || null} /></div>
          <div><p className="text-[10px] text-muted">IPv6</p><Value value={dns.ipv6?.join(", ") || null} /></div>
          <div><p className="text-[10px] text-muted">TCP connection</p><Value value={tcp.durationMs ?? http.tcpConnectionMs} suffix=" ms" /></div>
          <div><p className="text-[10px] text-muted">TLS handshake</p><Value value={tls.applicable === false ? "Not applicable" : tls.durationMs ?? http.tlsHandshakeMs} suffix=" ms" /></div>
          <div><p className="text-[10px] text-muted">TLS protocol</p><Value value={tls.protocol || http.tlsVersion} /></div>
        </div>
        {tls.certificate && (
          <p className="mt-3 break-words text-[10px] text-muted">
            Certificate subject: {JSON.stringify(tls.certificate.subject)} · valid to {tls.certificate.validTo}
          </p>
        )}
      </section>

      <section className="panel p-5">
        <p className="mb-4 text-sm font-semibold text-white">Ping and packet loss</p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div><p className="text-[10px] text-muted">Minimum RTT</p><Value value={ping.minRttMs} suffix=" ms" /></div>
          <div><p className="text-[10px] text-muted">Average RTT</p><Value value={ping.averageRttMs} suffix=" ms" /></div>
          <div><p className="text-[10px] text-muted">Maximum RTT</p><Value value={ping.maxRttMs} suffix=" ms" /></div>
          <div><p className="text-[10px] text-muted">Packet loss</p><Value value={ping.packetLossPercent} suffix="%" /></div>
        </div>
        <p className="mt-3 text-[10px] text-muted">
          {ping.error || (ping.failedProbes != null
            ? `${ping.failedProbes} of ${ping.probesSent} probes failed.`
            : "Ping unavailable. ICMP failure alone does not mean internet is disconnected.")}
        </p>
      </section>

      <section className="panel overflow-hidden">
        <div className="border-b border-line px-5 py-4">
          <p className="text-sm font-semibold text-white">Traceroute hops</p>
          <p className="mt-1 text-[10px] text-muted">
            {result.traceroute?.error || "Timeouts may indicate filtered probes, not necessarily a broken route."}
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-left text-xs">
            <thead className="text-[10px] uppercase text-muted">
              <tr>
                <th className="px-5 py-3">Hop</th>
                <th className="px-5 py-3">IP address</th>
                <th className="px-5 py-3">Response</th>
                <th className="px-5 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {result.traceroute?.hops?.length ? result.traceroute.hops.map((hop) => (
                <tr key={hop.hop}>
                  <td className="px-5 py-3">{hop.hop}</td>
                  <td className="px-5 py-3 font-mono-ui">{hop.ipAddress || "—"}</td>
                  <td className="px-5 py-3">{hop.responseTimeMs == null ? "—" : `${hop.responseTimeMs} ms`}</td>
                  <td className={`px-5 py-3 ${hop.timeout ? "text-amber-300" : "text-accent"}`}>{hop.status}</td>
                </tr>
              )) : (
                <tr><td colSpan="4" className="px-5 py-5 text-muted">No hop measurements returned.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel p-5">
        <p className="mb-3 text-sm font-semibold text-white">Root cause summary</p>
        <div className="space-y-3">
          {(result.rootCauses || []).map((cause, index) => (
            <article key={`${cause.issue}-${index}`} className="rounded-lg border border-line bg-white/[0.02] p-4">
              <p className="text-sm font-medium text-accent">{cause.issue}</p>
              <p className="mt-2 text-xs text-slate-200">Evidence: {cause.evidence}</p>
              <p className="mt-1 text-xs leading-relaxed text-muted">{cause.explanation}</p>
              <p className="mt-2 text-xs text-slate-300">Next step: {cause.nextStep}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}