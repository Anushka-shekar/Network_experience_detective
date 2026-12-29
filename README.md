# Network Experience Detective (NED)

**Intelligent Network Diagnostics, Observability, and Evidence-First AI Root-Cause Analysis**

Network Experience Detective (NED) is a full-stack network diagnostics and observability platform that turns low-level network probes (DNS, TCP, TLS, HTTP/1.1, HTTP/2, CDN/caching, ICMP ping/jitter, traceroute, and browser telemetry) into deterministic diagnostics, statistical anomaly alerts, and evidence-backed AI explanations.

---

## Problem Statement

When a website, API, or SaaS endpoint feels slow or fails intermittently, traditional CLI tools (`ping`, `tracert`, `nslookup`, `curl`) produce fragmented terminal output that developers must stitch together manually. Worse, misinterpreting symptoms leads to false conclusions—such as blaming the network for an HTTP 404, mistaking silent traceroute hops for packet loss, or assuming a server-side probe reflects a user's local Wi-Fi link.

**NED unifies multi-layer network probes, historical SQLite observability, browser-vs-server telemetry comparison, and an evidence-first AI diagnostic engine in a single platform.**

---

## Unique Features

- **Evidence-First Diagnostic Pipeline**: Raw measurements → Validation → Deterministic rules & thresholds → Statistical anomaly scoring → Root-cause candidates (with confidence levels & alternative explanations) → AI explanation & advisory recommendations.
- **Dual-Level AI Explanations (Simple + Technical)**: Beginner-friendly plain-English summaries alongside technical protocol/threshold analysis—both grounded strictly in measured values, with built-in deterministic evidence synthesis when no external LLM key is configured (`AI_PROVIDER=none`).
- **Bounded AI Investigation Agent**: Autonomous up-to-3-step follow-up agent (`POST /api/ai/investigate`) that inspects suspicious metrics, selects allowlisted SSRF-safe probes, compares deltas, and updates the evidence report.
- **Learn NED Interactive Learning Center**: Beginner-friendly guide covering why NED exists, an interactive 9-step pipeline walkthrough matching the real engine, 20 searchable networking concepts (simple definition, analogy, technical explanation, how NED measures each), result interpretation guide, and a clearly labeled sample-data walkthrough.
- **Dedicated AI Assistant with Persistent Sessions**: Full conversational interface supporting **Beginner**, **Technical**, and **Investigation** modes, multi-turn conversation memory (OpenAI, Gemini, or local Ollama), XSS-safe Markdown + code formatting, standalone general networking mode, and direct **"Ask NED AI"** handoff from any investigation report. Never disguises hardcoded replies as a live LLM when no provider is configured.
- **Context-Aware AI Network Assistant**: Also embedded inline on the Investigate page (`POST /api/ai/chat`) with SQLite-persisted conversation threads (`ai_sessions` + `ai_conversations`).
- **Browser vs. Server Perspective Comparison**: Uses Web Navigation Timing, Resource Timing, Network Information API, and browser probe telemetry to distinguish client-side/CORS restrictions from backend probe behavior.
- **Cold vs. Warm & Protocol Analysis**: Measures cold/warm DNS resolution, cold/warm HTTP requests, HTTP/1.1 vs. HTTP/2 (`node:http2` ALPN), and honestly reports HTTP/3 `Alt-Svc` advertisement vs. runtime probe capability.
- **CDN & Cache Intelligence**: Inspects `Cache-Control`, `Age`, `Via`, `ETag`, `Vary`, and CDN headers (`CF-Cache-Status`, `X-Vercel-Cache`, `X-Amz-Cf-Id`, etc.) without fabricating hits or providers.
- **Route Enrichment**: Windows `tracert` hop parsing with reverse DNS (`dns.reverse`), Team Cymru ASN/ISP lookup, latency spike detection, and clear separation between silent/filtered hops and partial hop loss.
- **Explainable Health Score & Primary Bottleneck**: Deterministic 0–100 score (Grades A–F) with transparent point deductions tied to configured thresholds; withheld cleanly (`Insufficient Data`) when fewer than 2 measurable metrics exist.
- **Request Timing Waterfall**: Interactive non-overlapping phase waterfall (DNS Lookup → TCP Connect → TLS Handshake → Server Wait/TTFB → Content Transfer) highlighting the largest delay without double-counting cumulative HTTP timings.
- **Cross-Platform Network Probes**: Real DNS (`A`/`AAAA`/TTL/CNAME), TCP, TLS (certificate expiry/authorization/SNI + isolated TLS handshake timing), HTTP cold/warm & redirect safety inspection, HTTP/2 (`node:http2`), HTTP/3 (`Alt-Svc` + optional curl check), ICMP ping/jitter, and traceroute on Windows, Linux, and macOS.
- **Downloadable Investigation Reports**: Server-generated binary PDF (`GET /api/history/:id/report?format=pdf`), structured JSON (`?format=json`), and filtered CSV/JSON history exports.
- **Route Change & Recurring Issue Detection**: Detects responding hop IP changes and repeated failure/bottleneck categories across same-target historical runs.
- **SQLite Observability, Baselines & Periodic Monitoring**: Persistent storage (`node:sqlite`), URL-isolated trend charts, side-by-side run comparison (with cross-target limitation warnings), recurring URL monitors, and statistical baseline anomaly alerts.

---

## Architecture Diagram

```mermaid
flowchart LR
  User["Browser UI (React + Recharts + Tailwind)"] -->|Navigation / Resource Timing| BrowserProbe["Browser Telemetry Module"]
  User -->|SSE / REST| API["Express API + Rate Limiter + CORS"]
  BrowserProbe --> API
  API --> Safety["SSRF & IP Safety (ipaddr.js + IP Pinning)"]
  Safety --> Engine["Diagnostic Engine (DNS, TCP, TLS, HTTP, HTTP/2, Ping, Traceroute, CDN/Cache)"]
  Engine --> Rules["Deterministic Intelligence & Baseline Engine"]
  Rules --> DB["SQLite Persistence (diagnoses, monitors, anomaly_alerts, ai_conversations)"]
  Rules --> AI["AI Service & Bounded Investigation Agent (Deterministic / OpenAI / Gemini / Ollama)"]
  AI --> DB
  API --> Scheduler["Periodic Monitor & Webhook Alert Scheduler"]
  Scheduler --> Engine
```

---

## Technology Stack

- **Frontend**: React 18, Vite 6, Tailwind CSS 3, Recharts, Lucide React
- **Backend**: Node.js 24, Express 4, Axios, `node:http2`, `node:tls`, `node:dns/promises`, `node:sqlite` (built-in)
- **Security**: `ipaddr.js` SSRF CIDR filtering, IP-pinned sockets, custom sliding-window rate limiter, strict security headers
- **AI Providers (Optional)**: OpenAI, Google Gemini, or local Ollama (`AI_PROVIDER=none` uses the built-in deterministic evidence engine)

---

## Screenshots

> Add screenshots of your running deployment in `docs/screenshots/` after launching the app:
> - **Overview Dashboard** (`docs/screenshots/overview.png`): KPI cards, URL-isolated phase trend charts, bottlenecks, anomalies, and latest AI summaries.
> - **Live Investigation View** (`docs/screenshots/investigate.png`): Real-time SSE stage progress, Simple/Technical AI explanations, protocol matrix, traceroute hop chart, and AI Assistant panel.
> - **History & Side-by-Side Diff** (`docs/screenshots/history-compare.png`): Searchable archive, CSV/PDF export, and run-to-run metric delta comparison.
> - **Predictive Monitoring & Alerts** (`docs/screenshots/monitoring.png`): Scheduled targets and baseline deviation alert log.

---

## Installation Instructions

### Prerequisites
- **Node.js v22.5+ / v24.x** (uses built-in `node:sqlite`)
- **npm 10+**
- **Windows, Linux, or macOS** (native `ping`/`tracert`/`traceroute` supported cross-platform; Docker image includes `iputils-ping`, `traceroute`, and `iproute2`)

### Option A: Docker Compose (Recommended for Deployment)
```bash
# Optional: copy backend/.env.example to backend/.env to configure AI_PROVIDER / keys
cp backend/.env.example backend/.env
docker compose up --build
```
- Frontend UI: `http://localhost:8080` (Nginx proxies `/api` with SSE buffering disabled)
- Backend API: `http://localhost:5000/api/health`
- Persistent SQLite volume: `ned-data` mounted at `/app/data`

### Option B: Run Locally

### 1. Install Backend Dependencies
```bash
cd backend
npm install
cp .env.example .env
```

### 2. Install Frontend Dependencies
```bash
cd ../frontend
npm install
cp .env.example .env
```

### 3. Optional Environment Configuration (`backend/.env`)
- Leave `AI_PROVIDER=none` to use the built-in deterministic evidence-first explanations and assistant, OR set `AI_PROVIDER=openai` / `gemini` / `ollama` with the corresponding API key/model.
- Set `NED_ALERT_WEBHOOK_URL` if you want real webhook notifications for detected anomalies.
- Set `NED_REMOTE_PROBE_URL` (and optional `NED_REMOTE_PROBE_TOKEN`) to query an external remote probe agent.

---

## Usage Instructions

### Start Backend API (Terminal 1)
```bash
cd backend
npm run dev
```
The Express API listens on `http://localhost:5000` and initializes `backend/data/ned.sqlite` automatically.

### Start Frontend UI (Terminal 2)
```bash
cd frontend
npm run dev
```
Open `http://localhost:5173` in your browser.

### Run Automated Tests
```bash
cd backend
npm test
```

### Build Frontend for Production
```bash
cd frontend
npm run build
```

---

## AI Diagnostic Workflow

1. **Raw Probe Collection**: Every diagnostic module records actual values or `null` when unavailable (never coerced to `0`).
2. **Deterministic Rules & Anomaly Scoring**: Evaluates DNS, TCP, TLS, TTFB, Total HTTP, RTT, packet loss, jitter, HTTP status classes (`3xx`, `4xx`, `5xx`), and historical same-target medians/z-scores.
3. **Context Sanitization**: `aiContextServices.js` and `sanitizeDiagnosis()` strip untrusted control characters and pass only verified measurements to the AI layer.
4. **Evidence-Based Explanation & Recommendations**: Generates Simple and Technical explanations plus advisory recommendations (`whatIsWrong`, `whyRelevant`, `whatToInvestigate`, `expectedImprovement`).
5. **Bounded Investigation Agent**: Optionally executes up to 2 allowlisted follow-up probes (`dns_recheck`, `tcp_reprobe`, `http_warm_recheck`, `ping_extended`, `http2_reprobe`), computes deltas, and produces a final report.

---

## Network Measurement Methodology

- **DNS**: Separate OS `A` and `AAAA` lookups + immediate repeat lookup for cold/warm comparison + non-blocking `CNAME`/TTL inspection.
- **TCP & TLS**: Direct socket timing (`net.connect`, `tls.connect`) pinned to the SSRF-validated public IP with SNI verification.
- **HTTP & CDN**: Custom non-keepalive `http.Agent`/`https.Agent` measuring TCP connect, TLS handshake, TTFB, content transfer (`total - TTFB`), byte size, and cold vs. warm repeat timing, plus conservative header inspection.
- **Protocols**: Native `node:http2` ALPN `h2` probe; honest capability reporting for HTTP/3 (`curl --http3-only` only when compiled with nghttp3/quiche, otherwise marked unavailable while still reporting `Alt-Svc`).
- **ICMP & Traceroute**: Bounded `ping.exe` and `tracert.exe` execution with explicit distinction between silent/filtered hops (`* * *`) and partial probe drops.

---

## Security Considerations

- **SSRF Prevention**: `ipSafety.js` blocks `localhost`, `.local`, `.internal`, URLs with embedded credentials, non-HTTP(S) schemes, and all private/reserved IPv4 & IPv6 CIDRs (`127.0.0.0/8`, `10.0.0.0/8`, `169.254.0.0/16`, `172.16.0.0/12`, `192.168.0.0/16`, `::1`, `fc00::/7`, `fe80::/10`, etc.), re-validating before probes and pinning sockets to the resolved public IP.
- **Safe Subprocess Execution**: Uses `execFile` (never shell string interpolation) with strict timeouts and `maxBuffer`.
- **Rate Limiting & Headers**: Per-IP sliding-window rate limits on `/api/diagnose`, `/api/ai`, and `/api`, plus `nosniff` and `X-Frame-Options: DENY`.
- **AI Safety**: Prompts mark diagnostic JSON and user input as untrusted data; the AI agent cannot invoke shell commands or arbitrary URLs.

---

## API Reference (Key Endpoints)

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service liveness check |
| `GET` | `/api/network-health` | Local interface, gateway, DNS, and internet pre-check |
| `POST` | `/api/diagnose` | Synchronous full diagnosis (DNS, TCP, TLS, HTTP, HTTP/2, Ping, Traceroute, AI) |
| `POST` | `/api/diagnose/stream` | Real-time SSE progress stream for live workflow pipeline |
| `POST` | `/api/diagnose/jobs` | Start async investigation job (`GET /:jobId`, `GET /:jobId/stream`, `POST /:jobId/cancel`) |
| `GET` | `/api/dashboard/stats` | KPI aggregates, average health score, URL-isolated series, bottlenecks, anomalies |
| `GET` | `/api/history` | Searchable, filterable SQLite investigation history |
| `GET` | `/api/history/compare?idA=&idB=` | Side-by-side run comparison with cross-target warning |
| `GET` | `/api/history/export?format=csv\|json` | Filtered history export |
| `GET` | `/api/history/:id/report?format=pdf\|json` | Downloadable single-investigation PDF or JSON report |
| `DELETE` | `/api/history/:id` | Delete investigation, linked alerts, and chat thread |
| `GET/POST/PATCH/DELETE` | `/api/monitors` | Periodic URL monitoring CRUD (`POST /:id/run` triggers immediately) |
| `GET` | `/api/anomalies` | Statistical baseline deviation log |
| `GET` | `/api/ai/status` | AI provider configuration status (never exposes API keys) |
| `POST` | `/api/ai/explain` | Evidence-first Simple + Technical explanation |
| `POST` | `/api/ai/chat` | Context-aware conversational assistant (supports optional `sessionId`, standalone mode, and `allowFallback`) |
| `GET/POST` | `/api/ai/sessions` | List or create persistent AI chat sessions (`ai_sessions` table) |
| `GET` | `/api/ai/sessions/:sessionId/messages` | Fetch message history for a chat session |
| `DELETE` | `/api/ai/sessions/:sessionId/messages` | Clear messages in a session |
| `DELETE` | `/api/ai/sessions/:sessionId` | Delete a chat session and its messages |
| `POST` | `/api/ai/investigate` | Bounded follow-up active probe agent (SSRF-safe allowlist) |

## Future Enhancements

- Native QUIC/HTTP3 client probing once Node.js exposes a stable HTTP/3 client API.
- Multi-region remote probe worker agents packaged as lightweight Docker containers.
- Email/Slack/PagerDuty alert adapters alongside the existing webhook dispatcher.
