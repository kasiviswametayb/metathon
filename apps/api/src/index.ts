// API Entry Point - MetaMate Backend
import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import pino from "pino";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { healthRouter } from "./routes/health.js";
import { productsRouter } from "./routes/products.js";
import { demosRouter } from "./routes/demos.js";
import { authRouter } from "./routes/auth.js";
import { livekitRouter } from "./routes/livekit.js";
import { analyticsRouter } from "./routes/analytics.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { authMiddleware } from "./middleware/auth.js";
import { connectMongo } from "./db/mongo.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const logger = pino({ level: process.env.LOG_LEVEL || "info" });
const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(helmet());
app.use(cors({ origin: process.env.FRONTEND_URL || "http://localhost:5173", credentials: true }));
app.use(express.json({ limit: "10mb" }));
app.use((req, res, next) => {
  req.logger = logger.child({ reqId: crypto.randomUUID() });
  next();
});

// Health checks (no auth)
app.use("/health", healthRouter);
app.use("/api/health", healthRouter);

// Auth routes (public)
app.use("/api/auth", authRouter);

// Protected routes
app.use("/api/products", authMiddleware, productsRouter);
app.use("/api/demos", authMiddleware, demosRouter);
app.use("/api/livekit", authMiddleware, livekitRouter);
app.use("/api/analytics", authMiddleware, analyticsRouter);

// Error handling
app.use(errorHandler);

// 404
app.use((req, res) => {
  res.status(404).json({ error: "Not found", path: req.path });
});

// Startup
async function start() {
  try {
    await connectMongo();
    logger.info("MongoDB connected");
    
    app.listen(PORT, () => {
      logger.info({ port: PORT }, "API server started");
    });
  } catch (error) {
    logger.fatal({ err: error }, "Failed to start server");
    process.exit(1);
  }
}

start();

export { app };