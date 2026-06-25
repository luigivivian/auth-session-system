import { Router } from "express";
import { asyncHandler } from "../lib/async-handler.js";
import * as users from "../controllers/users.controller.js";

const router = Router();

router.post("/", asyncHandler(users.create));
router.patch("/:id", asyncHandler(users.updateName));
router.delete("/:id", asyncHandler(users.remove));
router.post("/:id/role", asyncHandler(users.setRole));
router.post("/:id/permissions", asyncHandler(users.setPermissions));

export default router;
