const os = require("node:os");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const https = require("node:https");
const { performance } = require("node:perf_hooks");
const dns = require("node:dns/promises");

const execFileAsync = promisify(execFile);
const CHECK_TIMEOUT_MS = 3500;

function getInterfaces() {
  const active = [];

  for (const [name, addresses] of Object.entries(os.networkInterfaces())) {
    for (const item of addresses || []) {
      const isIPv4 = item.family === "IPv4" || item.family === 4;

      if (!item.internal && isIPv4) {
        active.push({
          name,
          address: item.address,
          family: "IPv4",
          mac: item.mac || null
        });
      }
    }
  }

  return active;
}

async function getDefaultGateway() {
  if (process.platform !== "win32") {
    return {
      address: null,
      error: "Default gateway detection is implemented for Windows."
    };
  }

  try {
    const { stdout } = await execFileAsync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction Stop | Sort-Object RouteMetric | Select-Object -First 1 -ExpandProperty NextHop"
      ],
      { timeout: 4000, windowsHide: true, maxBuffer: 32 * 1024 }
    );

    const address = stdout.trim();
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(address)) {
      return { address, error: null, source: "Get-NetRoute" };
    }
  } catch {
    // Fall back to route.exe below.
  }

  try {
    const { stdout } = await execFileAsync(
      "route.exe",
      ["print", "-4"],
      { timeout: 4000, windowsHide: true, maxBuffer: 64 * 1024 }
    );

    for (const line of stdout.split(/\r?\n/)) {
      const match = line.match(
        /^\s*0\.0\.0\.0\s+0\.0\.0\.0\s+(\d{1,3}(?:\.\d{1,3}){3})\s+/
      );
      if (match) {
        return { address: match[1], error: null, source: "route.exe" };
      }
    }

    return { address: null, error: "No IPv4 default gateway was reported." };
  } catch {
    return { address: null, error: "Could not read the Windows default route." };
  }
}

async function checkGateway(address) {
  if (process.platform !== "win32" || !address) {
    return {
      checked: false,
      reachable: null,
      error: "Gateway reachability could not be checked."
    };
  }

  try {
    await execFileAsync(
      "ping.exe",
      ["-n", "1", "-w", "1200", address],
      { timeout: 2500, windowsHide: true, maxBuffer: 32 * 1024 }
    );
    return { checked: true, reachable: true, error: null };
  } catch {
    return {
      checked: true,
      reachable: false,
      error: "Gateway did not answer one ICMP probe."
    };
  }
}

function checkHttps(url) {
  const startedAt = performance.now();

  return new Promise((resolve) => {
    let settled = false;
    let request;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      request?.destroy();
      resolve({
        ...result,
        durationMs: Number((performance.now() - startedAt).toFixed(2))
      });
    };

    const timer = setTimeout(
      () => finish({ ok: false, statusCode: null, error: "Timed out." }),
      CHECK_TIMEOUT_MS
    );

    try {
      request = https.get(
        url,
        {
          timeout: CHECK_TIMEOUT_MS,
          headers: { "User-Agent": "NED-Network-Health/1.0" }
        },
        (response) => {
          const statusCode = response.statusCode ?? null;
          response.resume();
          finish({
            ok: statusCode !== null,
            statusCode,
            error: statusCode === null ? "No HTTP status received." : null
          });
        }
      );

      request.on("timeout", () => {
        finish({ ok: false, statusCode: null, error: "Timed out." });
      });

      request.on("error", (error) => {
        finish({
          ok: false,
          statusCode: null,
          error: error.code || error.message || "Connection failed."
        });
      });
    } catch (error) {
      finish({
        ok: false,
        statusCode: null,
        error: error.code || error.message || "Connection could not be started."
      });
    }
  });
}

async function checkDnsConnectivity() {
  const startedAt = performance.now();

  try {
    const records = await Promise.race([
      dns.lookup("example.com", { all: true, verbatim: true }),
      new Promise((_, reject) => {
        setTimeout(() => {
          const error = new Error("DNS health check timed out.");
          error.code = "ETIMEDOUT";
          reject(error);
        }, CHECK_TIMEOUT_MS);
      })
    ]);

    return {
      ok: records.length > 0,
      hostname: "example.com",
      addresses: records,
      durationMs: Number((performance.now() - startedAt).toFixed(2)),
      errorCode: null,
      error: null
    };
  } catch (error) {
    return {
      ok: false,
      hostname: "example.com",
      addresses: [],
      durationMs: Number((performance.now() - startedAt).toFixed(2)),
      errorCode: error.code || "DNS_ERROR",
      error: error.message || "DNS health check failed."
    };
  }
}

async function runNetworkHealthCheck() {
  const interfaces = getInterfaces();

  let defaultGateway;
  try {
    defaultGateway = await getDefaultGateway();
  } catch (error) {
    defaultGateway = {
      address: null,
      error: error.message || "Gateway detection failed."
    };
  }

  let gatewayCheck;
  try {
    gatewayCheck = await checkGateway(defaultGateway.address);
  } catch (error) {
    gatewayCheck = {
      checked: false,
      reachable: null,
      error: error.message || "Gateway check failed."
    };
  }

  const [dnsConnectivity, ...internetChecks] = await Promise.all([
    checkDnsConnectivity(),
    checkHttps("https://www.cloudflare.com/cdn-cgi/trace"),
    checkHttps("https://connectivitycheck.gstatic.com/generate_204")
  ]);

  const successfulChecks = internetChecks.filter((check) => check.ok).length;
  const internetAvailable = successfulChecks > 0;
  const hasActiveInterface = interfaces.length > 0;

  let status = "Inconclusive";

  if (!hasActiveInterface || (!internetAvailable && gatewayCheck.reachable === false)) {
    status = "Local network problem";
  } else if (!dnsConnectivity.ok && internetAvailable) {
    status = "DNS problem";
  } else if (!internetAvailable && !dnsConnectivity.ok) {
    status = "DNS problem";
  } else if (!internetAvailable) {
    status = "No internet";
  } else if (
    successfulChecks < internetChecks.length ||
    gatewayCheck.reachable === false
  ) {
    status = "Limited connectivity";
  } else {
    status = "Healthy";
  }

  return {
    status,
    hasActiveInterface,
    interfaces,
    defaultGateway,
    gatewayCheck,
    dnsConnectivity,
    internetConnectivity: {
      available: internetAvailable,
      successfulChecks,
      totalChecks: internetChecks.length,
      checks: internetChecks
    },
    remoteDiagnosisReliable: internetAvailable,
    note: internetAvailable
      ? null
      : "External connectivity checks failed. The target cannot be evaluated reliably."
  };
}

module.exports = { runNetworkHealthCheck };