// Agent Worker health routes
import { Router } from "express";
import pino from "pino";

const logger = pino({ name: "health" });
const router = Router();

router.get("/", (req, res) => {
  res.json({ status: "healthy", timestamp: new Date().toISOString(), service: "metamate-agent-worker" });
});

export { router as healthRouter };