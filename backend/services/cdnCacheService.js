/**
 * Inspects HTTP response headers to determine likely CDN usage and cache behavior.
 * Conservative by design: never claims a CDN or cache hit/miss without header evidence.
 */

const RELEVANT_HEADERS = [
  "cache-control",
  "age",
  "via",
  "server",
  "vary",
  "etag",
  "last-modified",
  "expires",
  "alt-svc",
  "x-cache",
  "x-cache-hits",
  "x-cache-status",
  "cf-cache-status",
  "cf-ray",
  "x-served-by",
  "x-fastly-request-id",
  "fastly-debug-digest",
  "x-akamai-request-id",
  "akamai-grn",
  "x-amz-cf-id",
  "x-amz-cf-pop",
  "x-vercel-cache",
  "x-vercel-id",
  "x-nf-request-id",
  "x-envoy-upstream-service-time",
  "x-google-gfe",
  "x-azure-ref",
  "strict-transport-security",
  "content-type",
  "content-length",
  "content-encoding"
];

function extractRelevantHeaders(rawHeaders = {}) {
  const result = {};
  for (const [key, value] of Object.entries(rawHeaders || {})) {
    const lower = key.toLowerCase();
    if (RELEVANT_HEADERS.includes(lower) || lower.startsWith("x-cache") || lower.startsWith("cf-")) {
      result[lower] = Array.isArray(value) ? value.join(", ") : String(value);
    }
  }
  return result;
}

function detectCdnProvider(headers) {
  const server = (headers.server || "").toLowerCase();
  const via = (headers.via || "").toLowerCase();

  if (headers["cf-ray"] || headers["cf-cache-status"] || server.includes("cloudflare")) {
    const evidence = [];
    if (headers["cf-ray"]) evidence.push(`cf-ray: ${headers["cf-ray"]}`);
    if (headers["cf-cache-status"]) evidence.push(`cf-cache-status: ${headers["cf-cache-status"]}`);
    if (server.includes("cloudflare")) evidence.push(`server: ${headers.server}`);
    return { detected: true, provider: "Cloudflare", confidence: "High", evidence };
  }

  if (headers["x-amz-cf-id"] || headers["x-amz-cf-pop"] || via.includes("cloudfront")) {
    const evidence = [];
    if (headers["x-amz-cf-id"]) evidence.push(`x-amz-cf-id present`);
    if (headers["x-amz-cf-pop"]) evidence.push(`x-amz-cf-pop: ${headers["x-amz-cf-pop"]}`);
    if (via.includes("cloudfront")) evidence.push(`via: ${headers.via}`);
    return { detected: true, provider: "Amazon CloudFront", confidence: "High", evidence };
  }

  if (headers["x-fastly-request-id"] || headers["fastly-debug-digest"] || server.includes("varnish")) {
    const evidence = [];
    if (headers["x-fastly-request-id"]) evidence.push("x-fastly-request-id present");
    if (headers["fastly-debug-digest"]) evidence.push("fastly-debug-digest present");
    if (headers["x-served-by"] && headers["x-served-by"].includes("cache-")) {
      evidence.push(`x-served-by: ${headers["x-served-by"]}`);
    }
    if (evidence.length) {
      return { detected: true, provider: "Fastly / Varnish edge", confidence: "High", evidence };
    }
  }

  if (headers["x-akamai-request-id"] || headers["akamai-grn"] || server.includes("akamai")) {
    const evidence = [];
    if (headers["x-akamai-request-id"]) evidence.push("x-akamai-request-id present");
    if (headers["akamai-grn"]) evidence.push("akamai-grn present");
    if (server.includes("akamai")) evidence.push(`server: ${headers.server}`);
    return { detected: true, provider: "Akamai", confidence: "High", evidence };
  }

  if (headers["x-vercel-cache"] || headers["x-vercel-id"] || server === "vercel") {
    const evidence = [];
    if (headers["x-vercel-cache"]) evidence.push(`x-vercel-cache: ${headers["x-vercel-cache"]}`);
    if (headers["x-vercel-id"]) evidence.push(`x-vercel-id: ${headers["x-vercel-id"]}`);
    return { detected: true, provider: "Vercel Edge Network", confidence: "High", evidence };
  }

  if (headers["x-nf-request-id"] || server === "netlify") {
    const evidence = [];
    if (headers["x-nf-request-id"]) evidence.push("x-nf-request-id present");
    if (server === "netlify") evidence.push("server: Netlify");
    return { detected: true, provider: "Netlify Edge", confidence: "High", evidence };
  }

  if (headers["x-azure-ref"]) {
    return {
      detected: true,
      provider: "Azure Front Door / CDN",
      confidence: "High",
      evidence: ["x-azure-ref header present"]
    };
  }

  if (server === "gws" || server === "esf" || via.includes("google")) {
    return {
      detected: true,
      provider: "Google Edge / GFE",
      confidence: "Medium",
      evidence: [server ? `server: ${headers.server}` : `via: ${headers.via}`]
    };
  }

  return {
    detected: false,
    provider: null,
    confidence: "Low",
    evidence: ["No definitive CDN-specific header signature was returned."]
  };
}

function analyzeCacheBehavior(headers) {
  const evidence = [];
  const cc = (headers["cache-control"] || "").toLowerCase();
  const ageNum = headers.age != null && /^\d+$/.test(String(headers.age).trim())
    ? Number(headers.age)
    : null;

  const explicitStatusHeader =
    headers["cf-cache-status"] ||
    headers["x-vercel-cache"] ||
    headers["x-cache-status"] ||
    headers["x-cache"] ||
    null;

  if (cc) evidence.push(`cache-control: ${headers["cache-control"]}`);
  if (ageNum !== null) evidence.push(`age: ${ageNum}s`);
  if (headers.etag) evidence.push(`etag: ${headers.etag}`);
  if (headers.vary) evidence.push(`vary: ${headers.vary}`);
  if (headers.via) evidence.push(`via: ${headers.via}`);
  if (headers["cf-cache-status"]) evidence.push(`cf-cache-status: ${headers["cf-cache-status"]}`);
  if (headers["x-vercel-cache"]) evidence.push(`x-vercel-cache: ${headers["x-vercel-cache"]}`);
  if (headers["x-cache"]) evidence.push(`x-cache: ${headers["x-cache"]}`);

  const explicitText = (explicitStatusHeader || "").toUpperCase();

  if (/REVALIDATED/.test(explicitText)) {
    return {
      status: "revalidated",
      label: "Revalidated",
      confidence: "High",
      explanation: "Cache status header indicates the edge revalidated a cached entry with the origin.",
      evidence
    };
  }

  if (/\bHIT\b/.test(explicitText) || (ageNum !== null && ageNum > 0 && !/\bMISS\b/.test(explicitText))) {
    return {
      status: "cached",
      label: "Cached",
      confidence: /\bHIT\b/.test(explicitText) ? "High" : "Medium",
      explanation: /\bHIT\b/.test(explicitText)
        ? "An explicit edge cache header reported a cache HIT."
        : "A positive Age header (> 0s) indicates the response was served from an intermediary or edge cache.",
      evidence
    };
  }

  if (/no-store|private/i.test(cc)) {
    return {
      status: "uncached",
      label: "Uncached (origin/private)",
      confidence: "High",
      explanation: "Cache-Control specifies private or no-store, preventing shared CDN caching.",
      evidence
    };
  }

  if (/\b(MISS|DYNAMIC|BYPASS|EXPIRED)\b/.test(explicitText)) {
    return {
      status: "uncached",
      label: `Uncached (${explicitText.match(/\b(MISS|DYNAMIC|BYPASS|EXPIRED)\b/)[1]})`,
      confidence: "High",
      explanation: `The edge cache status header reported ${explicitStatusHeader}, indicating the request was not served directly from cache.`,
      evidence
    };
  }

  if (/no-cache|must-revalidate|max-age=0/i.test(cc)) {
    return {
      status: "revalidated",
      label: "Revalidation required",
      confidence: "Medium",
      explanation: "Cache-Control requires origin revalidation before serving cached content.",
      evidence
    };
  }

  if (/max-age=\d+|s-maxage=\d+|public/i.test(cc)) {
    return {
      status: "indeterminate",
      label: "Cacheable (hit/miss unconfirmed)",
      confidence: "Medium",
      explanation: "Response headers allow caching, but no explicit cache-hit or Age header confirmed whether this response came from a cache.",
      evidence
    };
  }

  return {
    status: "indeterminate",
    label: "Indeterminate",
    confidence: "Low",
    explanation: evidence.length
      ? "Available response headers do not definitively confirm whether the response was cached."
      : "No caching or CDN status headers were returned by the server.",
    evidence
  };
}

function analyzeCdnAndCache(rawHeaders = {}) {
  const inspectedHeaders = extractRelevantHeaders(rawHeaders);
  const cdn = detectCdnProvider(inspectedHeaders);
  const cache = analyzeCacheBehavior(inspectedHeaders);

  return {
    cdn,
    cache,
    inspectedHeaders
  };
}

module.exports = {
  analyzeCdnAndCache,
  extractRelevantHeaders
};
