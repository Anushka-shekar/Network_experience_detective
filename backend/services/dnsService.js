const dns = require("node:dns/promises");
const net = require("node:net");
const { performance } = require("node:perf_hooks");
const { isPublicIp } = require("./ipSafety");

const DNS_TIMEOUT_MS = 5000;
const RECORD_DETAIL_TIMEOUT_MS = 1500;

function withTimeout(promise, timeoutMs, code = "ETIMEDOUT", msg) {
  let timer;

  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(() => {
        const error = new Error(msg || `DNS lookup timed out after ${timeoutMs} ms.`);
        error.code = code;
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

function noRecordError(error) {
  return ["ENOTFOUND", "EAI_NONAME", "EAI_NODATA", "ENODATA"].includes(error?.code);
}

function classifyDnsFailure(errorCode) {
  if (!errorCode) return "resolved";
  if (errorCode === "EPRIVATEADDR") return "blocked_private_ip";
  if (errorCode === "ETIMEDOUT" || errorCode === "EAI_AGAIN") return "resolver_timeout";
  if (["ENOTFOUND", "EAI_NONAME"].includes(errorCode)) return "nxdomain_or_unresolvable";
  if (["ENODATA", "EAI_NODATA"].includes(errorCode)) return "no_address_record";
  return "resolver_error";
}

async function lookupFamily(hostname, family) {
  const startedAt = performance.now();

  try {
    const records = await withTimeout(
      dns.lookup(hostname, { all: true, verbatim: true, family }),
      DNS_TIMEOUT_MS
    );

    const addresses = records.map((record) => ({
      address: record.address,
      family: Number(record.family)
    }));

    if (!addresses.length) {
      return {
        status: "no_record",
        addresses: [],
        durationMs: Number((performance.now() - startedAt).toFixed(2)),
        errorCode: "ENODATA",
        error: `No IPv${family} address record was returned for ${hostname}.`
      };
    }

    return {
      status: "resolved",
      addresses,
      durationMs: Number((performance.now() - startedAt).toFixed(2)),
      errorCode: null,
      error: null
    };
  } catch (error) {
    const normalized = normalizeError(error);
    return {
      status: noRecordError(error) ? "no_record" : "lookup_failed",
      addresses: [],
      durationMs: Number((performance.now() - startedAt).toFixed(2)),
      errorCode: normalized.errorCode,
      error: normalized.error
    };
  }
}

async function fetchRecordDetails(hostname) {
  const details = {
    available: false,
    cnameChain: [],
    ipv4TtlSeconds: null,
    ipv6TtlSeconds: null
  };

  const [cnameRes, aRes, aaaaRes] = await Promise.allSettled([
    withTimeout(dns.resolveCname(hostname), RECORD_DETAIL_TIMEOUT_MS),
    withTimeout(dns.resolve4(hostname, { ttl: true }), RECORD_DETAIL_TIMEOUT_MS),
    withTimeout(dns.resolve6(hostname, { ttl: true }), RECORD_DETAIL_TIMEOUT_MS)
  ]);

  if (cnameRes.status === "fulfilled" && Array.isArray(cnameRes.value)) {
    details.cnameChain = cnameRes.value;
    details.available = true;
  }

  if (aRes.status === "fulfilled" && Array.isArray(aRes.value) && aRes.value.length) {
    const ttls = aRes.value.map((r) => r.ttl).filter((t) => Number.isFinite(t));
    if (ttls.length) {
      details.ipv4TtlSeconds = Math.min(...ttls);
      details.available = true;
    }
  }

  if (aaaaRes.status === "fulfilled" && Array.isArray(aaaaRes.value) && aaaaRes.value.length) {
    const ttls = aaaaRes.value.map((r) => r.ttl).filter((t) => Number.isFinite(t));
    if (ttls.length) {
      details.ipv6TtlSeconds = Math.min(...ttls);
      details.available = true;
    }
  }

  return details;
}

function notApplicableLookup() {
  return {
    status: "not_applicable",
    addresses: [],
    durationMs: null,
    errorCode: null,
    error: null
  };
}

async function lookupHostname(hostname) {
  const startedAt = performance.now();

  if (typeof hostname !== "string" || !hostname.trim()) {
    return {
      hostname: hostname || null,
      success: false,
      classification: "invalid_hostname",
      resolver: "system",
      addresses: [],
      ipv4: [],
      ipv6: [],
      ipv4Lookup: notApplicableLookup(),
      ipv6Lookup: notApplicableLookup(),
      coldWarmComparison: { available: false, reason: "Hostname was not provided." },
      recordDetails: { available: false, cnameChain: [], ipv4TtlSeconds: null, ipv6TtlSeconds: null },
      durationMs: Number((performance.now() - startedAt).toFixed(2)),
      errorCode: "EINVAL",
      error: "A hostname is required."
    };
  }

  const normalizedHostname = hostname.trim().replace(/^\[|\]$/g, "").toLowerCase();

  // IP literals bypass DNS but retain explicit family states for the UI.
  if (net.isIP(normalizedHostname)) {
    if (!isPublicIp(normalizedHostname)) {
      const error = new Error("Private, local, or reserved IP addresses are blocked.");
      error.code = "EPRIVATEADDR";
      return {
        hostname: normalizedHostname,
        success: false,
        classification: "blocked_private_ip",
        resolver: "literal",
        addresses: [],
        ipv4: [],
        ipv6: [],
        ipv4Lookup: notApplicableLookup(),
        ipv6Lookup: notApplicableLookup(),
        coldWarmComparison: { available: false, reason: "Blocked IP literal." },
        recordDetails: { available: false, cnameChain: [], ipv4TtlSeconds: null, ipv6TtlSeconds: null },
        durationMs: Number((performance.now() - startedAt).toFixed(2)),
        errorCode: error.code,
        error: error.message
      };
    }

    const family = net.isIPv4(normalizedHostname) ? 4 : 6;
    const address = { address: normalizedHostname, family };
    const familyResult = {
      status: "resolved",
      addresses: [address],
      durationMs: Number((performance.now() - startedAt).toFixed(2)),
      errorCode: null,
      error: null
    };

    return {
      hostname: normalizedHostname,
      success: true,
      classification: "literal",
      resolver: "literal",
      addresses: [address],
      ipv4: family === 4 ? [normalizedHostname] : [],
      ipv6: family === 6 ? [normalizedHostname] : [],
      ipv4Lookup: family === 4 ? familyResult : notApplicableLookup(),
      ipv6Lookup: family === 6 ? familyResult : notApplicableLookup(),
      coldWarmComparison: {
        available: false,
        reason: "Target is an IP literal; DNS resolution was not needed."
      },
      recordDetails: { available: false, cnameChain: [], ipv4TtlSeconds: null, ipv6TtlSeconds: null },
      durationMs: Number((performance.now() - startedAt).toFixed(2)),
      errorCode: null,
      error: null
    };
  }

  // Use the operating system resolver separately for A and AAAA lookups.
  // An absent record for one family does not fail the other family or DNS overall.
  const [ipv4Lookup, ipv6Lookup] = await Promise.all([
    lookupFamily(normalizedHostname, 4),
    lookupFamily(normalizedHostname, 6)
  ]);

  const coldDurationMs = Number((performance.now() - startedAt).toFixed(2));
  const addresses = [...ipv4Lookup.addresses, ...ipv6Lookup.addresses];
  const unsafeRecord = addresses.find((record) => !isPublicIp(record.address));

  if (unsafeRecord) {
    const error = new Error(
      `DNS returned a private or reserved address (${unsafeRecord.address}); target blocked.`
    );
    error.code = "EPRIVATEADDR";
    return {
      hostname: normalizedHostname,
      success: false,
      classification: "blocked_private_ip",
      resolver: "system",
      addresses,
      ipv4: ipv4Lookup.addresses.map((record) => record.address),
      ipv6: ipv6Lookup.addresses.map((record) => record.address),
      ipv4Lookup,
      ipv6Lookup,
      coldWarmComparison: { available: false, reason: "Target resolved to a private/reserved IP." },
      recordDetails: { available: false, cnameChain: [], ipv4TtlSeconds: null, ipv6TtlSeconds: null },
      durationMs: coldDurationMs,
      errorCode: error.code,
      error: error.message
    };
  }

  if (addresses.length) {
    // Run warm OS lookup + direct record detail inspection in parallel.
    const primaryFamily = ipv4Lookup.addresses.length ? 4 : 6;
    const [warmLookup, recordDetails] = await Promise.all([
      lookupFamily(normalizedHostname, primaryFamily),
      fetchRecordDetails(normalizedHostname)
    ]);

    const coldFamilyMs = primaryFamily === 4 ? ipv4Lookup.durationMs : ipv6Lookup.durationMs;
    const warmMs = warmLookup.status === "resolved" ? warmLookup.durationMs : null;
    const deltaMs = warmMs !== null && coldFamilyMs !== null
      ? Number((warmMs - coldFamilyMs).toFixed(2))
      : null;

    return {
      hostname: normalizedHostname,
      success: true,
      classification: "resolved",
      resolver: "system",
      addresses,
      ipv4: ipv4Lookup.addresses.map((record) => record.address),
      ipv6: ipv6Lookup.addresses.map((record) => record.address),
      ipv4Lookup,
      ipv6Lookup,
      coldWarmComparison: {
        available: warmMs !== null,
        familyTested: `IPv${primaryFamily}`,
        coldDurationMs: coldFamilyMs,
        warmDurationMs: warmMs,
        deltaMs,
        cacheObserved: warmMs !== null && coldFamilyMs !== null && warmMs < coldFamilyMs * 0.75,
        note: "Compares initial OS resolver lookup against an immediate repeat lookup."
      },
      recordDetails,
      durationMs: coldDurationMs,
      errorCode: null,
      error: null
    };
  }

  // Preserve a real resolver failure when one occurred. If both families simply
  // have no record, preserve the original not-found error from the OS resolver.
  const resolverFailure = [ipv4Lookup, ipv6Lookup]
    .find((result) => result.status === "lookup_failed");
  const sourceError = resolverFailure || ipv4Lookup;
  const errorCode = sourceError.errorCode || "ENOTFOUND";

  return {
    hostname: normalizedHostname,
    success: false,
    classification: classifyDnsFailure(errorCode),
    resolver: "system",
    addresses: [],
    ipv4: [],
    ipv6: [],
    ipv4Lookup,
    ipv6Lookup,
    coldWarmComparison: { available: false, reason: "Initial DNS lookup failed." },
    recordDetails: { available: false, cnameChain: [], ipv4TtlSeconds: null, ipv6TtlSeconds: null },
    durationMs: coldDurationMs,
    errorCode,
    error: sourceError.error || `No IPv4 or IPv6 address was returned for ${normalizedHostname}.`
  };
}

module.exports = { lookupHostname };
