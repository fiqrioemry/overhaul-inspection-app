import { Hono } from "hono";
import { protect } from "@/middlewares/auth.middleware";
import { requirePermission } from "@/middlewares/permission.middleware";
import { PERMISSIONS } from "@/config/constant/permission.constant";
import { TankProcessController as ctrl } from "@/modules/tank-processes/tank-process.controller";

const tankProcesses = new Hono();

tankProcesses.get("/:id", protect, requirePermission(PERMISSIONS.PROCESS_READ), ctrl.getProcessById);
tankProcesses.patch("/:id/status", protect, requirePermission(PERMISSIONS.PROCESS_UPDATE), ctrl.updateStatus);
// Direct-completion shortcut — reuses the same PROCESS_UPDATE policy as the normal "Complete Process" action.
tankProcesses.patch("/:id/complete", protect, requirePermission(PERMISSIONS.PROCESS_UPDATE), ctrl.completeDirect);
tankProcesses.patch("/:id/dates", protect, requirePermission(PERMISSIONS.PROCESS_UPDATE), ctrl.updateDates);
tankProcesses.get("/:id/eligibility", protect, requirePermission(PERMISSIONS.PROCESS_READ), ctrl.getEligibility);
tankProcesses.delete("/:id", protect, requirePermission(PERMISSIONS.PROCESS_DELETE), ctrl.deleteProcess);

export default tankProcesses;
