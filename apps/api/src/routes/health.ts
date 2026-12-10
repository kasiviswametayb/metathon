// Health check routes
import { Router, Response } from "express";
import mongoose from "mongoose";
import pino from "pino";
import { validateUrlSecurity } from "@metamate/validation";

const logger = pino({ name: "health" });
const router = Router();

// Basic liveness
router.get("/", (req, res) => {
  res.json({ status: "healthy", timestamp: new Date().toISOString(), service: "metamate-api" });
});

router.get("/api/health", (req, res) => {
  res.json({ status: "healthy", timestamp: new Date().toISOString(), service: "metamate-api" });
});

// Dependency health check
router.get("/api/health/dependencies", async (req, res) => {
  const checks: Record<string, { status: "healthy" | "degraded" | "unhealthy"; latencyMs?: number; error?: string }> = {};
  
  // MongoDB
  const mongoStart = Date.now();
  try {
    await mongoose.connection.db?.admin().ping();
    checks.mongodb = { status: "healthy", latencyMs: Date.now() - mongoStart };
  } catch (error) {
    checks.mongodb = { status: "unhealthy", error: error instanceof Error ? error.message : "Unknown", latencyMs: Date.now() - mongoStart };
  }
  
  // LiveKit (just check config)
  const livekitStart = Date.now();
  try {
    const hasConfig = !!(process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET && process.env.LIVEKIT_URL);
    checks.livekit = { status: hasConfig ? "healthy" : "degraded", latencyMs: Date.now() - livekitStart };
  } catch (error) {
    checks.livekit = { status: "unhealthy", error: error instanceof Error ? error.message : "Unknown", latencyMs: Date.now() - livekitStart };
  }
  
  // Gemini (just check config)
  const geminiStart = Date.now();
  try {
    const hasConfig = !!process.env.GEMINI_API_KEY;
    checks.gemini = { status: hasConfig ? "healthy" : "degraded", latencyMs: Date.now() - geminiStart };
  } catch (error) {
    checks.gemini = { status: "unhealthy", error: error instanceof Error ? error.message : "Unknown", latencyMs: Date.now() - geminiStart };
  }
  
  // Browser worker (check if reachable)
  const browserStart = Date.now();
  try {
    const browserUrl = process.env.BROWSER_WORKER_URL || "http://localhost:3003";
    const response = await fetch(`${browserUrl}/health`, { signal: AbortSignal.timeout(2000) });
    checks.browserWorker = { status: response.ok ? "healthy" : "degraded", latencyMs: Date.now() - browserStart };
  } catch (error) {
    checks.browserWorker = { status: "unhealthy", error: error instanceof Error ? error.message : "Unreachable", latencyMs: Date.now() - browserStart };
  }
  
  // Agent worker
  const agentStart = Date.now();
  try {
    const agentUrl = process.env.AGENT_WORKER_URL || "http://localhost:3002";
    const response = await fetch(`${agentUrl}/health`, { signal: AbortSignal.timeout(2000) });
    checks.agentWorker = { status: response.ok ? "healthy" : "degraded", latencyMs: Date.now() - agentStart };
  } catch (error) {
    checks.agentWorker = { status: "unhealthy", error: error instanceof Error ? error.message : "Unreachable", latencyMs: Date.now() - agentStart };
  }
  
  const overallStatus = Object.values(checks).every(c => c.status === "healthy") ? "healthy" :
                        Object.values(checks).some(c => c.status === "unhealthy") ? "unhealthy" : "degraded";
  
  res.status(overallStatus === "unhealthy" ? 503 : 200).json({
    status: overallStatus,
    timestamp: new Date().toISOString(),
    service: "metamate-api",
    dependencies: checks,
  });
});

export { router as healthRouter };