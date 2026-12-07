const {
  askAssistant,
  explainDiagnosis,
  sanitizeDiagnosis
} = require("../services/aiService");

function validDiagnosis(diagnosis) {
  return diagnosis &&
    typeof diagnosis === "object" &&
    !Array.isArray(diagnosis);
}

async function postExplanation(req, res) {
  if (!validDiagnosis(req.body?.diagnosis)) {
    return res.status(400).json({
      error: "A diagnosis object is required."
    });
  }

  const result = await explainDiagnosis(req.body.diagnosis);

  return res.status(200).json({
    ...result,
    deterministicDiagnosis: sanitizeDiagnosis(req.body.diagnosis)
  });
}

async function postQuestion(req, res) {
  const question = req.body?.question;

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

  if (!validDiagnosis(req.body?.diagnosis)) {
    return res.status(400).json({
      error: "A diagnosis object is required."
    });
  }

  const result = await askAssistant(question, req.body.diagnosis);

  return res.status(200).json(result);
}

module.exports = {
  postExplanation,
  postQuestion
};