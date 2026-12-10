// Analytics routes
import { Router, Response } from "express";
import mongoose from "mongoose";
import pino from "pino";
import { DemoEvent, DemoEventSchema, EventType } from "@metamate/shared-types";
import { AppError, AuthenticatedRequest } from "../middleware/errorHandler.js";

const logger = pino({ name: "analytics" });
const router = Router();

const eventSchema = new mongoose.Schema<DemoEvent>({
  eventId: { type: String, required: true, unique: true },
  demoId: { type: String, required: true, index: true },
  timestamp: { type: Date, default: Date.now, index: true },
  eventType: { type: String, enum: [
    "DEMO_STARTED", "PROSPECT_JOINED", "AGENT_JOINED", "PAGE_VISITED",
    "FEATURE_DEMONSTRATED", "QUESTION_ASKED", "QUESTION_ANSWERED", "QUESTION_UNANSWERED",
    "WORKFLOW_STARTED", "WORKFLOW_COMPLETED", "ACTION_FAILED", "CONFUSION_SIGNAL",
    "HANDOFF_REQUESTED", "HUMAN_JOINED", "HANDOFF_COMPLETED", "DEMO_ENDED"
  ], required: true, index: true },
  featureId: { type: String, index: true },
  pageUrl: String,
  metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
}, { timestamps: false });

const EventModel = mongoose.model<DemoEvent>("DemoEvent", eventSchema);

// Record event
router.post("/events", async (req: AuthenticatedRequest, res: Response) => {
  const result = DemoEventSchema.safeParse(req.body);
  if (!result.success) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid event data", result.error.errors);
  }
  
  const event = new EventModel({
    ...result.data,
    eventId: crypto.randomUUID(),
  });
  await event.save();
  res.status(201).json(event);
});

// Get events for demo
router.get("/demos/:demoId/events", async (req: AuthenticatedRequest, res: Response) => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 100;
  const eventType = req.query.eventType as EventType | undefined;
  const skip = (page - 1) * limit;
  
  const query: any = { demoId: req.params.demoId };
  if (eventType) query.eventType = eventType;
  
  const [events, total] = await Promise.all([
    EventModel.find(query).sort({ timestamp: 1 }).skip(skip).limit(limit),
    EventModel.countDocuments(query),
  ]);
  
  res.json({ events, total, page, limit, totalPages: Math.ceil(total / limit) });
});

// Generate post-demo report
router.get("/demos/:demoId/report", async (req: AuthenticatedRequest, res: Response) => {
  const events = await EventModel.find({ demoId: req.params.demoId }).sort({ timestamp: 1 });
  if (events.length === 0) throw new AppError(404, "NOT_FOUND", "No events for demo");
  
  const demo = events[0];
  
  const questions = events.filter(e => e.eventType === "QUESTION_ASKED");
  const unanswered = events.filter(e => e.eventType === "QUESTION_UNANSWERED");
  const featuresDemoed = [...new Set(events.filter(e => e.eventType === "FEATURE_DEMONSTRATED").map(e => e.featureId).filter(Boolean))];
  const pagesVisited = [...new Set(events.filter(e => e.eventType === "PAGE_VISITED").map(e => e.pageUrl).filter(Boolean))];
  const handoffs = events.filter(e => e.eventType === "HANDOFF_REQUESTED");
  const confusionSignals = events.filter(e => e.eventType === "CONFUSION_SIGNAL");
  const actionFailures = events.filter(e => e.eventType === "ACTION_FAILED");
  
  const report = {
    demoSummary: `Demo ${req.params.demoId} with ${events.length} events`,
    prospectInterests: featuresDemoed,
    featuresDemonstrated: featuresDemoed,
    questions: questions.map(q => ({ question: q.metadata.question, answered: !unanswered.some(u => u.metadata.questionId === q.eventId) })),
    unansweredQuestions: unanswered.map(u => u.metadata.question),
    confusionAreas: confusionSignals.map(c => c.metadata.area),
    humanInterventions: handoffs.map(h => ({ reason: h.metadata.reason, specialist: h.metadata.specialist })),
    suggestedFollowUps: unanswered.map(u => `Follow up on: ${u.metadata.question}`),
    productImprovementSuggestions: actionFailures.map(f => `Fix: ${f.metadata.action} on ${f.pageUrl}`),
  };
  
  res.json(report);
});

// Aggregate analytics
router.get("/summary", async (req: AuthenticatedRequest, res: Response) => {
  const from = req.query.from ? new Date(req.query.from as string) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const to = req.query.to ? new Date(req.query.to as string) : new Date();
  
  const match = { timestamp: { $gte: from, $lte: to } };
  
  const [
    totalDemos,
    totalEvents,
    topFeatures,
    topQuestions,
    handoffReasons,
    avgDuration,
  ] = await Promise.all([
    EventModel.distinct("demoId", match).then(arr => arr.length),
    EventModel.countDocuments(match),
    EventModel.aggregate([
      { $match: { ...match, eventType: "FEATURE_DEMONSTRATED", featureId: { $ne: null } } },
      { $group: { _id: "$featureId", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 10 },
    ]),
    EventModel.aggregate([
      { $match: { ...match, eventType: "QUESTION_ASKED" } },
      { $group: { _id: "$metadata.question", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 10 },
    ]),
    EventModel.aggregate([
      { $match: { ...match, eventType: "HANDOFF_REQUESTED" } },
      { $group: { _id: "$metadata.reason", count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    EventModel.aggregate([
      { $match: { ...match, eventType: { $in: ["DEMO_STARTED", "DEMO_ENDED"] } } },
      { $group: { _id: "$demoId", start: { $first: "$timestamp" }, end: { $last: "$timestamp" } } },
      { $project: { duration: { $subtract: ["$end", "$start"] } } },
      { $group: { _id: null, avgDuration: { $avg: "$duration" } } },
    ]),
  ]);
  
  res.json({
    totalDemos,
    totalEvents,
    topFeatures,
    topQuestions,
    handoffReasons,
    averageDemoDurationMs: avgDuration[0]?.avgDuration || 0,
    period: { from, to },
  });
});

export { router as analyticsRouter };