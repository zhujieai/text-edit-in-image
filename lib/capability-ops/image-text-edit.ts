// The image text editor's engine. Everything here runs in the visitor's
// browser on pixels the page already holds: cover the selected words with a
// background-matched patch, draw the new words in a matched font at the old
// size and colour, and hand back a canvas the page can export as PNG.
// No upload, no fetch, no telemetry — the free job never leaves the tab.
// Visitor-facing words are NOT written here: the engine returns reasons and
// measured notes, and the page renders its own strings for them.

export type Box = { x: number; y: number; w: number; h: number };

export type TextEditOp = {
  box: Box;
  text: string;
  /** Visitor override in canvas px; fitted from the box when absent. */
  fontSize?: number;
  /** Visitor override as hex; sampled from the old words' ink when absent. */
  color?: string;
};

export type RGB = { r: number; g: number; b: number };

export type EditNote = {
  fontName: string;
  fontWeight: number;
  fontSize: number;
  patch: "flat" | "gradient" | "nearby";
  color: string;
};

export type EditOutcome = {
  canvas: HTMLCanvasElement;
  notes: EditNote[];
};

type Ctx2D = CanvasRenderingContext2D & { letterSpacing?: string; filter?: string };

export const MAX_INPUT_BYTES = 20 * 1024 * 1024;
export const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];

const FONTS: Array<{ name: string; stack: string; weightPlausible: (density: number) => Array<number> }> = [
  { name: "Arial", stack: "Arial, 'Helvetica Neue', Helvetica, sans-serif", weightPlausible: () => [400, 700] },
  { name: "Verdana", stack: "Verdana, Geneva, 'DejaVu Sans', sans-serif", weightPlausible: (d) => (d > 0.26 ? [700, 400] : [400, 700]) },
  { name: "Trebuchet MS", stack: "'Trebuchet MS', Tahoma, Verdana, sans-serif", weightPlausible: () => [400, 700] },
  { name: "Georgia", stack: "Georgia, 'Times New Roman', Times, serif", weightPlausible: (d) => (d > 0.3 ? [700, 400] : [400, 700]) },
  { name: "Courier New", stack: "'Courier New', Courier, monospace", weightPlausible: () => [400, 700] },
  { name: "Impact", stack: "Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif", weightPlausible: (d) => (d > 0.32 ? [400, 700] : [700, 400]) },
];

function measureCtx(): Ctx2D {
  const canvas = document.createElement("canvas");
  canvas.width = 8;
  canvas.height = 8;
  return canvas.getContext("2d") as Ctx2D;
}

export function hexOf(color: RGB): string {
  const byte = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${byte(color.r)}${byte(color.g)}${byte(color.b)}`;
}

function clampBox(box: Box, width: number, height: number): Box {
  const x = Math.max(0, Math.min(width - 4, Math.round(box.x)));
  const y = Math.max(0, Math.min(height - 4, Math.round(box.y)));
  return {
    x,
    y,
    w: Math.max(4, Math.min(width - x, Math.round(box.w))),
    h: Math.max(4, Math.min(height - y, Math.round(box.h))),
  };
}

function meanOf(data: ImageData, x0: number, y0: number, x1: number, y1: number): { mean: RGB; dev: number } {
  let r = 0;
  let g = 0;
  let b = 0;
  let count = 0;
  const stride = Math.max(1, Math.floor(Math.max(x1 - x0, y1 - y0) / 64));
  for (let y = y0; y < y1; y += stride) {
    for (let x = x0; x < x1; x += stride) {
      const at = (y * data.width + x) * 4;
      r += data.data[at];
      g += data.data[at + 1];
      b += data.data[at + 2];
      count += 1;
    }
  }
  if (!count) return { mean: { r: 255, g: 255, b: 255 }, dev: 0 };
  r /= count;
  g /= count;
  b /= count;
  let spread = 0;
  for (let y = y0; y < y1; y += stride) {
    for (let x = x0; x < x1; x += stride) {
      const at = (y * data.width + x) * 4;
      spread += Math.abs(data.data[at] - r) + Math.abs(data.data[at + 1] - g) + Math.abs(data.data[at + 2] - b);
    }
  }
  return { mean: { r, g, b }, dev: spread / count / 3 };
}

export type PatchPlan =
  | { kind: "flat"; color: RGB }
  | { kind: "gradient"; axis: "v" | "h"; from: RGB; to: RGB }
  | { kind: "nearby"; color: RGB };

/** Read the background around the box and decide how the patch fills it. */
export function analyzePatch(ctx: Ctx2D, box: Box): { patch: PatchPlan; ink: string; density: number } {
  const { width: W, height: H } = ctx.canvas;
  const data = ctx.getImageData(0, 0, W, H);
  const edge = Math.max(2, Math.min(6, Math.round(Math.min(box.w, box.h) / 8)));
  const band = (x0: number, y0: number, x1: number, y1: number) => meanOf(data, x0, y0, x1, y1);
  const top = band(box.x, Math.max(0, box.y - edge), box.x + box.w, box.y);
  const bottom = band(box.x, Math.min(H, box.y + box.h), box.x + box.w, Math.min(H, box.y + box.h + edge));
  const left = band(Math.max(0, box.x - edge), box.y, box.x, box.y + box.h);
  const right = band(box.x + box.w, box.y, Math.min(W, box.x + box.w + edge), box.y + box.h);

  const near = (a: RGB, b: RGB, tol = 14) => Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(b.b !== undefined ? a.b - b.b : 0) < tol * 3;
  const flat = top.dev < 10 && bottom.dev < 10 && left.dev < 10 && right.dev < 10;
  let patch: PatchPlan;
  if (flat && near(top.mean, bottom.mean) && near(left.mean, right.mean)) {
    patch = { kind: "flat", color: {
      r: (top.mean.r + bottom.mean.r + left.mean.r + right.mean.r) / 4,
      g: (top.mean.g + bottom.mean.g + left.mean.g + right.mean.g) / 4,
      b: (top.mean.b + bottom.mean.b + left.mean.b + right.mean.b) / 4,
    } };
  } else if (flat && !near(top.mean, bottom.mean) && near(left.mean, right.mean)) {
    patch = { kind: "gradient", axis: "v", from: top.mean, to: bottom.mean };
  } else if (flat && !near(left.mean, right.mean)) {
    patch = { kind: "gradient", axis: "h", from: left.mean, to: right.mean };
  } else {
    patch = { kind: "nearby", color: {
      r: (top.mean.r + bottom.mean.r + left.mean.r + right.mean.r) / 4,
      g: (top.mean.g + bottom.mean.g + left.mean.g + right.mean.g) / 4,
      b: (top.mean.b + bottom.mean.b + left.mean.b + right.mean.b) / 4,
    } };
  }

  // The old words' ink: pixels well away from the box-edge background.
  const inner = ctx.getImageData(box.x, box.y, box.w, box.h);
  const ink: RGB[] = [];
  let total = 0;
  let hits = 0;
  const bg = patch.kind === "gradient"
    ? { r: (patch.from.r + patch.to.r) / 2, g: (patch.from.g + patch.to.g) / 2, b: (patch.from.b + patch.to.b) / 2 }
    : patch.color;
  for (let at = 0; at < inner.data.length; at += 4) {
    total += 1;
    const dr = inner.data[at] - bg.r;
    const dg = inner.data[at + 1] - bg.g;
    const db = inner.data[at + 2] - bg.b;
    if (Math.sqrt(dr * dr + dg * dg + db * db) > 70) {
      hits += 1;
      ink.push({ r: inner.data[at], g: inner.data[at + 1], b: inner.data[at + 2] });
    }
  }
  ink.sort((a, b) => (a.r + a.g + a.b) - (b.r + b.g + b.b));
  const mid = ink.length ? ink[Math.floor(ink.length / 2)] : { r: 17, g: 24, b: 39 };
  return { patch, ink: hexOf(mid), density: total ? hits / total : 0 };
}

function drawPatch(ctx: Ctx2D, box: Box, patch: PatchPlan): void {
  const pad = 2;
  const patchCanvas = document.createElement("canvas");
  patchCanvas.width = box.w + pad * 2;
  patchCanvas.height = box.h + pad * 2;
  const pctx = patchCanvas.getContext("2d") as Ctx2D;
  if (patch.kind === "gradient") {
    const gradient = patch.axis === "v"
      ? pctx.createLinearGradient(0, 0, 0, patchCanvas.height)
      : pctx.createLinearGradient(0, 0, patchCanvas.width, 0);
    gradient.addColorStop(0, hexOf(patch.from));
    gradient.addColorStop(1, hexOf(patch.to));
    pctx.fillStyle = gradient;
  } else {
    pctx.fillStyle = hexOf(patch.color);
  }
  pctx.fillRect(0, 0, patchCanvas.width, patchCanvas.height);
  let out: HTMLCanvasElement = patchCanvas;
  if (typeof pctx.filter === "string") {
    const soft = document.createElement("canvas");
    soft.width = patchCanvas.width;
    soft.height = patchCanvas.height;
    const sctx = soft.getContext("2d") as Ctx2D;
    sctx.filter = "blur(0.7px)";
    sctx.drawImage(patchCanvas, 0, 0);
    sctx.filter = "none";
    out = soft;
  }
  ctx.drawImage(out, box.x - pad, box.y - pad);
}

export type FontMatch = { family: string; stack: string; weight: number; size: number; spacing: number };

/** Fit the replacement into the box's footprint: family, weight, size, spacing. */
export function matchFont(box: Box, text: string, density: number, sizeOverride?: number): FontMatch {
  const mctx = measureCtx();
  const probe = text.length ? text : "Ag";
  let best: FontMatch | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const font of FONTS) {
    for (const weight of font.weightPlausible(density)) {
      mctx.font = `${weight} 100px ${font.stack}`;
      const metrics = mctx.measureText(probe);
      const ascent = metrics.actualBoundingBoxAscent;
      const descent = metrics.actualBoundingBoxDescent;
      if (!ascent) continue;
      const glyphHeight = ascent + descent;
      let size = (box.h / glyphHeight) * 100;
      let predicted = (metrics.width * box.h) / glyphHeight;
      let spacing = 0;
      if (sizeOverride && sizeOverride > 4) {
        size = sizeOverride;
        predicted = (metrics.width / 100) * size;
      }
      if (predicted > box.w * 1.08 && predicted > 0) {
        const shrink = Math.max(8, (size * box.w) / predicted);
        if (!sizeOverride || shrink < size) size = shrink;
        predicted = (metrics.width / 100) * size;
      } else if (!sizeOverride && predicted < box.w * 0.85 && probe.length > 1) {
        spacing = Math.min((box.w - predicted) / (probe.length - 1), size * 0.28);
      }
      const widthScore = Math.abs(predicted - box.w) / Math.max(box.w, 1);
      const heightScore = sizeOverride ? 0 : Math.abs(size - (box.h / glyphHeight) * 100) / Math.max(size, 1) * 0.2;
      const score = widthScore + heightScore;
      if (score < bestScore) {
        bestScore = score;
        best = { family: font.name, stack: font.stack, weight, size: Math.max(8, Math.round(size * 10) / 10), spacing: Math.round(spacing * 10) / 10 };
      }
    }
  }
  return best ?? { family: "Arial", stack: "Arial, sans-serif", weight: 400, size: Math.max(10, Math.round(box.h * 0.72)), spacing: 0 };
}

/** Apply every op to a fresh copy of the source; undo just re-renders. */
export function renderEdits(source: HTMLCanvasElement, ops: TextEditOp[]): EditOutcome {
  const canvas = document.createElement("canvas");
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true }) as Ctx2D;
  ctx.drawImage(source, 0, 0);
  const notes: EditNote[] = [];
  for (const op of ops) {
    const box = clampBox(op.box, canvas.width, canvas.height);
    const { patch, ink, density } = analyzePatch(ctx, box);
    drawPatch(ctx, box, patch);
    if (op.text.trim().length) {
      const font = matchFont(box, op.text, density, op.fontSize);
      ctx.save();
      ctx.font = `${font.weight} ${font.size}px ${font.stack}`;
      if (typeof ctx.letterSpacing === "string" || "letterSpacing" in ctx) ctx.letterSpacing = `${font.spacing}px`;
      ctx.fillStyle = op.color && op.color.trim() ? op.color.trim() : ink;
      const metrics = ctx.measureText(op.text);
      const ascent = metrics.actualBoundingBoxAscent || font.size * 0.7;
      const descent = metrics.actualBoundingBoxDescent || 0;
      const baseline = box.y + Math.max(ascent, Math.min(box.h, (box.h * ascent) / Math.max(ascent + descent, 1)));
      ctx.fillText(op.text, box.x, baseline);
      ctx.restore();
      notes.push({ fontName: font.family, fontWeight: font.weight, fontSize: Math.round(font.size), patch: patch.kind, color: op.color && op.color.trim() ? op.color.trim() : ink });
    } else {
      notes.push({ fontName: "—", fontWeight: 0, fontSize: 0, patch: patch.kind, color: ink });
    }
  }
  return { canvas, notes };
}

export type EditRunOutcome = {
  status: "success" | "error";
  reason?: "no-image" | "bad-type" | "too-large" | "no-selection" | "bad-selection" | "decode-failed";
  file?: { url: string; name: string; mimeType: string; bytes: number };
  notes?: EditNote[];
};

function toCanvas(bitmap: ImageBitmap | HTMLImageElement, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d") as Ctx2D;
  ctx.drawImage(bitmap as CanvasImageSource, 0, 0);
  return canvas;
}

async function decode(file: Blob): Promise<HTMLCanvasElement> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return toCanvas(bitmap, bitmap.width, bitmap.height);
    } catch {
      /* fall through to the <img> path */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.decoding = "async";
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("decode-failed"));
      image.src = url;
    });
    return toCanvas(image, image.naturalWidth, image.naturalHeight);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * The capability runner for image-text-editor: one edit against one uploaded
 * file. `selection` carries the box the visitor drew as JSON. The interactive
 * editor re-uses renderEdits() for follow-up edits and undo so the whole
 * surface runs on one engine.
 */
export async function run(values: Record<string, unknown>): Promise<EditRunOutcome> {
  const source = values.source;
  if (!(source instanceof Blob)) return { status: "error", reason: "no-image" };
  if (source.size > MAX_INPUT_BYTES) return { status: "error", reason: "too-large" };
  if (source.type && !ACCEPTED_TYPES.includes(source.type)) return { status: "error", reason: "bad-type" };
  const box = parseSelection(values.selection);
  if (!box) return { status: "error", reason: "no-selection" };
  let sourceCanvas: HTMLCanvasElement;
  try {
    sourceCanvas = await decode(source);
  } catch {
    return { status: "error", reason: "decode-failed" };
  }
  const op: TextEditOp = {
    box,
    text: typeof values.replacement === "string" ? values.replacement : "",
    fontSize: typeof values.fontsize === "number" ? values.fontsize : typeof values.fontsize === "string" && values.fontsize.trim() ? Number(values.fontsize) || undefined : undefined,
    color: typeof values.textcolor === "string" ? values.textcolor : undefined,
  };
  const { canvas, notes } = renderEdits(sourceCanvas, [op]);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) return { status: "error", reason: "decode-failed" };
  const base = source instanceof File && source.name ? source.name.replace(/\.[^.]+$/, "") : "image";
  return { status: "success", file: { url: URL.createObjectURL(blob), name: `${base}-edited.png`, mimeType: "image/png", bytes: blob.size }, notes };
}

export function parseSelection(value: unknown): Box | null {
  if (!value) return null;
  let raw: unknown = value;
  if (typeof value === "string") {
    // The field reads "x, y, w × h" — what dragging on the image writes. JSON
    // is accepted too, so a pasted coordinate object or an API call both work.
    const human = value.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*[x×]\s*(-?\d+(?:\.\d+)?)\s*$/i);
    if (human) {
      raw = { x: Number(human[1]), y: Number(human[2]), w: Number(human[3]), h: Number(human[4]) };
    } else {
      try {
        raw = JSON.parse(value);
      } catch {
        return null;
      }
    }
  }
  if (typeof raw !== "object" || raw === null) return null;
  const box = raw as Record<string, unknown>;
  const x = Number(box.x);
  const y = Number(box.y);
  const w = Number(box.w);
  const h = Number(box.h);
  if (![x, y, w, h].every((n) => Number.isFinite(n)) || w < 4 || h < 4) return null;
  return { x, y, w, h };
}

/** The contract's runner shape for this capability, for the generic panel
 * path. The interactive editor drives renderEdits() directly; this adapter
 * exposes the same engine so any caller gets identical output. */
export async function runCapability(
  values: Record<string, unknown>,
): Promise<import("../capability-runtime").CapabilityResult> {
  const outcome = await run(values);
  if (outcome.status === "error") {
    return { status: "error", message: outcome.reason ?? "error" };
  }
  return {
    status: "success",
    file: outcome.file,
    diagnostics: (outcome.notes ?? []).map((note, index) => ({
      label: `#${index + 1}`,
      value: `${note.fontName} ${note.fontWeight} · ${note.fontSize}px · ${note.patch}`,
    })),
  };
}
