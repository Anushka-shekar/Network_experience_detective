const { execFile } = require("node:child_process");
const { promisify } = require("node:util");

const execFileAsync = promisify(execFile);

function parseTrace(output) {
  const hops = [];

  for (const line of output.split(/\r?\n/)) {
    const match = line.match(/^\s*(\d+)\s+(.+)$/);
    if (!match) continue;

    const hopNumber = Number(match[1]);
    const rest = match[2].trim();
    const times = [...rest.matchAll(/(\d+)\s*ms|(<\s*1)\s*ms/gi)]
      .map((item) => item[1] ? Number(item[1]) : 0);
    const addressMatch = rest.match(/\[?([a-f0-9:.]+)\]?\s*$/i);
    const timedOut = rest.includes("*") && times.length === 0;

    hops.push({
      hop: hopNumber,
      ipAddress: addressMatch ? addressMatch[1] : null,
      hostname: null,
      responseTimeMs: times.length ? Number((times.reduce((a, b) => a + b, 0) / times.length).toFixed(2)) : null,
      timeout: timedOut,
      status: timedOut ? "Timed out" : addressMatch ? "Responded" : "No address returned"
    });
  }

  return hops;
}

async function traceTarget(address, requestedHops = 12) {
  const maxHops = Math.max(1, Math.min(20, Number(requestedHops) || 12));

  if (process.platform !== "win32") {
    return {
      available: false,
      success: false,
      hops: [],
      error: "Native tracert diagnostics are currently supported on Windows only."
    };
  }

  const timeoutMs = maxHops * 3 * 700 + 5000;

  try {
    const { stdout, stderr } = await execFileAsync(
      "tracert.exe",
      ["-d", "-h", String(maxHops), "-w", "700", address],
      { timeout: timeoutMs, windowsHide: true, maxBuffer: 256 * 1024 }
    );

    const hops = parseTrace(`${stdout}\n${stderr}`);
    return {
      available: true,
      success: hops.some((hop) => !hop.timeout),
      hops,
      error: hops.length ? null : "Traceroute returned no parsed hops."
    };
  } catch (error) {
    const hops = parseTrace(`${error.stdout || ""}\n${error.stderr || ""}`);
    return {
      available: true,
      success: hops.some((hop) => !hop.timeout),
      hops,
      error: error.killed
        ? "Traceroute exceeded its execution timeout; partial hops are shown if available."
        : hops.length
          ? null
          : "Traceroute failed or was blocked by the network."
    };
  }
}

module.exports = { traceTarget };