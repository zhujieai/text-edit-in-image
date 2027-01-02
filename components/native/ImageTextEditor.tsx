"use client";

// The free editor: the visitor's image never leaves the tab. It renders the
// layout kit's tool frame and drives lib/capability-ops/image-text-edit.ts
// (the engine) for every pixel decision. Every word here comes in as props —
// the field labels from the capability contract, the rest from
// lib/ui-strings.ts via the page. No lib/site-config import.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Dropzone, Field, PrimaryAction, ToolFrame } from "@/components/Layout";
import {
  ACCEPTED_TYPES,
  FONT_CHOICES,
  MAX_INPUT_BYTES,
  detectTextBox,
  fontChoiceById,
  parseSelection,
  renderEdits,
  type Box,
  type EditNote,
  type TextEditOp,
} from "@/lib/capability-ops/image-text-edit";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";

export type EditorLabels = {
  source: string;
  selection: string;
  replacement: string;
  fontsize: string;
  textcolor: string;
  /** Optional: the font dropdown's label; the editor falls back to its own. */
  fontfamily?: string;
};

type Props = {
  t: UiStrings;
  labels: EditorLabels;
  maxBytes?: number;
};

/** The sample photo the Open-the-example button draws, so the whole loop —
 * draw a box, apply, download — can be tried without any file at hand. */
const EXAMPLE = {
  width: 960,
  height: 640,
  box: { x: 344, y: 246, w: 268, h: 88 } as Box,
  text: "$59.99",
  name: "price-tag-example.png",
};

/** The selection box as the visitor reads it in the field: "x, y, w × h".
 * parseSelection accepts this form and the pasted-JSON form alike. */
function formatBox(box: { x: number; y: number; w: number; h: number }): string {
  const r = (n: number) => Math.round(n);
  return `${r(box.x)}, ${r(box.y)}, ${r(box.w)} × ${r(box.h)}`;
}

/** True when two boxes share any area: finds the already-replaced text
 * items sitting under the visitor's current selection. */
function boxesOverlap(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

function drawExampleImage(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = EXAMPLE.width;
  canvas.height = EXAMPLE.height;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
  // wall
  const wall = ctx.createLinearGradient(0, 0, 0, EXAMPLE.height);
  wall.addColorStop(0, "#ece5d8");
  wall.addColorStop(1, "#d9d1c1");
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, EXAMPLE.width, EXAMPLE.height);
  // table
  const wood = ctx.createLinearGradient(0, 508, 0, EXAMPLE.height);
  wood.addColorStop(0, "#a4713f");
  wood.addColorStop(1, "#8a5c31");
  ctx.fillStyle = wood;
  ctx.fillRect(0, 508, EXAMPLE.width, 132);
  ctx.fillStyle = "rgba(0,0,0,0.18)";
  ctx.fillRect(0, 508, EXAMPLE.width, 6);
  // tag shadow + card
  ctx.fillStyle = "rgba(60,48,28,0.22)";
  ctx.fillRect(292, 186, 404, 310);
  ctx.fillStyle = "#faf6ec";
  ctx.fillRect(282, 174, 400, 306);
  ctx.strokeStyle = "#d9cfb8";
  ctx.lineWidth = 3;
  ctx.strokeRect(282, 174, 400, 306);
  // punched hole and string
  ctx.fillStyle = "#ece5d8";
  ctx.beginPath();
  ctx.arc(322, 208, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#b8ad94";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(322, 208, 14, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(322, 194);
  ctx.quadraticCurveTo(290, 140, 250, 118);
  ctx.stroke();
  // the words on the tag
  ctx.fillStyle = "#7a6f5a";
  ctx.font = "700 26px Georgia, 'Times New Roman', serif";
  ctx.fillText("FRESH ROAST", 344, 258);
  ctx.fillStyle = "#23201c";
  ctx.font = "700 76px Arial, 'Helvetica Neue', sans-serif";
  ctx.fillText("$49.99", 344, 336);
  ctx.fillStyle = "#7a6f5a";
  ctx.font = "400 22px Georgia, 'Times New Roman', serif";
  ctx.fillText("per bag, 250 g", 344, 386);
  ctx.font = "400 18px Georgia, 'Times New Roman', serif";
  ctx.fillText("roasted this week", 344, 440);
  return canvas;
}

async function decodeToCanvas(blob: Blob): Promise<HTMLCanvasElement> {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(blob);
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
      ctx.drawImage(bitmap, 0, 0);
      bitmap.close();
      return canvas;
    } catch {
      /* fall through to the <img> path */
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("decode-failed"));
      image.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    ctx.drawImage(image, 0, 0);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function normalizeHex(value: string): string | undefined {
  const raw = value.trim().replace(/^#/, "");
  if (!/^[0-9a-f]{3}$|^[0-9a-f]{6}$/i.test(raw)) return undefined;
  const full = raw.length === 3 ? raw.split("").map((c) => c + c).join("") : raw;
  return `#${full.toLowerCase()}`;
}

type RunState = "idle" | "working" | "success" | "error";

export default function ImageTextEditor({ t, labels, maxBytes }: Props) {
  const limit = maxBytes ?? MAX_INPUT_BYTES;
  const [fileName, setFileName] = useState<string | null>(null);
  const [isSample, setIsSample] = useState(false);
  const [selection, setSelection] = useState("");
  const [replacement, setReplacement] = useState("");
  const [fontSize, setFontSize] = useState("");
  const [textColor, setTextColor] = useState("");
  // The font dropdown's choice, stored as a FONT_CHOICES id on each text op;
  // "" means the default: the engine auto-matches the original font.
  const [fontChoice, setFontChoice] = useState("");
  const [pickMode, setPickMode] = useState(false);
  const [panMode, setPanMode] = useState(false);
  const [state, setState] = useState<RunState>("idle");
  const [errorText, setErrorText] = useState<string | null>(null);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [notes, setNotes] = useState<EditNote[]>([]);
  const [result, setResult] = useState<{ url: string; name: string; bytes: number } | null>(null);
  const [ops, setOps] = useState<TextEditOp[]>([]);
  // The decoded picture's size as state, so the paint-on-mount effect below
  // re-runs for every newly loaded image (a fresh object on each load).
  const [sourceSize, setSourceSize] = useState<{ width: number; height: number } | null>(null);

  const sourceRef = useRef<HTMLCanvasElement | null>(null);
  const displayRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const downPointRef = useRef<{ x: number; y: number } | null>(null);
  const priorSelectionRef = useRef("");
  const resultUrlRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Zoom and pan of the stage view. Both start at the same values on the
  // server and the client, so the first render never disagrees (React #418).
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const zoomRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  const stageRef = useRef<HTMLDivElement | null>(null);
  const panningRef = useRef<{ startX: number; startY: number; baseX: number; baseY: number } | null>(null);
  const ZOOM_MIN = 0.5;
  const ZOOM_MAX = 6;
  const clampZoom = (value: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, value));
  const applyView = useCallback((nextZoom: number, nextPan: { x: number; y: number }) => {
    zoomRef.current = nextZoom;
    panRef.current = nextPan;
    setZoom(nextZoom);
    setPan(nextPan);
  }, []);
  const resetView = useCallback(() => applyView(1, { x: 0, y: 0 }), [applyView]);

  const box = useMemo(() => parseSelection(selection), [selection]);
  const hasImage = fileName !== null && sourceRef.current !== null;

  const repaint = useCallback((list: TextEditOp[]) => {
    const source = sourceRef.current;
    const display = displayRef.current;
    if (!source || !display) return;
    if (list.length) {
      const outcome = renderEdits(source, list);
      display.width = outcome.canvas.width;
      display.height = outcome.canvas.height;
      const ctx = display.getContext("2d") as CanvasRenderingContext2D;
      ctx.drawImage(outcome.canvas, 0, 0);
    } else {
      display.width = source.width;
      display.height = source.height;
      const ctx = display.getContext("2d") as CanvasRenderingContext2D;
      ctx.drawImage(source, 0, 0);
    }
  }, []);

  const clearResultUrl = useCallback(() => {
    if (resultUrlRef.current) {
      URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = null;
    }
  }, []);

  const loadBlob = useCallback(
    async (blob: Blob, name: string, sample: boolean) => {
      setErrorText(null);
      setStatusText(null);
      clearResultUrl();
      setNotes([]);
      setOps([]);
      setSelection("");
      setReplacement("");
      if (blob.size > limit) {
        setFileName(null);
        setSourceSize(null);
        setState("error");
        setErrorText(t.errTooLarge);
        return;
      }
      if (blob.type && !ACCEPTED_TYPES.includes(blob.type)) {
        setFileName(null);
        setSourceSize(null);
        setState("error");
        setErrorText(t.errBadType);
        return;
      }
      try {
        const decoded = await decodeToCanvas(blob);
        sourceRef.current = decoded;
        // No drawing here: the display canvas mounts with the picture in a
        // later commit, and a draw racing that commit (requestAnimationFrame
        // used to) finds no canvas and leaves the first upload blank. The
        // paint-on-mount effect below owns this first draw.
        setSourceSize({ width: decoded.width, height: decoded.height });
        setFileName(name);
        setIsSample(sample);
        setState("idle");
        resetView();
      } catch {
        setFileName(null);
        setSourceSize(null);
        setState("error");
        setErrorText(t.errDecode);
      }
    },
    [clearResultUrl, limit, resetView, t],
  );

  // Paint once the display canvas actually exists: this effect runs after
  // the commit that mounted it (hasImage flipped true), and sourceSize is a
  // fresh object on every newly decoded picture, so later loads repaint too.
  // Upload, drag, paste and the example all flow through loadBlob into here.
  useEffect(() => {
    if (!hasImage || !sourceSize) return;
    repaint([]);
  }, [hasImage, sourceSize, repaint]);

  const onFile = useCallback(
    (file: File | null | undefined) => {
      if (!file) return;
      void loadBlob(file, file.name, false);
    },
    [loadBlob],
  );

  // Paste a screenshot straight into the editor.
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const file = event.clipboardData?.files?.[0];
      if (file && file.type.startsWith("image/")) {
        event.preventDefault();
        void loadBlob(file, file.name || "pasted-image.png", false);
      }
    };
    document.addEventListener("paste", onPaste);
    return () => document.removeEventListener("paste", onPaste);
  }, [loadBlob]);

  useEffect(() => clearResultUrl, [clearResultUrl]);

  // Wheel over the stage zooms the picture (plain wheel or ctrl/cmd-wheel),
  // anchored at the pointer. React's onWheel is passive, so this needs a
  // native non-passive listener to keep the page from scrolling instead.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || !hasImage) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const current = zoomRef.current;
      const next = clampZoom(current * (event.deltaY < 0 ? 1.15 : 1 / 1.15));
      if (next === current) return;
      const rect = stage.getBoundingClientRect();
      const pointerX = event.clientX - rect.left;
      const pointerY = event.clientY - rect.top;
      const base = panRef.current;
      applyView(next, {
        x: pointerX - ((pointerX - base.x) / current) * next,
        y: pointerY - ((pointerY - base.y) / current) * next,
      });
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, [applyView, hasImage]);

  const openExample = useCallback(() => {
    const canvas = drawExampleImage();
    canvas.toBlob((blob) => {
      if (!blob) return;
      const file = new File([blob], EXAMPLE.name, { type: "image/png" });
      void loadBlob(file, EXAMPLE.name, true).then(() => {
        setSelection(formatBox(EXAMPLE.box));
        setReplacement(EXAMPLE.text);
      });
    }, "image/png");
  }, [loadBlob]);

  // — drawing the selection box (pointer, mouse, touch) —
  const canvasPoint = useCallback((clientX: number, clientY: number): { x: number; y: number } | null => {
    const canvas = displayRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const scale = canvas.width / rect.width;
    return {
      x: Math.max(0, Math.min(canvas.width, Math.round((clientX - rect.left) * scale))),
      y: Math.max(0, Math.min(canvas.height, Math.round((clientY - rect.top) * scale))),
    };
  }, []);

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    const canvas = displayRef.current;
    if (!canvas) return;
    const point = canvasPoint(event.clientX, event.clientY);
    if (!point) return;
    if (pickMode) {
      const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
      const pixel = ctx.getImageData(point.x, point.y, 1, 1).data;
      setTextColor(normalizeHex(`${pixel[0].toString(16).padStart(2, "0")}${pixel[1].toString(16).padStart(2, "0")}${pixel[2].toString(16).padStart(2, "0")}`) ?? "");
      setPickMode(false);
      return;
    }
    // In Move mode (or with the middle button held) a drag pans the picture;
    // otherwise a drag draws a box, zoomed in or not. A near-stationary
    // press stays a click: the word-picker keeps working.
    if (panMode || event.button === 1) {
      event.currentTarget.setPointerCapture(event.pointerId);
      panningRef.current = { startX: event.clientX, startY: event.clientY, baseX: pan.x, baseY: pan.y };
      downPointRef.current = point;
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    drawingRef.current = true;
    downPointRef.current = point;
    priorSelectionRef.current = selection;
    setSelection(formatBox({ x: point.x, y: point.y, w: 4, h: 4 }));
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (panningRef.current) {
      const start = panningRef.current;
      applyView(zoom, { x: start.baseX + (event.clientX - start.startX), y: start.baseY + (event.clientY - start.startY) });
      return;
    }
    if (!drawingRef.current) return;
    const start = parseSelection(selection);
    const point = canvasPoint(event.clientX, event.clientY);
    if (!start || !point) return;
    setSelection(
      formatBox({
        x: Math.min(start.x, point.x),
        y: Math.min(start.y, point.y),
        w: Math.max(4, Math.abs(point.x - start.x)),
        h: Math.max(4, Math.abs(point.y - start.y)),
      }),
    );
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (panningRef.current) {
      const start = panningRef.current;
      panningRef.current = null;
      // A press that barely moved was a click, not a pan: keep selecting
      // words under the pointer even while zoomed in.
      const movedPx = Math.abs(event.clientX - start.startX) + Math.abs(event.clientY - start.startY);
      if (movedPx > 4) return;
    }
    const down = downPointRef.current;
    drawingRef.current = false;
    downPointRef.current = null;
    if (!down) return;
    const point = canvasPoint(event.clientX, event.clientY);
    if (!point) return;
    // A near-stationary pointer is a click: find the words already on the
    // picture under it instead of keeping the 4 px placeholder box.
    const moved = Math.abs(point.x - down.x) + Math.abs(point.y - down.y);
    if (moved > 4) return;
    const canvas = displayRef.current;
    const found = canvas ? detectTextBox(canvas, point.x, point.y) : null;
    if (found) {
      setSelection(formatBox(found));
      setStatusText(t.selectionFound);
    } else {
      setSelection(priorSelectionRef.current);
      setStatusText(t.selectionMiss);
    }
  };

  // — keyboard nudging: arrows move the box, Shift+arrows stretch it —
  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const current = parseSelection(selection);
    if (event.key === "Escape") {
      setSelection("");
      return;
    }
    if (!current) return;
    if (event.key === "Tab") return;
    const big = event.shiftKey;
    const step = big ? 10 : 1;
    const nudge = (dx: number, dy: number) => {
      event.preventDefault();
      setSelection(formatBox({ x: Math.max(0, current.x + dx), y: Math.max(0, current.y + dy), w: current.w, h: current.h }));
    };
    const stretch = (dx: number, dy: number) => {
      event.preventDefault();
      setSelection(formatBox({ x: current.x, y: current.y, w: Math.max(4, current.w + dx), h: Math.max(4, current.h + dy) }));
    };
    if (event.shiftKey && event.altKey) {
      if (event.key === "ArrowRight") stretch(-step, 0);
      else if (event.key === "ArrowLeft") stretch(step, 0);
      else if (event.key === "ArrowDown") stretch(0, -step);
      else if (event.key === "ArrowUp") stretch(0, step);
      return;
    }
    if (event.shiftKey) {
      if (event.key === "ArrowRight") stretch(step, 0);
      else if (event.key === "ArrowLeft") stretch(-step, 0);
      else if (event.key === "ArrowDown") stretch(0, step);
      else if (event.key === "ArrowUp") stretch(0, -step);
      return;
    }
    if (event.key === "ArrowRight") nudge(step, 0);
    else if (event.key === "ArrowLeft") nudge(-step, 0);
    else if (event.key === "ArrowDown") nudge(0, step);
    else if (event.key === "ArrowUp") nudge(0, -step);
  };

  // — apply, undo, reset —
  const applyFix = useCallback(() => {
    const source = sourceRef.current;
    if (!source || !fileName) {
      setState("error");
      setErrorText(t.errNoImage);
      return;
    }
    const opBox = parseSelection(selection);
    if (!opBox) {
      setState("error");
      setErrorText(t.errNoSelection);
      return;
    }
    const size = fontSize.trim() ? Number(fontSize) : undefined;
    const color = normalizeHex(textColor);
    const op: TextEditOp = {
      box: opBox,
      text: replacement.trim(),
      fontSize: size && Number.isFinite(size) && size >= 6 ? size : undefined,
      color,
      fontFamily: fontChoice || undefined,
    };
    setState("working");
    setErrorText(null);
    window.setTimeout(() => {
      try {
        const nextOps = [...ops, op];
        repaint(nextOps);
        const outcome = renderEdits(source, nextOps);
        outcome.canvas.toBlob((blob) => {
          if (!blob) {
            setState("error");
            setErrorText(t.errDecode);
            return;
          }
          clearResultUrl();
          const url = URL.createObjectURL(blob);
          resultUrlRef.current = url;
          const base = fileName.replace(/\.[^.]+$/, "") || "image";
          setResult({ url, name: `${base}-edited.png`, bytes: blob.size });
          setOps(nextOps);
          setNotes(outcome.notes);
          setStatusText(formatMessage(t.exported, { name: `${base}-edited.png` }));
          setSelection("");
          setState("success");
        }, "image/png");
      } catch {
        setState("error");
        setErrorText(t.errDecode);
      }
    }, 30);
  }, [clearResultUrl, fileName, fontChoice, fontSize, ops, replacement, repaint, selection, t, textColor]);

  const undoFix = useCallback(() => {
    const source = sourceRef.current;
    if (!source || !ops.length) return;
    const nextOps = ops.slice(0, -1);
    setOps(nextOps);
    setNotes([]);
    setStatusText(null);
    setState(nextOps.length ? "success" : "idle");
    repaint(nextOps);
    if (nextOps.length) {
      const outcome = renderEdits(source, nextOps);
      outcome.canvas.toBlob((blob) => {
        if (!blob) return;
        clearResultUrl();
        const url = URL.createObjectURL(blob);
        resultUrlRef.current = url;
        const base = (fileName ?? "image").replace(/\.[^.]+$/, "") || "image";
        setResult({ url, name: `${base}-edited.png`, bytes: blob.size });
      }, "image/png");
    } else {
      clearResultUrl();
      setResult(null);
    }
  }, [clearResultUrl, fileName, ops, repaint]);

  // "Start over" resets only the picture that is open: its edits, its fields
  // and its result — the source image itself stays loaded, ready to redo.
  const restartImage = useCallback(() => {
    if (!sourceRef.current) return;
    clearResultUrl();
    setOps([]);
    setNotes([]);
    setResult(null);
    setSelection("");
    setReplacement("");
    setFontSize("");
    setTextColor("");
    setFontChoice("");
    setStatusText(null);
    setErrorText(null);
    setState("idle");
    repaint([]);
    resetView();
  }, [clearResultUrl, repaint, resetView]);

  // Changing the font dropdown applies at once: text added afterwards takes
  // the family on apply, and every already-replaced text item under the
  // current selection re-renders in it immediately — the exported result and
  // the notes follow, so the download always matches the stage.
  const onFontChoiceChange = useCallback(
    (id: string) => {
      setFontChoice(id);
      const current = parseSelection(selection);
      const source = sourceRef.current;
      if (!current || !ops.length || !source) return;
      let touched = false;
      const nextOps = ops.map((op) => {
        if (boxesOverlap(op.box, current)) {
          touched = true;
          return { ...op, fontFamily: id || undefined };
        }
        return op;
      });
      if (!touched) return;
      setOps(nextOps);
      const outcome = renderEdits(source, nextOps);
      setNotes(outcome.notes);
      repaint(nextOps);
      outcome.canvas.toBlob((blob) => {
        if (!blob) return;
        clearResultUrl();
        const url = URL.createObjectURL(blob);
        resultUrlRef.current = url;
        const base = (fileName ?? "image").replace(/\.[^.]+$/, "") || "image";
        setResult({ url, name: `${base}-edited.png`, bytes: blob.size });
      }, "image/png");
    },
    [clearResultUrl, fileName, ops, repaint, selection],
  );

  const zoomIn = useCallback(() => {
    const next = clampZoom(zoomRef.current * 1.25);
    if (next !== zoomRef.current) applyView(next, panRef.current);
  }, [applyView]);
  const zoomOut = useCallback(() => {
    const next = clampZoom(zoomRef.current / 1.25);
    if (next !== zoomRef.current) applyView(next, panRef.current);
  }, [applyView]);

  const lastNote = notes.length ? notes[notes.length - 1] : null;
  const lastOp = ops.length ? ops[ops.length - 1] : null;
  const erased = lastOp !== null && lastOp.text.trim().length === 0;
  const patchLabel = lastNote
    ? lastNote.patch === "gradient"
      ? t.patchGradient
      : lastNote.patch === "nearby"
        ? t.patchNearby
        : t.patchFlat
    : "";

  const errorCode =
    state === "error"
      ? errorText === t.errTooLarge
        ? "too_large"
        : errorText === t.errBadType
          ? "unsupported_format"
          : "provider_error"
      : undefined;

  const boxForOverlay = box;
  const overlayLeft = boxForOverlay && displayRef.current ? (boxForOverlay.x / displayRef.current.width) * 100 : 0;
  const overlayTop = boxForOverlay && displayRef.current ? (boxForOverlay.y / displayRef.current.height) * 100 : 0;
  const overlayWidth = boxForOverlay && displayRef.current ? (boxForOverlay.w / displayRef.current.width) * 100 : 0;
  const overlayHeight = boxForOverlay && displayRef.current ? (boxForOverlay.h / displayRef.current.height) * 100 : 0;

  return (
    <div
      data-capability="image-text-editor"
      data-operation="image-text-edit"
      data-shipsite-tool="image-text-editor"
    >
      <ToolFrame
        id="editor"
        label={labels.source}
        state={state === "error" ? "error" : state}
        error={errorCode}
      >
        <div className="grid gap-4 md:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          {/* — the stage: the picture, the live selection box — */}
          <div className="ed-stage-col">
            {hasImage ? (
              <>
                <div className="ed-toolbar" role="toolbar" aria-label={t.toolbarLabel}>
                  <button type="button" className="ss-secondary ed-tool-btn" onClick={undoFix} disabled={!ops.length}>
                    <svg className="ed-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M2.5 6.5h7a4 4 0 0 1 0 8H6" />
                      <path d="M5.5 3.5 2.5 6.5l3 3" />
                    </svg>
                    {t.undoButton}
                  </button>
                  <button type="button" className="ss-secondary ed-tool-btn" onClick={restartImage}>
                    <svg className="ed-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M13 8a5 5 0 1 1-1.46-3.54" />
                      <path d="M13 2v3h-3" />
                    </svg>
                    {t.resetButton}
                  </button>
                  <span className="ed-toolbar-sep" aria-hidden="true" />
                  <button type="button" className="ss-secondary ed-tool-btn" onClick={zoomOut} disabled={zoom <= ZOOM_MIN} aria-label={t.zoomOut}>
                    <svg className="ed-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
                      <path d="M3 8h10" />
                    </svg>
                  </button>
                  <span className="ed-zoom-indicator">{Math.round(zoom * 100)}%</span>
                  <button type="button" className="ss-secondary ed-tool-btn" onClick={zoomIn} disabled={zoom >= ZOOM_MAX} aria-label={t.zoomIn}>
                    <svg className="ed-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
                      <path d="M8 3v10M3 8h10" />
                    </svg>
                  </button>
                  <button type="button" className="ss-secondary ed-tool-btn" onClick={resetView} disabled={zoom === 1 && pan.x === 0 && pan.y === 0}>
                    {t.zoomFit}
                  </button>
                  <span className="ed-toolbar-sep" aria-hidden="true" />
                  <button
                    type="button"
                    className="ss-secondary ed-tool-btn"
                    aria-pressed={panMode}
                    onClick={() => setPanMode((value) => !value)}
                  >
                    <svg className="ed-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M8 1.5v13M1.5 8h13" />
                      <path d="M5.5 4.5 8 1.5l2.5 3M5.5 11.5 8 14.5l2.5-3M4.5 5.5 1.5 8l3 2.5M11.5 5.5 14.5 8l-3 2.5" />
                    </svg>
                    {t.panTool}
                  </button>
                </div>
                {zoom > 1 || panMode ? <p className="ss-note ed-zoom-note">{panMode ? t.panModeHint : t.panHint}</p> : null}
              <div
                ref={stageRef}
                className={`ss-editor-stage ${pickMode ? "ed-picking" : ""}`}
                data-zoomed={zoom > 1 ? "true" : undefined}
                data-panning={panMode ? "true" : undefined}
                tabIndex={0}
                role="application"
                aria-label={t.canvasLabel}
                aria-describedby="ed-canvas-hint"
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onKeyDown={onKeyDown}
              >
                <div
                  className="ed-stage-inner"
                  style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
                >
                <canvas ref={displayRef} aria-hidden="true" />
                {boxForOverlay ? (
                  <>
                    <svg className="ss-marquee-svg" aria-hidden="true">
                      <rect
                        x={`${overlayLeft}%`}
                        y={`${overlayTop}%`}
                        width={`${overlayWidth}%`}
                        height={`${overlayHeight}%`}
                      />
                    </svg>
                    <span className="ss-handle" style={{ left: `calc(${overlayLeft}% - 5px)`, top: `calc(${overlayTop}% - 5px)` }} aria-hidden="true" />
                    <span className="ss-handle" style={{ left: `calc(${overlayLeft + overlayWidth}% - 5px)`, top: `calc(${overlayTop}% - 5px)` }} aria-hidden="true" />
                    <span className="ss-handle" style={{ left: `calc(${overlayLeft}% - 5px)`, top: `calc(${overlayTop + overlayHeight}% - 5px)` }} aria-hidden="true" />
                    <span className="ss-handle" style={{ left: `calc(${overlayLeft + overlayWidth}% - 5px)`, top: `calc(${overlayTop + overlayHeight}% - 5px)` }} aria-hidden="true" />
                  </>
                ) : null}
                </div>
              </div>
              </>
            ) : (
              <label
                htmlFor="ed-file"
                className="ed-empty"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => {
                  event.preventDefault();
                  const dropped = event.dataTransfer.files?.[0];
                  if (dropped) onFile(dropped);
                }}
              >
                <svg aria-hidden="true" width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="5" width="18" height="14" rx="2" />
                  <path d="M3 15l4-4 3 3 4-4 7 7" />
                  <circle cx="9" cy="9" r="1.4" />
                </svg>
                <span className="ed-empty-cta">{t.dropChoose}</span>
              </label>
            )}
            <p id="ed-canvas-hint" className="ss-note mt-2">
              {hasImage ? t.canvasHint : t.dropHint}
            </p>
            {boxForOverlay ? (
              <p className="ss-note mt-1">
                {formatMessage(t.boxReady, {
                  x: Math.round(boxForOverlay.x),
                  y: Math.round(boxForOverlay.y),
                  w: Math.round(boxForOverlay.w),
                  h: Math.round(boxForOverlay.h),
                })}
              </p>
            ) : null}
            {statusText ? (
              <p className="ss-note num mt-1" aria-live="polite">{statusText}</p>
            ) : null}
          </div>

          {/* — the controls — */}
          <div className="grid gap-3 content-start">
            <div className="ed-pick-row">
            <Dropzone
              file={
                <input
                  id="ed-file"
                  ref={fileInputRef}
                  type="file"
                  accept={ACCEPTED_TYPES.join(",")}
                  onChange={(event) => onFile(event.target.files?.[0])}
                />
              }
              choose={t.dropChoose}
            >
              {fileName ? (
                <span className="ss-note">{formatMessage(t.fileChosen, { name: fileName })}</span>
              ) : null}
            </Dropzone>

            <button type="button" className="ss-secondary" onClick={openExample} data-shipsite-sample>
              {t.exampleOpen}
            </button>
            </div>
            {isSample ? <p className="ss-note" data-shipsite-sample>{t.exampleNote}</p> : null}

            <Field label={labels.selection} htmlFor="ed-selection">
              <input
                id="ed-selection"
                type="text"
                value={selection}
                placeholder={t.selectionPlaceholder}
                onChange={(event) => setSelection(event.target.value)}
              />
            </Field>

            <Field label={labels.replacement} htmlFor="ed-replacement">
              <textarea
                id="ed-replacement"
                rows={2}
                value={replacement}
                placeholder={t.replacementPlaceholder}
                onChange={(event) => setReplacement(event.target.value)}
              />
            </Field>

            <Field label={labels.fontfamily ?? "字体"} htmlFor="ed-fontfamily">
              <select
                id="ed-fontfamily"
                value={fontChoice}
                onChange={(event) => onFontChoiceChange(event.target.value)}
                style={{
                  boxSizing: "border-box",
                  inlineSize: "100%",
                  minInlineSize: 0,
                  maxInlineSize: "100%",
                  minBlockSize: "var(--ss-control, 44px)",
                  padding: "0.25rem 0.75rem",
                  border: "1px solid var(--line)",
                  borderRadius: "var(--radius-control)",
                  background: "var(--surface)",
                  color: "inherit",
                  font: "inherit",
                  fontFamily: fontChoiceById(fontChoice)?.stack,
                }}
              >
                <option value="">默认字体</option>
                {FONT_CHOICES.map((choice) => (
                  <option key={choice.id} value={choice.id} style={{ fontFamily: choice.stack }}>
                    {choice.name}
                  </option>
                ))}
              </select>
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label={labels.fontsize} htmlFor="ed-fontsize">
                <input
                  id="ed-fontsize"
                  type="number"
                  min={6}
                  max={400}
                  value={fontSize}
                  placeholder={t.fontSizePlaceholder}
                  onChange={(event) => setFontSize(event.target.value)}
                />
              </Field>
              <Field label={labels.textcolor} htmlFor="ed-textcolor">
                <span className="ed-color-row">
                  <input
                    id="ed-textcolor"
                    type="text"
                    value={textColor}
                    placeholder="#1b2430"
                    onChange={(event) => setTextColor(event.target.value)}
                  />
                  <input
                    aria-label={t.textColorEyedropper}
                    type="color"
                    value={normalizeHex(textColor) ?? "#1b2430"}
                    onChange={(event) => setTextColor(event.target.value)}
                  />
                </span>
              </Field>
            </div>

            {hasImage ? (
              <button type="button" className="ss-secondary ed-small" onClick={() => setPickMode((v) => !v)} aria-pressed={pickMode}>
                {t.textColorEyedropper}
              </button>
            ) : null}

            {hasImage ? (
              <PrimaryAction onClick={applyFix} disabled={state === "working"}>
                {state === "working" ? t.applyWorking : t.applyButton}
              </PrimaryAction>
            ) : (
              /* Nothing chosen yet: the one primary action opens the file picker. */
              <PrimaryAction onClick={() => fileInputRef.current?.click()}>
                {t.dropChoose}
              </PrimaryAction>
            )}

            {state === "error" && errorText ? (
              <p role="alert" className="ss-status ss-status-bad">{errorText}</p>
            ) : null}
            <p className="ss-note">{t.advancedNote}</p>
          </div>
        </div>

        {/* — the result — */}
        <div data-tool-output data-state={result ? "filled" : "empty"} className="mt-4">
          {result ? (
            <div className="ed-result">
              <img src={result.url} alt={t.resultReady} width={220} />
              <div className="ed-result-side">
                <a className="ss-cta" href={result.url} download={result.name}>
                  {t.downloadButton}
                </a>
                {lastNote && lastOp ? (
                  <p className="ss-note">
                    {erased
                      ? t.patchErased
                      : formatMessage(t.notesLine, {
                          font: lastNote.fontName,
                          weight: lastNote.fontWeight,
                          size: lastNote.fontSize,
                          patch: patchLabel,
                          color: lastNote.color,
                        })}
                  </p>
                ) : null}
              </div>
            </div>
          ) : (
            <p className="ss-note">{state === "working" ? t.applyWorking : t.resultEmpty}</p>
          )}
        </div>
      </ToolFrame>
    </div>
  );
}
