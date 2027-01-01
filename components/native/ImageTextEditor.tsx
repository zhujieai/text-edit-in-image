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
  MAX_INPUT_BYTES,
  detectTextBox,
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
  const [pickMode, setPickMode] = useState(false);
  const [state, setState] = useState<RunState>("idle");
  const [errorText, setErrorText] = useState<string | null>(null);
  const [statusText, setStatusText] = useState<string | null>(null);
  const [notes, setNotes] = useState<EditNote[]>([]);
  const [result, setResult] = useState<{ url: string; name: string; bytes: number } | null>(null);
  const [ops, setOps] = useState<TextEditOp[]>([]);

  const sourceRef = useRef<HTMLCanvasElement | null>(null);
  const displayRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const downPointRef = useRef<{ x: number; y: number } | null>(null);
  const priorSelectionRef = useRef("");
  const resultUrlRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
        setState("error");
        setErrorText(t.errTooLarge);
        return;
      }
      if (blob.type && !ACCEPTED_TYPES.includes(blob.type)) {
        setFileName(null);
        setState("error");
        setErrorText(t.errBadType);
        return;
      }
      try {
        sourceRef.current = await decodeToCanvas(blob);
        setFileName(name);
        setIsSample(sample);
        setState("idle");
        requestAnimationFrame(() => repaint([]));
      } catch {
        setFileName(null);
        setState("error");
        setErrorText(t.errDecode);
      }
    },
    [clearResultUrl, limit, repaint, t],
  );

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
    event.currentTarget.setPointerCapture(event.pointerId);
    drawingRef.current = true;
    downPointRef.current = point;
    priorSelectionRef.current = selection;
    setSelection(formatBox({ x: point.x, y: point.y, w: 4, h: 4 }));
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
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
    const wasDrawing = drawingRef.current;
    const down = downPointRef.current;
    drawingRef.current = false;
    downPointRef.current = null;
    if (!wasDrawing || !down) return;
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
  }, [clearResultUrl, fileName, fontSize, ops, replacement, repaint, selection, t, textColor]);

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

  const resetAll = useCallback(() => {
    clearResultUrl();
    sourceRef.current = null;
    setFileName(null);
    setIsSample(false);
    setOps([]);
    setNotes([]);
    setResult(null);
    setSelection("");
    setReplacement("");
    setFontSize("");
    setTextColor("");
    setStatusText(null);
    setErrorText(null);
    setState("idle");
  }, [clearResultUrl]);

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
              <div
                className={`ss-editor-stage ${pickMode ? "ed-picking" : ""}`}
                tabIndex={0}
                role="application"
                aria-label={t.canvasLabel}
                aria-describedby="ed-canvas-hint"
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onKeyDown={onKeyDown}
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
                <div className="ed-row">
                  <button type="button" className="ss-secondary ed-small" onClick={undoFix} disabled={!ops.length}>
                    {t.undoButton}
                  </button>
                  <button type="button" className="ss-secondary ed-small" onClick={resetAll}>
                    {t.resetButton}
                  </button>
                </div>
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
