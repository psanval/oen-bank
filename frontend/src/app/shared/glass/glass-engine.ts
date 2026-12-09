export interface GlassGeometry {
  w: number;
  h: number;
  r: number;
}

export interface GlassShape {
  bevel: number;
  curvature: number;
  depth: number;
  dpr: number;
}

export interface GlassMaps {
  light: string;
  tint: string;
  shade: string;
  wall: string | null;
  displacement: string;
}

const PULIDO = {
  key: { k: 0.75, e: 38 },
  glint: { k: 1.3, e: 220, counter: 0.45 },
  fresnel: 0.45,
  rim: 0.85,
  rimDark: 0.18,
  glow: 0.4,
};

type Vec3 = [number, number, number];
const normalize = (x: number, y: number, z: number): Vec3 => {
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
};
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (from: number, to: number, v: number) => {
  const t = clamp01((v - from) / (to - from));
  return t * t * (3 - 2 * t);
};

const KEY = normalize(-0.3, -0.86, 0.5);
const KEY_HALF = normalize(KEY[0], KEY[1], KEY[2] + 1);
const FLAT_SHEEN = PULIDO.key.k * KEY_HALF[2] ** PULIDO.key.e;

function sdf(px: number, py: number, halfW: number, halfH: number, r: number): Vec3 {
  const qx = Math.abs(px) - halfW + r;
  const qy = Math.abs(py) - halfH + r;
  const outsideX = qx > 0 ? qx : 0;
  const outsideY = qy > 0 ? qy : 0;
  const outside = Math.hypot(outsideX, outsideY);
  const dist = -(Math.min(Math.max(qx, qy), 0) + outside - r);
  if (qx > 0 && qy > 0) return [dist, (Math.sign(px) * outsideX) / outside, (Math.sign(py) * outsideY) / outside];
  return qx > qy ? [dist, Math.sign(px), 0] : [dist, 0, Math.sign(py)];
}

function bevelFor(g: GlassGeometry, s: GlassShape): number {
  const r = Math.min(g.r, g.w / 2, g.h / 2);
  return Math.max(4, Math.min(s.bevel, Math.max(r * 0.75, 6), Math.min(g.w, g.h) / 2));
}

function render(g: GlassGeometry, s: GlassShape) {
  const { w, h } = g;
  const radius = Math.min(g.r, w / 2, h / 2);
  const bevel = bevelFor(g, s);
  const dpr = s.dpr;
  const W = Math.max(1, Math.round(w * dpr));
  const H = Math.max(1, Math.round(h * dpr));
  const D = Math.round(s.depth * dpr);
  const halfW = w / 2;
  const halfH = h / 2;
  const antialias = 0.5 / dpr + 0.35;
  const curvature = clamp01(s.curvature);

  const light = new Uint8ClampedArray(W * H * 4);
  const tint = new Uint8ClampedArray(W * H * 4);
  const shade = new Uint8ClampedArray(W * H * 4);
  const put = (map: Uint8ClampedArray, offset: number, value: number) => {
    map[offset] = map[offset + 1] = map[offset + 2] = 255;
    map[offset + 3] = 255 * clamp01(value);
  };

  const cornerPoint = radius - (radius - bevel / 2) * Math.SQRT1_2;
  const glintOffset = 1.3 * bevel * Math.SQRT1_2;
  const glintHeight = 1.25 * bevel;
  const glints: [number, number, number, number][] = [
    [cornerPoint - glintOffset, cornerPoint - glintOffset, glintHeight, PULIDO.glint.k],
    [w - cornerPoint + glintOffset, h - cornerPoint + glintOffset, glintHeight, PULIDO.glint.k * PULIDO.glint.counter],
  ];

  const band = bevel + 3;
  const edgeColumns = Math.min(W, Math.ceil((radius + band) * dpr));

  const shadePixel = (i: number, j: number) => {
    const x = (i + 0.5) / dpr;
    const y = (j + 0.5) / dpr;
    const [dist, outX, outY] = sdf(x - halfW, y - halfH, halfW, halfH, radius);
    if (dist < -antialias || dist > band) return;
    const offset = (j * W + i) * 4;
    const coverage = smooth(-antialias, antialias, dist);

    const along = clamp01(dist / bevel);
    const slope = curvature * (1 - along) ** 1.15;
    const nz = Math.sqrt(1 - slope * slope);
    const nx = outX * slope;
    const ny = outY * slope;
    const steepness = curvature > 0 ? clamp01(slope / curvature) : 0;
    const upper = outY < 0 ? -outY : 0;
    const lower = outY > 0 ? outY : 0;

    let lightValue = PULIDO.key.k * Math.max(0, nx * KEY_HALF[0] + ny * KEY_HALF[1] + nz * KEY_HALF[2]) ** PULIDO.key.e;
    for (const [glintX, glintY, glintZ, strength] of glints) {
      const [lx, ly, lz] = normalize(glintX - x, glintY - y, glintZ);
      const [hx, hy, hz] = normalize(lx, ly, lz + 1);
      lightValue += strength * Math.max(0, nx * hx + ny * hy + nz * hz) ** PULIDO.glint.e;
    }
    lightValue = Math.max(0, lightValue - FLAT_SHEEN);
    const reflectedY = 2 * nz * ny;
    const fresnel = (1 - nz) ** 1.4;
    lightValue += PULIDO.fresnel * fresnel * smooth(0, 0.8, -reflectedY);
    const rimLine = Math.exp(-(((dist - 0.55) / 0.5) ** 2));
    lightValue += PULIDO.rim * rimLine * (0.15 + 0.85 * upper) * (1 - 0.85 * lower);

    const tintValue = steepness ** 1.3 + PULIDO.glow * steepness ** 2 * smooth(0, 0.9, outY);
    const shadeValue = PULIDO.rimDark * Math.exp(-(((dist - 1.8) / 0.65) ** 2)) * upper;

    put(light, offset, lightValue * coverage);
    put(tint, offset, tintValue * coverage);
    put(shade, offset, shadeValue * coverage);
  };

  for (let j = 0; j < H; j++) {
    const y = (j + 0.5) / dpr;
    if (y > band && y < h - band) {
      for (let i = 0; i < edgeColumns; i++) shadePixel(i, j);
      for (let i = Math.max(edgeColumns, W - edgeColumns); i < W; i++) shadePixel(i, j);
    } else {
      for (let i = 0; i < W; i++) shadePixel(i, j);
    }
  }

  let wall: Uint8ClampedArray | null = null;
  if (D > 0) {
    const wallDepth = D / dpr;
    wall = new Uint8ClampedArray(W * (H + D) * 4);
    const wallAntialias = antialias + 0.4;
    const firstRow = Math.max(0, Math.floor((h - radius - 1) * dpr));
    for (let j = firstRow; j < H + D; j++) {
      const y = (j + 0.5) / dpr;
      for (let i = 0; i < W; i++) {
        const x = (i + 0.5) / dpr;
        const [distShifted] = sdf(x - halfW, y - halfH - wallDepth, halfW, halfH, radius);
        if (distShifted < -wallAntialias) continue;
        const [distFace] = sdf(x - halfW, y - halfH, halfW, halfH, radius);
        const visible = smooth(-wallAntialias, wallAntialias, distShifted) * (1 - smooth(-antialias, antialias, distFace));
        if (visible <= 0) continue;
        const down = clamp01(-distFace / wallDepth);
        put(wall, (j * W + i) * 4, (0.35 + 0.4 * down ** 1.4) * visible);
      }
    }
  }

  const dw = Math.max(1, Math.round(w));
  const dh = Math.max(1, Math.round(h));
  const disp = new Uint8ClampedArray(dw * dh * 4);
  for (let j = 0; j < dh; j++) {
    for (let i = 0; i < dw; i++) {
      const o = (j * dw + i) * 4;
      disp[o] = 128;
      disp[o + 1] = 128;
      disp[o + 3] = 255;
      const [dist, outX, outY] = sdf(i + 0.5 - halfW, j + 0.5 - halfH, halfW, halfH, radius);
      if (dist < 0 || dist > bevel) continue;
      const m = (1 - dist / bevel) ** 1.6;
      disp[o] = 128 - 127 * outX * m;
      disp[o + 1] = 128 - 127 * outY * m;
    }
  }

  return { W, H, D, light, tint, shade, wall, disp, dw, dh };
}

function canvasFor(data: Uint8ClampedArray, width: number, height: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  const img = new ImageData(width, height);
  img.data.set(data);
  c.getContext('2d')!.putImageData(img, 0, 0);
  return c;
}
function toObjectUrl(data: Uint8ClampedArray, width: number, height: number): Promise<string> {
  return new Promise((resolve) =>
    canvasFor(data, width, height).toBlob((blob) =>
      resolve(`url("${blob ? URL.createObjectURL(blob) : ''}")`),
    ),
  );
}

const cache = new Map<string, Promise<GlassMaps>>();
const queue: (() => void)[] = [];
let scheduled = false;

function pump(): void {
  scheduled = false;
  const start = performance.now();
  while (queue.length && performance.now() - start < 10) queue.shift()!();
  if (queue.length) schedule();
}
function schedule(): void {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(pump);
}

export function glassMapsKey(g: GlassGeometry, s: GlassShape): string {
  return `${Math.round(g.w)}x${Math.round(g.h)}r${Math.round(g.r)}b${s.bevel}c${s.curvature}d${s.depth}@${s.dpr}`;
}

export function requestGlassMaps(g: GlassGeometry, s: GlassShape): Promise<GlassMaps> {
  const key = glassMapsKey(g, s);
  const hit = cache.get(key);
  if (hit) return hit;
  const job = new Promise<GlassMaps>((resolve) => {
    queue.push(() => {
      const m = render(g, s);
      const displacement = canvasFor(m.disp, m.dw, m.dh).toDataURL('image/png');
      Promise.all([
        toObjectUrl(m.light, m.W, m.H),
        toObjectUrl(m.tint, m.W, m.H),
        toObjectUrl(m.shade, m.W, m.H),
        m.wall ? toObjectUrl(m.wall, m.W, m.H + m.D) : Promise.resolve(null),
      ]).then(([light, tint, shade, wall]) => resolve({ light, tint, shade, wall, displacement }));
    });
    schedule();
  });
  cache.set(key, job);
  return job;
}
