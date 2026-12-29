const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");
const { normalizedTarget } = require("./intelligenceService");

const DEFAULT_DB_PATH = path.join(__dirname, "..", "data", "ned.sqlite");
let dbInstance = null;

function getDbPath() {
  return process.env.NED_DB_PATH
    ? path.resolve(process.env.NED_DB_PATH)
    : DEFAULT_DB_PATH;
}

function getDb() {
  if (dbInstance) return dbInstance;

  const dbPath = getDbPath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  dbInstance = new DatabaseSync(dbPath);
  dbInstance.exec("PRAGMA journal_mode = WAL;");
  dbInstance.exec("PRAGMA foreign_keys = ON;");
  runMigrations(dbInstance);
  return dbInstance;
}

function closeDb() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

function runMigrations(db) {
  const versionRow = db.prepare("PRAGMA user_version;").get();
  let version = Number(versionRow?.user_version || 0);

  if (version < 1) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS diagnoses (
        id TEXT PRIMARY KEY,
        target_url TEXT NOT NULL,
        normalized_target TEXT NOT NULL,
        checked_at TEXT NOT NULL,
        status_class TEXT NOT NULL,
        http_status INTEGER,
        overall_assessment TEXT,
        dns_ms REAL,
        tcp_ms REAL,
        tls_ms REAL,
        ttfb_ms REAL,
        total_http_ms REAL,
        avg_rtt_ms REAL,
        packet_loss_percent REAL,
        jitter_ms REAL,
        has_anomaly INTEGER NOT NULL DEFAULT 0,
        ai_summary TEXT,
        payload_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_diagnoses_norm_checked
        ON diagnoses (normalized_target, checked_at DESC);
      CREATE INDEX IF NOT EXISTS idx_diagnoses_checked
        ON diagnoses (checked_at DESC);
      CREATE INDEX IF NOT EXISTS idx_diagnoses_status
        ON diagnoses (status_class);

      CREATE TABLE IF NOT EXISTS monitored_targets (
        id TEXT PRIMARY KEY,
        target_url TEXT NOT NULL UNIQUE,
        normalized_target TEXT NOT NULL,
        interval_minutes INTEGER NOT NULL DEFAULT 15,
        enabled INTEGER NOT NULL DEFAULT 1,
        last_checked_at TEXT,
        next_check_at TEXT,
        last_status TEXT,
        last_diagnosis_id TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS anomaly_alerts (
        id TEXT PRIMARY KEY,
        diagnosis_id TEXT,
        target_url TEXT NOT NULL,
        normalized_target TEXT NOT NULL,
        metric TEXT NOT NULL,
        severity TEXT NOT NULL,
        baseline_value REAL,
        current_value REAL,
        percent_deviation REAL,
        explanation TEXT NOT NULL,
        detected_at TEXT NOT NULL,
        notified INTEGER NOT NULL DEFAULT 0,
        notification_channel TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_alerts_detected
        ON anomaly_alerts (detected_at DESC);

      CREATE TABLE IF NOT EXISTS ai_conversations (
        id TEXT PRIMARY KEY,
        diagnosis_id TEXT NOT NULL,
        role TEXT NOT NULL,
        mode TEXT NOT NULL DEFAULT 'simple',
        content TEXT NOT NULL,
        evidence_json TEXT,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_ai_conv_diag
        ON ai_conversations (diagnosis_id, created_at ASC);

      PRAGMA user_version = 1;
    `);
    version = 1;
  }

  if (version < 2) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS ai_sessions (
        id TEXT PRIMARY KEY,
        diagnosis_id TEXT,
        target_url TEXT,
        title TEXT NOT NULL,
        mode TEXT NOT NULL DEFAULT 'beginner',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_ai_sessions_updated
        ON ai_sessions (updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_ai_sessions_diag
        ON ai_sessions (diagnosis_id);
    `);

    const cols = db.prepare("PRAGMA table_info(ai_conversations)").all();
    const hasSessionId = cols.some((c) => c.name === "session_id");
    if (!hasSessionId) {
      db.exec("ALTER TABLE ai_conversations ADD COLUMN session_id TEXT;");
    }
    db.exec("CREATE INDEX IF NOT EXISTS idx_ai_conv_session ON ai_conversations (session_id, created_at ASC);");
    db.exec("PRAGMA user_version = 2;");
    version = 2;
  }
}

function classifyStatus(diagnosis) {
  if (diagnosis?.skipped) return "skipped";
  const code = diagnosis?.http?.statusCode;
  if (Number.isInteger(code)) {
    if (code >= 200 && code < 300) return "2xx";
    if (code >= 300 && code < 400) return "3xx";
    if (code >= 400 && code < 500) return "4xx";
    if (code >= 500) return "5xx";
  }
  return "error";
}

function numOrNull(v) {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function saveDiagnosis(diagnosis) {
  const db = getDb();
  const id = diagnosis.id || crypto.randomUUID();
  const checkedAt = diagnosis.checkedAt || new Date().toISOString();
  const norm = normalizedTarget(diagnosis.targetUrl) || String(diagnosis.targetUrl || "").toLowerCase();
  const metrics = diagnosis.intelligence?.metrics || {};
  const anomalies = Array.isArray(diagnosis.intelligence?.anomalies)
    ? diagnosis.intelligence.anomalies
    : [];
  const statusClass = classifyStatus(diagnosis);
  const aiSummary =
    diagnosis.aiExplanation?.simpleExplanation ||
    diagnosis.aiExplanation?.simpleSummary ||
    diagnosis.aiExplanation?.explanation ||
    null;

  const stored = { ...diagnosis, id, checkedAt };

  db.prepare(`
    INSERT INTO diagnoses (
      id, target_url, normalized_target, checked_at, status_class, http_status,
      overall_assessment, dns_ms, tcp_ms, tls_ms, ttfb_ms, total_http_ms,
      avg_rtt_ms, packet_loss_percent, jitter_ms, has_anomaly, ai_summary,
      payload_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    String(diagnosis.targetUrl || ""),
    norm,
    checkedAt,
    statusClass,
    Number.isInteger(diagnosis?.http?.statusCode) ? diagnosis.http.statusCode : null,
    diagnosis?.intelligence?.assessment || diagnosis?.rootCauses?.[0]?.issue || null,
    numOrNull(metrics.dnsMs ?? diagnosis?.dns?.durationMs),
    numOrNull(metrics.tcpMs ?? diagnosis?.tcp?.durationMs),
    numOrNull(metrics.tlsMs ?? diagnosis?.tls?.durationMs),
    numOrNull(metrics.ttfbMs ?? diagnosis?.http?.ttfbMs),
    numOrNull(metrics.totalHttpMs ?? diagnosis?.http?.totalDurationMs),
    numOrNull(metrics.averageRttMs ?? diagnosis?.ping?.averageRttMs),
    numOrNull(metrics.packetLossPercent ?? diagnosis?.ping?.packetLossPercent),
    numOrNull(metrics.jitterMs),
    anomalies.length > 0 ? 1 : 0,
    aiSummary,
    JSON.stringify(stored),
    new Date().toISOString()
  );

  if (anomalies.length > 0) {
    saveAnomalyAlerts(id, diagnosis.targetUrl, norm, anomalies, checkedAt);
  }

  return stored;
}

function updateDiagnosisExtras(id, patch) {
  const db = getDb();
  const row = db.prepare("SELECT payload_json, ai_summary FROM diagnoses WHERE id = ?").get(id);
  if (!row) return null;

  const payload = JSON.parse(row.payload_json);
  const merged = { ...payload, ...patch };
  const nextSummary =
    merged.aiExplanation?.simpleExplanation ||
    merged.aiExplanation?.simpleSummary ||
    merged.aiExplanation?.explanation ||
    row.ai_summary ||
    null;

  db.prepare("UPDATE diagnoses SET payload_json = ?, ai_summary = ? WHERE id = ?")
    .run(JSON.stringify(merged), nextSummary, id);

  return merged;
}

function getDiagnosisById(id) {
  const db = getDb();
  const row = db.prepare("SELECT payload_json FROM diagnoses WHERE id = ?").get(id);
  if (!row) return null;
  try {
    return JSON.parse(row.payload_json);
  } catch {
    return null;
  }
}

function buildFilterClause({ search, targetUrl, status, from, to }) {
  const clauses = [];
  const params = [];

  if (targetUrl && targetUrl !== "all") {
    const norm = normalizedTarget(targetUrl);
    if (norm) {
      clauses.push("normalized_target = ?");
      params.push(norm);
    }
  }

  if (search && search.trim()) {
    clauses.push("(LOWER(target_url) LIKE ? OR LOWER(COALESCE(overall_assessment, '')) LIKE ?)");
    const term = `%${search.trim().toLowerCase()}%`;
    params.push(term, term);
  }

  if (status && status !== "all") {
    if (status === "success") {
      clauses.push("status_class IN ('2xx', '3xx')");
    } else if (status === "failed") {
      clauses.push("status_class IN ('4xx', '5xx', 'error', 'skipped')");
    } else if (status === "anomaly") {
      clauses.push("has_anomaly = 1");
    } else {
      clauses.push("status_class = ?");
      params.push(status);
    }
  }

  if (from) {
    clauses.push("checked_at >= ?");
    params.push(from);
  }

  if (to) {
    clauses.push("checked_at <= ?");
    params.push(to);
  }

  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  return { where, params };
}

function listDiagnoses(filters = {}) {
  const db = getDb();
  const limit = Math.max(1, Math.min(200, Number(filters.limit) || 50));
  const offset = Math.max(0, Number(filters.offset) || 0);
  const { where, params } = buildFilterClause(filters);

  const countRow = db
    .prepare(`SELECT COUNT(*) as total FROM diagnoses ${where}`)
    .get(...params);

  const rows = db
    .prepare(`SELECT payload_json FROM diagnoses ${where} ORDER BY checked_at DESC LIMIT ? OFFSET ?`)
    .all(...params, limit, offset);

  const items = [];
  for (const row of rows) {
    try {
      items.push(JSON.parse(row.payload_json));
    } catch {
      // Skip corrupted JSON safely
    }
  }

  return {
    total: Number(countRow?.total || 0),
    items
  };
}

function getSameTargetHistory(targetUrl, excludeId = null, limit = 50) {
  const db = getDb();
  const norm = normalizedTarget(targetUrl);
  if (!norm) return [];

  const rows = excludeId
    ? db
        .prepare(
          "SELECT payload_json FROM diagnoses WHERE normalized_target = ? AND id != ? ORDER BY checked_at DESC LIMIT ?"
        )
        .all(norm, excludeId, limit)
    : db
        .prepare(
          "SELECT payload_json FROM diagnoses WHERE normalized_target = ? ORDER BY checked_at DESC LIMIT ?"
        )
        .all(norm, limit);

  return rows
    .map((r) => {
      try {
        return JSON.parse(r.payload_json);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

function listDistinctTargets() {
  const db = getDb();
  return db
    .prepare(`
      SELECT
        normalized_target as normalizedTarget,
        MAX(target_url) as targetUrl,
        COUNT(*) as runCount,
        MAX(checked_at) as lastCheckedAt
      FROM diagnoses
      GROUP BY normalized_target
      ORDER BY lastCheckedAt DESC
    `)
    .all();
}

function avgOf(values) {
  const valid = values.filter((v) => typeof v === "number" && Number.isFinite(v));
  if (!valid.length) return null;
  return Number((valid.reduce((a, b) => a + b, 0) / valid.length).toFixed(2));
}

function getDashboardStats(filters = {}) {
  const db = getDb();
  const { where, params } = buildFilterClause(filters);

  const rows = db
    .prepare(`
      SELECT
        id, target_url, normalized_target, checked_at, status_class, http_status,
        overall_assessment, dns_ms, tcp_ms, tls_ms, ttfb_ms, total_http_ms,
        avg_rtt_ms, packet_loss_percent, jitter_ms, has_anomaly, ai_summary
      FROM diagnoses ${where}
      ORDER BY checked_at DESC
      LIMIT 500
    `)
    .all(...params);

  const totalRuns = rows.length;
  const successfulRuns = rows.filter((r) => r.status_class === "2xx" || r.status_class === "3xx").length;
  const failedRuns = totalRuns - successfulRuns;

  const bottleneckCounts = new Map();
  const latestAiSummaries = [];
  const healthScores = [];

  // Pull bottleneck details and health scores from recent 60 records
  const recentPayloads = db
    .prepare(`SELECT id, payload_json FROM diagnoses ${where} ORDER BY checked_at DESC LIMIT 60`)
    .all(...params);

  for (const row of recentPayloads) {
    try {
      const parsed = JSON.parse(row.payload_json);
      const bList = parsed.intelligence?.bottlenecks || [];
      for (const b of bList) {
        const key = b.issue || b.category;
        bottleneckCounts.set(key, (bottleneckCounts.get(key) || 0) + 1);
      }
      const hs = parsed.intelligence?.healthScore?.score;
      if (typeof hs === "number" && Number.isFinite(hs)) {
        healthScores.push(hs);
      }
      if (parsed.aiExplanation?.simpleExplanation || parsed.aiExplanation?.simpleSummary || parsed.aiExplanation?.explanation) {
        if (latestAiSummaries.length < 5) {
          latestAiSummaries.push({
            id: parsed.id,
            targetUrl: parsed.targetUrl,
            checkedAt: parsed.checkedAt,
            assessment: parsed.intelligence?.assessment || null,
            summary: parsed.aiExplanation.simpleExplanation || parsed.aiExplanation.simpleSummary || parsed.aiExplanation.explanation,
            provider: parsed.aiExplanation.provider || "deterministic"
          });
        }
      }
    } catch {
      // ignore
    }
  }

  const topBottlenecks = [...bottleneckCounts.entries()]
    .map(([issue, count]) => ({ issue, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  // Time-series points in chronological order; only isolate single URL if filtered or auto-select latest target for URL-specific chart
  const distinctTargets = listDistinctTargets();
  const effectiveTarget = filters.targetUrl && filters.targetUrl !== "all"
    ? normalizedTarget(filters.targetUrl)
    : distinctTargets[0]?.normalizedTarget || null;

  const targetSeriesRows = effectiveTarget
    ? rows.filter((r) => r.normalized_target === effectiveTarget).slice(0, 30).reverse()
    : [];

  const alerts = listAnomalyAlerts({
    targetUrl: filters.targetUrl && filters.targetUrl !== "all" ? filters.targetUrl : null,
    limit: 20
  });

  return {
    totalRuns,
    successfulRuns,
    failedRuns,
    averages: {
      responseTimeMs: avgOf(rows.map((r) => r.total_http_ms)),
      dnsMs: avgOf(rows.map((r) => r.dns_ms)),
      tcpMs: avgOf(rows.map((r) => r.tcp_ms)),
      tlsMs: avgOf(rows.map((r) => r.tls_ms)),
      ttfbMs: avgOf(rows.map((r) => r.ttfb_ms)),
      avgRttMs: avgOf(rows.map((r) => r.avg_rtt_ms)),
      packetLossPercent: avgOf(rows.map((r) => r.packet_loss_percent)),
      jitterMs: avgOf(rows.map((r) => r.jitter_ms)),
      healthScore: avgOf(healthScores)
    },
    targets: distinctTargets,
    activeSeriesTarget: effectiveTarget,
    series: targetSeriesRows.map((r) => ({
      id: r.id,
      checkedAt: r.checked_at,
      targetUrl: r.target_url,
      statusCode: r.http_status,
      dnsMs: r.dns_ms,
      tcpMs: r.tcp_ms,
      tlsMs: r.tls_ms,
      ttfbMs: r.ttfb_ms,
      totalHttpMs: r.total_http_ms,
      avgRttMs: r.avg_rtt_ms,
      packetLossPercent: r.packet_loss_percent,
      jitterMs: r.jitter_ms
    })),
    recentInvestigations: rows.slice(0, 10).map((r) => ({
      id: r.id,
      targetUrl: r.target_url,
      checkedAt: r.checked_at,
      statusClass: r.status_class,
      httpStatus: r.http_status,
      assessment: r.overall_assessment,
      totalHttpMs: r.total_http_ms,
      ttfbMs: r.ttfb_ms,
      hasAnomaly: Boolean(r.has_anomaly)
    })),
    topBottlenecks,
    recentAnomalies: alerts,
    latestAiSummaries
  };
}

function saveAnomalyAlerts(diagnosisId, targetUrl, normTarget, anomalies, detectedAt) {
  const db = getDb();
  const stmt = db.prepare(`
    INSERT INTO anomaly_alerts (
      id, diagnosis_id, target_url, normalized_target, metric, severity,
      baseline_value, current_value, percent_deviation, explanation, detected_at,
      notified, notification_channel
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const item of anomalies) {
    stmt.run(
      crypto.randomUUID(),
      diagnosisId,
      String(targetUrl || ""),
      normTarget,
      item.category || "unknown",
      item.severity || "Medium",
      numOrNull(item.previousValue),
      numOrNull(item.currentValue),
      numOrNull(item.percentChange),
      item.evidence || item.explanation || "Metric exceeded historical baseline.",
      detectedAt || new Date().toISOString(),
      0,
      null
    );
  }
}

function markAlertNotified(alertId, channel) {
  const db = getDb();
  db.prepare("UPDATE anomaly_alerts SET notified = 1, notification_channel = ? WHERE id = ?")
    .run(channel, alertId);
}

function listAnomalyAlerts({ targetUrl = null, limit = 50 } = {}) {
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(200, Number(limit) || 50));
  const norm = targetUrl ? normalizedTarget(targetUrl) : null;

  const rows = norm
    ? db
        .prepare("SELECT * FROM anomaly_alerts WHERE normalized_target = ? ORDER BY detected_at DESC LIMIT ?")
        .all(norm, safeLimit)
    : db
        .prepare("SELECT * FROM anomaly_alerts ORDER BY detected_at DESC LIMIT ?")
        .all(safeLimit);

  return rows.map((r) => ({
    id: r.id,
    diagnosisId: r.diagnosis_id,
    targetUrl: r.target_url,
    metric: r.metric,
    severity: r.severity,
    baselineValue: r.baseline_value,
    currentValue: r.current_value,
    percentDeviation: r.percent_deviation,
    explanation: r.explanation,
    detectedAt: r.detected_at,
    notified: Boolean(r.notified),
    notificationChannel: r.notification_channel
  }));
}

function upsertMonitor(targetUrl, intervalMinutes = 15) {
  const db = getDb();
  const norm = normalizedTarget(targetUrl);
  const safeInterval = Math.max(1, Math.min(1440, Number(intervalMinutes) || 15));
  const existing = db
    .prepare("SELECT * FROM monitored_targets WHERE normalized_target = ?")
    .get(norm);

  const now = new Date();
  const next = new Date(now.getTime() + safeInterval * 60_000).toISOString();

  if (existing) {
    db.prepare(
      "UPDATE monitored_targets SET target_url = ?, interval_minutes = ?, enabled = 1, next_check_at = ? WHERE id = ?"
    ).run(targetUrl, safeInterval, next, existing.id);
    return db.prepare("SELECT * FROM monitored_targets WHERE id = ?").get(existing.id);
  }

  const id = crypto.randomUUID();
  db.prepare(`
    INSERT INTO monitored_targets (
      id, target_url, normalized_target, interval_minutes, enabled,
      next_check_at, created_at
    ) VALUES (?, ?, ?, ?, 1, ?, ?)
  `).run(id, targetUrl, norm, safeInterval, next, now.toISOString());

  return db.prepare("SELECT * FROM monitored_targets WHERE id = ?").get(id);
}

function listMonitors() {
  const db = getDb();
  return db
    .prepare("SELECT * FROM monitored_targets ORDER BY created_at DESC")
    .all()
    .map((m) => ({
      id: m.id,
      targetUrl: m.target_url,
      normalizedTarget: m.normalized_target,
      intervalMinutes: m.interval_minutes,
      enabled: Boolean(m.enabled),
      lastCheckedAt: m.last_checked_at,
      nextCheckAt: m.next_check_at,
      lastStatus: m.last_status,
      lastDiagnosisId: m.last_diagnosis_id,
      createdAt: m.created_at
    }));
}

function setMonitorEnabled(id, enabled) {
  const db = getDb();
  const row = db.prepare("SELECT * FROM monitored_targets WHERE id = ?").get(id);
  if (!row) return null;
  const next = enabled
    ? new Date(Date.now() + row.interval_minutes * 60_000).toISOString()
    : row.next_check_at;
  db.prepare("UPDATE monitored_targets SET enabled = ?, next_check_at = ? WHERE id = ?")
    .run(enabled ? 1 : 0, next, id);
  return listMonitors().find((m) => m.id === id) || null;
}

function deleteMonitor(id) {
  const db = getDb();
  const result = db.prepare("DELETE FROM monitored_targets WHERE id = ?").run(id);
  return result.changes > 0;
}

function updateMonitorRun(id, status, diagnosisId, intervalMinutes) {
  const db = getDb();
  const now = new Date();
  const next = new Date(now.getTime() + intervalMinutes * 60_000).toISOString();
  db.prepare(`
    UPDATE monitored_targets
    SET last_checked_at = ?, next_check_at = ?, last_status = ?, last_diagnosis_id = ?
    WHERE id = ?
  `).run(now.toISOString(), next, status, diagnosisId, id);
}

function getDueMonitors() {
  const db = getDb();
  const nowIso = new Date().toISOString();
  return db
    .prepare("SELECT * FROM monitored_targets WHERE enabled = 1 AND (next_check_at IS NULL OR next_check_at <= ?)")
    .all(nowIso);
}

function createChatSession({ diagnosisId = null, targetUrl = null, title = "New conversation", mode = "beginner" } = {}) {
  const db = getDb();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const safeTitle = String(title || "New conversation").trim().slice(0, 120) || "New conversation";
  db.prepare(`
    INSERT INTO ai_sessions (id, diagnosis_id, target_url, title, mode, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, diagnosisId || null, targetUrl || null, safeTitle, mode || "beginner", now, now);
  return {
    id,
    diagnosisId: diagnosisId || null,
    targetUrl: targetUrl || null,
    title: safeTitle,
    mode: mode || "beginner",
    messageCount: 0,
    createdAt: now,
    updatedAt: now
  };
}

function getChatSessionById(sessionId) {
  if (!sessionId) return null;
  const db = getDb();
  const r = db.prepare(`
    SELECT s.*, (SELECT COUNT(*) FROM ai_conversations c WHERE c.session_id = s.id) AS message_count
    FROM ai_sessions s WHERE s.id = ?
  `).get(sessionId);
  if (!r) return null;
  return {
    id: r.id,
    diagnosisId: r.diagnosis_id,
    targetUrl: r.target_url,
    title: r.title,
    mode: r.mode,
    messageCount: Number(r.message_count || 0),
    createdAt: r.created_at,
    updatedAt: r.updated_at
  };
}

function listChatSessions(limit = 40) {
  const db = getDb();
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 40));
  return db.prepare(`
    SELECT s.*, (SELECT COUNT(*) FROM ai_conversations c WHERE c.session_id = s.id) AS message_count
    FROM ai_sessions s
    ORDER BY s.updated_at DESC
    LIMIT ?
  `).all(safeLimit).map((r) => ({
    id: r.id,
    diagnosisId: r.diagnosis_id,
    targetUrl: r.target_url,
    title: r.title,
    mode: r.mode,
    messageCount: Number(r.message_count || 0),
    createdAt: r.created_at,
    updatedAt: r.updated_at
  }));
}

function updateChatSession(sessionId, patch = {}) {
  const db = getDb();
  const existing = getChatSessionById(sessionId);
  if (!existing) return null;
  const title = typeof patch.title === "string" && patch.title.trim()
    ? patch.title.trim().slice(0, 120)
    : existing.title;
  const mode = typeof patch.mode === "string" ? patch.mode : existing.mode;
  const diagnosisId = patch.diagnosisId !== undefined ? patch.diagnosisId : existing.diagnosisId;
  const targetUrl = patch.targetUrl !== undefined ? patch.targetUrl : existing.targetUrl;
  const updatedAt = new Date().toISOString();
  db.prepare(`
    UPDATE ai_sessions SET title = ?, mode = ?, diagnosis_id = ?, target_url = ?, updated_at = ? WHERE id = ?
  `).run(title, mode, diagnosisId || null, targetUrl || null, updatedAt, sessionId);
  return getChatSessionById(sessionId);
}

function clearSessionMessages(sessionId) {
  if (!sessionId) return 0;
  const db = getDb();
  const result = db.prepare("DELETE FROM ai_conversations WHERE session_id = ?").run(sessionId);
  db.prepare("UPDATE ai_sessions SET updated_at = ? WHERE id = ?").run(new Date().toISOString(), sessionId);
  return result.changes;
}

function deleteChatSession(sessionId) {
  if (!sessionId) return false;
  const db = getDb();
  db.prepare("DELETE FROM ai_conversations WHERE session_id = ?").run(sessionId);
  const result = db.prepare("DELETE FROM ai_sessions WHERE id = ?").run(sessionId);
  return result.changes > 0;
}

function appendChatMessage(diagnosisId, role, mode, content, evidence = null, sessionId = null) {
  if (!diagnosisId && !sessionId) return null;
  const db = getDb();
  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  db.prepare(`
    INSERT INTO ai_conversations (id, diagnosis_id, session_id, role, mode, content, evidence_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    diagnosisId || "__general__",
    sessionId || null,
    role,
    mode || "simple",
    content,
    evidence ? JSON.stringify(evidence) : null,
    createdAt
  );
  if (sessionId) {
    db.prepare("UPDATE ai_sessions SET updated_at = ? WHERE id = ?").run(createdAt, sessionId);
  }
  return { id, diagnosisId: diagnosisId || null, sessionId: sessionId || null, role, mode, content, evidence, createdAt };
}

function getSessionMessages(sessionId) {
  if (!sessionId) return [];
  const db = getDb();
  return db
    .prepare("SELECT * FROM ai_conversations WHERE session_id = ? ORDER BY created_at ASC LIMIT 120")
    .all(sessionId)
    .map((r) => ({
      id: r.id,
      diagnosisId: r.diagnosis_id === "__general__" ? null : r.diagnosis_id,
      sessionId: r.session_id,
      role: r.role,
      mode: r.mode,
      content: r.content,
      evidence: r.evidence_json ? JSON.parse(r.evidence_json) : null,
      createdAt: r.created_at
    }));
}

function getChatMessages(diagnosisId) {
  if (!diagnosisId) return [];
  const db = getDb();
  return db
    .prepare("SELECT * FROM ai_conversations WHERE diagnosis_id = ? ORDER BY created_at ASC LIMIT 100")
    .all(diagnosisId)
    .map((r) => ({
      id: r.id,
      diagnosisId: r.diagnosis_id,
      sessionId: r.session_id || null,
      role: r.role,
      mode: r.mode,
      content: r.content,
      evidence: r.evidence_json ? JSON.parse(r.evidence_json) : null,
      createdAt: r.created_at
    }));
}

function deleteDiagnosis(id) {
  const db = getDb();
  const result = db.prepare("DELETE FROM diagnoses WHERE id = ?").run(id);
  db.prepare("DELETE FROM ai_conversations WHERE diagnosis_id = ?").run(id);
  db.prepare("DELETE FROM anomaly_alerts WHERE diagnosis_id = ?").run(id);
  return result.changes > 0;
}

module.exports = {
  appendChatMessage,
  clearSessionMessages,
  closeDb,
  createChatSession,
  deleteChatSession,
  deleteDiagnosis,
  deleteMonitor,
  getChatMessages,
  getChatSessionById,
  getDashboardStats,
  getDb,
  getDiagnosisById,
  getDueMonitors,
  getSameTargetHistory,
  getSessionMessages,
  listAnomalyAlerts,
  listChatSessions,
  listDiagnoses,
  listDistinctTargets,
  listMonitors,
  markAlertNotified,
  saveAnomalyAlerts,
  saveDiagnosis,
  setMonitorEnabled,
  updateChatSession,
  updateDiagnosisExtras,
  updateMonitorRun,
  upsertMonitor
};
