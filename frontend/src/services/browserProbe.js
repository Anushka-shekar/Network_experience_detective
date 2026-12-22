/**
 * Collects actual browser-side network context using standard Web Performance
 * and Network Information APIs without fabricating unavailable cross-origin timings.
 */

function readNavigationTiming() {
  try {
    const entries = performance.getEntriesByType("navigation");
    const nav = entries && entries[0];
    if (!nav) return null;

    return {
      appHost: window.location.host,
      dnsMs: nav.domainLookupEnd > 0 && nav.domainLookupStart >= 0
        ? Number((nav.domainLookupEnd - nav.domainLookupStart).toFixed(2))
        : null,
      tcpMs: nav.connectEnd > 0 && nav.connectStart >= 0
        ? Number((nav.connectEnd - nav.connectStart).toFixed(2))
        : null,
      ttfbMs: nav.responseStart > 0 && nav.requestStart >= 0
        ? Number((nav.responseStart - nav.requestStart).toFixed(2))
        : null,
      domInteractiveMs: nav.domInteractive > 0
        ? Number(nav.domInteractive.toFixed(2))
        : null,
      loadCompleteMs: nav.loadEventEnd > 0
        ? Number(nav.loadEventEnd.toFixed(2))
        : null
    };
  } catch {
    return null;
  }
}

function readResourceTiming(url) {
  try {
    const entries = performance.getEntriesByName(url, "resource");
    const entry = entries && entries.length ? entries[entries.length - 1] : null;
    if (!entry) return null;

    // Cross-origin resources without Timing-Allow-Origin expose 0 for sub-phases.
    const timingRestricted =
      entry.domainLookupStart === 0 &&
      entry.domainLookupEnd === 0 &&
      entry.connectStart === 0 &&
      entry.requestStart === 0;

    return {
      durationMs: Number(entry.duration.toFixed(2)),
      timingRestricted,
      dnsMs: timingRestricted
        ? null
        : Number((entry.domainLookupEnd - entry.domainLookupStart).toFixed(2)),
      tcpMs: timingRestricted
        ? null
        : Number((entry.connectEnd - entry.connectStart).toFixed(2)),
      ttfbMs: timingRestricted
        ? null
        : Number((entry.responseStart - entry.requestStart).toFixed(2)),
      transferSizeBytes: typeof entry.transferSize === "number" && entry.transferSize > 0
        ? entry.transferSize
        : null
    };
  } catch {
    return null;
  }
}

export async function collectBrowserTelemetry(targetUrl) {
  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection || null;
  const base = {
    online: typeof navigator.onLine === "boolean" ? navigator.onLine : null,
    effectiveType: conn?.effectiveType || null,
    rttMs: typeof conn?.rtt === "number" ? conn.rtt : null,
    downlinkMbps: typeof conn?.downlink === "number" ? conn.downlink : null,
    navigationTiming: readNavigationTiming(),
    probeAttempted: false,
    browserReachable: null,
    corsBlocked: false,
    browserFetchDurationMs: null,
    resourceTiming: null,
    probeError: null
  };

  let parsed;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return base;
  }

  // Avoid mixed-content errors when app is HTTPS and target is HTTP
  if (window.location.protocol === "https:" && parsed.protocol === "http:") {
    base.probeError = "Browser direct probe skipped (HTTPS app cannot fetch HTTP mixed content).";
    return base;
  }

  base.probeAttempted = true;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 2000);
  const started = performance.now();

  try {
    await fetch(parsed.href, {
      method: "GET",
      mode: "cors",
      cache: "no-store",
      credentials: "omit",
      signal: controller.signal
    });
    base.browserReachable = true;
    base.browserFetchDurationMs = Number((performance.now() - started).toFixed(2));
    base.resourceTiming = readResourceTiming(parsed.href);
  } catch (err) {
    const elapsed = Number((performance.now() - started).toFixed(2));
    if (err?.name === "AbortError") {
      base.browserReachable = false;
      base.probeError = "Browser direct fetch timed out after 5000 ms.";
    } else {
      // Browsers throw TypeError for both CORS blocks and network failures.
      // Check resource timing: if an entry exists, the network exchange occurred and CORS blocked reading it.
      const rt = readResourceTiming(parsed.href);
      base.resourceTiming = rt;
      if (rt) {
        base.corsBlocked = true;
        base.browserReachable = null;
        base.browserFetchDurationMs = rt.durationMs;
        base.probeError = "Direct browser fetch completed at network level, but response was blocked by CORS policy (expected for third-party sites).";
      } else {
        base.browserReachable = false;
        base.browserFetchDurationMs = elapsed;
        base.probeError = "Browser could not complete direct fetch (blocked by CORS, proxy, or local network).";
      }
    }
  } finally {
    window.clearTimeout(timer);
  }

  return base;
}
