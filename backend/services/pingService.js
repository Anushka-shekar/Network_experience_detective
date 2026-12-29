const { execFile } = require("node:child_process");
const { promisify } = require("node:util");

const execFileAsync = promisify(execFile);

function parsePingOutput(output, count) {
  // Matches Windows ("time=23ms", "time<1ms") and POSIX ("time=23.4 ms").
  const rtts = [...output.matchAll(/time([=<])\s*(\d+(?:\.\d+)?)\s*ms/gi)]
    .map((match) => (match[1] === "<" ? 0.5 : Number(match[2])))
    .filter((value) => Number.isFinite(value));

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
  const isWin = process.platform === "win32";
  const bin = isWin ? "ping.exe" : "ping";
  const args = isWin
    ? ["-n", String(count), "-w", "1500", address]
    : process.platform === "darwin"
      ? ["-c", String(count), "-W", "1500", address]
      : ["-c", String(count), "-W", "2", address];

  try {
    const { stdout, stderr } = await execFileAsync(
      bin,
      args,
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
      icmpBlockedLikely: stats.probesReceived === 0,
      error: stats.probesReceived ? null : "No ping probes received a reply. ICMP traffic may be filtered or blocked.",
      ...stats
    };
  } catch (error) {
    if (error.code === "ENOENT") {
      return {
        available: false,
        skipped: true,
        success: null,
        icmpBlockedLikely: false,
        error: `Ping binary (${bin}) is not installed in this runtime.`,
        ...parsePingOutput("", count)
      };
    }

    const output = `${error.stdout || ""}\n${error.stderr || ""}`;
    const stats = parsePingOutput(output, count);

    return {
      available: true,
      success: stats.probesReceived > 0,
      icmpBlockedLikely: stats.probesReceived === 0 && !error.killed && error.name !== "AbortError",
      error: error.name === "AbortError"
        ? "Ping command was cancelled."
        : error.killed
          ? "Ping command timed out."
          : stats.probesReceived
            ? null
            : "No ping probes received a reply. ICMP traffic may be filtered or blocked.",
      ...stats
    };
  }
}

module.exports = { parsePingOutput, pingTarget };
