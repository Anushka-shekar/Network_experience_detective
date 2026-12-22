const {
  askAssistant,
  explainDiagnosis,
  getProviderStatus,
  sanitizeDiagnosis
} = require("../services/aiService");
const { runAiInvestigation } = require("../services/aiInvestigationService");
const {
  appendChatMessage,
  getChatMessages,
  getDiagnosisById,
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

async function postQuestion(req, res) {
  const question = req.body?.question;
  const mode = req.body?.mode === "technical" ? "technical" : "simple";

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

  let diagnosis = req.body?.diagnosis;
  if (!validDiagnosis(diagnosis) && typeof req.body?.diagnosisId === "string") {
    diagnosis = getDiagnosisById(req.body.diagnosisId);
  }

  if (!validDiagnosis(diagnosis)) {
    return res.status(400).json({
      error: "A diagnosis object is required."
    });
  }

  const diagnosisId = diagnosis.id || req.body?.diagnosisId || null;
  const existingTurns = diagnosisId ? getChatMessages(diagnosisId) : [];

  if (diagnosisId) {
    appendChatMessage(diagnosisId, "user", mode, question.trim());
  }

  const result = await askAssistant(question, diagnosis, {
    mode,
    conversationHistory: existingTurns
  });

  if (diagnosisId && result.available && result.text) {
    appendChatMessage(diagnosisId, "assistant", mode, result.text);
  }

  return res.status(200).json(result);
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
  getAiStatus,
  getChatHistory,
  postExplanation,
  postInvestigate,
  postQuestion
};
