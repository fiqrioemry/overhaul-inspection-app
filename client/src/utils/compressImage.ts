// src/utils/compressImage.ts

// The server stores report photos at most 1920px on the long side, so sending anything bigger is
// wasted upload. Shrinking first keeps a report with many phone photos well under the request size
// limits in front of the API (Cloudflare rejects bodies over 100 MB).
const MAX_DIMENSION = 1920;
const SKIP_BELOW_BYTES = 1024 * 1024;
const COMPRESSIBLE = new Set(["image/jpeg", "image/png", "image/webp"]);

async function compressImage(file: File): Promise<File> {
  if (file.size <= SKIP_BELOW_BYTES || !COMPRESSIBLE.has(file.type)) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return file;
    // JPEG has no transparency: paint white first so transparent areas do not turn black.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.jpg`, { type: "image/jpeg", lastModified: file.lastModified });
  } catch {
    // A file the browser cannot decode is sent as it is; the server validates it.
    return file;
  }
}

// One at a time on purpose: decoding dozens of large photos together can exhaust a phone's memory.
export async function compressImages(files: File[]): Promise<File[]> {
  const compressed: File[] = [];
  for (const file of files) compressed.push(await compressImage(file));
  return compressed;
}
