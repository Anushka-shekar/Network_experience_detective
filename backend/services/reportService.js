const { readMetrics } = require("./intelligenceService");

/**
 * Escapes characters for PDF literal string syntax inside parentheses.
 * Replaces non-ASCII characters with safe ASCII equivalents so Helvetica renders cleanly.
 */
function pdfText(value) {
  return String(value ?? "")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2192]/g, "->")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function wrapText(text, maxChars = 88) {
  const words = String(text ?? "").replace(/\s+/g, " ").trim().split(" ");
  if (!words.length || (words.length === 1 && !words[0])) return [""];
  const lines = [];
  let line = "";
  for (const word of words) {
    if ((line ? `${line} ${word}` : word).length <= maxChars) {
      line = line ? `${line} ${word}` : word;
    } else {
      if (line) lines.push(line);
      line = word.length > maxChars ? `${word.slice(0, maxChars - 3)}...` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Generates a structured JSON diagnostic report from actual stored investigation data.
 */
function buildJsonReport(diagnosis) {
  const metrics = diagnosis.intelligence?.metrics || readMetrics(diagnosis);
  const intel = diagnosis.intelligence || {};
  return {
    reportVersion: "1.0",
    generatedAt: new Date().toISOString(),
    investigation: {
      id: diagnosis.id || null,
      targetUrl: diagnosis.targetUrl || null,
      checkedAt: diagnosis.checkedAt || null,
      skipped: Boolean(diagnosis.skipped),
      overallStatus: diagnosis.investigationMeta?.status || null,
      durationMs: diagnosis.investigationMeta?.durationMs ?? null
    },
    healthOverview: {
      assessment: intel.assessment || null,
      healthScore: intel.healthScore || null,
      primaryBottleneck: intel.primaryBottleneck || null,
      localNetworkHealth: diagnosis.networkHealth || null
    },
    measurements: {
      dns: diagnosis.dns || null,
      tcp: diagnosis.tcp || null,
      tls: diagnosis.tls || null,
      http: diagnosis.http || null,
      protocols: diagnosis.protocols || null,
      ping: diagnosis.ping || null,
      traceroute: diagnosis.traceroute || null,
      summaryMetrics: metrics
    },
    analysis: {
      bottlenecks: intel.bottlenecks || [],
      anomalies: intel.anomalies || [],
      rootCauses: intel.rootCauses || diagnosis.rootCauses || [],
      recurringIssues: intel.recurringIssues || [],
      networkPath: intel.networkPath || null,
      comparison: intel.comparison || null,
      notes: intel.notes || []
    },
    aiDiagnosis: diagnosis.aiExplanation || null,
    aiInvestigationReport: diagnosis.investigationReport || null,
    perspectiveComparison: diagnosis.perspectiveComparison || null
  };
}

/**
 * Pure-JavaScript PDF 1.4 generator with proper xref byte offsets and multi-page support.
 * Zero external dependencies. Uses built-in Helvetica / Helvetica-Bold fonts.
 */
function buildPdfReportBuffer(diagnosis) {
  const report = buildJsonReport(diagnosis);
  const metrics = report.measurements.summaryMetrics || {};
  const intel = diagnosis.intelligence || {};
  const hs = intel.healthScore;

  const lines = [];
  const addHeading = (text) => {
    lines.push({ text: "", size: 6, bold: false });
    lines.push({ text, size: 12, bold: true, rule: true });
  };
  const addKv = (label, value) => {
    const valStr = value === null || value === undefined || value === "" ? "Unavailable" : String(value);
    const wrapped = wrapText(`${label}: ${valStr}`, 90);
    for (const row of wrapped) lines.push({ text: row, size: 9.5, bold: false });
  };
  const addParagraph = (text, indent = 0) => {
    const prefix = " ".repeat(indent);
    for (const row of wrapText(text, Math.max(40, 90 - indent))) {
      lines.push({ text: `${prefix}${row}`, size: 9.5, bold: false });
    }
  };

  // Header
  lines.push({ text: "Network Experience Detective (NED)", size: 17, bold: true });
  lines.push({ text: "Diagnostic Investigation Report - Evidence-Based Network Analysis", size: 10, bold: false });
  lines.push({ text: `Generated: ${report.generatedAt}`, size: 8.5, bold: false });

  // 1. Investigation Information
  addHeading("1. Investigation Information");
  addKv("Investigation ID", report.investigation.id);
  addKv("Target URL", report.investigation.targetUrl);
  addKv("Measured At", report.investigation.checkedAt);
  addKv("Pipeline Status", report.investigation.overallStatus || (report.investigation.skipped ? "Skipped" : "Completed"));
  addKv("Overall Assessment", report.healthOverview.assessment);
  addKv(
    "Health Score",
    hs?.available ? `${hs.score}/100 (Grade ${hs.grade} - ${hs.status})` : `Insufficient Data (${hs?.reason || "not enough measurements"})`
  );
  if (report.healthOverview.primaryBottleneck) {
    addKv(
      "Primary Bottleneck",
      `${report.healthOverview.primaryBottleneck.issue} (${report.healthOverview.primaryBottleneck.evidence})`
    );
  }

  // 2. Host Network Health
  addHeading("2. Host Network Pre-Check");
  const nh = diagnosis.networkHealth || {};
  addKv("Status", nh.status);
  addKv("Default Gateway", nh.defaultGateway?.address);
  addKv("DNS Pre-Check", nh.dnsConnectivity?.ok ? `OK (${nh.dnsConnectivity.durationMs} ms)` : nh.dnsConnectivity?.error || "Unavailable");
  addKv("External Checks", nh.internetConnectivity ? `${nh.internetConnectivity.successfulChecks}/${nh.internetConnectivity.totalChecks} succeeded` : "Unavailable");

  // 3. DNS Results
  addHeading("3. DNS Resolution");
  const dns = diagnosis.dns || {};
  addKv("Status", dns.success === true ? "Resolved" : dns.success === false ? `Failed (${dns.errorCode || "DNS_ERROR"})` : "Unavailable");
  addKv("Duration", metrics.dnsMs != null ? `${metrics.dnsMs} ms` : null);
  addKv("IPv4 (A) Records", dns.ipv4?.length ? dns.ipv4.join(", ") : "None");
  addKv("IPv6 (AAAA) Records", dns.ipv6?.length ? dns.ipv6.join(", ") : "None");
  if (dns.recordDetails?.cnameChain?.length) {
    addKv("CNAME Chain", dns.recordDetails.cnameChain.join(" -> "));
  }
  if (dns.coldWarmComparison?.available) {
    addKv("Cold vs Warm Lookup", `${dns.coldWarmComparison.coldDurationMs} ms -> ${dns.coldWarmComparison.warmDurationMs} ms`);
  }

  // 4. TCP & TLS Results
  addHeading("4. TCP & TLS Handshake");
  const tcp = diagnosis.tcp || {};
  const tls = diagnosis.tls || {};
  addKv("TCP Status", tcp.success === true ? `Connected (port ${tcp.targetPort || "-"})` : tcp.success === false ? `Failed (${tcp.errorCode || "TCP_ERROR"}: ${tcp.error})` : "Unavailable");
  addKv("TCP Duration", metrics.tcpMs != null ? `${metrics.tcpMs} ms` : null);
  if (tls.applicable === false) {
    addKv("TLS Status", "Not applicable (plaintext HTTP)");
  } else {
    addKv("TLS Status", tls.success === true ? `Verified (${tls.protocol || "TLS"})` : tls.success === false ? `Failed (${tls.errorCode || "TLS_ERROR"}: ${tls.error})` : "Unavailable");
    addKv("TLS Handshake Duration", metrics.tlsMs != null ? `${metrics.tlsMs} ms` : null);
    if (tls.certificate) {
      addKv("Certificate CN", tls.certificate.subject?.CN);
      addKv("Certificate Issuer", tls.certificate.issuer?.O || tls.certificate.issuer?.CN);
      addKv("Valid Until", tls.certificate.validTo ? `${tls.certificate.validTo}${tls.certificate.daysUntilExpiry != null ? ` (${tls.certificate.daysUntilExpiry} days remaining)` : ""}` : null);
    }
  }

  // 5. HTTP & CDN Results
  addHeading("5. HTTP Response & Timing Breakdown");
  const http = diagnosis.http || {};
  addKv("HTTP Status", http.statusCode != null ? `${http.statusCode} ${http.statusText || ""}`.trim() : http.error || "No status received");
  addKv("Protocol", `${http.protocolVersion || "HTTP"}${http.alpnProtocol ? ` (ALPN: ${http.alpnProtocol})` : ""}`);
  if (http.location) addKv("Redirect Location", http.location);
  addKv("TTFB", metrics.ttfbMs != null ? `${metrics.ttfbMs} ms` : null);
  addKv("Content Transfer", metrics.contentTransferMs != null ? `${metrics.contentTransferMs} ms` : null);
  addKv("Total HTTP Duration", metrics.totalHttpMs != null ? `${metrics.totalHttpMs} ms` : null);
  addKv("Response Size", http.responseSizeBytes != null ? `${http.responseSizeBytes} bytes` : null);
  if (http.cdnCache) {
    addKv("CDN Provider", http.cdnCache.cdn?.detected ? `${http.cdnCache.cdn.provider} (${http.cdnCache.cdn.confidence})` : "Unconfirmed");
    addKv("Cache Status", `${http.cdnCache.cache?.label || "Indeterminate"} (${http.cdnCache.cache?.confidence || "Low"} confidence)`);
  }

  // 6. Latency, Jitter & Packet Loss
  addHeading("6. Latency, Jitter & Packet Loss (ICMP)");
  const ping = diagnosis.ping || {};
  addKv("Probes Sent / Received", ping.probesSent != null ? `${ping.probesSent} / ${ping.probesReceived}` : "Unavailable");
  addKv("Min / Avg / Max RTT", ping.averageRttMs != null ? `${ping.minRttMs} / ${ping.averageRttMs} / ${ping.maxRttMs} ms` : "Unavailable");
  addKv("Jitter", metrics.jitterMs != null ? `${metrics.jitterMs} ms` : null);
  addKv("Packet Loss", metrics.packetLossPercent != null ? `${metrics.packetLossPercent}%` : null);
  if (ping.error) addKv("Note", ping.error);

  // 7. Traceroute
  addHeading("7. Network Path (Traceroute)");
  const hops = Array.isArray(diagnosis.traceroute?.hops) ? diagnosis.traceroute.hops : [];
  if (!hops.length) {
    addParagraph(diagnosis.traceroute?.error || "No traceroute hops recorded.");
  } else {
    for (const hop of hops.slice(0, 20)) {
      const ipText = hop.ipAddress || "* * *";
      const rttText = hop.responseTimeMs != null ? `${hop.responseTimeMs} ms` : "timeout";
      const extra = [hop.hostname, hop.asn].filter(Boolean).join(" | ");
      addParagraph(`Hop ${String(hop.hop).padStart(2, " ")}: ${ipText}  (${rttText})  [${hop.status}]${extra ? `  ${extra}` : ""}`);
    }
  }
  if (intel.networkPath?.routeChanges?.compared) {
    addKv("Route Change Check", intel.networkPath.routeChanges.summary);
  }

  // 8. Bottlenecks & Root Causes
  addHeading("8. Detected Bottlenecks & Root-Cause Findings");
  const causes = intel.rootCauses || diagnosis.rootCauses || [];
  if (!causes.length) {
    addParagraph("No root-cause candidates recorded.");
  } else {
    for (const cause of causes.slice(0, 12)) {
      lines.push({ text: `- ${cause.issue} [${cause.severity || "Info"} | Confidence: ${cause.confidence || "Medium"} | ${cause.observationType || "finding"}]`, size: 9.5, bold: true });
      if (cause.evidence) addParagraph(`Evidence: ${cause.evidence}`, 3);
      if (cause.explanation) addParagraph(`Explanation: ${cause.explanation}`, 3);
      if (cause.nextStep) addParagraph(`Next Step: ${cause.nextStep}`, 3);
    }
  }

  // 9. AI Explanation & Recommendations
  addHeading("9. AI Diagnostic Summary & Recommendations");
  const ai = diagnosis.aiExplanation;
  if (ai) {
    addKv("Engine", ai.aiEnhanced ? `LLM (${ai.provider})` : "Deterministic Evidence Engine");
    addParagraph(`Simple Summary: ${ai.simpleExplanation || ai.explanation || "Unavailable"}`);
    if (ai.technicalExplanation) {
      addParagraph(`Technical Analysis: ${ai.technicalExplanation}`);
    }
    const recs = Array.isArray(ai.recommendations) ? ai.recommendations : [];
    if (recs.length) {
      lines.push({ text: "Troubleshooting Recommendations:", size: 9.5, bold: true });
      for (const rec of recs.slice(0, 6)) {
        addParagraph(`* [${rec.priority || "Advisory"}] ${rec.title}: ${rec.whatToInvestigate}`, 2);
      }
    }
  } else {
    addParagraph("No AI explanation was attached to this investigation.");
  }

  // Paginate lines onto Letter pages (612 x 792 pt)
  const PAGE_W = 612;
  const PAGE_H = 792;
  const MARGIN_X = 48;
  const START_Y = PAGE_H - 52;
  const BOTTOM_Y = 48;

  const pages = [];
  let current = [];
  let y = START_Y;

  for (const item of lines) {
    const lineHeight = item.size <= 6 ? 6 : item.size + 4.5;
    if (y - lineHeight < BOTTOM_Y) {
      pages.push(current);
      current = [];
      y = START_Y;
    }
    current.push({ ...item, y });
    y -= lineHeight;
    if (item.rule) y -= 4;
  }
  if (current.length) pages.push(current);

  // Assemble PDF objects
  const objects = [];
  const addObj = (body) => {
    objects.push(body);
    return objects.length; // 1-based object number
  };

  const catalogNum = addObj(""); // placeholder 1
  const pagesNum = addObj(""); // placeholder 2
  const fontRegularNum = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const fontBoldNum = addObj("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>");

  const pageObjNums = [];
  for (let i = 0; i < pages.length; i++) {
    const cmds = [];
    for (const item of pages[i]) {
      if (!item.text) continue;
      const fontRef = item.bold ? "/F2" : "/F1";
      cmds.push(`BT ${fontRef} ${item.size} Tf ${MARGIN_X} ${item.y.toFixed(1)} Td (${pdfText(item.text)}) Tj ET`);
      if (item.rule) {
        const ruleY = (item.y - 3).toFixed(1);
        cmds.push(`0.75 0.78 0.82 RG 0.5 w ${MARGIN_X} ${ruleY} m ${PAGE_W - MARGIN_X} ${ruleY} l S 0 0 0 RG`);
      }
    }
    cmds.push(`BT /F1 8 Tf ${MARGIN_X} 26 Td (Page ${i + 1} of ${pages.length} - Generated from measured data by Network Experience Detective) Tj ET`);
    const stream = cmds.join("\n");
    const contentNum = addObj(`<< /Length ${Buffer.byteLength(stream, "ascii")} >>\nstream\n${stream}\nendstream`);
    const pageNum = addObj(
      `<< /Type /Page /Parent ${pagesNum} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 ${fontRegularNum} 0 R /F2 ${fontBoldNum} 0 R >> >> /Contents ${contentNum} 0 R >>`
    );
    pageObjNums.push(pageNum);
  }

  objects[catalogNum - 1] = `<< /Type /Catalog /Pages ${pagesNum} 0 R >>`;
  objects[pagesNum - 1] = `<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(" ")}] /Count ${pageObjNums.length} >>`;

  const chunks = ["%PDF-1.4\n"];
  const offsets = [0];
  let byteOffset = Buffer.byteLength(chunks[0], "ascii");

  for (let i = 0; i < objects.length; i++) {
    offsets.push(byteOffset);
    const entry = `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    chunks.push(entry);
    byteOffset += Buffer.byteLength(entry, "ascii");
  }

  const xrefStart = byteOffset;
  chunks.push(`xref\n0 ${objects.length + 1}\n`);
  chunks.push("0000000000 65535 f \n");
  for (let i = 1; i <= objects.length; i++) {
    chunks.push(`${String(offsets[i]).padStart(10, "0")} 00000 n \n`);
  }
  chunks.push(
    `trailer\n<< /Size ${objects.length + 1} /Root ${catalogNum} 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`
  );

  return Buffer.from(chunks.join(""), "ascii");
}

module.exports = {
  buildJsonReport,
  buildPdfReportBuffer
};
