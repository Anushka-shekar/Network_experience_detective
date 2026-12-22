const express = require("express");
const {
  getAiStatus,
  getChatHistory,
  postExplanation,
  postInvestigate,
  postQuestion
} = require("../controllers/aiController");
const { createRateLimiter } = require("../services/securityMiddleware");

const router = express.Router();
const aiLimiter = createRateLimiter({
  windowMs: Number(process.env.NED_RATE_LIMIT_WINDOW_MS) || 60_000,
  max: Number(process.env.NED_RATE_LIMIT_MAX_AI) || 40,
  name: "ai"
});

router.get("/status", getAiStatus);
router.post("/explain", aiLimiter, postExplanation);
router.post("/chat", aiLimiter, postQuestion);
router.get("/chat/:diagnosisId", aiLimiter, getChatHistory);
router.post("/investigate", aiLimiter, postInvestigate);

module.exports = router;
