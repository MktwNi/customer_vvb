import { useMemo } from 'react';
import { encode } from 'uqr';

/**
 * A QR code as an SVG (uqr encodes it here: no image service, nothing sent anywhere). Error correction M, so a printed
 * stand still scans when a little of it is worn or covered; a 2-module quiet zone, drawn white, so it scans on any
 * background. `size` is its width in CSS pixels; it scales cleanly at any size (one path, crisp edges).
 */
export function QrCode({ text, size = 220, label, className }: { text: string; size?: number; label: string; className?: string }) {
  const { n, d } = useMemo(() => {
    const q = encode(text, { ecc: 'M', border: 2 });
    let path = '';
    q.data.forEach((row, y) => row.forEach((on, x) => on && (path += `M${x} ${y}h1v1h-1z`)));
    return { n: q.size, d: path };
  }, [text]);
  return (
    <svg className={className} width={size} height={size} viewBox={`0 0 ${n} ${n}`} role="img" aria-label={label} shapeRendering="crispEdges">
      <rect width={n} height={n} fill="#fff" />
      <path d={d} fill="#14151F" />
    </svg>
  );
}
