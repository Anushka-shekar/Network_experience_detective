import { useCallback, useEffect, useState } from "react";
import Sidebar from "./components/Sidebar";
import Dashboard from "./pages/Dashboard";
import {
  checkHealth,
  diagnoseUrl,
  getNetworkHealth
} from "./services/api";

export default function App() {
  const [activeView, setActiveView] = useState("dashboard");
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(false);
  const [backendOnline, setBackendOnline] = useState(false);
  const [networkHealth, setNetworkHealth] = useState(null);
  const [networkHealthLoading, setNetworkHealthLoading] = useState(true);

  const latestResult = history[0] || null;

  const refreshHealth = useCallback(async () => {
    try {
      await checkHealth();
      setBackendOnline(true);
    } catch {
      setBackendOnline(false);
    }

    try {
      const result = await getNetworkHealth();
      setNetworkHealth(result);
    } catch {
      // API failure means the health data is unavailable, not that Wi-Fi is off.
      setNetworkHealth(null);
    } finally {
      setNetworkHealthLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshHealth();
  }, [refreshHealth]);

  async function handleAnalyze(url, options) {
    setLoading(true);
    setActiveView("dashboard");

    try {
      const result = await diagnoseUrl(url, options);

      if (result.error && !result.networkHealth) {
        setHistory((items) => [{
          targetUrl: url,
          checkedAt: new Date().toISOString(),
          error: result.error,
          rootCauses: [{
            issue: "Diagnosis service error",
            evidence: result.error,
            explanation: "The backend did not return diagnostic measurements.",
            nextStep: "Check the backend terminal and retry the request."
          }]
        }, ...items]);
      } else {
        setHistory((items) => [result, ...items]);
        if (result.networkHealth) setNetworkHealth(result.networkHealth);
      }

      await refreshHealth();
    } catch (error) {
      setHistory((items) => [{
        targetUrl: url,
        checkedAt: new Date().toISOString(),
        error: error.message,
        rootCauses: [{
          issue: "Diagnosis service unavailable",
          evidence: error.message,
          explanation: "The frontend could not reach the backend.",
          nextStep: "Check that the backend is running and verify the API base URL."
        }]
      }, ...items]);
      setBackendOnline(false);
    } finally {
      setLoading(false);
    }
  }

  function navigate(view) {
    if (view === "new") {
      setActiveView("dashboard");
      window.setTimeout(() => {
        document.querySelector("input[type='url']")?.focus();
      }, 0);
      return;
    }

    setActiveView(view);
  }

  return (
    <div className="min-h-screen lg:flex">
      <Sidebar
        activeView={activeView}
        onNavigate={navigate}
        backendOnline={backendOnline}
      />
      <Dashboard
        activeView={activeView}
        backendOnline={backendOnline}
        history={history}
        latestResult={latestResult}
        loading={loading}
        networkHealth={latestResult?.networkHealth || networkHealth}
        networkHealthLoading={networkHealthLoading}
        onAnalyze={handleAnalyze}
        onNavigate={navigate}
        onRetryHealth={refreshHealth}
      />
    </div>
  );
}