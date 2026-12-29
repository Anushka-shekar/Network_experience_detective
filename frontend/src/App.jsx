import { useCallback, useEffect, useRef, useState } from "react";
import Sidebar from "./components/Sidebar";
import Dashboard from "./pages/Dashboard";
import { collectBrowserTelemetry } from "./services/browserProbe";
import {
  cancelInvestigationJob,
  checkHealth,
  diagnoseUrlStream,
  getAiStatus,
  getDashboardStats,
  getHistoryItem,
  getNetworkHealth,
  investigateDiagnosisApi,
  resumeInvestigationJob
} from "./services/api";

const ACTIVE_JOB_STORAGE_KEY = "ned_active_job";

function computeRangeFrom(range) {
  const now = Date.now();
  if (range === "24h") return new Date(now - 24 * 3600_000).toISOString();
  if (range === "7d") return new Date(now - 7 * 24 * 3600_000).toISOString();
  if (range === "30d") return new Date(now - 30 * 24 * 3600_000).toISOString();
  return undefined;
}

function settleAllRunningToFailed(prevNodes, reason) {
  const next = { ...prevNodes };
  for (const [key, val] of Object.entries(next)) {
    if (val?.status === "RUNNING") {
      next[key] = { ...val, status: "FAILED", detail: reason, error: reason };
    } else if (val?.status === "PENDING") {
      next[key] = { ...val, status: "SKIPPED", detail: reason };
    }
  }
  if (!Object.keys(next).length) {
    next.network_health = { status: "FAILED", detail: reason, error: reason };
  }
  return next;
}

export default function App() {
  const [theme, setTheme] = useState(() => localStorage.getItem("ned_theme") || "dark");
  const [activeView, setActiveView] = useState("dashboard");
  const [history, setHistory] = useState([]);
  const [activeDiagnosis, setActiveDiagnosis] = useState(null);
  const [loading, setLoading] = useState(false);
  const [investigating, setInvestigating] = useState(false);
  const [investigationError, setInvestigationError] = useState("");
  const [stageState, setStageState] = useState({});
  const [jobMeta, setJobMeta] = useState(null);
  const [backendOnline, setBackendOnline] = useState(false);
  const [networkHealth, setNetworkHealth] = useState(null);
  const [aiStatus, setAiStatus] = useState(null);

  const [dashboardFilters, setDashboardFilters] = useState({
    targetUrl: "all",
    range: "30d",
    status: "all"
  });
  const [dashboardStats, setDashboardStats] = useState(null);
  const [dashboardLoading, setDashboardLoading] = useState(true);
  const [historyRefreshToken, setHistoryRefreshToken] = useState(0);

  const activeRunRef = useRef({
    inFlight: false,
    runToken: 0,
    jobId: null,
    abortController: null
  });

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("ned_theme", theme);
  }, [theme]);

  const refreshDashboard = useCallback(async (filtersToUse = dashboardFilters) => {
    setDashboardLoading(true);
    try {
      const stats = await getDashboardStats({
        targetUrl: filtersToUse.targetUrl !== "all" ? filtersToUse.targetUrl : undefined,
        status: filtersToUse.status !== "all" ? filtersToUse.status : undefined,
        from: computeRangeFrom(filtersToUse.range)
      });
      setDashboardStats(stats);
    } catch {
      // Backend might be offline
    } finally {
      setDashboardLoading(false);
    }
  }, [dashboardFilters]);

  const refreshHealth = useCallback(async () => {
    try {
      await checkHealth();
      setBackendOnline(true);
    } catch {
      setBackendOnline(false);
    }

    try {
      const [nh, ai] = await Promise.all([
        getNetworkHealth().catch(() => null),
        getAiStatus().catch(() => null)
      ]);
      if (nh) setNetworkHealth(nh);
      if (ai) setAiStatus(ai);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    refreshHealth();
    refreshDashboard();
  }, [refreshHealth, refreshDashboard]);

  const applyProgressEvent = useCallback((runToken, evt) => {
    if (activeRunRef.current.runToken !== runToken) return;
    setStageState((prev) => ({
      ...prev,
      [evt.stage]: {
        status: evt.status,
        detail: evt.detail,
        durationMs: evt.durationMs ?? prev[evt.stage]?.durationMs ?? null,
        error: evt.error ?? null
      }
    }));
  }, []);

  // Recover an in-flight investigation if the user refreshed the page mid-run
  useEffect(() => {
    const raw = sessionStorage.getItem(ACTIVE_JOB_STORAGE_KEY);
    if (!raw) return;

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
      return;
    }

    if (!parsed?.jobId || activeRunRef.current.inFlight) return;

    const runToken = ++activeRunRef.current.runToken;
    const abortController = new AbortController();
    activeRunRef.current = {
      inFlight: true,
      runToken,
      jobId: parsed.jobId,
      abortController
    };

    setActiveView("investigate");
    setLoading(true);
    setJobMeta({
      jobId: parsed.jobId,
      status: "RUNNING",
      startedAt: parsed.startedAt || new Date().toISOString()
    });

    resumeInvestigationJob({
      jobId: parsed.jobId,
      signal: abortController.signal,
      onJob: (snap) => {
        if (activeRunRef.current.runToken !== runToken) return;
        if (snap.nodes) setStageState(snap.nodes);
        setJobMeta({
          jobId: snap.jobId,
          status: snap.status,
          startedAt: snap.startedAt,
          durationMs: snap.durationMs,
          summary: snap.summary
        });
      },
      onProgress: (evt) => applyProgressEvent(runToken, evt)
    })
      .then((outcome) => {
        if (activeRunRef.current.runToken !== runToken) return;
        sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
        if (outcome.result) {
          setActiveDiagnosis(outcome.result);
          setHistory((items) => [outcome.result, ...items]);
          if (outcome.result.investigationMeta) {
            setStageState(outcome.result.investigationMeta.nodes || {});
            setJobMeta(outcome.result.investigationMeta);
          }
          refreshDashboard();
        } else if (outcome.jobError) {
          const reason = outcome.jobError.error || "Investigation did not complete.";
          setStageState((prev) => settleAllRunningToFailed(prev, reason));
          setJobMeta((prev) => ({ ...(prev || {}), status: outcome.jobError.status || "FAILED" }));
        }
      })
      .catch(() => {
        sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
      })
      .finally(() => {
        if (activeRunRef.current.runToken === runToken) {
          activeRunRef.current.inFlight = false;
          setLoading(false);
        }
      });

    return () => {
      abortController.abort();
    };
  }, [applyProgressEvent, refreshDashboard]);

  async function handleAnalyze(url, options = {}) {
    if (activeRunRef.current.inFlight) return;

    const runToken = ++activeRunRef.current.runToken;
    const abortController = new AbortController();
    activeRunRef.current = {
      inFlight: true,
      runToken,
      jobId: null,
      abortController
    };

    setLoading(true);
    setInvestigationError("");
    setActiveView("investigate");
    const startedAt = new Date().toISOString();
    setJobMeta({ jobId: null, status: "RUNNING", startedAt });
    setStageState({
      network_health: { status: "RUNNING", detail: "Collecting browser telemetry & starting host checks…" }
    });

    try {
      const browserMetrics = await collectBrowserTelemetry(url);
      if (activeRunRef.current.runToken !== runToken) return;

      const enrichedOptions = { ...options, browserMetrics };

      const result = await diagnoseUrlStream(
        url,
        enrichedOptions,
        history,
        (evt) => applyProgressEvent(runToken, evt),
        {
          signal: abortController.signal,
          onJob: (job) => {
            if (activeRunRef.current.runToken !== runToken) return;
            activeRunRef.current.jobId = job.jobId;
            sessionStorage.setItem(
              ACTIVE_JOB_STORAGE_KEY,
              JSON.stringify({ jobId: job.jobId, url, startedAt: job.startedAt || startedAt })
            );
            setJobMeta({
              jobId: job.jobId,
              status: job.status || "RUNNING",
              startedAt: job.startedAt || startedAt,
              durationMs: job.durationMs ?? null,
              summary: job.summary ?? null
            });
            if (job.nodes) setStageState(job.nodes);
          }
        }
      );

      if (activeRunRef.current.runToken !== runToken) return;
      sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);

      if (result.error && !result.networkHealth) {
        const errRecord = {
          targetUrl: url,
          checkedAt: new Date().toISOString(),
          error: result.error,
          rootCauses: [{
            issue: "Diagnosis service error",
            evidence: result.error,
            explanation: "The backend did not return measurement data.",
            nextStep: "Check the backend logs and retry."
          }]
        };
        setActiveDiagnosis(errRecord);
        setHistory((items) => [errRecord, ...items]);
        setStageState((prev) => settleAllRunningToFailed(prev, result.error));
        setJobMeta((prev) => ({ ...(prev || {}), status: "FAILED" }));
      } else {
        setActiveDiagnosis(result);
        setHistory((items) => [result, ...items]);
        if (result.networkHealth) setNetworkHealth(result.networkHealth);
        if (result.investigationMeta) {
          setStageState(result.investigationMeta.nodes || {});
          setJobMeta(result.investigationMeta);
        } else {
          setJobMeta((prev) => ({ ...(prev || {}), status: "COMPLETED" }));
        }
      }

      setHistoryRefreshToken((n) => n + 1);
      await Promise.all([refreshHealth(), refreshDashboard()]);
    } catch (error) {
      if (activeRunRef.current.runToken !== runToken) return;
      sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);

      const isCancelled = error?.name === "AbortError";
      const message = isCancelled ? "Investigation cancelled by user." : error.message;

      setStageState((prev) => settleAllRunningToFailed(prev, message));
      setJobMeta((prev) => ({
        ...(prev || {}),
        status: isCancelled ? "CANCELLED" : "FAILED"
      }));

      if (!isCancelled) {
        setActiveDiagnosis({
          targetUrl: url,
          checkedAt: new Date().toISOString(),
          error: message,
          rootCauses: [{
            issue: "Investigation failed",
            evidence: message,
            explanation: "The investigation stream could not complete.",
            nextStep: "Verify the backend server is running and retry."
          }]
        });
      }
    } finally {
      if (activeRunRef.current.runToken === runToken) {
        activeRunRef.current.inFlight = false;
        activeRunRef.current.jobId = null;
        activeRunRef.current.abortController = null;
        setLoading(false);
      }
    }
  }

  async function handleCancelInvestigation() {
    const jobId = activeRunRef.current.jobId;
    activeRunRef.current.abortController?.abort();
    sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
    if (jobId) {
      cancelInvestigationJob(jobId).catch(() => {});
    }
  }

  async function handleRunAiInvestigation(diagnosis) {
    if (!diagnosis) return;
    setInvestigating(true);
    setInvestigationError("");
    try {
      const report = await investigateDiagnosisApi(diagnosis);
      setActiveDiagnosis((prev) => (prev ? { ...prev, investigationReport: report } : prev));
    } catch (err) {
      setInvestigationError(
        err.response?.data?.error || err.message || "AI deep check could not be completed."
      );
    } finally {
      setInvestigating(false);
    }
  }

  function handleOpenDiagnosis(record) {
    setInvestigationError("");
    setActiveDiagnosis(record);
    setStageState(record?.investigationMeta?.nodes || {});
    setJobMeta(record?.investigationMeta || null);
    setActiveView("investigate");
  }

  async function handleOpenDiagnosisById(id) {
    try {
      const record = await getHistoryItem(id);
      if (record) handleOpenDiagnosis(record);
    } catch {
      // ignore
    }
  }

  function handleAskAi(diagnosis) {
    if (diagnosis) setActiveDiagnosis(diagnosis);
    setActiveView("assistant");
  }

  function navigate(view) {
    setActiveView(view);
    if (view === "investigate") {
      window.setTimeout(() => {
        document.querySelector("input[type='url']")?.focus();
      }, 0);
    }
  }

  return (
    <div className="min-h-screen lg:flex">
      <Sidebar
        activeView={activeView}
        onNavigate={navigate}
        backendOnline={backendOnline}
        aiStatus={aiStatus}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
      />
      <Dashboard
        activeView={activeView}
        aiStatus={aiStatus}
        backendOnline={backendOnline}
        dashboardFilters={dashboardFilters}
        dashboardLoading={dashboardLoading}
        dashboardStats={dashboardStats}
        historyRefreshToken={historyRefreshToken}
        investigating={investigating}
        investigationError={investigationError}
        jobMeta={jobMeta}
        latestResult={activeDiagnosis}
        loading={loading}
        networkHealth={activeDiagnosis?.networkHealth || networkHealth}
        stageState={stageState}
        onAnalyze={handleAnalyze}
        onAskAi={handleAskAi}
        onCancelInvestigation={handleCancelInvestigation}
        onFiltersChange={(next) => {
          setDashboardFilters(next);
          refreshDashboard(next);
        }}
        onNavigate={navigate}
        onOpenDiagnosis={handleOpenDiagnosis}
        onOpenDiagnosisById={handleOpenDiagnosisById}
        onRetryHealth={refreshHealth}
        onRunAiInvestigation={handleRunAiInvestigation}
      />
    </div>
  );
}
