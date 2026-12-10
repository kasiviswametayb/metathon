// Agent Worker error handler
import { Request, Response, NextFunction } from "express";
import { ZodError } from "zod";
import pino from "pino";

const logger = pino({ name: "error-handler" });

export class AppError extends Error {
  constructor(public statusCode: number, public code: string, message: string, public details?: unknown) {
    super(message);
    this.name = "AppError";
  }
}

export function errorHandler(err: Error, req: Request, res: Response, next: NextFunction) {
  const reqId = (req as any).logger?.bindings?.reqId || "unknown";
  
  if (err instanceof ZodError) {
    logger.warn({ reqId, errors: err.errors }, "Validation error");
    return res.status(400).json({ error: "Validation failed", code: "VALIDATION_ERROR", details: err.errors.map(e => ({ path: e.path.join("."), message: e.message })) });
  }
  
  if (err instanceof AppError) {
    logger.warn({ reqId, code: err.code, status: err.statusCode }, err.message);
    return res.status(err.statusCode).json({ error: err.message, code: err.code, details: err.details });
  }
  
  logger.error({ reqId, err: err.message, stack: err.stack }, "Unhandled error");
  res.status(500).json({ error: "Internal server error", code: "INTERNAL_ERROR" });
}