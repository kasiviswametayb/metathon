// Products CRUD routes with SSRF protection
import { Router, Response } from "express";
import { z } from "zod";
import mongoose from "mongoose";
import pino from "pino";
import { Product, ProductSchema, CreateProductSchema, UpdateProductSchema } from "@metamate/shared-types";
import { validateUrlWithDns } from "@metamate/validation";
import { AppError, AuthenticatedRequest } from "../middleware/errorHandler.js";

const logger = pino({ name: "products" });
const router = Router();

// Product model
const productSchema = new mongoose.Schema<Product>({
  productId: { type: String, required: true, unique: true },
  productName: { type: String, required: true },
  productUrl: { type: String, required: true },
  description: String,
  allowedDomains: [{ type: String, required: true }],
  explorationStatus: { type: String, enum: ["PENDING", "IN_PROGRESS", "COMPLETED", "FAILED"], default: "PENDING" },
  authenticationMode: { type: String, enum: ["PUBLIC", "SANDBOX_LOGIN", "MANUAL_LOGIN_REQUIRED"], default: "PUBLIC" },
  knowledgeVersion: { type: Number, default: 1 },
}, { timestamps: true });

const ProductModel = mongoose.model<Product>("Product", productSchema);

// Validation middleware
const validateCreate = async (req: AuthenticatedRequest, res: Response, next: Function) => {
  const result = CreateProductSchema.safeParse(req.body);
  if (!result.success) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid product data", result.error.errors);
  }
  
  // SSRF protection: validate URL against allowed domains
  const urlCheck = await validateUrlWithDns(result.data.productUrl, result.data.allowedDomains);
  if (!urlCheck.valid) {
    throw new AppError(400, "SSRF_BLOCKED", urlCheck.error || "URL validation failed");
  }
  
  req.body = result.data;
  next();
};

const validateUpdate = async (req: AuthenticatedRequest, res: Response, next: Function) => {
  const result = UpdateProductSchema.safeParse(req.body);
  if (!result.success) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid product data", result.error.errors);
  }
  
  // If URL or domains changed, re-validate
  if (result.data.productUrl || result.data.allowedDomains) {
    const product = await ProductModel.findOne({ productId: req.params.id });
    if (!product) throw new AppError(404, "NOT_FOUND", "Product not found");
    
    const url = result.data.productUrl || product.productUrl;
    const domains = result.data.allowedDomains || product.allowedDomains;
    
    const urlCheck = await validateUrlWithDns(url, domains);
    if (!urlCheck.valid) {
      throw new AppError(400, "SSRF_BLOCKED", urlCheck.error || "URL validation failed");
    }
  }
  
  req.body = result.data;
  next();
};

// Routes
router.post("/", validateCreate, async (req: AuthenticatedRequest, res: Response) => {
  const product = new ProductModel({
    ...req.body,
    productId: crypto.randomUUID(),
  });
  await product.save();
  logger.info({ productId: product.productId }, "Product created");
  res.status(201).json(product);
});

router.get("/", async (req: AuthenticatedRequest, res: Response) => {
  const page = parseInt(req.query.page as string) || 1;
  const limit = parseInt(req.query.limit as string) || 20;
  const skip = (page - 1) * limit;
  
  const [products, total] = await Promise.all([
    ProductModel.find().sort({ createdAt: -1 }).skip(skip).limit(limit),
    ProductModel.countDocuments(),
  ]);
  
  res.json({ products, total, page, limit, totalPages: Math.ceil(total / limit) });
});

router.get("/:id", async (req: AuthenticatedRequest, res: Response) => {
  const product = await ProductModel.findOne({ productId: req.params.id });
  if (!product) throw new AppError(404, "NOT_FOUND", "Product not found");
  res.json(product);
});

router.patch("/:id", validateUpdate, async (req: AuthenticatedRequest, res: Response) => {
  const product = await ProductModel.findOneAndUpdate(
    { productId: req.params.id },
    { ...req.body, updatedAt: new Date() },
    { new: true }
  );
  if (!product) throw new AppError(404, "NOT_FOUND", "Product not found");
  logger.info({ productId: product.productId }, "Product updated");
  res.json(product);
});

router.delete("/:id", async (req: AuthenticatedRequest, res: Response) => {
  const product = await ProductModel.findOneAndDelete({ productId: req.params.id });
  if (!product) throw new AppError(404, "NOT_FOUND", "Product not found");
  logger.info({ productId: req.params.id }, "Product deleted");
  res.status(204).send();
});

// Trigger exploration
router.post("/:id/explore", async (req: AuthenticatedRequest, res: Response) => {
  const product = await ProductModel.findOne({ productId: req.params.id });
  if (!product) throw new AppError(404, "NOT_FOUND", "Product not found");
  
  if (product.explorationStatus === "IN_PROGRESS") {
    throw new AppError(409, "CONFLICT", "Exploration already in progress");
  }
  
  product.explorationStatus = "IN_PROGRESS";
  await product.save();
  
  // Trigger browser worker exploration (async)
  const browserUrl = process.env.BROWSER_WORKER_URL || "http://localhost:3003";
  try {
    await fetch(`${browserUrl}/api/explore`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        productId: product.productId,
        productUrl: product.productUrl,
        allowedDomains: product.allowedDomains,
        authenticationMode: product.authenticationMode,
      }),
    });
  } catch (error) {
    logger.error({ err: error, productId: product.productId }, "Failed to trigger exploration");
    product.explorationStatus = "FAILED";
    await product.save();
    throw new AppError(500, "EXPLORATION_FAILED", "Failed to start exploration");
  }
  
  res.json({ status: "started", productId: product.productId });
});

export { router as productsRouter };