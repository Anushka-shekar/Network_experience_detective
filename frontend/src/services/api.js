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

export async function diagnoseUrl(url, options = {}) {
  try {
    const response = await api.post("/diagnose", {
      url,
      pingCount: options.pingCount ?? 4,
      maxHops: options.maxHops ?? 12
    });

    return response.data;
  } catch (error) {
    if (error.response?.data) return error.response.data;
    throw new Error(error.message || "Could not connect to the diagnosis service.");
  }
}