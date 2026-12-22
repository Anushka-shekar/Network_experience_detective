const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");

const tempDbPath = path.join(os.tmpdir(), `ned-test-${Date.now()}.sqlite`);
process.env.NED_DB_PATH = tempDbPath;
process.env.AI_PROVIDER = "none";

const { analyzeCdnAndCache } = require("../services/cdnCacheService");
const { parseTrace } = require("../services/traceRouteService");
const { validateTargetUrl, isPublicIp } = require("../services/ipSafety");
const { analyzeDiagnosis } = require("../services/intelligenceService");
const { explainDiagnosis, askAssistant } = require("../services/aiService");
const {
  closeDb,
  getDashboardStats,
  getDiagnosisById,
  listDiagnoses,
  saveDiagnosis
} = require("../services/dbService");
const app = require("../server");

test.after(() => {
  closeDb();
  try { fs.unlinkSync(tempDbPath); } catch {}
  try { fs.unlinkSync(`${tempDbPath}-wal`); } catch {}
  try { fs.unlinkSync(`${tempDbPath}-shm`); } catch {}
});

test("CDN and cache analysis classifies explicit hit, no-store, and indeterminate accurately", () => {
  const cfHit = analyzeCdnAndCache({
    "cf-ray": "abc123-SIN",
    "cf-cache-status": "HIT",
    "cache-control": "public, max-age=3600",
    age: "120"
  });
  assert.equal(cfHit.cdn.detected, true);
  assert.equal(cfHit.cdn.provider, "Cloudflare");
  assert.equal(cfHit.cache.status, "cached");
  assert.equal(cfHit.cache.confidence, "High");

  const privateOrigin = analyzeCdnAndCache({
    "cache-control": "private, no-store"
  });
  assert.equal(privateOrigin.cdn.detected, false);
  assert.equal(privateOrigin.cache.status, "uncached");

  const indeterminate = analyzeCdnAndCache({});
  assert.equal(indeterminate.cache.status, "indeterminate");
  assert.equal(indeterminate.cdn.provider, null);
});

test("traceroute parser distinguishes unresponsive hops from partial loss and destination", () => {
  const sample = [
    "  1     2 ms     3 ms     2 ms  192.168.1.1",
    "  2     *        *        *     Request timed out.",
    "  3    15 ms     *       17 ms  198.51.100.2",
    "  4   120 ms   122 ms   121 ms  203.0.113.10"
  ].join("\n");

  const hops = parseTrace(sample, "203.0.113.10");
  assert.equal(hops.length, 4);
  assert.equal(hops[1].timeout, true);
  assert.equal(hops[1].classification, "unresponsive_hop");
  assert.equal(hops[1].hopPacketLossPercent, null);
  assert.equal(hops[2].classification, "partial_loss");
  assert.equal(hops[2].hopPacketLossPercent, 33.3);
  assert.equal(hops[3].classification, "destination");
  assert.equal(hops[3].latencySpike, true);
});

test("SSRF protection blocks localhost, private IPs, metadata IPs, and invalid URLs", () => {
  assert.throws(() => validateTargetUrl("http://localhost:5000/api/health"));
  assert.throws(() => validateTargetUrl("http://127.0.0.1:8080"));
  assert.throws(() => validateTargetUrl("http://169.254.169.254/latest/meta-data"));
  assert.throws(() => validateTargetUrl("https://user:pass@example.com"));
  assert.throws(() => validateTargetUrl("ftp://example.com"));
  assert.throws(() => validateTargetUrl("not-a-valid-url"));

  assert.equal(isPublicIp("10.0.0.5"), false);
  assert.equal(isPublicIp("192.168.1.10"), false);
  assert.equal(isPublicIp("::1"), false);
  assert.equal(isPublicIp("fc00::1"), false);
  assert.equal(isPublicIp("93.184.216.34"), true);
});

test("SQLite persistence stores diagnoses, isolates dashboard series per URL, and preserves missing metrics", () => {
  const d1 = {
    targetUrl: "https://alpha.example.test/",
    checkedAt: "2026-12-01T10:00:00.000Z",
    dns: { success: true, durationMs: 25 },
    tcp: { success: true, durationMs: 40 },
    tls: { success: true, applicable: true, durationMs: 55 },
    http: { success: true, statusCode: 200, ttfbMs: 110, totalDurationMs: 180 },
    ping: { success: true, rttsMs: [20, 22, 24, 22], averageRttMs: 22, packetLossPercent: 0 },
    traceroute: { targetIp: "93.184.216.34", hops: [] }
  };
  d1.intelligence = analyzeDiagnosis(d1, []);
  const s1 = saveDiagnosis(d1);

  const d2 = {
    targetUrl: "https://beta.example.test/",
    checkedAt: "2026-12-01T11:00:00.000Z",
    dns: { success: true, durationMs: 80 },
    tcp: { success: true, durationMs: 120 },
    tls: { success: true, applicable: true, durationMs: 140 },
    http: { success: false, statusCode: 404, ttfbMs: 190, totalDurationMs: 240 },
    ping: { success: false, rttsMs: [], averageRttMs: null, packetLossPercent: null },
    traceroute: { targetIp: "93.184.216.35", hops: [] }
  };
  d2.intelligence = analyzeDiagnosis(d2, []);
  saveDiagnosis(d2);

  const fetched = getDiagnosisById(s1.id);
  assert.equal(fetched.targetUrl, "https://alpha.example.test/");

  const alphaStats = getDashboardStats({ targetUrl: "https://alpha.example.test/" });
  assert.equal(alphaStats.totalRuns, 1);
  assert.equal(alphaStats.series.length, 1);
  assert.equal(alphaStats.series[0].targetUrl, "https://alpha.example.test/");

  const betaList = listDiagnoses({ search: "beta.example.test" });
  assert.equal(betaList.total, 1);
  assert.equal(betaList.items[0].http.statusCode, 404);
});

test("evidence-first AI explanation and chatbot cite real numbers and distinguish simple vs technical", async () => {
  const diag = {
    id: "diag-ai-test",
    targetUrl: "https://slow-api.example.test/v1",
    checkedAt: "2026-12-01T12:00:00.000Z",
    dns: { success: true, durationMs: 22 },
    tcp: { success: true, durationMs: 35 },
    tls: { success: true, applicable: true, durationMs: 48 },
    http: {
      success: true,
      statusCode: 200,
      ttfbMs: 920,
      contentTransferMs: 30,
      totalDurationMs: 950
    },
    ping: { success: true, rttsMs: [30, 32, 31, 33], averageRttMs: 31.5, packetLossPercent: 0 },
    traceroute: { targetIp: "203.0.113.5", hops: [] }
  };
  diag.intelligence = analyzeDiagnosis(diag, []);

  const expl = await explainDiagnosis(diag);
  assert.equal(expl.available, true);
  assert.ok(expl.simpleExplanation.includes("920"));
  assert.ok(expl.technicalExplanation.includes("TTFB"));
  assert.ok(expl.recommendations.length > 0);
  assert.equal(expl.recommendations[0].advisory, true);

  const reply = await askAssistant("Why is my website slow?", diag, { mode: "technical" });
  assert.equal(reply.available, true);
  assert.ok(reply.text.includes("920"));
});

const { PassThrough } = require("node:stream");

function invokeExpressApp(expressApp, { method = "GET", url = "/", headers = {}, body = null } = {}) {
  return new Promise((resolve, reject) => {
    const socket = new PassThrough();
    const req = new http.IncomingMessage(socket);
    req.method = method;
    req.url = url;
    req.headers = { host: "127.0.0.1:5000", ...Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])) };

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
        bodyText: Buffer.concat(chunks).toString("utf8")
      });
    };

    expressApp.handle(req, res, (err) => {
      if (err) reject(err);
    });
  });
}

test("Express API routes preserve CORS on /api/ai, reject invalid targets, and serve history/dashboard", async () => {
  const healthRes = await invokeExpressApp(app, { url: "/api/health" });
  assert.equal(healthRes.status, 200);
  assert.equal(JSON.parse(healthRes.bodyText).status, "ok");

  const aiStatusRes = await invokeExpressApp(app, {
    url: "/api/ai/status",
    headers: { Origin: "http://localhost:5173" }
  });
  assert.equal(aiStatusRes.status, 200);
  assert.equal(aiStatusRes.headers["access-control-allow-origin"], "http://localhost:5173");

  const blockedRes = await invokeExpressApp(app, {
    method: "POST",
    url: "/api/diagnose",
    body: { url: "http://127.0.0.1:5000/api/health" }
  });
  assert.equal(blockedRes.status, 200);
  const blockedJson = JSON.parse(blockedRes.bodyText);
  assert.equal(blockedJson.rootCauses[0].issue, "Invalid or blocked URL");

  const dashRes = await invokeExpressApp(app, { url: "/api/dashboard/stats" });
  assert.equal(dashRes.status, 200);
  assert.ok(JSON.parse(dashRes.bodyText).totalRuns >= 2);

  const exportRes = await invokeExpressApp(app, { url: "/api/history/export?format=csv" });
  assert.equal(exportRes.status, 200);
  assert.ok(exportRes.bodyText.includes("targetUrl"));

  const monRes = await invokeExpressApp(app, {
    method: "POST",
    url: "/api/monitors",
    body: { url: "http://localhost:3000", intervalMinutes: 15 }
  });
  assert.equal(monRes.status, 400);
});
