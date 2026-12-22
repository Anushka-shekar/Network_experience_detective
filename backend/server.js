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
app.use("/api/ai", aiRoutes);
app.use("/ai", aiRoutes);

app.use((error, _req, res, _next) => {
  console.error("Unhandled server error:", error.message);
  res.status(error.status || 500).json({
    success: false,
    error: error.message === "Origin is not allowed by CORS."
      ? error.message
      : "An unexpected server error occurred."
  });
});

if (require.main === module) {
  const { startMonitorScheduler } = require("./services/monitorService");
  startMonitorScheduler();
  app.listen(port, () => {
    console.log(`Network Experience Detective API listening on port ${port}`);
  });
}

module.exports = app;
