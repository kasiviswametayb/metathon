// Agent Worker Entry Point
import "dotenv/config";
import pino from "pino";
import express from "express";
import { healthRouter } from "./routes/health.js";
import { exploreRouter } from "./routes/explore.js";
import { agentRouter } from "./routes/agent.js";
import { errorHandler } from "./middleware/errorHandler.js";

const logger = pino({ level: process.env.LOG_LEVEL || "info" });
const app = express();
const PORT = process.env.PORT || 3002;

app.use(express.json({ limit: "10mb" }));
app.use((req, res, next) => {
  req.logger = logger.child({ reqId: crypto.randomUUID() });
  next();
});

app.use("/health", healthRouter);
app.use("/api/explore", exploreRouter);
app.use("/api/agent", agentRouter);
app.use(errorHandler);

app.listen(PORT, () => {
  logger.info({ port: PORT }, "Agent worker started");
});

export { app };