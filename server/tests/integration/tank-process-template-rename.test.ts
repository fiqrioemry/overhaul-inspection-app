// A TankProcess has no name/type of its own: both are read from its ProcessTemplate. Renaming
// (or retyping) a template must therefore show up on every tank's process at once — including
// completed ones — while each process keeps its own status, dates and remarks.
//
//   bun --env-file=.env.development test tests/integration/tank-process-template-rename.test.ts

import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { pgsql } from "@/lib/database";
import { ProcessStatusEnum, ProcessType } from "generated/prisma";
import { ProcessTemplateService } from "@/modules/process-templates/process-template.service";
import { TankService } from "@/modules/tanks/tank.service";
import { TankProcessService } from "@/modules/tank-processes/tank-process.service";

const tankIds: string[] = [];
let templateId: string;
let inProgressProcessId: string;
let completedProcessId: string;
let tankAId: string;

async function createTankWithProcess(status: ProcessStatusEnum) {
  const tank = await pgsql.tank.create({ data: { tankNo: `TEST-TANK-RENAME-${crypto.randomUUID()}` } });
  tankIds.push(tank.id);
  const process = await pgsql.tankProcess.create({
    data: { tankId: tank.id, processTemplateId: templateId, sequenceOrder: 1, status },
  });
  return { tank, process };
}

beforeAll(async () => {
  const template = await pgsql.processTemplate.create({
    data: { name: `Inspeksi Visual Shell ${crypto.randomUUID()}`, type: ProcessType.WORK, sequenceOrder: 997 },
  });
  templateId = template.id;
  const a = await createTankWithProcess(ProcessStatusEnum.IN_PROGRESS);
  const b = await createTankWithProcess(ProcessStatusEnum.COMPLETED);
  tankAId = a.tank.id;
  inProgressProcessId = a.process.id;
  completedProcessId = b.process.id;
});

afterAll(async () => {
  await pgsql.tank.deleteMany({ where: { id: { in: tankIds } } });
  await pgsql.processTemplate.delete({ where: { id: templateId } }).catch(() => {});
  await pgsql.$disconnect();
});

describe("renaming a process template", () => {
  test("every tank process follows the new name/type; status stays per process", async () => {
    const before = await TankProcessService.getProcessById(inProgressProcessId);
    expect(before.name).toStartWith("Inspeksi Visual Shell");

    await ProcessTemplateService.updateTemplate(templateId, { name: "Inspeksi NDT Penetrant Shell", type: ProcessType.NDT });

    const inProgress = await TankProcessService.getProcessById(inProgressProcessId);
    const completed = await TankProcessService.getProcessById(completedProcessId);
    expect(inProgress).toMatchObject({ name: "Inspeksi NDT Penetrant Shell", type: ProcessType.NDT, status: ProcessStatusEnum.IN_PROGRESS });
    expect(completed).toMatchObject({ name: "Inspeksi NDT Penetrant Shell", type: ProcessType.NDT, status: ProcessStatusEnum.COMPLETED });
  });

  test("the tank's process list reflects the rename too", async () => {
    const list = await TankService.getTankProcesses(tankAId);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: inProgressProcessId, name: "Inspeksi NDT Penetrant Shell", type: ProcessType.NDT });
  });
});
