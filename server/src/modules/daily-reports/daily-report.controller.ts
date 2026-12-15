import { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { responseOK, responseCreated } from "@/utils/response";
import { DailyReportService } from "./daily-report.service";
import { DailyReportAIService } from "./daily-report-ai.service";
import { createDailyReportRequest, listDailyReportsQuery, updateDailyReportRequest, tankProcessOptionsQuery } from "./daily-report.schema";
import { dailyReportSuccessMessage } from "@/config/constant/daily-report.constant";

function extractFiles(body: Record<string, unknown>): File[] {
  const raw = body["attachments"];
  if (!raw) return [];
  const arr = Array.isArray(raw) ? raw : [raw];
  return arr.filter((f): f is File => f instanceof File);
}

function parseJsonField<T>(value: unknown, fallback: T): T {
  if (!value || typeof value !== "string") return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export class DailyReportController {
  static async createReport(c: Context) {
    const body = await c.req.parseBody({ all: true });
    const files = extractFiles(body as Record<string, unknown>);

    const data = createDailyReportRequest.parse({
      tankId: body["tankId"] || undefined,
      tankProcessId: body["tankProcessId"] || undefined,
      reportDate: body["reportDate"],
      description: body["description"],
      remarks: body["remarks"] || undefined,
      inspectorId: body["inspectorId"] || undefined,
      pertaminaPicId: body["pertaminaPicId"] || undefined,
      newFileCaptions: parseJsonField<string[]>(body["newFileCaptions"], []),
    });

    const user = c.get("user");
    const report = await DailyReportService.createReport(c, data, files, user.id);
    return responseCreated(c, dailyReportSuccessMessage.CREATE_REPORT, report);
  }

  static async listReports(c: Context) {
    const query = listDailyReportsQuery.parse(c.req.query());
    const result = await DailyReportService.listReports(query);
    return responseOK(c, dailyReportSuccessMessage.GET_REPORTS, result.data, result.meta);
  }

  static async getReportById(c: Context) {
    const id = c.req.param("id");
    const report = await DailyReportService.getReportById(id);
    return responseOK(c, dailyReportSuccessMessage.GET_REPORT, report);
  }

  // Binary endpoint: on success this bypasses the JSON envelope and returns a ZIP.
  // Failures still throw HTTPException, so the standard error envelope applies.
  //
  // Sent as a fully-buffered body with an explicit Content-Length rather than a stream:
  // chunked transfer-encoding does not survive this deployment's Traefik + Cloudflare chain,
  // and a length-delimited response also lets the proxies pass the CORS headers through.
  static async downloadAttachments(c: Context) {
    const id = c.req.param("id");
    const { filename, bytes } = await DailyReportService.buildAttachmentsArchive(id);
    return c.body(bytes, 200, {
      "Content-Type": "application/zip",
      "Content-Length": String(bytes.byteLength),
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    });
  }

  static async updateReport(c: Context) {
    const id = c.req.param("id");
    const body = await c.req.parseBody({ all: true });
    const files = extractFiles(body as Record<string, unknown>);

    const data = updateDailyReportRequest.parse({
      // undefined = keep current context, "" = clear (null)
      tankId: body["tankId"] !== undefined ? (body["tankId"] || null) : undefined,
      tankProcessId: body["tankProcessId"] !== undefined ? (body["tankProcessId"] || null) : undefined,
      reportDate: body["reportDate"] || undefined,
      description: body["description"] || undefined,
      // undefined = keep current remarks, "" = clear (null)
      remarks: body["remarks"] !== undefined ? (body["remarks"] || null) : undefined,
      inspectorId: body["inspectorId"] || undefined,
      pertaminaPicId: body["pertaminaPicId"] || undefined,
      removedAttachmentIds: parseJsonField<string[]>(body["removedAttachmentIds"], []),
      captions: parseJsonField<Array<{ attachmentId: string; caption: string }>>(body["captions"], []),
      sortOrders: parseJsonField<Array<{ attachmentId: string; sortOrder: number }>>(body["sortOrders"], []),
    });

    const user = c.get("user");
    const report = await DailyReportService.updateReport(c, id, data, files, user.id);
    return responseOK(c, dailyReportSuccessMessage.UPDATE_REPORT, report);
  }

  static async deleteReport(c: Context) {
    const id = c.req.param("id");
    await DailyReportService.deleteReport(id, c.get("user").id);
    return responseOK(c, dailyReportSuccessMessage.DELETE_REPORT, null);
  }

  static async generateAI(c: Context) {
    const body = await c.req.parseBody({ all: true });
    const files = extractFiles(body as Record<string, unknown>);
    const tankId = body["tankId"] ? String(body["tankId"]) : undefined;
    const processName = body["processName"] ? String(body["processName"]) : undefined;
    const location = body["location"] ? String(body["location"]) : undefined;
    const descriptionDraft = body["descriptionDraft"] ? String(body["descriptionDraft"]) : undefined;
    const remarksDraft = body["remarksDraft"] ? String(body["remarksDraft"]) : undefined;

    if (files.length === 0) throw new HTTPException(400, { message: "At least one photo file is required" });

    const result = await DailyReportAIService.generate({
      files,
      tankId,
      processName,
      location,
      descriptionDraft,
      remarksDraft,
    });
    return responseOK(c, "AI content generated successfully", result);
  }

  static async listTankOptions(c: Context) {
    const options = await DailyReportService.listTankOptions();
    return responseOK(c, dailyReportSuccessMessage.GET_TANK_OPTIONS, options);
  }

  static async listTankProcessOptions(c: Context) {
    const { tankId } = tankProcessOptionsQuery.parse(c.req.query());
    const options = await DailyReportService.listTankProcessOptions(tankId);
    return responseOK(c, dailyReportSuccessMessage.GET_TANK_PROCESS_OPTIONS, options);
  }
}
