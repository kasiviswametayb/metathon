// Demos routes
import { Router, Response } from "express";
import mongoose from "mongoose";
import pino from "pino";
import { Demo, DemoSchema, CreateDemoSchema, DemoStatus } from "@metamate/shared-types";
import { AppError, AuthenticatedRequest } from "../middleware/errorHandler.js";

const logger = pino({ name: "demos" });
const router = Router();

const demoSchema = new mongoose.Schema<Demo>({
  demoId: { type: String, required: true, unique: true },
  productId: { type: String, required: true },
  prospectName: String,
  prospectEmail: String,
  status: { type: String, enum: ["CREATED", "IN_PROGRESS", "COMPLETED", "FAILED", "CANCELLED"], default: "CREATED" },
  mode: { type: String, enum: ["AI_ONLY", "AI_WITH_HUMAN"], default: "AI_ONLY" },
  livekitRoomName: { type: String, required: true },
  livekitRoomSid: String,
  startedAt: Date,
  endedAt: Date,
}, { timestamps: true });

const DemoModel = mongoose.model<Demo>("Demo", demoSchema);

router.post("/", async (req: AuthenticatedRequest, res: Response) => {
  const result = CreateDemoSchema.safeParse(req.body);
  if (!result.success) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid demo data", result.error.errors);
  }
  
  const demo = new DemoModel({
    ...result.data,
    demoId: crypto.randomUUID(),
    livekitRoomName: `demo-${crypto.randomUUID()}`,
  });
  await demo.save();
  logger.info({ demoId: demo.demoId }, "Demo created");
  res.status(201).json(demo);
});

router.get("/", async (req: AuthenticatedRequest, res: Response) => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const status = req.query.status as DemoStatus | undefined;
  const skip = (page - 1) * limit;
  
  const query = status ? { status } : {};
  const [demos, total] = await Promise.all([
    DemoModel.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit),
    DemoModel.countDocuments(query),
  ]);
  
  res.json({ demos, total, page, limit, totalPages: Math.ceil(total / limit) });
});

router.get("/:id", async (req: AuthenticatedRequest, res: Response) => {
  const demo = await DemoModel.findOne({ demoId: req.params.id });
  if (!demo) throw new AppError(404, "NOT_FOUND", "Demo not found");
  res.json(demo);
});

router.patch("/:id", async (req: AuthenticatedRequest, res: Response) => {
  const demo = await DemoModel.findOneAndUpdate(
    { demoId: req.params.id },
    { ...req.body, updatedAt: new Date() },
    { new: true }
  );
  if (!demo) throw new AppError(404, "NOT_FOUND", "Demo not found");
  logger.info({ demoId: demo.demoId }, "Demo updated");
  res.json(demo);
});

// Start demo - generate LiveKit token
router.post("/:id/start", async (req: AuthenticatedRequest, res: Response) => {
  const demo = await DemoModel.findOne({ demoId: req.params.id });
  if (!demo) throw new AppError(404, "NOT_FOUND", "Demo not found");
  
  if (demo.status !== "CREATED") {
    throw new AppError(409, "CONFLICT", `Demo is already ${demo.status.toLowerCase()}`);
  }
  
  demo.status = "IN_PROGRESS";
  demo.startedAt = new Date();
  await demo.save();
  
  // Generate LiveKit token for host
  const livekitUrl = process.env.LIVEKIT_URL;
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  
  if (!livekitUrl || !apiKey || !apiSecret) {
    throw new AppError(500, "CONFIG_ERROR", "LiveKit not configured");
  }
  
  const { AccessToken } = await import("livekit-server-sdk");
  const token = new AccessToken(apiKey, apiSecret, {
    identity: `host-${req.user!.userId}`,
    name: req.user!.email,
    ttl: "4h",
  });
  token.addGrant({ roomJoin: true, room: demo.livekitRoomName, canPublish: true, canSubscribe: true, canPublishData: true });
  
  const jwt = token.toJwt();
  
  res.json({
    demo,
    livekit: {
      url: livekitUrl,
      token: jwt,
      roomName: demo.livekitRoomName,
    },
  });
});

// End demo
router.post("/:id/end", async (req: AuthenticatedRequest, res: Response) => {
  const demo = await DemoModel.findOne({ demoId: req.params.id });
  if (!demo) throw new AppError(404, "NOT_FOUND", "Demo not found");
  
  demo.status = "COMPLETED";
  demo.endedAt = new Date();
  await demo.save();
  logger.info({ demoId: demo.demoId }, "Demo ended");
  res.json(demo);
});

export { router as demosRouter };