const axios = require("axios");
const http = require("node:http");
const https = require("node:https");
const { performance } = require("node:perf_hooks");

function makePinnedLookup(address, family) {
  return (_hostname, options, callback) => {
    if (options && options.all) {
      callback(null, [{ address, family }]);
    } else {
      callback(null, address, family);
    }
  };
}

class TimingHttpAgent extends http.Agent {
  constructor(timing, lookup) {
    super({ keepAlive: false });
    this.timing = timing;
    this.lookup = lookup;
  }

  createConnection(options, callback) {
    const socket = super.createConnection({ ...options, lookup: this.lookup }, callback);
    socket.once("connect", () => {
      this.timing.tcpConnectionMs = Number((performance.now() - this.timing.started).toFixed(2));
    });
    socket.once("data", () => {
      if (this.timing.ttfbMs === null) {
        this.timing.ttfbMs = Number((performance.now() - this.timing.started).toFixed(2));
      }
    });
    return socket;
  }
}

class TimingHttpsAgent extends https.Agent {
  constructor(timing, lookup) {
    super({ keepAlive: false });
    this.timing = timing;
    this.lookup = lookup;
  }

  createConnection(options, callback) {
    const socket = super.createConnection({ ...options, lookup: this.lookup }, callback);
    socket.once("connect", () => {
      this.timing.tcpConnectionMs = Number((performance.now() - this.timing.started).toFixed(2));
    });
    socket.once("secureConnect", () => {
      this.timing.tlsHandshakeMs = Number((performance.now() - this.timing.started).toFixed(2));
      this.timing.tlsVersion = socket.getProtocol();
      const cert = socket.getPeerCertificate();
      this.timing.certificate = cert && cert.subject
        ? { subject: cert.subject, issuer: cert.issuer, validTo: cert.valid_to }
        : null;
    });
    socket.once("data", () => {
      if (this.timing.ttfbMs === null) {
        this.timing.ttfbMs = Number((performance.now() - this.timing.started).toFixed(2));
      }
    });
    return socket;
  }
}

async function measureHttp(url, selectedAddress, family, dnsDurationMs, timeoutMs = 12000) {
  const timing = {
    started: performance.now(),
    tcpConnectionMs: null,
    tlsHandshakeMs: null,
    tlsVersion: null,
    certificate: null,
    ttfbMs: null
  };
  const lookup = makePinnedLookup(selectedAddress, family);
  const isHttps = url.protocol === "https:";
  const httpAgent = isHttps ? undefined : new TimingHttpAgent(timing, lookup);
  const httpsAgent = isHttps ? new TimingHttpsAgent(timing, lookup) : undefined;

  try {
    const response = await axios.get(url.href, {
      timeout: timeoutMs,
      maxRedirects: 0,
      maxContentLength: 2 * 1024 * 1024,
      validateStatus: () => true,
      responseType: "arraybuffer",
      httpAgent,
      httpsAgent,
      headers: { "User-Agent": "NetworkExperienceDetective/1.0" }
    });

    return {
      success: response.status >= 200 && response.status < 300,
      statusCode: response.status,
      dnsDurationMs,
      tcpConnectionMs: timing.tcpConnectionMs,
      tlsHandshakeMs: isHttps ? timing.tlsHandshakeMs : null,
      tlsVersion: isHttps ? timing.tlsVersion : null,
      certificate: isHttps ? timing.certificate : null,
      ttfbMs: timing.ttfbMs,
      totalDurationMs: Number((performance.now() - timing.started).toFixed(2)),
      error: response.status >= 400 ? `Target returned HTTP ${response.status}.` : null
    };
  } catch (error) {
    const code = error.code || null;
    return {
      success: false,
      statusCode: error.response?.status ?? null,
      dnsDurationMs,
      tcpConnectionMs: timing.tcpConnectionMs,
      tlsHandshakeMs: isHttps ? timing.tlsHandshakeMs : null,
      tlsVersion: isHttps ? timing.tlsVersion : null,
      certificate: isHttps ? timing.certificate : null,
      ttfbMs: timing.ttfbMs,
      totalDurationMs: Number((performance.now() - timing.started).toFixed(2)),
      error: code === "ECONNABORTED"
        ? "HTTP request timed out."
        : code === "CERT_HAS_EXPIRED" || code === "DEPTH_ZERO_SELF_SIGNED_CERT"
          ? "TLS certificate validation failed."
          : code || "HTTP request failed."
    };
  } finally {
    httpAgent?.destroy();
    httpsAgent?.destroy();
  }
}

module.exports = { measureHttp };