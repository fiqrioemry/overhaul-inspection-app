import type { ProcessType } from "generated/prisma";

// A TankProcess has no name/type of its own — both live on its ProcessTemplate, so renaming a
// template renames every tank's process while status/dates/remarks stay per tank process.
// Repositories select this relation and responses flatten it back to `name` / `type`, which is
// the shape clients already consume.
export const processTemplateRefSelect = { select: { name: true, type: true } } as const;

interface WithTemplateRef {
  processTemplate: { name: string; type: ProcessType };
}

/** Replaces `processTemplate` with the flat `name` / `type` fields. */
export function flattenProcessRef<T extends WithTemplateRef>(
  process: T,
): Omit<T, "processTemplate"> & { name: string; type: ProcessType } {
  const { processTemplate, ...rest } = process;
  return { ...rest, name: processTemplate.name, type: processTemplate.type };
}

/** Adds `name` / `type` while keeping the full `processTemplate` relation. */
export function withProcessRef<T extends WithTemplateRef>(process: T): T & { name: string; type: ProcessType } {
  return { ...process, name: process.processTemplate.name, type: process.processTemplate.type };
}

/** Same as flattenProcessRef for a nullable relation (reports whose process was deleted). */
export function flattenProcessRefOrNull<T extends WithTemplateRef>(process: T | null | undefined) {
  return process ? flattenProcessRef(process) : null;
}
