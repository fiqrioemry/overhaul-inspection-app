import { HTTPException } from "hono/http-exception";
import { ProcessTemplateRepository } from "@/modules/process-templates/process-template.repository";
import {
  AddProcessDependencyRequest,
  CreateProcessTemplateRequest,
  ListProcessTemplatesQuery,
  UpdateProcessDependencyRequest,
  UpdateProcessTemplateRequest,
} from "@/modules/process-templates/process-template.schema";
import type { ProcessTemplateItem, ProcessTemplateListResult } from "./process-template.types";

export class ProcessTemplateService {
  static async createTemplate(request: CreateProcessTemplateRequest) {
    return ProcessTemplateRepository.create(request);
  }

  static async listTemplates(query: ListProcessTemplatesQuery): Promise<ProcessTemplateListResult> {
    const { templates, total } = await ProcessTemplateRepository.findMany(query);
    const totalPages = total > 0 ? Math.ceil(total / query.limit) : 0;

    const data: ProcessTemplateItem[] = templates.map((t) => ({
      id: t.id,
      name: t.name,
      type: t.type,
      sequenceOrder: t.sequenceOrder,
      isOptional: t.isOptional,
      applicabilityRule: t.applicabilityRule,
      isActive: t.isActive,
      acceptanceCriteria: t.acceptanceCriteria,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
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

  static async getTemplateById(id: string) {
    const template = await ProcessTemplateRepository.findById(id);
    if (!template) {
      throw new HTTPException(404, { message: "Process template not found", cause: "PROCESS_TEMPLATE_NOT_FOUND" });
    }
    return template;
  }

  static async updateTemplate(id: string, request: UpdateProcessTemplateRequest) {
    const template = await ProcessTemplateRepository.findById(id);
    if (!template) {
      throw new HTTPException(404, { message: "Process template not found", cause: "PROCESS_TEMPLATE_NOT_FOUND" });
    }
    return ProcessTemplateRepository.update(id, request);
  }

  static async deleteTemplate(id: string) {
    const template = await ProcessTemplateRepository.findById(id);
    if (!template) {
      throw new HTTPException(404, { message: "Process template not found", cause: "PROCESS_TEMPLATE_NOT_FOUND" });
    }
    if (template.acceptanceCriteria) {
      throw new HTTPException(409, { message: "Delete the acceptance criteria of this process template first", cause: "PROCESS_TEMPLATE_HAS_CRITERIA" });
    }
    await ProcessTemplateRepository.softDelete(id);
  }

  // Process dependency management
  static async addDependency(processTemplateId: string, request: AddProcessDependencyRequest) {
    const template = await ProcessTemplateRepository.findById(processTemplateId);
    if (!template) {
      throw new HTTPException(404, { message: "Process template not found", cause: "PROCESS_TEMPLATE_NOT_FOUND" });
    }
    if (processTemplateId === request.requiredProcessTemplateId) {
      throw new HTTPException(422, { message: "A process template cannot depend on itself", cause: "SELF_DEPENDENCY" });
    }
    const requiredTemplate = await ProcessTemplateRepository.findById(request.requiredProcessTemplateId);
    if (!requiredTemplate) {
      throw new HTTPException(404, { message: "Required process template not found", cause: "PROCESS_TEMPLATE_NOT_FOUND" });
    }
    const existing = await ProcessTemplateRepository.findDependency(processTemplateId, request.requiredProcessTemplateId);
    if (existing) {
      throw new HTTPException(409, { message: "This dependency already exists", cause: "DEPENDENCY_EXISTS" });
    }
    return ProcessTemplateRepository.addDependency(processTemplateId, request);
  }

  static async listDependencies(processTemplateId: string) {
    const template = await ProcessTemplateRepository.findById(processTemplateId);
    if (!template) {
      throw new HTTPException(404, { message: "Process template not found", cause: "PROCESS_TEMPLATE_NOT_FOUND" });
    }
    return ProcessTemplateRepository.listDependencies(processTemplateId);
  }

  static async updateDependency(id: string, request: UpdateProcessDependencyRequest) {
    const dep = await ProcessTemplateRepository.findDependencyById(id);
    if (!dep) {
      throw new HTTPException(404, { message: "Process dependency not found", cause: "DEPENDENCY_NOT_FOUND" });
    }
    return ProcessTemplateRepository.updateDependency(id, request);
  }

  static async removeDependency(id: string) {
    const dep = await ProcessTemplateRepository.findDependencyById(id);
    if (!dep) {
      throw new HTTPException(404, { message: "Process dependency not found", cause: "DEPENDENCY_NOT_FOUND" });
    }
    await ProcessTemplateRepository.deleteDependency(id);
  }
}
