import { APP_NAME } from "../config";
import { qrPath } from "../components/QrCode";

// The counter poster as a picture (A4 at 150 dpi), drawn on the phone. Same look as the one on
// the screen in ShareShop.tsx.

// Breaks a long shop name into lines that fit. `measure` gives the width of a text.
export function wrapText(text: string, maxWidth: number, measure: (t: string) => number): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/)) {
    const last = lines.at(-1);
    if (last !== undefined && measure(`${last} ${word}`) <= maxWidth) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

export function posterImage(shop: string, link: string, accent: string, call: string, badge = true): Promise<Blob | null> {
  const W = 1240;
  const H = 1754;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return Promise.resolve(null);
  const font = (size: number, weight = "bold") => (ctx.font = `${weight} ${size}px system-ui, sans-serif`);
  const middle = (text: string, y: number) => ctx.fillText(text, W / 2, y, W - 120);

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = accent;
  ctx.fillRect(0, 0, W, 420);
  ctx.fillRect(0, H - 130, W, 130);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.fillStyle = "#ffffff";
  let size = 120;
  let lines: string[];
  do {
    font(size);
    lines = wrapText(shop, W - 140, (t) => ctx.measureText(t).width);
    size -= 8;
  } while (size > 48 && (lines.length > 2 || lines.some((l) => ctx.measureText(l).width > W - 140)));
  const step = (size + 8) * 1.15;
  lines.slice(0, 3).forEach((line, i, all) => middle(line, 210 + (i - (all.length - 1) / 2) * step));

  const { path, size: cells } = qrPath(link);
  const side = 820;
  const cell = Math.floor(side / cells); // whole pixels: sharp edges scan best
  ctx.save();
  ctx.translate(Math.round((W - cell * cells) / 2), 480);
  ctx.scale(cell, cell);
  ctx.fillStyle = "#000000";
  ctx.fill(new Path2D(path));
  ctx.restore();

  ctx.fillStyle = "#111827";
  font(84);
  middle(call, 1390);
  font(40, "normal");
  middle(link.replace(/^https?:\/\//, ""), 1490);
  ctx.fillStyle = "#ffffff";
  font(40);
  if (badge) middle(`Powered by ${APP_NAME}`, H - 65);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}
