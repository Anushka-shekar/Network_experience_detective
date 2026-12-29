import { AlertTriangle, Clock, Info } from "lucide-react";

function validMs(val) {
  return typeof val === "number" && Number.isFinite(val) && val >= 0 ? val : null;
}

function derivePhases(result) {
  const dns = result?.dns || {};
  const tcp = result?.tcp || {};
  const tls = result?.tls || {};
  const http = result?.http || {};
  const pt = http.phaseTimings || null;
  const isHttps = String(result?.targetUrl || "").toLowerCase().startsWith("https://") && tls.applicable !== false;

  // Use accurate non-overlapping phase timings when recorded by the backend.
  // For older stored records without phaseTimings, derive deltas conservatively from cumulative HTTP timestamps.
  const dnsMs = validMs(pt?.dnsMs ?? dns.durationMs);
  const tcpMs = validMs(pt?.tcpConnectMs ?? http.tcpConnectionMs ?? tcp.durationMs);

  let tlsMs = null;
  if (isHttps) {
    if (pt && validMs(pt.tlsHandshakeMs) !== null) {
      tlsMs = pt.tlsHandshakeMs;
    } else if (validMs(http.tlsHandshakeMs) !== null && validMs(http.tcpConnectionMs) !== null) {
      tlsMs = Number(Math.max(0, http.tlsHandshakeMs - http.tcpConnectionMs).toFixed(2));
    } else {
      tlsMs = validMs(tls.durationMs);
    }
  }

  let serverWaitMs = null;
  if (pt && validMs(pt.serverWaitMs) !== null) {
    serverWaitMs = pt.serverWaitMs;
  } else if (validMs(http.ttfbMs) !== null) {
    const preWait = isHttps
      ? (validMs(http.tlsHandshakeMs) ?? validMs(http.tcpConnectionMs) ?? 0)
      : (validMs(http.tcpConnectionMs) ?? 0);
    serverWaitMs = Number(Math.max(0, http.ttfbMs - preWait).toFixed(2));
  }

  const contentTransferMs = validMs(pt?.contentTransferMs ?? http.contentTransferMs);

  const phases = [
    {
      key: "dns",
      label: "DNS Lookup",
      durationMs: dnsMs,
      color: "bg-emerald-400",
      textColor: "text-emerald-400",
      detail: dns.success === false
        ? `Failed (${dns.errorCode || "DNS_ERROR"})`
        : dns.classification === "literal"
          ? "IP literal (no lookup)"
          : "Hostname -> IP resolution"
    },
    {
      key: "tcp",
      label: "TCP Connect",
      durationMs: tcpMs,
      color: "bg-sky-400",
      textColor: "text-sky-400",
      detail: tcp.success === false
        ? `Failed (${tcp.errorCode || "TCP_ERROR"})`
        : "3-way SYN/SYN-ACK/ACK handshake"
    },
    {
      key: "tls",
      label: "TLS Handshake",
      durationMs: isHttps ? tlsMs : null,
      notApplicable: !isHttps,
      color: "bg-violet-400",
      textColor: "text-violet-400",
      detail: !isHttps
        ? "Not applicable (HTTP)"
        : tls.success === false
          ? `Failed (${tls.errorCode || "TLS_ERROR"})`
          : tls.protocol || http.tlsVersion || "Encrypted session negotiation"
    },
    {
      key: "ttfb",
      label: "Server Wait (TTFB)",
      durationMs: serverWaitMs,
      color: "bg-amber-400",
      textColor: "text-amber-400",
      detail: http.statusCode != null
        ? `HTTP ${http.statusCode} processing & first byte`
        : http.error || "Waiting for first byte"
    },
    {
      key: "transfer",
      label: "Content Transfer",
      durationMs: contentTransferMs,
      color: "bg-rose-400",
      textColor: "text-rose-400",
      detail: http.responseSizeBytes != null
        ? `Downloading ${http.responseSizeBytes.toLocaleString()} bytes`
        : "Response body transfer"
    }
  ];

  // Compute sequential offsets strictly for non-null phases
  let cursor = 0;
  const rows = phases.map((phase) => {
    const startMs = cursor;
    if (phase.durationMs !== null) {
      cursor = Number((cursor + phase.durationMs).toFixed(2));
    }
    return {
      ...phase,
      startMs,
      endMs: phase.durationMs !== null ? cursor : null
    };
  });

  const measuredRows = rows.filter((r) => r.durationMs !== null && r.durationMs > 0);
  const slowest = measuredRows.length
    ? measuredRows.reduce((max, cur) => (cur.durationMs > max.durationMs ? cur : max), measuredRows[0])
    : null;

  return {
    rows,
    totalMs: Number(cursor.toFixed(2)),
    hasAny: rows.some((r) => r.durationMs !== null),
    slowest
  };
}

export default function RequestWaterfall({ result }) {
  if (!result) return null;

  const { rows, totalMs, hasAny, slowest } = derivePhases(result);
  const scaleMax = Math.max(totalMs, 1);

  return (
    <section className="panel p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Clock size={16} className="text-accent" />
            <h3 className="text-sm font-semibold text-ink">Request Timing Waterfall</h3>
          </div>
          <p className="mt-0.5 text-xs text-muted">
            Non-overlapping phase breakdown: DNS → TCP → TLS → Server Wait (TTFB) → Content Transfer.
          </p>
        </div>

        {hasAny && (
          <span className="rounded-full border border-line bg-elevated px-3 py-1 font-mono-ui text-[11px] text-ink">
            Combined timeline: {totalMs} ms
          </span>
        )}
      </div>

      {!hasAny ? (
        <div className="panel-inset flex items-center justify-center py-8 text-xs text-muted">
          No phase timing measurements were recorded for this investigation.
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map((phase) => {
            const pctStart = phase.durationMs !== null ? (phase.startMs / scaleMax) * 100 : 0;
            const pctWidth = phase.durationMs !== null
              ? Math.max(1.2, (phase.durationMs / scaleMax) * 100)
              : 0;
            const sharePct = phase.durationMs !== null && totalMs > 0
              ? ((phase.durationMs / totalMs) * 100).toFixed(1)
              : null;
            const isSlowest = slowest?.key === phase.key && phase.durationMs > 20;

            return (
              <div key={phase.key} className="grid grid-cols-1 items-center gap-2 sm:grid-cols-12">
                <div className="sm:col-span-3">
                  <div className="flex items-center gap-1.5">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${phase.durationMs !== null ? phase.color : "bg-line"}`} />
                    <span className="text-xs font-medium text-ink">{phase.label}</span>
                  </div>
                  <p className="mt-0.5 truncate pl-3.5 text-[10px] text-muted" title={phase.detail}>
                    {phase.detail}
                  </p>
                </div>

                <div className="relative h-7 overflow-hidden rounded-md border border-line bg-elevated sm:col-span-6">
                  {phase.durationMs !== null ? (
                    <div
                      className={`absolute top-1.5 bottom-1.5 rounded ${phase.color} transition-all duration-300`}
                      style={{
                        left: `${Math.min(98, pctStart)}%`,
                        width: `${Math.min(100 - Math.min(98, pctStart), pctWidth)}%`
                      }}
                      title={`${phase.label}: ${phase.durationMs} ms (${phase.startMs} -> ${phase.endMs} ms)`}
                    />
                  ) : (
                    <span className="flex h-full items-center px-2.5 text-[10px] text-muted">
                      {phase.notApplicable ? "Skipped (HTTP)" : "Unavailable"}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 sm:col-span-3 sm:justify-end">
                  <span className={`font-mono-ui text-xs ${isSlowest ? phase.textColor : "text-ink"}`}>
                    {phase.durationMs !== null ? `${phase.durationMs} ms` : "—"}
                  </span>
                  <span className="w-12 text-right font-mono-ui text-[10px] text-muted">
                    {sharePct !== null ? `${sharePct}%` : ""}
                  </span>
                </div>
              </div>
            );
          })}

          {slowest && (
            <div className="mt-2 flex items-start gap-2 rounded-lg border border-amber-400/25 bg-amber-400/5 px-3 py-2 text-[11px] text-subtle">
              <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-400" />
              <p>
                <strong className="text-ink">Largest delay: {slowest.label}</strong> ({slowest.durationMs} ms,{" "}
                {totalMs > 0 ? ((slowest.durationMs / totalMs) * 100).toFixed(1) : "0"}% of the combined phase timeline).{" "}
                {slowest.key === "ttfb"
                  ? "This usually reflects origin server processing, database queries, or uncached dynamic generation."
                  : slowest.key === "dns"
                    ? "Check DNS TTL, resolver performance, or authoritative nameserver proximity."
                    : slowest.key === "tcp"
                      ? "TCP handshake delay typically reflects network distance (RTT) or path congestion."
                      : slowest.key === "tls"
                        ? "TLS delay can indicate certificate chain overhead, missing session resumption, or TLS 1.2 extra RTT."
                        : "Content transfer depends on response payload size, compression, and link bandwidth."}
              </p>
            </div>
          )}

          <div className="flex items-start gap-1.5 text-[10px] text-muted">
            <Info size={12} className="mt-0.5 shrink-0" />
            <span>
              DNS is measured as a separate lookup prior to opening the HTTP socket. Raw HTTP cumulative TTFB includes TCP/TLS setup; this chart displays non-overlapping phase deltas so phases are never double-counted.
            </span>
          </div>
        </div>
      )}
    </section>
  );
}
