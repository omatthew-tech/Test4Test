// SVG geometry derived from Test4TestMark. Each arrow is one continuous outline,
// including its head, so there is no separate stroke/head seam at the corners.
type Point = { x: number; y: number };
type Segment =
  | { length: number; x: number; y: number; dx: number; dy: number }
  | { length: number; cx: number; cy: number; angle: number };

const radius = 150;
const quarter = (Math.PI * radius) / 2;
const segments: Segment[] = [
  { length: 324, x: 350, y: 208, dx: 1, dy: 0 },
  { length: quarter, cx: 674, cy: 358, angle: -Math.PI / 2 },
  { length: 273, x: 824, y: 358, dx: 0, dy: 1 },
  { length: quarter, cx: 674, cy: 631, angle: 0 },
  { length: 324, x: 674, y: 781, dx: -1, dy: 0 },
  { length: quarter, cx: 350, cy: 631, angle: Math.PI / 2 },
  { length: 273, x: 200, y: 631, dx: 0, dy: -1 },
  { length: quarter, cx: 350, cy: 358, angle: Math.PI },
];
const perimeter = segments.reduce((total, segment) => total + segment.length, 0);
const start = 324 + quarter + 273 / 2;

function onLoop(distance: number, offset: number): Point {
  let remaining = ((distance % perimeter) + perimeter) % perimeter;
  for (const segment of segments) {
    if (remaining > segment.length) {
      remaining -= segment.length;
      continue;
    }
    if ("angle" in segment) {
      const angle = segment.angle + remaining / radius;
      // Exact normals avoid noisy one-pixel tangent measurements.
      return {
        x: segment.cx + (radius - offset) * Math.cos(angle),
        y: segment.cy + (radius - offset) * Math.sin(angle),
      };
    }
    return {
      x: segment.x + segment.dx * remaining - segment.dy * offset,
      y: segment.y + segment.dy * remaining + segment.dx * offset,
    };
  }
  return { x: 350, y: 208 + offset };
}

function makeOutline(): Point[] {
  const tail = -perimeter / 2 + 64;
  const outline: Point[] = [{ x: tail + 8, y: -54 }];
  const lineTo = (x: number, y: number) => {
    const from = outline[outline.length - 1];
    const count = Math.max(1, Math.ceil(Math.hypot(x - from.x, y - from.y) / 12));
    for (let index = 1; index <= count; index += 1) {
      const t = index / count;
      outline.push({ x: from.x + (x - from.x) * t, y: from.y + (y - from.y) * t });
    }
  };
  const curveTo = (cx: number, cy: number, x: number, y: number) => {
    const from = outline[outline.length - 1];
    for (let index = 1; index <= 12; index += 1) {
      const t = index / 12;
      const u = 1 - t;
      outline.push({
        x: u * u * from.x + 2 * u * t * cx + t * t * x,
        y: u * u * from.y + 2 * u * t * cy + t * t * y,
      });
    }
  };

  lineTo(-108, -54);
  lineTo(-108, -88);
  curveTo(-108, -104, -96, -92);
  lineTo(-8, -9);
  curveTo(1, 0, -8, 9);
  lineTo(-96, 92);
  curveTo(-108, 104, -108, 88);
  lineTo(-108, 54);
  lineTo(tail + 8, 54);
  curveTo(tail, 54, tail, 46);
  lineTo(tail, -46);
  curveTo(tail, -54, tail + 8, -54);
  return outline;
}

const outline = makeOutline();

export function loadingArrowPath(phase: number): string {
  const tip = start + phase * perimeter;
  return `${outline
    .map((point, index) => {
      const position = onLoop(tip + point.x, point.y);
      return `${index === 0 ? "M" : "L"}${position.x.toFixed(2)} ${position.y.toFixed(2)}`;
    })
    .join("")}Z`;
}
