import { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { responseCreated, responseOK } from "@/utils/response";
import { ReferenceDocumentService } from "@/modules/reference-documents/reference-document.service";
import { createReferenceDocumentRequest, updateReferenceDocumentRequest, listReferenceDocumentsQuery } from "@/modules/reference-documents/reference-document.schema";
import { referenceDocumentSuccessMessage } from "@/config/constant/reference-document.constant";

// Create and update are multipart/form-data: `name` and `file`.
async function parseForm(c: Context) {
  if (!(c.req.header("content-type") ?? "").includes("multipart/form-data")) {
    throw new HTTPException(415, { message: "Send the document as multipart/form-data with `name` and `file`", cause: "MULTIPART_REQUIRED" });
  }
  const body = await c.req.parseBody();
  const file = body["file"] instanceof File ? body["file"] : undefined;
  return { name: typeof body["name"] === "string" ? body["name"] : undefined, file };
}

export class ReferenceDocumentController {
  static async createDocument(c: Context) {
    const { name, file } = await parseForm(c);
    const request = createReferenceDocumentRequest.parse({ name });
    const doc = await ReferenceDocumentService.createDocument(c, request, file, c.get("user").id);
    return responseCreated(c, referenceDocumentSuccessMessage.CREATE_DOCUMENT, doc);
  }

  static async listDocuments(c: Context) {
    const query = listReferenceDocumentsQuery.parse(c.req.query());
    const result = await ReferenceDocumentService.listDocuments(query);
    return responseOK(c, referenceDocumentSuccessMessage.GET_DOCUMENTS, result.data, result.meta);
  }

  static async getDocumentById(c: Context) {
    const doc = await ReferenceDocumentService.getDocumentById(c.req.param("id"));
    return responseOK(c, referenceDocumentSuccessMessage.GET_DOCUMENT, doc);
  }

  static async updateDocument(c: Context) {
    const { name, file } = await parseForm(c);
    const request = updateReferenceDocumentRequest.parse({ name });
    const doc = await ReferenceDocumentService.updateDocument(c, c.req.param("id"), request, file, c.get("user").id);
    return responseOK(c, referenceDocumentSuccessMessage.UPDATE_DOCUMENT, doc);
  }

  static async deleteDocument(c: Context) {
    await ReferenceDocumentService.deleteDocument(c.req.param("id"));
    return responseOK(c, referenceDocumentSuccessMessage.DELETE_DOCUMENT);
  }
}
