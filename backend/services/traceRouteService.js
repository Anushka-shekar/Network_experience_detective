const dns = require("node:dns/promises");
const net = require("node:net");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { isPublicIp } = require("./ipSafety");

const execFileAsync = promisify(execFile);
const ENRICH_TIMEOUT_MS = 1200;
const ENRICH_BUDGET_MS = 2000;

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("Timed out")), ms);
    })
  ]).finally(() => clearTimeout(timer));
}

function parseTrace(output, targetIp) {
  const hops = [];

  for (const line of output.split(/\r?\n/)) {
    const match = line.match(/^\s*(\d+)\s+(.+)$/);
    if (!match) continue;

    const hopNumber = Number(match[1]);
    const rest = match[2].trim();

    const probeTokens = [...rest.matchAll(/(<\s*1|\d+(?:\.\d+)?)\s*ms|(\*)/gi)];
    const rtts = [];
    let timeoutCount = 0;

    for (const token of probeTokens) {
      if (token[2] === "*") {
        timeoutCount += 1;
      } else if (token[1]) {
        rtts.push(token[1].includes("<") ? 0.5 : Number(token[1]));
      }
    }

    const addressMatch = rest.match(/\[?([a-f0-9:.]+)\]?/gi);
    let ipAddress = null;
    if (addressMatch) {
      for (const candidate of addressMatch) {
        const cleaned = candidate.replace(/^\[|\]$/g, "");
        if (net.isIP(cleaned)) {
          ipAddress = cleaned;
          break;
        }
      }
    }
    const allTimedOut = rtts.length === 0 && rest.includes("*");
    const partialLoss = !allTimedOut && timeoutCount > 0 && rtts.length > 0;
    const totalProbes = rtts.length + timeoutCount;

    const responseTimeMs = rtts.length
      ? Number((rtts.reduce((a, b) => a + b, 0) / rtts.length).toFixed(2))
      : null;

    let status = "No address returned";
    let classification = "unknown";

    if (allTimedOut) {
      status = "No probe response (filtered/silent)";
      classification = "unresponsive_hop";
    } else if (ipAddress && targetIp && ipAddress === targetIp) {
      status = "Destination reached";
      classification = "destination";
    } else if (partialLoss) {
      status = `Partial response (${timeoutCount}/${totalProbes} probes timed out)`;
      classification = "partial_loss";
    } else if (ipAddress) {
      status = "Responded";
      classification = "responding";
    }

    hops.push({
      hop: hopNumber,
      ipAddress,
      hostname: null,
      asn: null,
      isp: null,
      probeRttsMs: rtts,
      probesReceived: rtts.length,
      probesSent: totalProbes || 3,
      hopPacketLossPercent: partialLoss
        ? Number(((timeoutCount / totalProbes) * 100).toFixed(1))
        : null,
      responseTimeMs,
      timeout: allTimedOut,
      classification,
      latencySpike: false,
      deltaFromPreviousMs: null,
      status
    });
  }

  let prevResponding = null;
  for (const hop of hops) {
    if (!hop.timeout && hop.responseTimeMs !== null) {
      if (prevResponding) {
        const delta = Number((hop.responseTimeMs - prevResponding.responseTimeMs).toFixed(2));
        hop.deltaFromPreviousMs = delta;
        if (delta > 80) {
          hop.latencySpike = true;
        }
      }
      prevResponding = hop;
    }
  }

  return hops;
}

async function lookupReverseDns(ip) {
  try {
    const names = await withTimeout(dns.reverse(ip), ENRICH_TIMEOUT_MS);
    return Array.isArray(names) && names.length ? names[0] : null;
  } catch {
    return null;
  }
}

async function lookupAsnViaCymru(ip) {
  if (!net.isIPv4(ip) || !isPublicIp(ip)) return { asn: null, isp: null };

  try {
    const reversed = ip.split(".").reverse().join(".");
    const originRecords = await withTimeout(
      dns.resolveTxt(`${reversed}.origin.asn.cymru.com`),
      ENRICH_TIMEOUT_MS
    );
    const line = originRecords?.[0]?.join("") || "";
    const asnMatch = line.match(/^(\d+)\s*\|/);
    if (!asnMatch) return { asn: null, isp: null };

    const asnNum = asnMatch[1];
    let isp = null;
    try {
      const descRecords = await withTimeout(
        dns.resolveTxt(`AS${asnNum}.asn.cymru.com`),
        ENRICH_TIMEOUT_MS
      );
      const descLine = descRecords?.[0]?.join("") || "";
      const parts = descLine.split("|").map((p) => p.trim());
      isp = parts[4] || parts[3] || null;
    } catch {
      // Optional description lookup
    }

    return { asn: `AS${asnNum}`, isp };
  } catch {
    return { asn: null, isp: null };
  }
}

async function enrichHops(hops) {
  const uniquePublicIps = [
    ...new Set(
      hops
        .map((h) => h.ipAddress)
        .filter((ip) => ip && isPublicIp(ip))
    )
  ].slice(0, 15);

  const enrichmentMap = new Map();
  await withTimeout(
    Promise.all(
      uniquePublicIps.map(async (ip) => {
        const [hostname, asnInfo] = await Promise.all([
          lookupReverseDns(ip),
          lookupAsnViaCymru(ip)
        ]);
        enrichmentMap.set(ip, { hostname, ...asnInfo });
      })
    ),
    ENRICH_BUDGET_MS
  ).catch(() => {});

  return hops.map((hop) => {
    if (!hop.ipAddress) return hop;
    const info = enrichmentMap.get(hop.ipAddress);
    if (!info) return hop;
    return {
      ...hop,
      hostname: info.hostname || null,
      asn: info.asn || null,
      isp: info.isp || null
    };
  });
}

async function traceTarget(address, requestedHops = 12, options = {}) {
  const maxHops = Math.max(1, Math.min(20, Number(requestedHops) || 12));
  const isWin = process.platform === "win32";
  const bin = isWin ? "tracert.exe" : "traceroute";
  const args = isWin
    ? ["-d", "-h", String(maxHops), "-w", "550", address]
    : ["-n", "-m", String(maxHops), "-w", "1", address];

  // Cap overall traceroute execution at 18s so unresponsive hops never stall the pipeline.
  const timeoutMs = Math.min(18000, maxHops * 3 * 550 + 3000);
  let hops = [];
  let traceError = null;

  try {
    const { stdout, stderr } = await execFileAsync(
      bin,
      args,
      {
        timeout: timeoutMs,
        windowsHide: true,
        maxBuffer: 256 * 1024,
        signal: options.signal
      }
    );

    hops = parseTrace(`${stdout}\n${stderr}`, address);
    traceError = hops.length ? null : "Traceroute returned no parsed hops.";
  } catch (error) {
    if (error.code === "ENOENT") {
      return {
        available: false,
        skipped: true,
        success: null,
        method: isWin ? "icmp_tracert" : "posix_traceroute",
        tcpTraceroute: {
          supported: false,
          reason: "TCP traceroute requires raw sockets/elevated privileges."
        },
        hops: [],
        error: `Traceroute binary (${bin}) is not installed in this runtime.`
      };
    }

    hops = parseTrace(`${error.stdout || ""}\n${error.stderr || ""}`, address);
    traceError = error.name === "AbortError"
      ? "Traceroute was cancelled; partial hops are shown if available."
      : error.killed
        ? "Traceroute exceeded its execution timeout; partial hops are shown if available."
        : hops.length
          ? null
          : "Traceroute failed or was blocked by the network.";
  }

  if (hops.length && !options.signal?.aborted) {
    hops = await enrichHops(hops);
  }

  return {
    available: true,
    success: hops.some((hop) => !hop.timeout),
    method: isWin ? "icmp_tracert" : "posix_traceroute",
    tcpTraceroute: {
      supported: false,
      reason: "Raw-socket TTL-limited TCP traceroute requires elevated privileges; destination TCP reachability is measured separately via TCP handshake probe."
    },
    hops,
    error: traceError
  };
}

module.exports = { parseTrace, traceTarget };
