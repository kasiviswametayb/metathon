// Product intelligence domain models for MetaMate
import { z } from "zod";
import type { ProductIntelligence, Feature, Workflow, PageObservation } from "@metamate/shared-types";

// ============================================
// Intelligence Layer Interfaces
// ============================================

export interface IProductIntelligenceStore {
  // Product overview
  getOverview(productId: string): Promise<ProductIntelligence | null>;
  saveOverview(intelligence: ProductIntelligence): Promise<void>;
  
  // Feature registry
  getFeatures(productId: string): Promise<Feature[]>;
  getFeature(productId: string, featureId: string): Promise<Feature | null>;
  searchFeatures(productId: string, query: string, limit?: number): Promise<Feature[]>;
  saveFeatures(productId: string, features: Feature[]): Promise<void>;
  
  // Page registry
  getPages(productId: string): Promise<PageObservation[]>;
  getPage(productId: string, pageUrl: string): Promise<PageObservation | null>;
  savePages(productId: string, pages: PageObservation[]): Promise<void>;
  
  // Workflow registry
  getWorkflows(productId: string): Promise<Workflow[]>;
  getWorkflowsForFeature(productId: string, featureId: string): Promise<Workflow[]>;
  saveWorkflows(productId: string, workflows: Workflow[]): Promise<void>;
  
  // Evidence registry
  getEvidence(productId: string, evidenceIds: string[]): Promise<Array<{ evidenceId: string; data: unknown }>>;
  saveEvidence(productId: string, evidence: Array<{ evidenceId: string; data: unknown }>): Promise<void>;
  
  // Versioning
  getVersion(productId: string): Promise<number>;
  createSnapshot(productId: string, demoId: string): Promise<ProductIntelligence>;
  getSnapshot(demoId: string): Promise<ProductIntelligence | null>;
}

// ============================================
// Retrieval Service
// ============================================

export interface IRetrievalService {
  // Intent-based retrieval
  retrieveForQuestion(productId: string, question: string): Promise<{
    features: Feature[];
    pages: PageObservation[];
    workflows: Workflow[];
    evidence: Array<{ evidenceId: string; data: unknown }>;
    confidence: number;
    hasSufficientEvidence: boolean;
  }>;
  
  // Feature-based retrieval
  retrieveForFeature(productId: string, featureId: string): Promise<{
    feature: Feature | null;
    pages: PageObservation[];
    workflows: Workflow[];
    evidence: Array<{ evidenceId: string; data: unknown }>;
  }>;
  
  // Workflow-based retrieval
  retrieveForWorkflow(productId: string, workflowId: string): Promise<{
    workflow: Workflow | null;
    pages: PageObservation[];
    features: Feature[];
  }>;
}

// ============================================
// Confidence Scoring
// ============================================

export function calculateConfidence(evidenceCount: number, verificationStatus: "OBSERVED" | "INFERRED" | "UNVERIFIED"): number {
  const baseScore = verificationStatus === "OBSERVED" ? 0.8 : verificationStatus === "INFERRED" ? 0.5 : 0.2;
  const evidenceBonus = Math.min(evidenceCount * 0.1, 0.2);
  return Math.min(baseScore + evidenceBonus, 1.0);
}

export function isSufficientEvidence(confidence: number, threshold = 0.6): boolean {
  return confidence >= threshold;
}

// ============================================
// Intelligence Builder (from exploration results)
// ============================================

export interface ExplorationResult {
  productId: string;
  pages: PageObservation[];
  geminiAnalysis: {
    productOverview: string;
    targetUsers: string[];
    features: Array<{
      name: string;
      description: string;
      pageUrls: string[];
      confidence: number;
      verificationStatus: "OBSERVED" | "INFERRED" | "UNVERIFIED";
    }>;
    workflows: Array<{
      name: string;
      description: string;
      steps: Array<{
        name: string;
        description: string;
        pageUrl: string;
        action: string;
        selector?: string;
        expectedResult: string;
      }>;
      category: string;
    }>;
    navigationGraph: Array<{ from: string; to: string; label: string }>;
    knownLimitations: string[];
    unverifiedAreas: string[];
  };
}

export function buildProductIntelligence(
  result: ExplorationResult,
  knowledgeVersion: number
): ProductIntelligence {
  const { productId, pages, geminiAnalysis } = result;
  
  // Build features with IDs
  const features: Feature[] = geminiAnalysis.features.map((f, i) => ({
    featureId: `feat-${productId.slice(0, 8)}-${i}`,
    name: f.name,
    description: f.description,
    pageIds: f.pageUrls,
    workflowIds: [], // Will be populated after workflows
    evidenceIds: f.pageUrls.map((url, idx) => `evidence-${productId.slice(0, 8)}-${url.replace(/[^a-z0-9]/gi, "")}-${idx}`),
    confidence: f.confidence,
    verificationStatus: f.verificationStatus,
  }));
  
  // Build workflows with IDs
  const workflows: Workflow[] = geminiAnalysis.workflows.map((w, i) => ({
    workflowId: `wf-${productId.slice(0, 8)}-${i}`,
    name: w.name,
    description: w.description,
    steps: w.steps.map((s, si) => ({
      stepId: `step-${productId.slice(0, 8)}-${i}-${si}`,
      name: s.name,
      description: s.description,
      pageUrl: s.pageUrl,
      action: s.action,
      selector: s.selector,
      expectedResult: s.expectedResult,
      verified: false,
    })),
    pageUrls: w.steps.map(s => s.pageUrl),
    category: w.category,
  }));
  
  // Link features to workflows
  for (const feature of features) {
    feature.workflowIds = workflows
      .filter(w => w.pageUrls.some(url => feature.pageIds.includes(url)))
      .map(w => w.workflowId);
  }
  
  // Build evidence from pages
  const evidence = pages.flatMap((page, pageIdx) => [
    {
      evidenceId: `evidence-${productId.slice(0, 8)}-${page.url.replace(/[^a-z0-9]/gi, "")}-${pageIdx}`,
      type: "DOM_SNAPSHOT" as const,
      url: page.url,
      description: `Page observation: ${page.title}`,
      timestamp: page.timestamp,
    },
    ...(page.screenshotPath ? [{
      evidenceId: `evidence-${productId.slice(0, 8)}-${page.url.replace(/[^a-z0-9]/gi, "")}-screenshot`,
      type: "SCREENSHOT" as const,
      url: page.url,
      description: `Screenshot of ${page.title}`,
      timestamp: page.timestamp,
    }] : []),
  ]);
  
  return {
    productId,
    productOverview: geminiAnalysis.productOverview,
    targetUsers: geminiAnalysis.targetUsers,
    features,
    pages,
    workflows,
    navigationGraph: geminiAnalysis.navigationGraph,
    knownLimitations: geminiAnalysis.knownLimitations,
    unverifiedAreas: geminiAnalysis.unverifiedAreas,
    evidence,
    explorationErrors: [],
    knowledgeVersion,
    generatedAt: new Date(),
  };
}