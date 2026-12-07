const express = require("express");
const {
  postExplanation,
  postQuestion
} = require("../controllers/aiController");

const router = express.Router();

router.post("/explain", postExplanation);
router.post("/chat", postQuestion);

module.exports = router;