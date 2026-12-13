import { HTTPException } from "hono/http-exception";
import { AcceptanceCriteriaRepository } from "@/modules/acceptance-criteria/acceptance-criteria.repository";
import { CreateAcceptanceCriteriaRequest, ListAcceptanceCriteriaQuery, UpdateAcceptanceCriteriaRequest } from "@/modules/acceptance-criteria/acceptance-criteria.schema";
import type { AcceptanceCriteriaItem, AcceptanceCriteriaListResult } from "./acceptance-criteria.types";

export class AcceptanceCriteriaService {
  static async createCriteria(request: CreateAcceptanceCriteriaRequest) {
    const existing = await AcceptanceCriteriaRepository.findByCode(request.code);
    if (existing) {
      throw new HTTPException(409, { message: "Acceptance criteria with this code already exists", cause: "CRITERIA_CODE_EXISTS" });
    }
    return AcceptanceCriteriaRepository.create(request);
  }

  static async listCriteria(query: ListAcceptanceCriteriaQuery): Promise<AcceptanceCriteriaListResult> {
    const { criteria, total } = await AcceptanceCriteriaRepository.findMany(query);
    const totalPages = total > 0 ? Math.ceil(total / query.limit) : 0;

    const data: AcceptanceCriteriaItem[] = criteria.map((c) => ({
      id: c.id,
      code: c.code,
      name: c.name,
      description: c.description,
      acceptanceType: c.acceptanceType,
      operator: c.operator,
      minValue: c.minValue,
      maxValue: c.maxValue,
      unit: c.unit,
      acceptanceText: c.acceptanceText,
      method: c.method,
      tools: c.tools,
      isRequired: c.isRequired,
      severity: c.severity,
      status: c.status,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    }));

    return {
      data,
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
    const criteria = await AcceptanceCriteriaRepository.findById(id);
    if (!criteria) {
      throw new HTTPException(404, { message: "Acceptance criteria not found", cause: "CRITERIA_NOT_FOUND" });
    }
    return criteria;
  }

  static async updateCriteria(id: string, request: UpdateAcceptanceCriteriaRequest) {
    const criteria = await AcceptanceCriteriaRepository.findById(id);
    if (!criteria) {
      throw new HTTPException(404, { message: "Acceptance criteria not found", cause: "CRITERIA_NOT_FOUND" });
    }
    if (request.code && request.code !== criteria.code) {
      const existing = await AcceptanceCriteriaRepository.findByCode(request.code);
      if (existing) {
        throw new HTTPException(409, { message: "Acceptance criteria with this code already exists", cause: "CRITERIA_CODE_EXISTS" });
      }
    }
    return AcceptanceCriteriaRepository.update(id, request);
  }

  static async deleteCriteria(id: string) {
    const criteria = await AcceptanceCriteriaRepository.findById(id);
    if (!criteria) {
      throw new HTTPException(404, { message: "Acceptance criteria not found", cause: "CRITERIA_NOT_FOUND" });
    }
    const usage = await AcceptanceCriteriaRepository.countProcessUsage(id);
    if (usage > 0) {
      throw new HTTPException(409, { message: "Cannot delete criteria that is used in process templates", cause: "CRITERIA_IN_USE" });
    }
    await AcceptanceCriteriaRepository.softDelete(id);
  }
}
