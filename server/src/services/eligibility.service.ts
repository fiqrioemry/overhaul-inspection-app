import { pgsql } from "@/lib/database";

export interface DependencyDetail {
  processName: string;
  requiredStatus: string;
  actualStatus: string;
}

export interface EligibilityResult {
  eligible: boolean;
  dependencies: DependencyDetail[];
  reasons: string[];
}

export class EligibilityService {
  static async checkEligibility(tankProcessId: string): Promise<EligibilityResult> {
    const tankProcess = await pgsql.tankProcess.findUnique({
      where: { id: tankProcessId },
      select: { id: true, tankId: true, processTemplateId: true },
    });

    if (!tankProcess) {
      return {
        eligible: false,
        dependencies: [],
        reasons: ["Process not found"],
      };
    }

    const processDeps = await pgsql.processDependency.findMany({
      where: { processTemplateId: tankProcess.processTemplateId },
      include: { requiredProcessTemplate: { select: { id: true, name: true } } },
    });

    const reasons: string[] = [];

    // Dependency check (now based on process status, not result)
    const dependencyDetails: DependencyDetail[] = [];
    for (const dep of processDeps) {
      const dependedProcess = await pgsql.tankProcess.findUnique({
        where: {
          tankId_processTemplateId: {
            tankId: tankProcess.tankId,
            processTemplateId: dep.requiredProcessTemplateId,
          },
        },
        select: { status: true },
      });

      const actualStatus = dependedProcess?.status ?? "NOT_FOUND";
      dependencyDetails.push({
        processName: dep.requiredProcessTemplate.name,
        requiredStatus: dep.requiredStatus,
        actualStatus,
      });

      if (actualStatus !== dep.requiredStatus) {
        reasons.push(`Dependency "${dep.requiredProcessTemplate.name}" not ${dep.requiredStatus}`);
      }
    }

    return {
      eligible: reasons.length === 0,
      dependencies: dependencyDetails,
      reasons,
    };
  }
}
