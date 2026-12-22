const net = require("node:net");
const { performance } = require("node:perf_hooks");

function classifyTcpError(error) {
  if (error.code === "ECONNREFUSED") return "connection_refused";
  if (error.code === "ETIMEDOUT" || error.code === "ETIMEOUT") return "timeout";
  if (error.code === "ENETUNREACH" || error.code === "EHOSTUNREACH") return "unreachable";
  return "connection_error";
}

function checkTcpConnection(address, port, timeoutMs = 5000, options = {}) {
  const startedAt = performance.now();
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
        targetIp: address,
        targetPort: port,
        durationMs: Number((performance.now() - startedAt).toFixed(2)),
        ...result
      });
    };

    const onAbort = () =>
      finish({
        success: false,
        errorCode: "ECANCELLED",
        error: "TCP check cancelled.",
        failureType: "cancelled"
      });

    if (signal?.aborted) return onAbort();
    signal?.addEventListener("abort", onAbort, { once: true });

    try {
      socket = net.connect({ host: address, port });
      socket.setTimeout(timeoutMs);

      socket.once("connect", () => {
        finish({
          success: true,
          errorCode: null,
          error: null,
          failureType: null
        });
      });

      socket.once("timeout", () => {
        finish({
          success: false,
          errorCode: "ETIMEDOUT",
          error: `TCP connection timed out after ${timeoutMs} ms.`,
          failureType: "timeout"
        });
      });

      socket.once("error", (error) => {
        finish({
          success: false,
          errorCode: error.code || "TCP_ERROR",
          error: error.message || "TCP connection failed.",
          failureType: classifyTcpError(error)
        });
      });
    } catch (error) {
      finish({
        success: false,
        errorCode: error.code || "TCP_ERROR",
        error: error.message || "TCP connection could not be started.",
        failureType: classifyTcpError(error)
      });
    }
  });
}

module.exports = { checkTcpConnection };
