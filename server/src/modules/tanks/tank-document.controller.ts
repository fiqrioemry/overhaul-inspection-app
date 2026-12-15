import { Context } from "hono";
import { responseOK, responseCreated } from "@/utils/response";
import { TankDocumentService } from "./tank-document.service";
import { uploadTankDocumentsRequest, renameTankDocumentRequest } from "./tank.schema";
import { tankSuccessMessage } from "@/config/constant/tank.constant";

function extractDocuments(body: Record<string, unknown>): File[] {
  const raw = body["documents"];
  if (!raw) return [];
  return (Array.isArray(raw) ? raw : [raw]).filter((f): f is File => f instanceof File);
}

export class TankDocumentController {
  static async upload(c: Context) {
    const body = await c.req.parseBody({ all: true });
    const { category } = uploadTankDocumentsRequest.parse({ category: body["category"] });
    const user = c.get("user");
    const documents = await TankDocumentService.upload(c, c.req.param("id"), category, extractDocuments(body), user.id);
    return responseCreated(c, tankSuccessMessage.UPLOAD_DOCUMENTS, documents);
  }

  static async rename(c: Context) {
    const { name } = renameTankDocumentRequest.parse(await c.req.json());
    const document = await TankDocumentService.rename(c.req.param("id"), c.req.param("documentId"), name, c.get("user").id);
    return responseOK(c, tankSuccessMessage.RENAME_DOCUMENT, document);
  }

  static async remove(c: Context) {
    await TankDocumentService.remove(c.req.param("id"), c.req.param("documentId"), c.get("user").id);
    return responseOK(c, tankSuccessMessage.DELETE_DOCUMENT, null);
  }
}
