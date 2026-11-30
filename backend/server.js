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
      return callback(null, true);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With", "x-refresh-token"],
  })
);

app.use(express.json());
app.use(cookieParser());
app.use(morgan("dev"));

// ── Database Connection State Guard ───────────────────────────────────────────
app.use("/api", (req, res, next) => {
  if (req.path === "/health") return next();
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      success: false,
      message: "Database connection pending. Please check MongoDB Atlas IP access (0.0.0.0/0) and credentials in MONGO_URI.",
    });
  }
  next();
});

app.use("/api", globalLimiter);

// ── Routes ────────────────────────────────────────────────────────────────────
app.use("/api/auth",       authLimiter, authRoutes);
app.use("/api/user",       userRoutes);
app.use("/api/careers",    careerRoutes);
app.use("/api/skills",     skillRoutes);
app.use("/api/roadmaps",   roadmapRoutes);
app.use("/api/resumes",    resumeRoutes);
app.use("/api/interviews", interviewRoutes);

// Health check endpoints
app.get("/", (_, res) =>
  res.json({
    success: true,
    message: "AI Career Coach API is running.",
    database: mongoose.connection.readyState === 1 ? "connected" : "connecting/pending",
  })
);

app.get("/health", (_, res) =>
  res.json({
    success: true,
    status: "healthy",
    database: mongoose.connection.readyState === 1 ? "connected" : "connecting/pending",
    timestamp: new Date().toISOString(),
  })
);

app.get("/api/health", (_, res) =>
  res.json({
    success: true,
    message: "AI Career Coach API running.",
    status: "healthy",
    database: mongoose.connection.readyState === 1 ? "connected" : "connecting/pending",
  })
);

app.use((req, res) => res.status(404).json({ success: false, message: "Route not found." }));
app.use(errorHandler);

// ── Start Server & Automatic MongoDB Reconnect ────────────────────────────────
const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI || "mongodb://localhost:27017/ai_career_coach";

if (!process.env.MONGO_URI) {
  console.warn("⚠️  Warning: MONGO_URI is not set. Defaulting to local: mongodb://localhost:27017/ai_career_coach");
}

let retryTimeout = null;

const connectDB = async () => {
  if (mongoose.connection.readyState === 1) return;
  try {
    await mongoose.connect(MONGO_URI, {
      serverSelectionTimeoutMS: 5000,
    });
    console.log("✅  MongoDB connected successfully");
  } catch (err) {
    console.error("❌  MongoDB connection error:", err.message);
    console.log("🔄  Retrying MongoDB connection in 5 seconds...");
    clearTimeout(retryTimeout);
    retryTimeout = setTimeout(connectDB, 5000);
  }
};

mongoose.connection.on("disconnected", () => {
  console.warn("⚠️  MongoDB disconnected. Attempting to reconnect...");
  connectDB();
});

connectDB();

app.listen(PORT, () => console.log(`🚀  Server running on port ${PORT}`));
