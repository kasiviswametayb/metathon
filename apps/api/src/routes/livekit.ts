// LiveKit token generation routes
import { Router, Response } from "express";
import { z } from "zod";
import pino from "pino";
import { AppError, AuthenticatedRequest } from "../middleware/errorHandler.js";

const logger = pino({ name: "livekit" });
const router = Router();

const TokenRequestSchema = z.object({
  roomName: z.string().min(1),
  participantName: z.string().min(1),
  participantIdentity: z.string().min(1),
  role: z.enum(["host", "prospect", "specialist", "viewer"]).default("prospect"),
  ttl: z.string().default("2h"),
});

router.post("/token", async (req: AuthenticatedRequest, res: Response) => {
  const result = TokenRequestSchema.safeParse(req.body);
  if (!result.success) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid token request", result.error.errors);
  }
  
  const livekitUrl = process.env.LIVEKIT_URL;
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  
  if (!livekitUrl || !apiKey || !apiSecret) {
    throw new AppError(500, "CONFIG_ERROR", "LiveKit not configured");
  }
  
  const { AccessToken } = await import("livekit-server-sdk");
  const { roomName, participantName, participantIdentity, role, ttl } = result.data;
  
  const canPublish = role !== "viewer";
  const canSubscribe = true;
  const canPublishData = role === "host" || role === "specialist";
  
  const token = new AccessToken(apiKey, apiSecret, {
    identity: participantIdentity,
    name: participantName,
    ttl,
  });
  
  token.addGrant({
    roomJoin: true,
    room: roomName,
    canPublish,
    canSubscribe,
    canPublishData,
  });
  
  const jwt = token.toJwt();
  
  logger.info({ roomName, participantIdentity, role }, "LiveKit token generated");
  
  res.json({
    token: jwt,
    url: livekitUrl,
    roomName,
    participantIdentity,
    participantName,
    expiresAt: new Date(Date.now() + parseDuration(ttl)),
  });
});

function parseDuration(ttl: string): number {
  const match = ttl.match(/^(\d+)([hms])$/);
  if (!match) return 2 * 60 * 60 * 1000; // 2h default
  const value = parseInt(match[1]);
  const unit = match[2];
  switch (unit) {
    case "h": return value * 60 * 60 * 1000;
    case "m": return value * 60 * 1000;
    case "s": return value * 1000;
    default: return 2 * 60 * 60 * 1000;
  }
}

export { router as livekitRouter };