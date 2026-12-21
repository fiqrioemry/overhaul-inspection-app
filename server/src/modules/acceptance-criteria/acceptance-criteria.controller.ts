import { Context } from "hono";
import { responseCreated, responseOK } from "@/utils/response";
import { AcceptanceCriteriaService } from "@/modules/acceptance-criteria/acceptance-criteria.service";
import { AcceptanceReferencePhotoService } from "@/modules/acceptance-criteria/acceptance-reference-photo.service";
import {
  createAcceptanceCriteriaRequest,
  createAcceptanceReferenceRequest,
  listAcceptanceCriteriaQuery,
  updateAcceptanceCriteriaRequest,
  updateAcceptancePhotoRequest,
  updateAcceptanceReferenceRequest,
} from "@/modules/acceptance-criteria/acceptance-criteria.schema";
import { acceptanceCriteriaSuccessMessage as message } from "@/config/constant/acceptance-criteria.constant";

function extractPhotos(body: Record<string, unknown>): File[] {
  const raw = body["photos"];
  if (!raw) return [];
  return (Array.isArray(raw) ? raw : [raw]).filter((f): f is File => f instanceof File);
}

export class AcceptanceCriteriaController {
  // Criteria
  static async createCriteria(c: Context) {
    const request = createAcceptanceCriteriaRequest.parse(await c.req.json());
    const criteria = await AcceptanceCriteriaService.createCriteria(request);
    return responseCreated(c, message.CREATE_CRITERIA, criteria);
  }

  static async listCriteria(c: Context) {
    const query = listAcceptanceCriteriaQuery.parse(c.req.query());
    const result = await AcceptanceCriteriaService.listCriteria(query);
    return responseOK(c, message.GET_CRITERIA_LIST, result.data, result.meta);
  }

  static async getCriteriaById(c: Context) {
    const criteria = await AcceptanceCriteriaService.getCriteriaById(c.req.param("id"));
    return responseOK(c, message.GET_CRITERIA, criteria);
  }

  static async updateCriteria(c: Context) {
    const request = updateAcceptanceCriteriaRequest.parse(await c.req.json());
    const criteria = await AcceptanceCriteriaService.updateCriteria(c.req.param("id"), request);
    return responseOK(c, message.UPDATE_CRITERIA, criteria);
  }

  static async deleteCriteria(c: Context) {
    await AcceptanceCriteriaService.deleteCriteria(c.req.param("id"));
    return responseOK(c, message.DELETE_CRITERIA);
  }

  // References
  static async createReference(c: Context) {
    const request = createAcceptanceReferenceRequest.parse(await c.req.json());
    const reference = await AcceptanceCriteriaService.createReference(c.req.param("id"), request);
    return responseCreated(c, message.CREATE_REFERENCE, reference);
  }

  static async updateReference(c: Context) {
    const request = updateAcceptanceReferenceRequest.parse(await c.req.json());
    const reference = await AcceptanceCriteriaService.updateReference(c.req.param("id"), c.req.param("referenceId"), request);
    return responseOK(c, message.UPDATE_REFERENCE, reference);
  }

  static async deleteReference(c: Context) {
    await AcceptanceCriteriaService.deleteReference(c.req.param("id"), c.req.param("referenceId"));
    return responseOK(c, message.DELETE_REFERENCE);
  }

  // Photos
  static async uploadPhotos(c: Context) {
    const body = await c.req.parseBody({ all: true });
    const photos = await AcceptanceReferencePhotoService.upload(c, c.req.param("id"), c.req.param("referenceId"), extractPhotos(body), c.get("user").id);
    return responseCreated(c, message.UPLOAD_PHOTOS, photos);
  }

  static async updatePhoto(c: Context) {
    const request = updateAcceptancePhotoRequest.parse(await c.req.json());
    const photo = await AcceptanceReferencePhotoService.updateCaption(c.req.param("id"), c.req.param("referenceId"), c.req.param("photoId"), request);
    return responseOK(c, message.UPDATE_PHOTO, photo);
  }

  static async deletePhoto(c: Context) {
    await AcceptanceReferencePhotoService.remove(c.req.param("id"), c.req.param("referenceId"), c.req.param("photoId"));
    return responseOK(c, message.DELETE_PHOTO);
  }
}
