import { Router } from "express";
import { internalAuth } from "../middleware/internal-auth.js";
import authRoutes from "./auth.routes.js";
import usersRoutes from "./users.routes.js";

// Everything under /internal requires the shared token (applied once here).
const internal = Router();
internal.use(internalAuth);
internal.use("/", authRoutes); //        /internal/login, /internal/logout
internal.use("/users", usersRoutes); //  /internal/users[...]

const router = Router();
router.use("/internal", internal);

export default router;
