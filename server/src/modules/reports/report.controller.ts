import { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { responseOK } from "@/utils/response";
import { pgsql } from "@/lib/database";
import { FileRepository } from "@/modules/files/file.repository";
import { DailyReportRepository } from "@/modules/daily-reports/daily-report.repository";
import { withProcessRef } from "@/modules/tank-processes/process-ref";

export class ReportController {
  static async getDailyReportPrintData(c: Context) {
    const id = c.req.param("id");
    const report = await pgsql.dailyReport.findFirst({
      where: { id, deletedAt: null },
      include: {
        tank: true,
        tankProcess: { include: { processTemplate: true } },
        inspector: { select: { id: true, name: true, email: true } },
      },
    });
    if (!report) throw new HTTPException(404, { message: "Daily report not found", cause: "REPORT_NOT_FOUND" });
    const attachments = await FileRepository.getFileRecordsByTargetId(id, "DAILY_REPORT");
    const printable = { ...report, tankProcess: report.tankProcess ? withProcessRef(report.tankProcess) : null };
    return responseOK(c, "Print data retrieved successfully", { report: printable, attachments });
  }

  static async getDailyReportsByDatePrintData(c: Context) {
    const tankId = c.req.param("tankId");
    const date = c.req.query("date");
    if (!date) throw new HTTPException(400, { message: "date query parameter is required", cause: "MISSING_DATE" });
    const reports = await DailyReportRepository.findByTankAndDate(tankId, date);
    const tank = await pgsql.tank.findFirst({ where: { id: tankId, deletedAt: null } });
    if (!tank) throw new HTTPException(404, { message: "Tank not found", cause: "TANK_NOT_FOUND" });
    return responseOK(c, "Print data retrieved successfully", { tank, date, reports });
  }

  static async getInspectionRequestPrintData(c: Context) {
    const id = c.req.param("id");
    const request = await pgsql.inspectionRequest.findFirst({
      where: { id, deletedAt: null },
      include: {
        tank: true,
        tankProcess: { include: { processTemplate: true } },
        requestedByUser: { select: { id: true, name: true, email: true } },
        executionCompany: { select: { id: true, name: true, type: true } },
        receivedByUser: { select: { id: true, name: true, position: true, company: { select: { id: true, name: true, type: true } } } },
        preparedByUser: { select: { id: true, name: true, position: true, company: { select: { id: true, name: true, type: true } } } },
        approvedByUser: { select: { id: true, name: true, position: true, company: { select: { id: true, name: true, type: true } } } },
        items: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
        attachments: { where: { deletedAt: null }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
      },
    });
    if (!request) throw new HTTPException(404, { message: "Inspection request not found", cause: "REQUEST_NOT_FOUND" });
    const printable = { ...request, tankProcess: request.tankProcess ? withProcessRef(request.tankProcess) : null };
    return responseOK(c, "Print data retrieved successfully", { request: printable });
  }

  static async getTestRecordPrintData(c: Context) {
    const id = c.req.param("id");
    const record = await pgsql.testRecord.findUnique({
      where: { id },
      include: {
        tankProcess: {
          include: {
            tank: true,
            processTemplate: true,
          },
        },
        createdByUser: { select: { id: true, name: true } },
      },
    });
    if (!record) throw new HTTPException(404, { message: "Test record not found", cause: "TEST_RECORD_NOT_FOUND" });
    const attachments = await FileRepository.getFileRecordsByTargetId(id, "TEST_RECORD");
    const printable = { ...record, tankProcess: record.tankProcess ? withProcessRef(record.tankProcess) : null };
    return responseOK(c, "Print data retrieved successfully", { record: printable, attachments });
  }
}
