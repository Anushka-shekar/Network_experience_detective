const express = require("express");
const {
  getHealth,
  getNetworkHealth,
  postDiagnosis
} = require("../controllers/diagnoseController");

const router = express.Router();

router.get("/health", getHealth);
router.get("/network-health", getNetworkHealth);
router.post("/diagnose", postDiagnosis);

module.exports = router;