const {
  askAssistant,
  explainDiagnosis,
  getProviderStatus,
  sanitizeDiagnosis
} = require("../services/aiService");
const { runAiInvestigation } = require("../services/aiInvestigationService");
const {
  appendChatMessage,
  clearSessionMessages,
  createChatSession,
  deleteChatSession,
  getChatMessages,
  getChatSessionById,
  getDiagnosisById,
  getSessionMessages,
  listChatSessions,
  updateChatSession,
  updateDiagnosisExtras
} = require("../services/dbService");

function validDiagnosis(diagnosis) {
  return diagnosis &&
    typeof diagnosis === "object" &&
    !Array.isArray(diagnosis);
}

function getAiStatus(_req, res) {
  return res.json(getProviderStatus());
}

async function postExplanation(req, res) {
  if (!validDiagnosis(req.body?.diagnosis)) {
    return res.status(400).json({
      error: "A diagnosis object is required."
    });
  }

  const result = await explainDiagnosis(req.body.diagnosis);

  if (req.body.diagnosis.id) {
    updateDiagnosisExtras(req.body.diagnosis.id, { aiExplanation: result });
  }

  return res.status(200).json({
    ...result,
    deterministicDiagnosis: sanitizeDiagnosis(req.body.diagnosis)
  });
}

function normalizeMode(raw) {
  const m = String(raw || "simple").toLowerCase();
  if (m === "technical" || m === "investigation" || m === "beginner") return m;
  return "simple";
}

function getSessions(_req, res) {
  return res.json({ items: listChatSessions(50) });
}

function postCreateSession(req, res) {
  const diagnosisId = typeof req.body?.diagnosisId === "string" && req.body.diagnosisId.trim()
    ? req.body.diagnosisId.trim()
    : null;
  const diag = diagnosisId ? getDiagnosisById(diagnosisId) : null;
  const mode = normalizeMode(req.body?.mode || (diag ? "investigation" : "beginner"));
  const defaultTitle = diag?.targetUrl
    ? `Chat: ${diag.targetUrl}`
    : "General Networking Chat";
  const title = typeof req.body?.title === "string" && req.body.title.trim()
    ? req.body.title.trim().slice(0, 120)
    : defaultTitle;

  const session = createChatSession({
    diagnosisId: diag?.id || diagnosisId || null,
    targetUrl: diag?.targetUrl || (typeof req.body?.targetUrl === "string" ? req.body.targetUrl : null),
    title,
    mode
  });
  return res.status(201).json(session);
}

function getSessionMessagesHandler(req, res) {
  const session = getChatSessionById(req.params.sessionId);
  if (!session) {
    return res.status(404).json({ error: "Chat session not found." });
  }
  return res.json({
    session,
    items: getSessionMessages(session.id)
  });
}

function clearSessionHandler(req, res) {
  const session = getChatSessionById(req.params.sessionId);
  if (!session) {
    return res.status(404).json({ error: "Chat session not found." });
  }
  const cleared = clearSessionMessages(session.id);
  return res.json({ cleared: true, count: cleared });
}

function deleteSessionHandler(req, res) {
  const deleted = deleteChatSession(req.params.sessionId);
  if (!deleted) {
    return res.status(404).json({ error: "Chat session not found." });
  }
  return res.json({ deleted: true });
}

async function postQuestion(req, res) {
  const question = req.body?.question;
  const mode = normalizeMode(req.body?.mode);
  const allowFallback = req.body?.allowFallback !== false;

  if (typeof question !== "string" || !question.trim()) {
    return res.status(400).json({
      error: "A non-empty question is required."
    });
  }

  if (question.length > 1200) {
    return res.status(400).json({
      error: "Question must be 1200 characters or fewer."
    });
  }

  const sessionId = typeof req.body?.sessionId === "string" && req.body.sessionId.trim()
    ? req.body.sessionId.trim()
    : null;
  let session = sessionId ? getChatSessionById(sessionId) : null;

  let diagnosis = req.body?.diagnosis;
  if (!validDiagnosis(diagnosis) && typeof req.body?.diagnosisId === "string" && req.body.diagnosisId.trim()) {
    diagnosis = getDiagnosisById(req.body.diagnosisId.trim());
  }
  if (!validDiagnosis(diagnosis) && session?.diagnosisId) {
    diagnosis = getDiagnosisById(session.diagnosisId);
  }
  if (!validDiagnosis(diagnosis)) {
    diagnosis = null;
  }

  const diagnosisId = diagnosis?.id || req.body?.diagnosisId || session?.diagnosisId || null;

  // Auto-create a session when requested by session-based clients, keeping legacy diagnosisId chat working too.
  if (sessionId && !session) {
    return res.status(404).json({ error: "Chat session not found." });
  }
  if (session && session.messageCount === 0 && (session.title === "New conversation" || session.title === "General Networking Chat")) {
    session = updateChatSession(session.id, {
      title: question.trim().slice(0, 80),
      mode,
      diagnosisId: diagnosisId || session.diagnosisId,
      targetUrl: diagnosis?.targetUrl || session.targetUrl
    });
  }

  const existingTurns = session
    ? getSessionMessages(session.id)
    : diagnosisId
      ? getChatMessages(diagnosisId)
      : Array.isArray(req.body?.conversationHistory)
        ? req.body.conversationHistory
        : [];

  if (session || diagnosisId) {
    appendChatMessage(diagnosisId, "user", mode, question.trim(), null, session?.id || null);
  }

  const result = await askAssistant(question, diagnosis, {
    mode,
    allowFallback,
    conversationHistory: existingTurns
  });

  if ((session || diagnosisId) && result.available && result.text) {
    appendChatMessage(
      diagnosisId,
      "assistant",
      mode,
      result.text,
      { provider: result.provider, aiEnhanced: Boolean(result.aiEnhanced) },
      session?.id || null
    );
  }

  return res.status(200).json({
    ...result,
    sessionId: session?.id || null,
    diagnosisId: diagnosisId || null
  });
}

async function postInvestigate(req, res) {
  let diagnosis = req.body?.diagnosis;
  if (!validDiagnosis(diagnosis) && typeof req.body?.diagnosisId === "string") {
    diagnosis = getDiagnosisById(req.body.diagnosisId);
  }

  if (!validDiagnosis(diagnosis) || !diagnosis.targetUrl) {
    return res.status(400).json({
      error: "A completed diagnosis with targetUrl is required."
    });
  }

  try {
    const report = await runAiInvestigation(diagnosis);
    if (diagnosis.id) {
      updateDiagnosisExtras(diagnosis.id, { investigationReport: report });
    }
    return res.json(report);
  } catch (error) {
    console.error("AI investigation failed:", error.message);
    return res.status(500).json({
      error: error.message || "AI investigation could not be completed."
    });
  }
}

function getChatHistory(req, res) {
  const { diagnosisId } = req.params;
  if (!diagnosisId) {
    return res.status(400).json({ error: "diagnosisId is required." });
  }
  return res.json({ items: getChatMessages(diagnosisId) });
}

module.exports = {
  clearSessionHandler,
  deleteSessionHandler,
  getAiStatus,
  getChatHistory,
  getSessionMessagesHandler,
  getSessions,
  postCreateSession,
  postExplanation,
  postInvestigate,
  postQuestion
};
