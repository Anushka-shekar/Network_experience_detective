import axios from "axios";

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || "http://localhost:5000/api",
  timeout: 90000,
  headers: { "Content-Type": "application/json" }
});

export async function checkHealth() {
  const response = await api.get("/health");
  return response.data;
}

export async function getNetworkHealth() {
  const response = await api.get("/network-health");
  return response.data;
}

function compactHistoryRecord(record) {
  return {
    targetUrl: record.targetUrl,
    checkedAt: record.checkedAt || record.timestamp || null,
    dns: { durationMs: record.dns?.durationMs ?? null },
    tcp: { durationMs: record.tcp?.durationMs ?? null },
    tls: {
      applicable: record.tls?.applicable,
      durationMs: record.tls?.durationMs ?? null
    },
    http: {
      statusCode: record.http?.statusCode ?? null,
      dnsDurationMs: record.http?.dnsDurationMs ?? null,
      tcpConnectionMs: record.http?.tcpConnectionMs ?? null,
      tlsHandshakeMs: record.http?.tlsHandshakeMs ?? null,
      ttfbMs: record.http?.ttfbMs ?? null,
      totalDurationMs: record.http?.totalDurationMs ?? null
    },
    ping: {
      rttsMs: Array.isArray(record.ping?.rttsMs) ? record.ping.rttsMs : [],
      averageRttMs: record.ping?.averageRttMs ?? null,
      packetLossPercent: record.ping?.packetLossPercent ?? null
    },
    traceroute: {
      targetIp: record.traceroute?.targetIp ?? null,
      hops: Array.isArray(record.traceroute?.hops)
        ? record.traceroute.hops.slice(0, 30).map((hop) => ({
            hop: hop.hop,
            ipAddress: hop.ipAddress ?? null,
            timeout: hop.timeout === true,
            responseTimeMs: hop.responseTimeMs ?? null
          }))
        : []
    }
  };
}

export async function diagnoseUrl(url, options = {}, previousDiagnoses = []) {
  try {
    const history = Array.isArray(previousDiagnoses)
      ? previousDiagnoses.slice(0, 50).map(compactHistoryRecord)
      : [];

    const response = await api.post("/diagnose", {
      url,
      pingCount: options.pingCount ?? 4,
      maxHops: options.maxHops ?? 12,
      previousDiagnoses: history
    });

    return response.data;
  } catch (error) {
    if (error.response?.data) return error.response.data;

    throw new Error(
      error.code === "ECONNABORTED"
        ? "The diagnosis service request timed out."
        : error.message || "Could not connect to the diagnosis service."
    );
  }
}