// Agent tool contracts for MetaMate AI agent
import { z } from "zod";
import type { ActionResult, BrowserActionType } from "@metamate/shared-types";

// ============================================
// Browser Tool Definitions (Validated Actions Only)
// ============================================

export const GetCurrentPageParamsSchema = z.object({});
export type GetCurrentPageParams = z.infer<typeof GetCurrentPageParamsSchema>;

export const InspectVisiblePageParamsSchema = z.object({});
export type InspectVisiblePageParams = z.infer<typeof InspectVisiblePageParamsSchema>;

export const FindElementParamsSchema = z.object({
  selector: z.string().min(1),
  description: z.string().optional(),
});
export type FindElementParams = z.infer<typeof FindElementParamsSchema>;

export const NavigateToPageParamsSchema = z.object({
  url: z.string().url(),
  waitUntil: z.enum(["load", "domcontentloaded", "networkidle"]).default("networkidle"),
});
export type NavigateToPageParams = z.infer<typeof NavigateToPageParamsSchema>;

export const ClickElementParamsSchema = z.object({
  selector: z.string().min(1),
  description: z.string().optional(),
  waitForNavigation: z.boolean().default(false),
});
export type ClickElementParams = z.infer<typeof ClickElementParamsSchema>;

export const ScrollPageParamsSchema = z.object({
  direction: z.enum(["up", "down", "top", "bottom"]).default("down"),
  pixels: z.number().int().optional(),
});
export type ScrollPageParams = z.infer<typeof ScrollPageParamsSchema>;

export const CaptureScreenshotParamsSchema = z.object({
  fullPage: z.boolean().default(true),
  description: z.string().optional(),
});
export type CaptureScreenshotParams = z.infer<typeof CaptureScreenshotParamsSchema>;

export const VerifyActionParamsSchema = z.object({
  actionId: z.string().uuid(),
  expectedUrl: z.string().url().optional(),
  expectedContent: z.string().optional(),
});
export type VerifyActionParams = z.infer<typeof VerifyActionParamsSchema>;

export const GetBrowserStatusParamsSchema = z.object({});
export type GetBrowserStatusParams = z.infer<typeof GetBrowserStatusParamsSchema>;

// ============================================
// Tool Registry
// ============================================

export const BrowserToolSchemas = {
  getCurrentPage: { params: GetCurrentPageParamsSchema, description: "Get current page URL and basic info" },
  inspectVisiblePage: { params: InspectVisiblePageParamsSchema, description: "Get visible page elements (headings, buttons, links, forms)" },
  findElement: { params: FindElementParamsSchema, description: "Find element by CSS selector with description" },
  navigateToPage: { params: NavigateToPageParamsSchema, description: "Navigate to a URL within allowed domains" },
  clickElement: { params: ClickElementParamsSchema, description: "Click an element by selector" },
  scrollPage: { params: ScrollPageParamsSchema, description: "Scroll the page" },
  captureScreenshot: { params: CaptureScreenshotParamsSchema, description: "Capture page screenshot" },
  verifyAction: { params: VerifyActionParamsSchema, description: "Verify previous action result" },
  getBrowserStatus: { params: GetBrowserStatusParamsSchema, description: "Get browser session status" },
} as const;

export type BrowserToolName = keyof typeof BrowserToolSchemas;

export const AllBrowserToolNames: BrowserToolName[] = [
  "getCurrentPage",
  "inspectVisiblePage",
  "findElement",
  "navigateToPage",
  "clickElement",
  "scrollPage",
  "captureScreenshot",
  "verifyAction",
  "getBrowserStatus",
];

// ============================================
// Product Knowledge Tools
// ============================================

export const SearchFeaturesParamsSchema = z.object({
  query: z.string().min(1),
  limit: z.number().int().min(1).max(20).default(10),
});
export type SearchFeaturesParams = z.infer<typeof SearchFeaturesParamsSchema>;

export const GetFeatureDetailsParamsSchema = z.object({
  featureId: z.string(),
});
export type GetFeatureDetailsParams = z.infer<typeof GetFeatureDetailsParamsSchema>;

export const GetWorkflowsForFeatureParamsSchema = z.object({
  featureId: z.string(),
});
export type GetWorkflowsForFeatureParams = z.infer<typeof GetWorkflowsForFeatureParamsSchema>;

export const GetPageObservationParamsSchema = z.object({
  pageUrl: z.string().url(),
});
export type GetPageObservationParams = z.infer<typeof GetPageObservationParamsSchema>;

export const KnowledgeToolSchemas = {
  searchFeatures: { params: SearchFeaturesParamsSchema, description: "Search product features by query" },
  getFeatureDetails: { params: GetFeatureDetailsParamsSchema, description: "Get detailed feature information with evidence" },
  getWorkflowsForFeature: { params: GetWorkflowsForFeatureParamsSchema, description: "Get workflows associated with a feature" },
  getPageObservation: { params: GetPageObservationParamsSchema, description: "Get page observation data" },
} as const;

export type KnowledgeToolName = keyof typeof KnowledgeToolSchemas;

// ============================================
// Demo Planning Tools
// ============================================

export const CreateDemoPlanParamsSchema = z.object({
  goal: z.string().min(1),
  prospectContext: z.string().optional(),
});
export type CreateDemoPlanParams = z.infer<typeof CreateDemoPlanParamsSchema>;

export const ExecuteDemoStepParamsSchema = z.object({
  stepId: z.string(),
  action: z.string(),
  target: z.string(),
  reason: z.string(),
  expectedResult: z.string(),
  verificationCondition: z.string(),
});
export type ExecuteDemoStepParams = z.infer<typeof ExecuteDemoStepParamsSchema>;

export const ReplanDemoParamsSchema = z.object({
  currentStep: z.string().optional(),
  newGoal: z.string().optional(),
  prospectFeedback: z.string().optional(),
});
export type ReplanDemoParams = z.infer<typeof ReplanDemoParamsSchema>;

export const PlanningToolSchemas = {
  createDemoPlan: { params: CreateDemoPlanParamsSchema, description: "Create a demonstration plan from a goal" },
  executeDemoStep: { params: ExecuteDemoStepParamsSchema, description: "Execute a single demonstration step" },
  replanDemo: { params: ReplanDemoParamsSchema, description: "Replan demonstration based on new information" },
} as const;

export type PlanningToolName = keyof typeof PlanningToolSchemas;

// ============================================
// Handoff Tools
// ============================================

export const RequestHandoffParamsSchema = z.object({
  prospectQuestion: z.string().min(1),
  reason: z.string().min(1),
  productContext: z.string().min(1),
  currentPage: z.string().url().optional(),
  conversationSummary: z.string().min(1),
  suggestedSpecialistRole: z.string().min(1),
  evidenceReviewed: z.array(z.string()).default([]),
});
export type RequestHandoffParams = z.infer<typeof RequestHandoffParamsSchema>;

export const HandoffToolSchemas = {
  requestHandoff: { params: RequestHandoffParamsSchema, description: "Request human specialist handoff" },
} as const;

export type HandoffToolName = keyof typeof HandoffToolSchemas;

// ============================================
// All Tool Definitions for LLM
// ============================================

export function getAllToolDefinitions() {
  const tools: Array<{
    name: string;
    description: string;
    parameters: z.ZodSchema;
  }> = [];

  for (const [name, { params, description }] of Object.entries(BrowserToolSchemas)) {
    tools.push({ name, description, parameters: params });
  }
  for (const [name, { params, description }] of Object.entries(KnowledgeToolSchemas)) {
    tools.push({ name, description, parameters: params });
  }
  for (const [name, { params, description }] of Object.entries(PlanningToolSchemas)) {
    tools.push({ name, description, parameters: params });
  }
  for (const [name, { params, description }] of Object.entries(HandoffToolSchemas)) {
    tools.push({ name, description, parameters: params });
  }

  return tools;
}