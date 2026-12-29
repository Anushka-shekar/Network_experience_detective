require("dotenv").config();
const cors = require("cors");
const express = require("express");
const aiRoutes = require("./routes/aiRoutes");
const apiRoutes = require("./routes/apiRoutes");
const { getDb } = require("./services/dbService");
const { securityHeaders } = require("./services/securityMiddleware");

const app = express();
const port = Number(process.env.PORT) || 5000;

const configuredOrigins = (process.env.FRONTEND_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const allowedOrigins = new Set([
  ...configuredOrigins,
  "http://localhost:5173",
  "http://127.0.0.1:5173"
]);

app.disable("x-powered-by");
app.use(securityHeaders);
app.use(
  cors({
    origin(origin, callback) {
      // Requests from curl and other non-browser clients omit Origin.
      if (!origin || allowedOrigins.has(origin)) {
        return callback(null, true);
      }

      return callback(new Error("Origin is not allowed by CORS."));
    }
  })
);

app.use(express.json({ limit: "1mb" }));

// Initialize SQLite schema on startup (non-destructive, backward-compatible).
getDb();

app.use("/api", apiRoutes);
app.use("/ai", aiRoutes);

app.use((error, _req, res, _next) => {
  const isCors = error.message === "Origin is not allowed by CORS.";
  const isBadJson = error instanceof SyntaxError && error.status === 400 && "body" in error;
  const status = isCors ? 403 : isBadJson ? 400 : (error.status || 500);

  if (!isCors && !isBadJson) {
    console.error("Unhandled server error:", error.message);
  }

  res.status(status).json({
    success: false,
    error: isCors
      ? error.message
      : isBadJson
        ? "Invalid JSON request body."
        : "An unexpected server error occurred."
  });
});

if (require.main === module) {
  const { startMonitorScheduler, stopMonitorScheduler } = require("./services/monitorService");
  const { closeDb } = require("./services/dbService");
  startMonitorScheduler();
  const server = app.listen(port, () => {
    console.log(`Network Experience Detective API listening on port ${port}`);
  });

  const shutdown = (signal) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    stopMonitorScheduler();
    server.close(() => {
      closeDb();
      process.exit(0);
    });
    setTimeout(() => {
      closeDb();
      process.exit(1);
    }, 5000).unref();
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

module.exports = app;
