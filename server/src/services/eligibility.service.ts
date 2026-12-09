import { pgsql } from "@/lib/database";
import { FindingStatusEnum } from "generated/prisma";

export interface FindingDetail {
  id: string;
  findingNo: string;
  status: string;
}

export interface DependencyDetail {
  processName: string;
  requiredStatus: string;
  actualStatus: string;
}

export interface EligibilityResult {
  eligible: boolean;
  findings: FindingDetail[];
  dependencies: DependencyDetail[];
  reasons: string[];
}

const BLOCKING_FINDING_STATUSES: FindingStatusEnum[] = [FindingStatusEnum.OPEN, FindingStatusEnum.IN_REPAIR];

export class EligibilityService {
  static async checkEligibility(tankProcessId: string): Promise<EligibilityResult> {
    const tankProcess = await pgsql.tankProcess.findUnique({
      where: { id: tankProcessId },
      select: { id: true, tankId: true, processTemplateId: true },
    });

    if (!tankProcess) {
      return {
        eligible: false,
        findings: [],
        dependencies: [],
        reasons: ["Process not found"],
      };
    }

    const [blockingFindings, processDeps] = await Promise.all([
      pgsql.finding.findMany({
        where: {
          tankProcessId,
          isBlocking: true,
          status: { in: BLOCKING_FINDING_STATUSES },
          deletedAt: null,
        },
        select: { id: true, findingNo: true, status: true },
      }),
      pgsql.processDependency.findMany({
        where: { processTemplateId: tankProcess.processTemplateId },
        include: { requiredProcessTemplate: { select: { id: true, name: true } } },
      }),
    ]);

    const reasons: string[] = [];

    // 1. Findings check
    const findingDetails: FindingDetail[] = blockingFindings.map((f) => ({
      id: f.id,
      findingNo: f.findingNo,
      status: f.status,
    }));
    if (blockingFindings.length > 0) {
      reasons.push(`${blockingFindings.length} blocking finding(s) still open`);
    }

    // 2. Dependency check (now based on process status, not result)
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
      findings: findingDetails,
      dependencies: dependencyDetails,
      reasons,
    };
  }
}
