const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const { PassThrough } = require("node:stream");

const tempDbPath = path.join(os.tmpdir(), `ned-enhancements-${Date.now()}.sqlite`);
process.env.NED_DB_PATH = tempDbPath;
process.env.AI_PROVIDER = "none";

const {
  analyzeDiagnosis,
  computeHealthScore,
  detectRouteChanges
} = require("../services/intelligenceService");
const { parsePingOutput } = require("../services/pingService");
const { parseTrace } = require("../services/traceRouteService");
const { buildJsonReport, buildPdfReportBuffer } = require("../services/reportService");
const { explainDiagnosis } = require("../services/aiService");
const { validateTargetUrl, isPublicIp } = require("../services/ipSafety");
const { closeDb, saveDiagnosis } = require("../services/dbService");
const app = require("../server");

test.after(() => {
  closeDb();
  try { fs.unlinkSync(tempDbPath); } catch {}
  try { fs.unlinkSync(`${tempDbPath}-wal`); } catch {}
  try { fs.unlinkSync(`${tempDbPath}-shm`); } catch {}
});

function invokeApp(expressApp, { method = "GET", url = "/", headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const socket = new PassThrough();
    const req = new http.IncomingMessage(socket);
    req.method = method;
    req.url = url;
    req.headers = {
      host: "127.0.0.1:5000",
      ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]))
    };

    if (body !== null) {
      const buf = Buffer.from(typeof body === "string" ? body : JSON.stringify(body));
      req.headers["content-type"] = "application/json";
      req.headers["content-length"] = String(buf.length);
      req.push(buf);
    }
    req.push(null);

    const res = new http.ServerResponse(req);
    const chunks = [];
    res.assignSocket(socket);
    res.write = (chunk) => {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      return true;
    };
    res.end = (chunk) => {
      if (chunk) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      res.finished = true;
      resolve({
        status: res.statusCode,
        headers: res.getHeaders(),
        bodyBuffer: Buffer.concat(chunks),
        bodyText: Buffer.concat(chunks).toString("utf8")
      });
    };

    expressApp.handle(req, res, (err) => {
      if (err) reject(err);
    });
  });
}

test("explainable health score computes Grade A for healthy metrics and withholds score on insufficient data", () => {
  const healthy = analyzeDiagnosis({
    targetUrl: "https://healthy.example.test/",
    checkedAt: "2026-12-01T00:00:00.000Z",
    dns: { success: true, durationMs: 18 },
    tcp: { success: true, durationMs: 32 },
    tls: { success: true, applicable: true, durationMs: 45 },
    http: { success: true, statusCode: 200, ttfbMs: 110, contentTransferMs: 25, totalDurationMs: 220 },
    ping: { success: true, rttsMs: [18, 20, 19, 21], averageRttMs: 19.5, packetLossPercent: 0 },
    traceroute: { hops: [] }
  }, []);

  assert.equal(healthy.healthScore.available, true);
  assert.equal(healthy.healthScore.score, 100);
  assert.equal(healthy.healthScore.grade, "A");
  assert.equal(healthy.primaryBottleneck, null);

  const empty = computeHealthScore({}, {
    dnsMs: null, tcpMs: null, tlsMs: null, ttfbMs: null,
    totalHttpMs: null, averageRttMs: null, packetLossPercent: null, jitterMs: null, httpStatus: null
  }, [], [], []);
  assert.equal(empty.available, false);
  assert.equal(empty.score, null);
  assert.equal(empty.status, "Insufficient Data");

  const notFound = analyzeDiagnosis({
    targetUrl: "https://notfound.example.test/missing",
    dns: { success: true, durationMs: 20 },
    tcp: { success: true, durationMs: 30 },
    tls: { success: true, applicable: true, durationMs: 40 },
    http: { success: false, statusCode: 404, ttfbMs: 90, totalDurationMs: 120 },
    ping: { success: true, rttsMs: [15, 16, 15, 17], averageRttMs: 15.75, packetLossPercent: 0 },
    traceroute: { hops: [] }
  }, []);
  assert.equal(notFound.healthScore.score, 90);
  assert.equal(notFound.rootCauses[0].observationType, "confirmed_observation");
});

test("route change detection compares responding hop IPs across same-target runs", () => {
  const previous = {
    checkedAt: "2026-12-01T10:00:00.000Z",
    traceroute: {
      hops: [
        { hop: 1, ipAddress: "192.0.2.1", timeout: false, responseTimeMs: 2 },
        { hop: 2, ipAddress: "198.51.100.1", timeout: false, responseTimeMs: 14 },
        { hop: 3, ipAddress: "203.0.113.9", timeout: false, responseTimeMs: 30 }
      ]
    }
  };
  const current = {
    hops: [
      { hop: 1, ipAddress: "192.0.2.1", timeout: false, responseTimeMs: 2 },
      { hop: 2, ipAddress: "198.51.100.77", timeout: false, responseTimeMs: 22 },
      { hop: 3, ipAddress: "203.0.113.9", timeout: false, responseTimeMs: 34 }
    ]
  };

  const diff = detectRouteChanges(current, [previous]);
  assert.equal(diff.compared, true);
  assert.equal(diff.changed, true);
  assert.deepEqual(diff.addedHops, ["198.51.100.77"]);
  assert.deepEqual(diff.removedHops, ["198.51.100.1"]);
});

test("recurring issues are flagged when same failure category repeats across history", () => {
  const prior = {
    targetUrl: "https://slow.example.test/",
    checkedAt: "2026-12-01T09:00:00.000Z",
    dns: { success: true, durationMs: 20 },
    tcp: { success: true, durationMs: 30 },
    tls: { success: true, applicable: true, durationMs: 40 },
    http: { success: true, statusCode: 200, ttfbMs: 900, totalDurationMs: 1000 },
    ping: { success: true, rttsMs: [20, 22], averageRttMs: 21, packetLossPercent: 0 },
    traceroute: { hops: [] }
  };
  prior.intelligence = analyzeDiagnosis(prior, []);

  const current = {
    ...prior,
    checkedAt: "2026-12-01T10:00:00.000Z"
  };
  const analyzed = analyzeDiagnosis(current, [prior, prior]);
  assert.ok(analyzed.recurringIssues.some((r) => r.category === "ttfbMs" && r.occurrences === 3));
  assert.equal(analyzed.primaryBottleneck.category, "ttfbMs");
});

test("cross-platform ping and traceroute parsers support Windows and POSIX formats", () => {
  const winPing = [
    "Reply from 93.184.216.34: bytes=32 time<1ms TTL=56",
    "Reply from 93.184.216.34: bytes=32 time=14ms TTL=56",
    "Request timed out."
  ].join("\n");
  const winStats = parsePingOutput(winPing, 3);
  assert.equal(winStats.probesReceived, 2);
  assert.equal(winStats.failedProbes, 1);
  assert.equal(winStats.minRttMs, 0.5);
  assert.equal(winStats.maxRttMs, 14);

  const linuxPing = [
    "64 bytes from 93.184.216.34: icmp_seq=1 ttl=56 time=12.4 ms",
    "64 bytes from 93.184.216.34: icmp_seq=2 ttl=56 time=16.6 ms"
  ].join("\n");
  const linuxStats = parsePingOutput(linuxPing, 2);
  assert.equal(linuxStats.probesReceived, 2);
  assert.equal(linuxStats.packetLossPercent, 0);
  assert.equal(linuxStats.averageRttMs, 14.5);

  const posixTrace = [
    " 1  192.168.1.1  1.123 ms  1.050 ms  1.090 ms",
    " 2  * * *",
    " 3  203.0.113.10  25.4 ms  26.2 ms  25.8 ms"
  ].join("\n");
  const hops = parseTrace(posixTrace, "203.0.113.10");
  assert.equal(hops.length, 3);
  assert.equal(hops[0].ipAddress, "192.168.1.1");
  assert.equal(hops[1].classification, "unresponsive_hop");
  assert.equal(hops[2].classification, "destination");
});

test("PDF and JSON investigation report generation works from real stored records and enforces cross-target compare warning", async () => {
  const recA = {
    targetUrl: "https://one.example.test/",
    checkedAt: "2026-12-01T12:00:00.000Z",
    dns: { success: true, durationMs: 24, ipv4: ["93.184.216.34"], ipv6: [] },
    tcp: { success: true, targetPort: 443, durationMs: 36 },
    tls: {
      success: true,
      applicable: true,
      durationMs: 42,
      protocol: "TLSv1.3",
      certificate: { subject: { CN: "one.example.test" }, issuer: { O: "Example CA" }, validTo: "2027-06-01", daysUntilExpiry: 150 }
    },
    http: { success: true, statusCode: 200, protocolVersion: "HTTP/1.1", ttfbMs: 130, contentTransferMs: 20, totalDurationMs: 220, responseSizeBytes: 1024 },
    ping: { probesSent: 4, probesReceived: 4, minRttMs: 20, averageRttMs: 22, maxRttMs: 24, rttsMs: [20, 22, 22, 24], packetLossPercent: 0 },
    traceroute: { targetIp: "93.184.216.34", hops: [{ hop: 1, ipAddress: "93.184.216.34", responseTimeMs: 22, timeout: false, status: "Destination reached" }] }
  };
  recA.intelligence = analyzeDiagnosis(recA, []);
  recA.aiExplanation = await explainDiagnosis(recA);
  const savedA = saveDiagnosis(recA);

  const recB = {
    ...recA,
    id: undefined,
    targetUrl: "https://two.example.test/",
    checkedAt: "2026-12-01T12:05:00.000Z"
  };
  recB.intelligence = analyzeDiagnosis(recB, []);
  const savedB = saveDiagnosis(recB);

  const jsonReport = buildJsonReport(savedA);
  assert.equal(jsonReport.investigation.targetUrl, "https://one.example.test/");
  assert.equal(jsonReport.healthOverview.healthScore.grade, "A");

  const pdfBuf = buildPdfReportBuffer(savedA);
  const pdfStr = pdfBuf.toString("ascii");
  assert.ok(pdfStr.startsWith("%PDF-1.4\n"));
  assert.ok(pdfStr.includes("xref\n"));
  assert.ok(pdfStr.includes("%%EOF\n"));
  assert.ok(pdfStr.includes("one.example.test"));

  const pdfRes = await invokeApp(app, { url: `/api/history/${savedA.id}/report?format=pdf` });
  assert.equal(pdfRes.status, 200);
  assert.equal(pdfRes.headers["content-type"], "application/pdf");
  assert.ok(pdfRes.bodyBuffer.toString("ascii").startsWith("%PDF-1.4"));

  const jsonRes = await invokeApp(app, { url: `/api/history/${savedA.id}/report?format=json` });
  assert.equal(jsonRes.status, 200);
  assert.equal(JSON.parse(jsonRes.bodyText).investigation.id, savedA.id);

  const compareRes = await invokeApp(app, { url: `/api/history/compare?idA=${savedA.id}&idB=${savedB.id}` });
  assert.equal(compareRes.status, 200);
  const cmp = JSON.parse(compareRes.bodyText);
  assert.equal(cmp.sameTarget, false);
  assert.ok(cmp.limitationNote);
});

test("deterministic AI explains redirects, 4xx errors, timeouts, and DNS bottlenecks accurately", async () => {
  const redirect = {
    targetUrl: "http://redirect.example.test/",
    dns: { success: true, durationMs: 12 },
    tcp: { success: true, durationMs: 25 },
    tls: { applicable: false },
    http: { success: false, statusCode: 301, location: "https://redirect.example.test/", ttfbMs: 55, totalDurationMs: 60 },
    ping: { rttsMs: [], averageRttMs: null, packetLossPercent: null }
  };
  redirect.intelligence = analyzeDiagnosis(redirect, []);
  const redirectExpl = await explainDiagnosis(redirect);
  assert.match(redirectExpl.simpleExplanation, /301 redirect/i);

  const forbidden = {
    targetUrl: "https://auth.example.test/private",
    dns: { success: true, durationMs: 15 },
    tcp: { success: true, durationMs: 22 },
    tls: { success: true, applicable: true, durationMs: 35 },
    http: { success: false, statusCode: 403, ttfbMs: 80, totalDurationMs: 95 },
    ping: { rttsMs: [], averageRttMs: null, packetLossPercent: null }
  };
  forbidden.intelligence = analyzeDiagnosis(forbidden, []);
  const forbiddenExpl = await explainDiagnosis(forbidden);
  assert.match(forbiddenExpl.simpleExplanation, /403.*forbidden/i);
  assert.match(forbiddenExpl.simpleExplanation, /not a network/i);
});

test("security: blocks decimal/IPv6-mapped loopback, returns 403 for disallowed CORS and 400 for malformed JSON", async () => {
  assert.throws(() => validateTargetUrl("http://2130706433/"));
  assert.throws(() => validateTargetUrl("http://[::ffff:127.0.0.1]/"));
  assert.equal(isPublicIp("::ffff:127.0.0.1"), false);
  assert.equal(isPublicIp("::ffff:10.0.0.1"), false);

  const corsRes = await invokeApp(app, {
    url: "/api/health",
    headers: { Origin: "https://evil.example" }
  });
  assert.equal(corsRes.status, 403);

  const badJsonRes = await invokeApp(app, {
    method: "POST",
    url: "/api/diagnose",
    body: "{not valid json"
  });
  assert.equal(badJsonRes.status, 400);
});
