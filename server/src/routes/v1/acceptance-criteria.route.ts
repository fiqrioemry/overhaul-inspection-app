import { Hono } from "hono";
import { protect } from "@/middlewares/auth.middleware";
import { requirePermission } from "@/middlewares/permission.middleware";
import { PERMISSIONS } from "@/config/constant/permission.constant";
import { AcceptanceCriteriaController as ctrl } from "@/modules/acceptance-criteria/acceptance-criteria.controller";

const criteria = new Hono();

criteria.post("/", protect, requirePermission(PERMISSIONS.ACCEPTANCE_CRITERIA_CREATE), ctrl.createCriteria);
criteria.get("/", protect, requirePermission(PERMISSIONS.ACCEPTANCE_CRITERIA_READ), ctrl.listCriteria);
criteria.get("/:id", protect, requirePermission(PERMISSIONS.ACCEPTANCE_CRITERIA_READ), ctrl.getCriteriaById);
criteria.patch("/:id", protect, requirePermission(PERMISSIONS.ACCEPTANCE_CRITERIA_UPDATE), ctrl.updateCriteria);
criteria.delete("/:id", protect, requirePermission(PERMISSIONS.ACCEPTANCE_CRITERIA_DELETE), ctrl.deleteCriteria);

// References of a criteria (a standard or drawing and its requirement)
criteria.post("/:id/references", protect, requirePermission(PERMISSIONS.ACCEPTANCE_CRITERIA_UPDATE), ctrl.createReference);
criteria.patch("/:id/references/:referenceId", protect, requirePermission(PERMISSIONS.ACCEPTANCE_CRITERIA_UPDATE), ctrl.updateReference);
criteria.delete("/:id/references/:referenceId", protect, requirePermission(PERMISSIONS.ACCEPTANCE_CRITERIA_UPDATE), ctrl.deleteReference);

// Field photos of a reference
criteria.post("/:id/references/:referenceId/photos", protect, requirePermission(PERMISSIONS.ACCEPTANCE_CRITERIA_UPDATE), ctrl.uploadPhotos);
criteria.patch("/:id/references/:referenceId/photos/:photoId", protect, requirePermission(PERMISSIONS.ACCEPTANCE_CRITERIA_UPDATE), ctrl.updatePhoto);
criteria.delete("/:id/references/:referenceId/photos/:photoId", protect, requirePermission(PERMISSIONS.ACCEPTANCE_CRITERIA_UPDATE), ctrl.deletePhoto);

export default criteria;
