const tls = require("node:tls");
const { performance } = require("node:perf_hooks");

function checkTls(hostname, address, port, timeoutMs = 6000, options = {}) {
  const started = performance.now();
  const signal = options.signal;

  return new Promise((resolve) => {
    let settled = false;
    let socket;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener("abort", onAbort);
      socket?.destroy();
      resolve({
        hostname,
        targetIp: address,
        targetPort: port,
        durationMs: Number((performance.now() - started).toFixed(2)),
        ...result
      });
    };

    const onAbort = () =>
      finish({
        success: false,
        protocol: null,
        certificate: null,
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

      socket.once("secureConnect", () => {
        const certificate = socket.getPeerCertificate();
        finish({
          success: true,
          protocol: socket.getProtocol(),
          certificate: certificate && certificate.subject
            ? {
                subject: certificate.subject,
                issuer: certificate.issuer,
                validFrom: certificate.valid_from,
                validTo: certificate.valid_to
              }
            : null,
          error: null
        });
      });

      socket.once("timeout", () =>
        finish({ success: false, protocol: null, certificate: null, error: "TLS handshake timed out." })
      );
      socket.once("error", (error) =>
        finish({
          success: false,
          protocol: null,
          certificate: null,
          error: error.code || "TLS handshake failed."
        })
      );
    } catch (error) {
      finish({
        success: false,
        protocol: null,
        certificate: null,
        error: error.code || error.message || "TLS handshake failed."
      });
    }
  });
}

module.exports = { checkTls };
