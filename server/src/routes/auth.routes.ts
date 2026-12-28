import { Router } from "express";
import {
  issueCsrfToken,
  login,
  loginSchema,
  logout,
  me,
  register,
  registerSchema,
} from "../controllers/auth.controller.js";
import { requireAuth } from "../middleware/auth.js";
import { csrfProtection } from "../middleware/csrf.js";
import { authRateLimit } from "../middleware/rate-limit.js";
import { validateBody } from "../middleware/validate.js";

export const authRouter = Router();

authRouter.use(csrfProtection);
authRouter.get("/csrf", issueCsrfToken);
authRouter.post("/register", authRateLimit, validateBody(registerSchema), register);
authRouter.post("/login", authRateLimit, validateBody(loginSchema), login);
authRouter.post("/logout", logout);
authRouter.get("/me", requireAuth, me);
