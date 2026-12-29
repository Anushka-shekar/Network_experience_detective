const tls = require("node:tls");
const { performance } = require("node:perf_hooks");

function classifyTlsError(code = "") {
  if (code === "CERT_HAS_EXPIRED") return "expired_cert";
  if (code === "ERR_TLS_CERT_ALTNAME_INVALID") return "hostname_mismatch";
  if (code === "DEPTH_ZERO_SELF_SIGNED_CERT" || code === "SELF_SIGNED_CERT_IN_CHAIN") {
    return "self_signed";
  }
  if (/UNABLE_TO_VERIFY|CERT_UNTRUSTED|INVALID_CA/i.test(code)) return "untrusted_cert";
  if (code === "ETIMEDOUT" || code === "TLS_TIMEOUT") return "timeout";
  if (code === "ECANCELLED") return "cancelled";
  return "handshake_error";
}

function buildCertMetadata(certificate, socket) {
  if (!certificate || !certificate.subject) return null;

  const validToMs = certificate.valid_to ? Date.parse(certificate.valid_to) : NaN;
  const daysUntilExpiry = Number.isFinite(validToMs)
    ? Math.floor((validToMs - Date.now()) / (1000 * 60 * 60 * 24))
    : null;

  const cipher = typeof socket.getCipher === "function" ? socket.getCipher() : null;

  return {
    subject: certificate.subject,
    issuer: certificate.issuer,
    validFrom: certificate.valid_from || null,
    validTo: certificate.valid_to || null,
    daysUntilExpiry,
    expired: daysUntilExpiry !== null ? daysUntilExpiry < 0 : null,
    expiringSoon: daysUntilExpiry !== null ? daysUntilExpiry >= 0 && daysUntilExpiry <= 30 : null,
    subjectAltName: certificate.subjectaltname || null,
    serialNumber: certificate.serialNumber || null,
    fingerprint256: certificate.fingerprint256 || null,
    authorized: Boolean(socket.authorized),
    authorizationError: socket.authorizationError ? String(socket.authorizationError) : null,
    cipher: cipher?.name || null
  };
}

function checkTls(hostname, address, port, timeoutMs = 6000, options = {}) {
  const started = performance.now();
  const signal = options.signal;

  return new Promise((resolve) => {
    let settled = false;
    let socket;
    let tcpConnectAt = null;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener("abort", onAbort);
      socket?.destroy();
      const totalMs = Number((performance.now() - started).toFixed(2));
      const tcpConnectMs = tcpConnectAt !== null
        ? Number((tcpConnectAt - started).toFixed(2))
        : null;
      const tlsOnlyMs = tcpConnectAt !== null && result.success
        ? Number(Math.max(0, totalMs - tcpConnectMs).toFixed(2))
        : null;

      resolve({
        hostname,
        targetIp: address,
        targetPort: port,
        tcpConnectMs,
        totalDurationMs: totalMs,
        // durationMs reflects pure TLS handshake when TCP connect timestamp was captured,
        // falling back to elapsed duration if TCP did not complete separately.
        durationMs: tlsOnlyMs !== null ? tlsOnlyMs : totalMs,
        ...result
      });
    };

    const onAbort = () =>
      finish({
        success: false,
        protocol: null,
        certificate: null,
        errorCode: "ECANCELLED",
        failureType: "cancelled",
        error: "TLS handshake cancelled."
      });

    if (signal?.aborted) return onAbort();
    signal?.addEventListener("abort", onAbort, { once: true });

    try {
      socket = tls.connect({
        host: address,
        port,
        servername: hostname,
        rejectUnauthorized: true,
        timeout: timeoutMs
      });

      socket.once("connect", () => {
        tcpConnectAt = performance.now();
      });

      socket.once("secureConnect", () => {
        const certificate = socket.getPeerCertificate();
        const certMeta = buildCertMetadata(certificate, socket);
        finish({
          success: true,
          protocol: socket.getProtocol(),
          alpnProtocol: socket.alpnProtocol || null,
          authorized: Boolean(socket.authorized),
          certificate: certMeta,
          errorCode: null,
          failureType: null,
          error: null
        });
      });

      socket.once("timeout", () =>
        finish({
          success: false,
          protocol: null,
          certificate: null,
          errorCode: "ETIMEDOUT",
          failureType: "timeout",
          error: `TLS handshake timed out after ${timeoutMs} ms.`
        })
      );
      socket.once("error", (error) => {
        const code = error.code || "TLS_ERROR";
        finish({
          success: false,
          protocol: null,
          certificate: null,
          errorCode: code,
          failureType: classifyTlsError(code),
          error: error.message || code || "TLS handshake failed."
        });
      });
    } catch (error) {
      const code = error.code || "TLS_ERROR";
      finish({
        success: false,
        protocol: null,
        certificate: null,
        errorCode: code,
        failureType: classifyTlsError(code),
        error: error.message || code || "TLS handshake failed."
      });
    }
  });
}

module.exports = { checkTls };
