import { encode } from "uqr";

// QR code for the UPI payment link, drawn as one SVG path (no images, no scripts).
// Part of the main app file on purpose: as a separate download, one failed request took the
// whole order success screen away.
export default function UpiQr({ value }: { value: string }) {
  const { data, size } = encode(value, { border: 2 });
  let path = "";
  data.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) path += `M${x} ${y}h1v1h-1z`;
    }),
  );
  return (
    <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label="UPI payment QR code" shapeRendering="crispEdges" className="aspect-square w-56 max-w-full">
      <rect width={size} height={size} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  );
}
