const { runDiagnosis } = require("../services/diagnosisService");
const { runNetworkHealthCheck } = require("../services/networkHealthService");

function getHealth(_req, res) {
  res.json({
    status: "ok",
    service: "Network Experience Detective API",
    timestamp: new Date().toISOString()
  });
}

async function getNetworkHealth(_req, res) {
  try {
    const networkHealth = await runNetworkHealthCheck();
    return res.json(networkHealth);
  } catch (error) {
    console.error("Network health check failed:", error.message);

    return res.status(200).json({
      status: "Inconclusive",
      hasActiveInterface: false,
      interfaces: [],
      defaultGateway: {
        address: null,
        error: "Gateway information is unavailable."
      },
      gatewayCheck: {
        checked: false,
        reachable: null,
        error: "Gateway reachability is unavailable."
      },
      dnsConnectivity: {
        ok: false,
        hostname: "example.com",
        durationMs: null,
        error: "DNS connectivity check failed."
      },
      internetConnectivity: {
        available: false,
        successfulChecks: 0,
        totalChecks: 0,
        checks: []
      },
      remoteDiagnosisReliable: false,
      note: "Network health could not be determined. Remote checks should be treated as inconclusive."
    });
  }
}

async function postDiagnosis(req, res) {
  const { url, pingCount, maxHops } = req.body || {};

  if (typeof url !== "string" || !url.trim()) {
    return res.status(400).json({
      error: "Provide a URL as a non-empty string."
    });
  }

  try {
    const result = await runDiagnosis(url.trim(), {
      pingCount: Number(pingCount),
      maxHops: Number(maxHops)
    });

    return res.json(result);
  } catch (error) {
    // Avoid returning internal stack traces or network configuration.
    console.error("Diagnosis orchestration failed:", error.message);

    return res.status(500).json({
      error: "The diagnosis could not be completed. Check the backend terminal for details."
    });
  }
}

module.exports = {
  getHealth,
  getNetworkHealth,
  postDiagnosis
};