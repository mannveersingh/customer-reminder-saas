// Product photos: checked, then redrawn smaller in the browser. Only the redrawn
// copy is uploaded, never the original file, so odd or harmful files can't get through.

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const ALLOWED = ["image/jpeg", "image/png", "image/webp"];

// What the first bytes say the file is. A renamed file (an SVG called photo.png) fails.
export function sniffImageType(bytes: Uint8Array): string | null {
  const text = (from: number, to: number) => String.fromCharCode(...bytes.slice(from, to));
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes[0] === 0x89 && text(1, 4) === "PNG") return "image/png";
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  return null;
}

// An error message for the owner, or null if the photo can be used.
export async function checkPhoto(file: File): Promise<string | null> {
  const real = sniffImageType(new Uint8Array(await file.slice(0, 12).arrayBuffer()));
  if (!ALLOWED.includes(file.type) || !real) return "JPG, PNG ya WebP photo chuno.";
  if (file.size > MAX_PHOTO_BYTES) return "Photo 5 MB se badi hai. Chhoti photo chuno.";
  return null;
}

function encode(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

// Redraws to at most `maxSide` pixels and about `targetBytes`, lowering quality and
// then size until it fits. WebP where the browser can make it, otherwise JPEG.
export async function shrinkPhoto(
  source: ImageBitmap,
  maxSide: number,
  targetBytes: number,
  type = "image/webp",
): Promise<Blob> {
  let scale = Math.min(1, maxSide / Math.max(source.width, source.height));
  let last: Blob | null = null;
  for (let round = 0; round < 6; round++) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.fillStyle = "#ffffff"; // transparent parts become white, not black
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.82, 0.72, 0.62, 0.52]) {
      let blob = await encode(canvas, type, quality);
      // Some browsers can't make WebP and silently return PNG instead.
      if (!blob || blob.type !== type) {
        type = "image/jpeg";
        blob = await encode(canvas, type, quality);
      }
      if (!blob) throw new Error("could not encode");
      last = blob;
      if (blob.size <= targetBytes) return blob;
    }
    scale *= 0.8;
  }
  return last!;
}

export type PreparedPhoto = { main: Blob; thumb: Blob; ext: "webp" | "jpg" };

// A payment screenshot: larger than a product photo so the text stays readable. No thumbnail.
export async function prepareScreenshot(file: File): Promise<PreparedPhoto> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const main = await shrinkPhoto(bitmap, 1600, 300_000);
    return { main, thumb: main, ext: main.type === "image/webp" ? "webp" : "jpg" };
  } finally {
    bitmap.close();
  }
}

// A 1200px photo (about 150 KB) for the product, and a 480px copy (about 40 KB) for lists.
export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const main = await shrinkPhoto(bitmap, 1200, 150_000);
    const thumb = await shrinkPhoto(bitmap, 480, 40_000, main.type);
    return { main, thumb, ext: main.type === "image/webp" ? "webp" : "jpg" };
  } finally {
    bitmap.close();
  }
}

// The middle of a photo in the wanted shape, e.g. 1200 x 630 for link previews.
export function cropBox(width: number, height: number, ratio: number) {
  const w = Math.min(width, Math.round(height * ratio));
  const h = Math.min(height, Math.round(width / ratio));
  return { x: Math.floor((width - w) / 2), y: Math.floor((height - h) / 2), w, h };
}

async function prepareCropped(file: File, ratio: number, maxSide: number): Promise<PreparedPhoto> {
  const whole = await createImageBitmap(file, { imageOrientation: "from-image" });
  const { x, y, w, h } = cropBox(whole.width, whole.height, ratio);
  const part = await createImageBitmap(whole, x, y, w, h);
  whole.close();
  try {
    // JPEG, not WebP: not every app shows WebP in link previews.
    const main = await shrinkPhoto(part, maxSide, 180_000, "image/jpeg");
    const thumb = await shrinkPhoto(part, 480, 40_000, "image/jpeg");
    return { main, thumb, ext: "jpg" };
  } finally {
    part.close();
  }
}

export const prepareCover = (file: File) => prepareCropped(file, 1200 / 630, 1200);
export const prepareLogo = (file: File) => prepareCropped(file, 1, 600);
