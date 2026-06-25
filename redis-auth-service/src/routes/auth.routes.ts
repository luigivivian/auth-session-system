import { Router } from "express";
import { asyncHandler } from "../lib/async-handler.js";
import * as auth from "../controllers/auth.controller.js";

const router = Router();

router.post("/login", asyncHandler(auth.login));
router.post("/logout", asyncHandler(auth.logout));

export default router;
