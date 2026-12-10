// Shared TypeScript types and Zod schemas for MetaMate
import { z } from "zod";

// ============================================
// Product Types
// ============================================

export const AuthenticationModeSchema = z.enum(["PUBLIC", "SANDBOX_LOGIN", "MANUAL_LOGIN_REQUIRED"]);
export type AuthenticationMode = z.infer<typeof AuthenticationModeSchema>;

export const ProductSchema = z.object({
  productId: z.string().uuid(),
  productName: z.string().min(1).max(200),
  productUrl: z.string().url(),
  description: z.string().max(2000).optional(),
  allowedDomains: z.array(z.string()).min(1),
  explorationStatus: z.enum(["PENDING", "IN_PROGRESS", "COMPLETED", "FAILED"]).default("PENDING"),
  authenticationMode: AuthenticationModeSchema.default("PUBLIC"),
  knowledgeVersion: z.number().int().default(1),
  createdAt: z.date().default(() => new Date()),
  updatedAt: z.date().default(() => new Date()),
});
export type Product = z.infer<typeof ProductSchema>;

export const CreateProductSchema = ProductSchema.omit({ productId: true, createdAt: true, updatedAt: true, explorationStatus: true, knowledgeVersion: true });
export type CreateProduct = z.infer<typeof CreateProductSchema>;

export const UpdateProductSchema = CreateProductSchema.partial();
export type UpdateProduct = z.infer<typeof UpdateProductSchema>;

// ============================================
// Exploration Types
// ============================================

export const PageObservationSchema = z.object({
  url: z.string().url(),
  title: z.string(),
  metaDescription: z.string().optional(),
  headings: z.array(z.string()),
  navigationLinks: z.array(z.string()),
  buttons: z.array(z.string()),
  forms: z.array(z.object({
    action: z.string().optional(),
    fields: z.array(z.string()),
  })),
  tables: z.array(z.string()),
  cards: z.array(z.string()),
  sections: z.array(z.string()),
  screenshotPath: z.string().optional(),
  timestamp: z.date().default(() => new Date()),
});
export type PageObservation = z.infer<typeof PageObservationSchema>;

export const WorkflowStepSchema = z.object({
  stepId: z.string(),
  name: z.string(),
  description: z.string(),
  pageUrl: z.string().url(),
  action: z.string(),
  selector: z.string().optional(),
  expectedResult: z.string(),
  verified: z.boolean().default(false),
});
export type WorkflowStep = z.infer<typeof WorkflowStepSchema>;

export const WorkflowSchema = z.object({
  workflowId: z.string(),
  name: z.string(),
  description: z.string(),
  steps: z.array(WorkflowStepSchema),
  pageUrls: z.array(z.string().url()),
  category: z.string(),
});
export type Workflow = z.infer<typeof WorkflowSchema>;

export const FeatureSchema = z.object({
  featureId: z.string(),
  name: z.string(),
  description: z.string(),
  pageIds: z.array(z.string()),
  workflowIds: z.array(z.string()),
  evidenceIds: z.array(z.string()),
  confidence: z.number().min(0).max(1),
  verificationStatus: z.enum(["OBSERVED", "INFERRED", "UNVERIFIED"]),
});
export type Feature = z.infer<typeof FeatureSchema>;

export const ProductIntelligenceSchema = z.object({
  productId: z.string().uuid(),
  productOverview: z.string(),
  targetUsers: z.array(z.string()),
  features: z.array(FeatureSchema),
  pages: z.array(PageObservationSchema),
  workflows: z.array(WorkflowSchema),
  navigationGraph: z.array(z.object({
    from: z.string().url(),
    to: z.string().url(),
    label: z.string(),
  })),
  knownLimitations: z.array(z.string()),
  unverifiedAreas: z.array(z.string()),
  evidence: z.array(z.object({
    evidenceId: z.string(),
    type: z.enum(["SCREENSHOT", "DOM_SNAPSHOT", "NETWORK_LOG", "CONSOLE_LOG"]),
    url: z.string().url(),
    description: z.string(),
    timestamp: z.date(),
  })),
  explorationErrors: z.array(z.string()),
  knowledgeVersion: z.number().int(),
  generatedAt: z.date().default(() => new Date()),
});
export type ProductIntelligence = z.infer<typeof ProductIntelligenceSchema>;

// ============================================
// Demo Types
// ============================================

export const DemoStatusSchema = z.enum(["CREATED", "IN_PROGRESS", "COMPLETED", "FAILED", "CANCELLED"]);
export type DemoStatus = z.infer<typeof DemoStatusSchema>;

export const DemoSchema = z.object({
  demoId: z.string().uuid(),
  productId: z.string().uuid(),
  prospectName: z.string().optional(),
  prospectEmail: z.string().email().optional(),
  status: DemoStatusSchema.default("CREATED"),
  mode: z.enum(["AI_ONLY", "AI_WITH_HUMAN"]).default("AI_ONLY"),
  livekitRoomName: z.string(),
  livekitRoomSid: z.string().optional(),
  startedAt: z.date().optional(),
  endedAt: z.date().optional(),
  createdAt: z.date().default(() => new Date()),
  updatedAt: z.date().default(() => new Date()),
});
export type Demo = z.infer<typeof DemoSchema>;

export const CreateDemoSchema = DemoSchema.omit({ demoId: true, livekitRoomSid: true, startedAt: true, endedAt: true, createdAt: true, updatedAt: true });
export type CreateDemo = z.infer<typeof CreateDemoSchema>;

// ============================================
// Event Types (Analytics)
// ============================================

export const EventTypeSchema = z.enum([
  "DEMO_STARTED",
  "PROSPECT_JOINED",
  "AGENT_JOINED",
  "PAGE_VISITED",
  "FEATURE_DEMONSTRATED",
  "QUESTION_ASKED",
  "QUESTION_ANSWERED",
  "QUESTION_UNANSWERED",
  "WORKFLOW_STARTED",
  "WORKFLOW_COMPLETED",
  "ACTION_FAILED",
  "CONFUSION_SIGNAL",
  "HANDOFF_REQUESTED",
  "HUMAN_JOINED",
  "HANDOFF_COMPLETED",
  "DEMO_ENDED",
]);
export type EventType = z.infer<typeof EventTypeSchema>;

export const DemoEventSchema = z.object({
  eventId: z.string().uuid(),
  demoId: z.string().uuid(),
  timestamp: z.date().default(() => new Date()),
  eventType: EventTypeSchema,
  featureId: z.string().optional(),
  pageUrl: z.string().url().optional(),
  metadata: z.record(z.unknown()).default({}),
});
export type DemoEvent = z.infer<typeof DemoEventSchema>;

// ============================================
// Handoff Types
// ============================================

export const HandoffStatusSchema = z.enum([
  "REQUESTED",
  "ASSIGNED",
  "NOTIFIED",
  "ACCEPTED",
  "JOINED",
  "COMPLETED",
  "UNAVAILABLE",
  "CANCELLED",
]);
export type HandoffStatus = z.infer<typeof HandoffStatusSchema>;

export const HandoffSchema = z.object({
  handoffId: z.string().uuid(),
  demoId: z.string().uuid(),
  prospectQuestion: z.string(),
  reason: z.string(),
  productContext: z.string(),
  currentPage: z.string().url().optional(),
  conversationSummary: z.string(),
  suggestedSpecialistRole: z.string(),
  evidenceReviewed: z.array(z.string()),
  status: HandoffStatusSchema.default("REQUESTED"),
  assignedTo: z.string().optional(),
  requestedAt: z.date().default(() => new Date()),
  completedAt: z.date().optional(),
});
export type Handoff = z.infer<typeof HandoffSchema>;

// ============================================
// Browser Action Types
// ============================================

export const BrowserActionTypeSchema = z.enum([
  "getCurrentPage",
  "inspectVisiblePage",
  "findElement",
  "navigateToPage",
  "clickElement",
  "scrollPage",
  "captureScreenshot",
  "verifyAction",
  "getBrowserStatus",
]);
export type BrowserActionType = z.infer<typeof BrowserActionTypeSchema>;

export const BrowserActionSchema = z.object({
  actionId: z.string().uuid(),
  action: BrowserActionTypeSchema,
  params: z.record(z.unknown()),
  timestamp: z.date().default(() => new Date()),
});
export type BrowserAction = z.infer<typeof BrowserActionSchema>;

export const ActionResultSchema = z.object({
  success: z.boolean(),
  actionId: z.string().uuid(),
  action: BrowserActionTypeSchema,
  previousUrl: z.string().url().optional(),
  currentUrl: z.string().url().optional(),
  observedResult: z.string(),
  verified: z.boolean(),
  error: z.string().optional(),
  evidence: z.object({
    screenshotPath: z.string().optional(),
    domSnapshot: z.string().optional(),
    networkLogs: z.array(z.string()).optional(),
  }).optional(),
});
export type ActionResult = z.infer<typeof ActionResultSchema>;

// ============================================
// Health Check Types
// ============================================

export const HealthStatusSchema = z.enum(["healthy", "degraded", "unhealthy"]);
export type HealthStatus = z.infer<typeof HealthStatusSchema>;

export const HealthCheckSchema = z.object({
  status: HealthStatusSchema,
  timestamp: z.date().default(() => new Date()),
  service: z.string(),
  version: z.string(),
  dependencies: z.record(z.object({
    status: HealthStatusSchema,
    latencyMs: z.number().optional(),
    error: z.string().optional(),
  })).optional(),
});
export type HealthCheck = z.infer<typeof HealthCheckSchema>;

// ============================================
// User/Auth Types
// ============================================

export const UserRoleSchema = z.enum(["ADMIN", "DEMO_HOST", "SPECIALIST", "VIEWER"]);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const UserSchema = z.object({
  userId: z.string().uuid(),
  email: z.string().email(),
  name: z.string(),
  role: UserRoleSchema,
  createdAt: z.date().default(() => new Date()),
});
export type User = z.infer<typeof UserSchema>;

export const JWTPayloadSchema = z.object({
  userId: z.string().uuid(),
  email: z.string().email(),
  role: UserRoleSchema,
  iat: z.number(),
  exp: z.number(),
});
export type JWTPayload = z.infer<typeof JWTPayloadSchema>;

// ============================================
// LiveKit Types
// ============================================

export const LiveKitTokenSchema = z.object({
  token: z.string(),
  roomName: z.string(),
  participantName: z.string(),
  participantIdentity: z.string(),
  expiresAt: z.date(),
});
export type LiveKitToken = z.infer<typeof LiveKitTokenSchema>;