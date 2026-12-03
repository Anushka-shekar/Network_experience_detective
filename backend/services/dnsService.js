const dns = require("node:dns/promises");
const net = require("node:net");
const { performance } = require("node:perf_hooks");
const { isPublicIp } = require("./ipSafety");

const DNS_TIMEOUT_MS = 5000;

function withTimeout(promise, timeoutMs) {
  let timer;

  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => {
        const error = new Error(`DNS lookup timed out after ${timeoutMs} ms.`);
        error.code = "ETIMEDOUT";
        reject(error);
      }, timeoutMs);
    })
  ]).finally(() => clearTimeout(timer));
}

function normalizeError(error) {
  return {
    errorCode: error?.code || "DNS_ERROR",
    error: error?.message || "Hostname lookup failed."
  };
}

async function lookupHostname(hostname) {
  const startedAt = performance.now();

  if (typeof hostname !== "string" || !hostname.trim()) {
    const durationMs = Number((performance.now() - startedAt).toFixed(2));
    return {
      hostname: hostname || null,
      success: false,
      resolver: "system",
      addresses: [],
      ipv4: [],
      ipv6: [],
      durationMs,
      errorCode: "EINVAL",
      error: "A hostname is required."
    };
  }

  const normalizedHostname = hostname.trim().replace(/^\[|\]$/g, "").toLowerCase();

  try {
    // Literal IP targets do not require DNS. Still validate them before use.
    if (net.isIP(normalizedHostname)) {
      if (!isPublicIp(normalizedHostname)) {
        const error = new Error("Private, local, or reserved IP addresses are blocked.");
        error.code = "EPRIVATEADDR";
        throw error;
      }

      const family = net.isIPv4(normalizedHostname) ? 4 : 6;
      const address = { address: normalizedHostname, family };

      return {
        hostname: normalizedHostname,
        success: true,
        resolver: "literal",
        addresses: [address],
        ipv4: family === 4 ? [normalizedHostname] : [],
        ipv6: family === 6 ? [normalizedHostname] : [],
        durationMs: Number((performance.now() - startedAt).toFixed(2)),
        errorCode: null,
        error: null
      };
    }

    // dns.lookup delegates to the operating system resolver. On this machine,
    // that path resolves public names while dns.resolve4/resolve6 target a
    // refused 127.0.0.1 resolver.
    const records = await withTimeout(
      dns.lookup(normalizedHostname, { all: true, verbatim: true }),
      DNS_TIMEOUT_MS
    );

    const addresses = records.map((record) => ({
      address: record.address,
      family: Number(record.family)
    }));

    if (addresses.length === 0) {
      const error = new Error(`No IP addresses were returned for ${normalizedHostname}.`);
      error.code = "ENODATA";
      throw error;
    }

    // Reject the entire answer if any returned address could reach a private
    // or reserved network. Connections must use one of these validated IPs.
    const unsafeRecord = addresses.find((record) => !isPublicIp(record.address));
    if (unsafeRecord) {
      const error = new Error(
        `DNS returned a private or reserved address (${unsafeRecord.address}); target blocked.`
      );
      error.code = "EPRIVATEADDR";
      throw error;
    }

    return {
      hostname: normalizedHostname,
      success: true,
      resolver: "system",
      addresses,
      ipv4: addresses.filter((record) => record.family === 4).map((record) => record.address),
      ipv6: addresses.filter((record) => record.family === 6).map((record) => record.address),
      durationMs: Number((performance.now() - startedAt).toFixed(2)),
      errorCode: null,
      error: null
    };
  } catch (error) {
    const normalized = normalizeError(error);

    return {
      hostname: normalizedHostname,
      success: false,
      resolver: "system",
      addresses: [],
      ipv4: [],
      ipv6: [],
      durationMs: Number((performance.now() - startedAt).toFixed(2)),
      errorCode: normalized.errorCode,
      error: normalized.error
    };
  }
}

module.exports = { lookupHostname };