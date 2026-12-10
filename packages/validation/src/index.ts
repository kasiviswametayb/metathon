// Shared validation utilities for MetaMate
import { z } from "zod";

// ============================================
// URL Validation (SSRF Prevention)
// ============================================

const PRIVATE_IP_RANGES = [
  /^127\./,           // Loopback
  /^10\./,            // Private Class A
  /^172\.(1[6-9]|2[0-9]|3[0-1])\./,  // Private Class B
  /^192\.168\./,      // Private Class C
  /^169\.254\./,      // Link-local
  /^::1$/,            // IPv6 loopback
  /^fc00:/,           // IPv6 unique local
  /^fe80:/,           // IPv6 link-local
];

const CLOUD_METADATA_IPS = [
  "169.254.169.254",  // AWS/GCP/Azure metadata
];

const BLOCKED_HOSTNAMES = [
  "localhost",
  "metadata.google.internal",
  "metadata.aws.internal",
  "169.254.169.254",
];

export function isPrivateIp(hostname: string): boolean {
  return PRIVATE_IP_RANGES.some((regex) => regex.test(hostname)) ||
         CLOUD_METADATA_IPS.includes(hostname) ||
         BLOCKED_HOSTNAMES.includes(hostname.toLowerCase());
}

export function validateUrlSecurity(url: string, allowedDomains: string[]): { valid: boolean; error?: string } {
  try {
    const parsed = new URL(url);
    
    // Block non-http(s) protocols
    if (!["http:", "https:"].includes(parsed.protocol)) {
      return { valid: false, error: "Only HTTP/HTTPS protocols allowed" };
    }
    
    // Block file:// and data: URLs
    if (parsed.protocol === "file:" || parsed.protocol === "data:") {
      return { valid: false, error: "File and data URLs are not allowed" };
    }
    
    // Check hostname against private IPs and cloud metadata
    if (isPrivateIp(parsed.hostname)) {
      return { valid: false, error: "Access to private/internal IPs is blocked" };
    }
    
    // Check against allowed domains
    const isAllowed = allowedDomains.some((domain) => {
      if (domain.startsWith("*.")) {
        const suffix = domain.slice(2);
        return parsed.hostname === suffix || parsed.hostname.endsWith("." + suffix);
      }
      return parsed.hostname === domain || parsed.hostname.endsWith("." + domain);
    });
    
    if (!isAllowed) {
      return { valid: false, error: `Domain ${parsed.hostname} not in allowed list` };
    }
    
    return { valid: true };
  } catch {
    return { valid: false, error: "Invalid URL format" };
  }
}

export async function validateUrlWithDns(url: string, allowedDomains: string[]): Promise<{ valid: boolean; error?: string }> {
  const initialCheck = validateUrlSecurity(url, allowedDomains);
  if (!initialCheck.valid) return initialCheck;
  
  try {
    const parsed = new URL(url);
    // In production, do actual DNS resolution here
    // For hackathon, we trust the initial check
    return { valid: true };
  } catch {
    return { valid: false, error: "DNS resolution failed" };
  }
}

// ============================================
// Common Validation Schemas
// ============================================

export const PaginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const IdParamSchema = z.object({
  id: z.string().uuid(),
});

export const DateRangeSchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

// ============================================
// Validation Helper
// ============================================

export function validate<T>(schema: z.ZodSchema<T>, data: unknown): { success: true; data: T } | { success: false; errors: z.ZodError } {
  const result = schema.safeParse(data);
  if (result.success) {
    return { success: true, data: result.data };
  }
  return { success: false, errors: result.error };
}

export function validateOrThrow<T>(schema: z.ZodSchema<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new Error(`Validation failed: ${result.error.errors.map(e => `${e.path.join(".")}: ${e.message}`).join(", ")}`);
  }
  return result.data;
}