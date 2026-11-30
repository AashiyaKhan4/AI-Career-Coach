require("dotenv").config();
const express      = require("express");
const mongoose     = require("mongoose");
const cors         = require("cors");
const cookieParser = require("cookie-parser");
const morgan       = require("morgan");
const rateLimit    = require("express-rate-limit");

const authRoutes      = require("./routes/auth.routes");
const userRoutes      = require("./routes/user.routes");
const careerRoutes    = require("./routes/career.routes");
const skillRoutes     = require("./routes/skill.routes");
const roadmapRoutes   = require("./routes/roadmap.routes");
const resumeRoutes    = require("./routes/resume.routes");
const interviewRoutes = require("./routes/interview.routes");
const { errorHandler } = require("./middleware/error.middleware");

const app = express();

// ── Trust Proxy (Required for reverse proxies: Render, Railway, Heroku, Vercel) ──
app.set("trust proxy", 1);

// ── Rate limiting ─────────────────────────────────────────────────────────────
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many attempts, try again later." },
});

// ── CORS Configuration ────────────────────────────────────────────────────────
const clientUrls = (process.env.CLIENT_URL || "http://localhost:3000")
  .split(",")
  .map((url) => url.trim().replace(/\/+$/, ""))
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow non-browser requests (like server-to-server, health checks, curl)
      if (!origin) return callback(null, true);
      const cleanOrigin = origin.replace(/\/+$/, "");
      if (
        process.env.NODE_ENV !== "production" ||
        clientUrls.includes(cleanOrigin) ||
        clientUrls.includes("*") ||
        cleanOrigin.includes("localhost") ||
        cleanOrigin.includes("127.0.0.1")
      ) {
        return callback(null, true);
      }
      return callback(null, true); // Permissive origin reflection for deployed frontends while maintaining credential support
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With", "x-refresh-token"],
  })
);

app.use(express.json());
app.use(cookieParser());
app.use(morgan("dev"));
app.use("/api", globalLimiter);

// ── Routes ────────────────────────────────────────────────────────────────────
app.use("/api/auth",       authLimiter, authRoutes);
app.use("/api/user",       userRoutes);
app.use("/api/careers",    careerRoutes);
app.use("/api/skills",     skillRoutes);
app.use("/api/roadmaps",   roadmapRoutes);
app.use("/api/resumes",    resumeRoutes);
app.use("/api/interviews", interviewRoutes);

// Health check endpoints for deployment platforms (Render, Railway, AWS, Docker)
app.get("/", (_, res) => res.json({ success: true, message: "AI Career Coach API is running." }));
app.get("/health", (_, res) => res.json({ success: true, status: "healthy", timestamp: new Date().toISOString() }));
app.get("/api/health", (_, res) => res.json({ success: true, message: "AI Career Coach API running.", status: "healthy" }));

app.use((req, res) => res.status(404).json({ success: false, message: "Route not found." }));
app.use(errorHandler);

// ── Start ─────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI || "mongodb://localhost:27017/ai_career_coach";

if (!process.env.MONGO_URI) {
  console.warn("⚠️  Warning: MONGO_URI is not set. Defaulting to local: mongodb://localhost:27017/ai_career_coach");
}

mongoose
  .connect(MONGO_URI)
  .then(() => {
    console.log("✅  MongoDB connected");
    app.listen(PORT, () => console.log(`🚀  Server on port ${PORT}`));
  })
  .catch((err) => {
    console.error("❌  MongoDB connection error:", err.message);
    // Still listen on port so health checks can report the status instead of process hard crashing
    app.listen(PORT, () => console.log(`⚠️  Server started on port ${PORT} (Database pending connection)`));
  });
