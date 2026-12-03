const { runDiagnosis } = require("../services/diagnosisService");
const { analyzeDiagnosis } = require("../services/intelligenceService");
const { maxHistoryRecords } = require("../services/intelligenceConfig");

function getHealth(_req, res) {
  res.json({
    status: "ok",
    service: "Network Experience Detective API",
    timestamp: new Date().toISOString()
  });
}

async function getNetworkHealth(_req, res) {
  try {
    const { runNetworkHealthCheck } = require("../services/networkHealthService");
    const result = await runNetworkHealthCheck();
    return res.json(result);
  } catch (error) {
    console.error("Network health check failed:", error.message);

    return res.status(200).json({
      status: "Inconclusive",
      hasActiveInterface: false,
      interfaces: [],
      defaultGateway: { address: null, error: "Gateway information unavailable." },
      gatewayCheck: { checked: false, reachable: null, error: "Gateway check unavailable." },
      dnsConnectivity: {
        ok: false,
        addresses: [],
        durationMs: null,
        errorCode: "HEALTH_CHECK_FAILED",
        error: "DNS health check unavailable."
      },
      internetConnectivity: {
        available: false,
        successfulChecks: 0,
        totalChecks: 0,
        checks: []
      },
      remoteDiagnosisReliable: false,
      note: "Network health could not be determined."
    });
  }
}

async function postDiagnosis(req, res) {
  const { url, pingCount, maxHops, previousDiagnoses } = req.body || {};

  if (typeof url !== "string" || !url.trim()) {
    return res.status(400).json({ error: "Provide a URL as a non-empty string." });
  }

  try {
    const diagnosis = await runDiagnosis(url.trim(), {
      pingCount: Number(pingCount),
      maxHops: Number(maxHops)
    });

    const history = Array.isArray(previousDiagnoses)
      ? previousDiagnoses.slice(0, maxHistoryRecords)
      : [];

    try {
      diagnosis.intelligence = analyzeDiagnosis(diagnosis, history);
    } catch (error) {
      // A failure in intelligence analysis must not discard Phase 2 results.
      console.error("Intelligence analysis failed:", error.message);
      diagnosis.intelligence = {
        generatedAt: new Date().toISOString(),
        assessment: "Intelligence analysis unavailable",
        metrics: {},
        bottlenecks: [],
        anomalies: [],
        networkPath: {
          destinationIp: null,
          respondingHopCount: 0,
          timedOutHopCount: 0,
          observations: []
        },
        comparison: {
          comparedWithTimestamp: null,
          recordsConsidered: 0,
          metrics: []
        },
        error: "The diagnosis completed, but its intelligence analysis failed."
      };
    }

    return res.json(diagnosis);
  } catch (error) {
    console.error("Diagnosis orchestration failed:", error.message);
    return res.status(500).json({
      error: "The diagnosis could not be completed. Check the backend logs."
    });
  }
}

module.exports = {
  getHealth,
  getNetworkHealth,
  postDiagnosis
};