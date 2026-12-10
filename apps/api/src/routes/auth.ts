// Auth routes
import { Router, Response } from "express";
import { z } from "zod";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import pino from "pino";
import { AppError } from "../middleware/errorHandler.js";
import { generateToken } from "../middleware/auth.js";
import type { User, UserRole, JWTPayload } from "@metamate/shared-types";

const logger = pino({ name: "auth" });
const router = Router();

const userSchema = new mongoose.Schema<User>({
  userId: { type: String, required: true, unique: true },
  email: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ["ADMIN", "DEMO_HOST", "SPECIALIST", "VIEWER"], default: "DEMO_HOST" },
}, { timestamps: true });

const UserModel = mongoose.model<User>("User", userSchema);

const RegisterSchema = z.object({
  email: z.string().email(),
  name: z.string().min(1).max(100),
  password: z.string().min(8),
  role: z.enum(["ADMIN", "DEMO_HOST", "SPECIALIST", "VIEWER"]).optional(),
});

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

router.post("/register", async (req, res) => {
  const result = RegisterSchema.safeParse(req.body);
  if (!result.success) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid registration data", result.error.errors);
  }
  
  const existing = await UserModel.findOne({ email: result.data.email });
  if (existing) throw new AppError(409, "CONFLICT", "Email already registered");
  
  const passwordHash = await bcrypt.hash(result.data.password, 12);
  const user = new UserModel({
    userId: crypto.randomUUID(),
    email: result.data.email,
    name: result.data.name,
    passwordHash,
    role: result.data.role || "DEMO_HOST",
  });
  await user.save();
  
  const token = generateToken({ userId: user.userId, email: user.email, role: user.role });
  
  logger.info({ userId: user.userId }, "User registered");
  res.status(201).json({ user: { userId: user.userId, email: user.email, name: user.name, role: user.role }, token });
});

router.post("/login", async (req, res) => {
  const result = LoginSchema.safeParse(req.body);
  if (!result.success) {
    throw new AppError(400, "VALIDATION_ERROR", "Invalid login data", result.error.errors);
  }
  
  const user = await UserModel.findOne({ email: result.data.email });
  if (!user) throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  
  const valid = await bcrypt.compare(result.data.password, user.passwordHash);
  if (!valid) throw new AppError(401, "INVALID_CREDENTIALS", "Invalid email or password");
  
  const token = generateToken({ userId: user.userId, email: user.email, role: user.role });
  
  logger.info({ userId: user.userId }, "User logged in");
  res.json({ user: { userId: user.userId, email: user.email, name: user.name, role: user.role }, token });
});

router.get("/me", async (req: AuthenticatedRequest, res: Response) => {
  const user = await UserModel.findOne({ userId: req.user!.userId }).select("-passwordHash");
  if (!user) throw new AppError(404, "NOT_FOUND", "User not found");
  res.json(user);
});

export { router as authRouter };