require("dotenv").config();
const aiRoutes = require("./routes/aiRoutes");
const cors = require("cors");
const express = require("express");
const apiRoutes = require("./routes/apiRoutes");

const app = express();
const port = Number(process.env.PORT) || 5000;
app.use("/api/ai", express.json({ limit: "1mb" }), aiRoutes);
const configuredOrigins = (process.env.FRONTEND_ORIGIN || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const allowedOrigins = new Set([
  ...configuredOrigins,
  "http://localhost:5173",
  "http://127.0.0.1:5173"
]);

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

app.use(express.json({ limit: "10kb" }));
app.use("/api", apiRoutes);
app.use("/ai", aiRoutes);
app.use((error, _req, res, _next) => {
  console.error("Unhandled server error:", error.message);
  res.status(500).json({
    success: false,
    error: "An unexpected server error occurred."
  });
});

app.listen(port, () => {
  console.log(`Network Experience Detective API listening on port ${port}`);
});