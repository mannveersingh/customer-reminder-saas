import { encode } from "uqr";

// The dark squares of a QR code, as one SVG path on a size x size grid.
export function qrPath(value: string) {
  const { data, size } = encode(value, { border: 2 });
  let path = "";
  data.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) path += `M${x} ${y}h1v1h-1z`;
    }),
  );
  return { path, size };
}

// A QR code drawn as one SVG path (no images, no scripts).
// Part of the main app file on purpose: as a separate download, one failed request took the
// whole order success screen away.
export default function QrCode({ value, label, className = "w-56" }: { value: string; label: string; className?: string }) {
  const { path, size } = qrPath(value);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges" className={`aspect-square max-w-full ${className}`}>
      <rect width={size} height={size} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  );
}
