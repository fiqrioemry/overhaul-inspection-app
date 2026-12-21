import { HTTPException } from "hono/http-exception";
import { Prisma } from "generated/prisma";
import { pgsql } from "@/lib/database";
import { AcceptanceCriteriaRepository } from "@/modules/acceptance-criteria/acceptance-criteria.repository";
import type {
  CreateAcceptanceCriteriaRequest,
  CreateAcceptanceReferenceRequest,
  ListAcceptanceCriteriaQuery,
  UpdateAcceptanceCriteriaRequest,
  UpdateAcceptanceReferenceRequest,
} from "@/modules/acceptance-criteria/acceptance-criteria.schema";
import type { AcceptanceCriteriaListResult } from "@/modules/acceptance-criteria/acceptance-criteria.types";

// Two requests racing past the pre-checks end up here: report them as a conflict instead of a 500.
function throwConflictOnUnique(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new HTTPException(409, { message: "This code or process template already has acceptance criteria", cause: "CRITERIA_CONFLICT" });
  }
  throw error;
}

// A criteria belongs to exactly one process template (1:1) and carries its requirements as references
// (a standard or drawing, with optional field photos and a reference document).
export class AcceptanceCriteriaService {
  // ── Criteria ───────────────────────────────────────────────────────────────

  static async createCriteria(request: CreateAcceptanceCriteriaRequest) {
    await this.assertProcessTemplateFree(request.processTemplateId);
    await this.assertCodeFree(request.code);
    return AcceptanceCriteriaRepository.create(request).catch(throwConflictOnUnique);
  }

  static async listCriteria(query: ListAcceptanceCriteriaQuery): Promise<AcceptanceCriteriaListResult> {
    const { criteria, total } = await AcceptanceCriteriaRepository.findMany(query);
    const totalPages = total > 0 ? Math.ceil(total / query.limit) : 0;
    return {
      data: criteria,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages,
        hasNextPage: query.page < totalPages,
        hasPreviousPage: query.page > 1,
      },
    };
  }

  static async getCriteriaById(id: string) {
    const criteria = await AcceptanceCriteriaRepository.findDetail(id);
    if (!criteria) throw this.criteriaNotFound();
    return criteria;
  }

  static async updateCriteria(id: string, request: UpdateAcceptanceCriteriaRequest) {
    const criteria = await this.getCriteriaById(id);
    if (request.processTemplateId && request.processTemplateId !== criteria.processTemplate.id) {
      await this.assertProcessTemplateFree(request.processTemplateId);
    }
    if (request.code && request.code !== criteria.code) {
      await this.assertCodeFree(request.code);
    }
    return AcceptanceCriteriaRepository.update(id, request).catch(throwConflictOnUnique);
  }

  // Removes the criteria with its references and photos. The photo files are flagged unused so the
  // file-cleanup worker reclaims them later.
  static async deleteCriteria(id: string) {
    await this.getCriteriaById(id);
    await pgsql.$transaction(async (tx) => {
      const fileIds = await AcceptanceCriteriaRepository.photoFileIdsOfCriteria(tx, id);
      await tx.fileStorage.updateMany({ where: { id: { in: fileIds } }, data: { isUsed: false } });
      await AcceptanceCriteriaRepository.delete(tx, id);
    });
  }

  // ── References ─────────────────────────────────────────────────────────────

  static async createReference(criteriaId: string, request: CreateAcceptanceReferenceRequest) {
    await this.getCriteriaById(criteriaId);
    if (request.referenceDocumentId) await this.assertReferenceDocumentExists(request.referenceDocumentId);

    return AcceptanceCriteriaRepository.createReference(criteriaId, {
      name: request.name,
      referenceNo: request.referenceNo,
      condition: request.condition ?? null,
      requirement: request.requirement,
      remarks: request.remarks ?? null,
      referenceDocumentId: request.referenceDocumentId ?? null,
      sortOrder: await AcceptanceCriteriaRepository.nextReferenceSortOrder(criteriaId),
    });
  }

  static async updateReference(criteriaId: string, referenceId: string, request: UpdateAcceptanceReferenceRequest) {
    await this.assertReferenceExists(criteriaId, referenceId);
    if (request.referenceDocumentId) await this.assertReferenceDocumentExists(request.referenceDocumentId);

    return AcceptanceCriteriaRepository.updateReference(referenceId, {
      ...(request.name !== undefined && { name: request.name }),
      ...(request.referenceNo !== undefined && { referenceNo: request.referenceNo }),
      ...(request.condition !== undefined && { condition: request.condition }),
      ...(request.requirement !== undefined && { requirement: request.requirement }),
      ...(request.remarks !== undefined && { remarks: request.remarks }),
      // undefined keeps the link, null (or "") clears it
      ...(request.referenceDocumentId !== undefined && { referenceDocumentId: request.referenceDocumentId }),
    });
  }

  static async deleteReference(criteriaId: string, referenceId: string) {
    await this.assertReferenceExists(criteriaId, referenceId);
    await pgsql.$transaction(async (tx) => {
      const fileIds = await AcceptanceCriteriaRepository.photoFileIdsOfReference(tx, referenceId);
      await tx.fileStorage.updateMany({ where: { id: { in: fileIds } }, data: { isUsed: false } });
      await AcceptanceCriteriaRepository.deleteReference(tx, referenceId);
    });
  }

  // ── Checks ─────────────────────────────────────────────────────────────────

  private static async assertProcessTemplateFree(processTemplateId: string) {
    const template = await pgsql.processTemplate.findFirst({ where: { id: processTemplateId, deletedAt: null }, select: { id: true } });
    if (!template) {
      throw new HTTPException(404, { message: "Process template not found", cause: "PROCESS_TEMPLATE_NOT_FOUND" });
    }
    if (await AcceptanceCriteriaRepository.findByProcessTemplate(processTemplateId)) {
      throw new HTTPException(409, { message: "This process template already has acceptance criteria", cause: "PROCESS_TEMPLATE_HAS_CRITERIA" });
    }
  }

  private static async assertCodeFree(code: string) {
    if (await AcceptanceCriteriaRepository.findByCode(code)) {
      throw new HTTPException(409, { message: "Acceptance criteria with this code already exists", cause: "CRITERIA_CODE_EXISTS" });
    }
  }

  private static async assertReferenceExists(criteriaId: string, referenceId: string) {
    await this.getCriteriaById(criteriaId);
    if (!(await AcceptanceCriteriaRepository.findReference(criteriaId, referenceId))) {
      throw new HTTPException(404, { message: "Acceptance reference not found", cause: "ACCEPTANCE_REFERENCE_NOT_FOUND" });
    }
  }

  private static async assertReferenceDocumentExists(id: string) {
    const doc = await pgsql.referenceDocument.findFirst({ where: { id, deletedAt: null }, select: { id: true } });
    if (!doc) throw new HTTPException(404, { message: "Reference document not found", cause: "REF_DOC_NOT_FOUND" });
  }

  private static criteriaNotFound() {
    return new HTTPException(404, { message: "Acceptance criteria not found", cause: "CRITERIA_NOT_FOUND" });
  }
}
