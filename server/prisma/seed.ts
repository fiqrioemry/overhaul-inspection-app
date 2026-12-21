import "dotenv/config";
import { PrismaClient } from "../generated/prisma";
import { PrismaPg } from "@prisma/adapter-pg";
import { RoleEnum, StatusEnum, CompanyType, ProcessType, ProcessStatusEnum, InspectionRequestTypeEnum } from "../generated/prisma";
import { hashPassword } from "../src/utils/hash";

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL!,
});

const prisma = new PrismaClient({ adapter });

const DEFAULT_PASSWORD = "Password123@";

// ─── Batch 1: Users ──────────────────────────────────────────────────────────

const users = [
  { email: "superadmin@overhaul.com", name: "Super Administrator", role: RoleEnum.SUPER_ADMIN },
  { email: "admin@overhaul.com", name: "System Administrator", role: RoleEnum.ADMIN },
  { email: "inspector@overhaul.com", name: "Ahmad Fiqri Oemry", role: RoleEnum.INSPECTOR },
  { email: "user@overhaul.com", name: "Pertamina SSIE User", role: RoleEnum.USER },
];

// ─── Batch 1: Companies ───────────────────────────────────────────────────────

const companies = [
  {
    name: "PT Pertamina Patra Niaga",
    type: CompanyType.OWNER,
    address: "Jl. Kramat Raya No. 59, Jakarta Pusat",
    phone: "+62-21-31937000",
    email: "info@pertaminapatraniaga.com",
  },
  {
    name: "PT Biro Klasifikasi Indonesia",
    type: CompanyType.INSPECTOR_COMPANY,
    address: "Jl. Yos Sudarso No. 38-40, Jakarta Utara",
    phone: "+62-21-4301017",
    email: "info@bki.co.id",
  },
  {
    name: "PT Jasa Karya Teknik",
    type: CompanyType.CONTRACTOR,
    address: "Jl. Industri Raya No. 12, Tangerang",
    phone: "+62-21-5501234",
    email: "info@jasakarya.co.id",
  },
];

// ─── Batch 1: Company personnel (positioned users) ───────────────────────────

const companyPersonnel = [
  // PT Pertamina Patra Niaga (OWNER) — role USER
  { email: "romi.nuzulian@pertamina.com", name: "Romi Nuzulian", role: RoleEnum.USER, position: "Inspector", companyName: "PT Pertamina Patra Niaga" },
  { email: "muhammad.ari.wijaya@pertamina.com", name: "Muhammad Ari Wijaya", role: RoleEnum.USER, position: "Inspector", companyName: "PT Pertamina Patra Niaga" },
  { email: "nikita.indira.kusuma@pertamina.com", name: "Nikita Indira Kusuma", role: RoleEnum.USER, position: "Jr. Engineer I", companyName: "PT Pertamina Patra Niaga" },
  { email: "fajar@pertamina.com", name: "Fajar", role: RoleEnum.USER, position: "Lead of Statutory Eng.", companyName: "PT Pertamina Patra Niaga" },
  // PT Biro Klasifikasi Indonesia (INSPECTOR_COMPANY) — role INSPECTOR
  { email: "brian.adiguna@bki.co.id", name: "Brian Adiguna", role: RoleEnum.INSPECTOR, position: "Tank Inspector", companyName: "PT Biro Klasifikasi Indonesia" },
  { email: "ahmad.fiqri.oemry@bki.co.id", name: "Ahmad Fiqri Oemry", role: RoleEnum.INSPECTOR, position: "Welding Inspector", companyName: "PT Biro Klasifikasi Indonesia" },
  { email: "bayu.ade.wijaya@bki.co.id", name: "Bayu Ade Wijaya", role: RoleEnum.INSPECTOR, position: "Welding Inspector", companyName: "PT Biro Klasifikasi Indonesia" },
];

// ─── Batch 2: Process Templates ───────────────────────────────────────────────

// `key` is seed-local only (it links the criteria / dependency maps below); it is not stored.
const processTemplatesData = [
  { key: "PT-011", name: "Hydrotest Steam Coil Pipe", type: ProcessType.TEST, sequenceOrder: 11, isOptional: true, applicabilityRule: "STEAM_COIL" },
  { key: "PT-012", name: "Hydrotest Inlet/Outlet Pipe", type: ProcessType.TEST, sequenceOrder: 12, isOptional: false },
  { key: "PT-015", name: "Inspeksi Coating dan Finishing", type: ProcessType.COATING, sequenceOrder: 15, isOptional: false },
  { key: "PT-016", name: "Commissioning dan Serah Terima", type: ProcessType.COMMISSIONING, sequenceOrder: 16, isOptional: false },
];

// Acceptance criteria per process (key -> criteria), 1:1. Each criteria lists the references (standard / drawing)
// that state its requirement.
const acceptanceCriteriaData: Record<string, { code: string; name: string; scope: string; references: { name: string; referenceNo: string; condition?: string; requirement: string }[] }> = {
  "PT-011": {
    code: "AC-TST-011",
    name: "Hasil uji tekanan steam coil — lulus",
    scope: "Steam coil pipe",
    references: [{ name: "Project specification", referenceNo: "As per approved procedure / project specification", requirement: "Pengujian tekanan harus menunjukkan hasil LULUS tanpa tanda-tanda kebocoran." }],
  },
  "PT-012": {
    code: "AC-TST-012",
    name: "Hasil uji tekanan inlet/outlet pipe — lulus",
    scope: "Inlet/outlet pipe",
    references: [{ name: "Project specification", referenceNo: "As per approved procedure / project specification", requirement: "Pengujian tekanan harus menunjukkan hasil LULUS tanpa tanda-tanda kebocoran." }],
  },
};

// Process dependencies: key -> [required key]. Only between the seeded templates.
const processDependencies: Record<string, string[]> = {
  "PT-016": ["PT-015"],
};

// ─── Batch 5: Inspection form templates (NDE clearance print forms) ──────────
// One active template per non-NDT test type. PENETRANT_TEST / RADIOGRAPHY_TEST
// intentionally have no template — they keep the legacy A4 portrait print form.

const inspectionFormTemplatesData: Array<{
  code: string;
  testType: InspectionRequestTypeEnum;
  title: string;
  defaultStandardAndCode: string;
  acceptanceCriteriaText: string;
  checklistItems: Array<{ label: string }>;
}> = [
  {
    code: "NDE-PBT",
    testType: InspectionRequestTypeEnum.PNEUMATIC_BOTTOM_TEST,
    title: "PNEUMATIC BOTTOM TEST CLEARANCE FORM",
    defaultStandardAndCode: "API 650 Sec. 7.2.4.2 / 7.3.3 / 8.6 or approved ITP / approved NDT procedure",
    acceptanceCriteriaText: "Accepted apabila tidak terdapat bubble formation / indikasi leakage pada area las yang diuji dan tidak terdapat defect visual yang tidak diterima.",
    checklistItems: [
      { label: "Hasil lasan bersih dari slag, spatter, oil, grease, dan kontaminan." },
      { label: "Weld capping / weld profile sudah terpenuhi." },
      { label: "Tidak terdapat undercut yang melebihi acceptance criteria." },
      { label: "Oil leak test sudah dilaksanakan." },
      // Trailing blank row: filled in by hand on the printed form.
      { label: "" },
    ],
  },
  {
    code: "NDE-PRT",
    testType: InspectionRequestTypeEnum.PNEUMATIC_ROOF_TEST,
    title: "PNEUMATIC ROOF TEST CLEARANCE FORM",
    defaultStandardAndCode: "API 650 Sec. 7.3.8 / API 650 Sec. 8.6 or approved ITP / approved test procedure",
    acceptanceCriteriaText: "Accepted apabila tidak terdapat bubble formation / leakage pada seluruh weld joint yang diuji dan tidak terjadi penurunan tekanan abnormal selama test.",
    checklistItems: [
      { label: "Hasil lasan roof bersih dari slag, spatter, oil, grease, dan kontaminan." },
      { label: "Weld capping / weld profile sudah terpenuhi." },
      { label: "Tidak terdapat undercut yang melebihi acceptance criteria." },
      { label: "Hydrotest shell sudah dilaksanakan." },
      { label: "Vent / seluruh opening yang diperlukan untuk test sudah ditutup." },
      // Trailing blank row: filled in by hand on the printed form.
      { label: "" },
    ],
  },
  {
    code: "NDE-HTS",
    testType: InspectionRequestTypeEnum.HYDROTEST_SHELL,
    title: "HYDROTEST SHELL CLEARANCE FORM",
    defaultStandardAndCode: "API 650 Sec. 7.3.6 / 7.3.7 or API 653 for existing/repair/alteration tank and approved hydrotest procedure",
    acceptanceCriteriaText:
      "Accepted apabila tidak terdapat leakage, tidak terdapat deformasi abnormal, tidak terdapat settlement di luar batas yang diizinkan, dan tidak terdapat penurunan level air yang signifikan di luar acceptance project specification.",
    checklistItems: [
      { label: "Hasil lasan bersih dari slag, spatter, oil, grease, dan kontaminan." },
      { label: "Weld capping / weld profile sudah terpenuhi." },
      { label: "Tidak terdapat undercut yang melebihi acceptance criteria." },
      { label: "Hasil radiography untuk tiap shell course tidak ada repair." },
      { label: "Pneumatic Bottom test sudah terpenuhi." },
      { label: "Pneumatic reinforcement pad test sudah terpenuhi." },
      // Trailing blank row: filled in by hand on the printed form.
      { label: "" },
    ],
  },
  {
    code: "NDE-HTP",
    testType: InspectionRequestTypeEnum.HYDROTEST_PIPE,
    title: "HYDROTEST PIPE CLEARANCE FORM",
    defaultStandardAndCode: "ASME B31.3 Sec. 345 or applicable line class / project specification",
    acceptanceCriteriaText: "Accepted apabila tidak terdapat leakage, tidak terdapat pressure drop abnormal, tidak terdapat deformasi, dan seluruh joint / connection dalam kondisi aman setelah pressure holding.",
    checklistItems: [
      { label: "Hasil lasan bersih dari slag, spatter, oil, grease, dan kontaminan." },
      { label: "Weld capping / weld profile sudah terpenuhi." },
      { label: "Tidak terdapat undercut yang melebihi acceptance criteria." },
      { label: "Radiography Test sudah tidak ada repair." },
      { label: "Pressure gauge tersedia dan terkalibrasi." },
      { label: "Blind flange / spectacle blind / isolation sudah terpasang sesuai test boundary." },
      // Trailing blank row: filled in by hand on the printed form.
      { label: "" },
    ],
  },
  {
    code: "NDE-PRP",
    testType: InspectionRequestTypeEnum.PNEUMATIC_REINFORCEMENT_TEST,
    title: "PNEUMATIC REINFORCEMENT PAD TEST CLEARANCE FORM",
    defaultStandardAndCode: "API 650 Sec. 7.3.5",
    acceptanceCriteriaText: "Accepted apabila tidak terdapat bubble formation / leakage pada weld attachment reinforcement pad selama tekanan ditahan.",
    checklistItems: [
      { label: "Telltale hole / weep hole sudah tersedia dan tidak tertutup." },
      { label: "Penetrant test pada nozzle-to-shell weld / repad weld sudah dilaksanakan." },
      { label: "Tidak terdapat undercut yang melebihi acceptance criteria." },
      { label: "Weld capping / weld profile sudah terpenuhi." },
      { label: "Hasil lasan bersih dari slag, spatter, oil, grease, dan kontaminan." },
      { label: "Pressure gauge tersedia dan terkalibrasi." },
      // Trailing blank row: filled in by hand on the printed form.
      { label: "" },
    ],
  },
  {
    code: "NDE-OLT",
    testType: InspectionRequestTypeEnum.OIL_LEAK_TEST,
    title: "OIL LEAK TEST CLEARANCE FORM",
    defaultStandardAndCode: "API 650 Sec. 7.2.4.1 or approved project specification / client specification",
    acceptanceCriteriaText: "Accepted apabila tidak terdapat indikasi wicking / rembesan / noda minyak pada sisi developer / kapur putih.",
    checklistItems: [
      { label: "Area test kering dan bersih." },
      { label: "Slag dan nonmetallic deposit sudah dibersihkan." },
      { label: "Sambungan Shell to Annular sudah di root weld (tanpa capping / initial pass)." },
      // Trailing blank row: filled in by hand on the printed form.
      { label: "" },
    ],
  },
  {
    code: "NDE-PRA",
    testType: InspectionRequestTypeEnum.PRE_RADIOGRAPHY_TEST,
    title: "PRE-RADIOGRAPHY VISUAL CLEARANCE FORM",
    defaultStandardAndCode: "API 650 Sec. 8.1 (Visual Examination) / approved welding & NDT procedure",
    acceptanceCriteriaText: "Accepted apabila hasil visual pengelasan pada seluruh shell course (ring 1 s/d n) memenuhi acceptance criteria dan siap dilanjutkan ke Radiography Test.",
    checklistItems: [
      { label: "Seluruh shell course (ring 1 s/d n) telah selesai difabrikasi dan di-assembly." },
      { label: "Hasil lasan vertical & horizontal bersih dari slag, spatter, oil, grease, dan kontaminan." },
      { label: "Weld capping / weld profile sudah terpenuhi pada seluruh ring." },
      { label: "Tidak terdapat undercut yang melebihi acceptance criteria." },
      { label: "Tidak terdapat cacat visual permukaan (crack, porosity, overlap) yang tidak diterima." },
      { label: "Marking joint / identifikasi welder sudah tersedia untuk keperluan radiography." },
      // Trailing blank row: filled in by hand on the printed form.
      { label: "" },
    ],
  },
  {
    code: "NDE-GEN",
    testType: InspectionRequestTypeEnum.OTHER,
    title: "NDE / INSPECTION CLEARANCE FORM",
    defaultStandardAndCode: "As per approved ITP / approved procedure / project specification",
    acceptanceCriteriaText: "As per approved procedure / project specification.",
    // Empty on purpose: the print form renders 8 blank checklist rows.
    checklistItems: [],
  },
];

async function main() {
  console.log("🌱 Seeding database...\n");

  const passwordHash = await hashPassword(DEFAULT_PASSWORD);

  // ── Batch 1: Users ──────────────────────────────────────────────────────────
  console.log("👤 Seeding users...");
  for (const userData of users) {
    const user = await prisma.user.upsert({
      where: { email: userData.email },
      update: { name: userData.name, role: userData.role },
      create: {
        email: userData.email,
        name: userData.name,
        passwordHash,
        role: userData.role,
        status: StatusEnum.ACTIVE,
        verifiedAt: new Date(),
      },
    });
    console.log(`  ✅ ${user.role}: ${user.name} (${user.email})`);
  }

  // ── Batch 1: Companies ──────────────────────────────────────────────────────
  console.log("\n🏢 Seeding companies...");
  const companyMap: Record<string, string> = {};
  for (const companyData of companies) {
    const existing = await prisma.company.findFirst({ where: { name: companyData.name, deletedAt: null } });
    const company = existing ? await prisma.company.update({ where: { id: existing.id }, data: { name: companyData.name } }) : await prisma.company.create({ data: companyData });
    companyMap[company.name] = company.id;
    console.log(`  ✅ ${company.type}: ${company.name}`);
  }

  // ── Batch 1: Company personnel (with position + company relation) ─────────────
  console.log("\n👷 Seeding company personnel...");
  for (const personnel of companyPersonnel) {
    const companyId = companyMap[personnel.companyName];
    const user = await prisma.user.upsert({
      where: { email: personnel.email },
      update: { name: personnel.name, role: personnel.role, position: personnel.position, companyId },
      create: {
        email: personnel.email,
        name: personnel.name,
        passwordHash,
        role: personnel.role,
        position: personnel.position,
        companyId,
        status: StatusEnum.ACTIVE,
        verifiedAt: new Date(),
      },
    });
    console.log(`  ✅ ${user.role}: ${user.name} — ${personnel.position} @ ${personnel.companyName}`);
  }

  // ── Batch 2: Process Templates ───────────────────────────────────────────────
  console.log("\n⚙️  Seeding process templates...");
  const processMap: Record<string, string> = {};
  for (const { key, ...pt } of processTemplatesData) {
    const existing = await prisma.processTemplate.findFirst({ where: { name: pt.name, deletedAt: null } });
    const created = existing ? await prisma.processTemplate.update({ where: { id: existing.id }, data: { sequenceOrder: pt.sequenceOrder } }) : await prisma.processTemplate.create({ data: pt });
    processMap[key] = created.id;
    console.log(`  ✅ [${key}] ${created.name}`);
  }

  // ── Batch 2: Acceptance Criteria (1:1 per process, with references) ──────────
  console.log("\n📋 Seeding acceptance criteria...");
  for (const [processCode, ac] of Object.entries(acceptanceCriteriaData)) {
    const processTemplateId = processMap[processCode];
    if (!processTemplateId) continue;
    const criteria = await prisma.acceptanceCriteria.upsert({
      where: { processTemplateId },
      update: { name: ac.name, scope: ac.scope },
      create: { processTemplateId, code: ac.code, name: ac.name, scope: ac.scope },
    });
    // References are only created for a criteria that has none, so edits made in the app survive a re-seed.
    const existingReferences = await prisma.acceptanceReference.count({ where: { acceptanceCriteriaId: criteria.id } });
    if (existingReferences === 0) {
      await prisma.acceptanceReference.createMany({
        data: ac.references.map((r, i) => ({ acceptanceCriteriaId: criteria.id, name: r.name, referenceNo: r.referenceNo, condition: r.condition ?? null, requirement: r.requirement, sortOrder: i })),
      });
    }
    console.log(`  ✅ [${criteria.code}] ${criteria.name} (${ac.references.length} reference)`);
  }

  // ── Batch 2: Process Dependencies ────────────────────────────────────────────
  console.log("\n🔀 Seeding process dependencies...");
  for (const [processCode, requiredCodes] of Object.entries(processDependencies)) {
    const processId = processMap[processCode];
    if (!processId) continue;
    for (const requiredCode of requiredCodes) {
      const requiredId = processMap[requiredCode];
      if (!requiredId) continue;
      const existing = await prisma.processDependency.findUnique({
        where: { processTemplateId_requiredProcessTemplateId: { processTemplateId: processId, requiredProcessTemplateId: requiredId } },
      });
      if (!existing) {
        await prisma.processDependency.create({
          data: {
            processTemplateId: processId,
            requiredProcessTemplateId: requiredId,
            requiredStatus: ProcessStatusEnum.COMPLETED,
          },
        });
      }
    }
    console.log(`  ✅ ${processCode} depends on: [${requiredCodes.join(", ")}]`);
  }

  // ── Batch 5: Inspection form templates ───────────────────────────────────────
  console.log("\n🖨️  Seeding inspection form templates...");
  for (const tpl of inspectionFormTemplatesData) {
    const created = await prisma.inspectionFormTemplate.upsert({
      where: { code: tpl.code },
      update: {
        title: tpl.title,
        defaultStandardAndCode: tpl.defaultStandardAndCode,
        acceptanceCriteriaText: tpl.acceptanceCriteriaText,
        checklistItems: tpl.checklistItems,
        isActive: true,
        deletedAt: null,
      },
      create: {
        code: tpl.code,
        testType: tpl.testType,
        title: tpl.title,
        defaultStandardAndCode: tpl.defaultStandardAndCode,
        acceptanceCriteriaText: tpl.acceptanceCriteriaText,
        checklistItems: tpl.checklistItems,
        isActive: true,
      },
    });
    console.log(`  ✅ [${created.code}] ${created.title}`);
  }

  console.log("\n✨ Seeding complete.");
  console.log(`\n📌 Default password for all users: ${DEFAULT_PASSWORD}`);
}

main()
  .catch((e) => {
    console.error("❌ Seed failed:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
