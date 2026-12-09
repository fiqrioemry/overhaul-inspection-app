// src/features/tanks/tank-documents.utils.ts

// "roof-plate.pdf" -> { base: "roof-plate", extension: ".pdf" }. A rename edits the base only;
// the server keeps the extension too.
export function splitFileName(name: string): { base: string; extension: string } {
  const match = /^(.+?)(\.[A-Za-z0-9]{1,8})$/.exec(name);
  return match ? { base: match[1], extension: match[2] } : { base: name, extension: "" };
}
