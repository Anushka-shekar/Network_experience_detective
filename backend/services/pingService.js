const { execFile } = require("node:child_process");
const { promisify } = require("node:util");

const execFileAsync = promisify(execFile);

function parsePingOutput(output, count) {
  const rtts = [...output.matchAll(/(?:time|time[=<])\s*([<]?)(\d+)\s*ms/gi)]
    .map((match) => Number(match[2]));

  const lost = Math.max(0, count - rtts.length);
  const sum = rtts.reduce((total, value) => total + value, 0);

  return {
    probesSent: count,
    probesReceived: rtts.length,
    failedProbes: lost,
    packetLossPercent: Number(((lost / count) * 100).toFixed(1)),
    minRttMs: rtts.length ? Math.min(...rtts) : null,
    maxRttMs: rtts.length ? Math.max(...rtts) : null,
    averageRttMs: rtts.length ? Number((sum / rtts.length).toFixed(2)) : null,
    rttsMs: rtts
  };
}

async function pingTarget(address, requestedCount = 4, options = {}) {
  const count = Math.max(1, Math.min(10, Number(requestedCount) || 4));

  if (process.platform !== "win32") {
    return {
      available: false,
      skipped: true,
      success: null,
      error: "Native ping diagnostics are currently supported on Windows only.",
      ...parsePingOutput("", count)
    };
  }

  try {
    const { stdout, stderr } = await execFileAsync(
      "ping.exe",
      ["-n", String(count), "-w", "1500", address],
      {
        timeout: count * 2000 + 3000,
        windowsHide: true,
        maxBuffer: 64 * 1024,
        signal: options.signal
      }
    );

    const stats = parsePingOutput(`${stdout}\n${stderr}`, count);
    return {
      available: true,
      success: stats.probesReceived > 0,
      error: stats.probesReceived ? null : "No ping probes received a reply. ICMP may be blocked.",
      ...stats
    };
  } catch (error) {
    const output = `${error.stdout || ""}\n${error.stderr || ""}`;
    const stats = parsePingOutput(output, count);

    return {
      available: true,
      success: stats.probesReceived > 0,
      error: error.name === "AbortError"
        ? "Ping command was cancelled."
        : error.killed
          ? "Ping command timed out."
          : stats.probesReceived
            ? null
            : "No ping probes received a reply. ICMP may be blocked.",
      ...stats
    };
  }
}

module.exports = { pingTarget };
