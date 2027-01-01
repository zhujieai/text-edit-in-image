// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`. This module imports nothing, so a client component
// that does import it ships only these strings, never lib/site-config.json.
// A new language is then a data change: add its entry below and its pages
// under /{code}/, and no component changes.

/** Every string the site's code uses, in the primary language. */
const primary = {
  // — the shell —
  skipToContent: "Skip to content",
  menuLabel: "Menu",
  siteCredit: "Site built on ShipSite",

  // — the editor: choosing an image —
  dropChoose: "Choose an image",
  dropHint: "JPG, PNG or WebP, up to 20 MB. Or paste a screenshot with Ctrl / Cmd + V.",
  dropOver: "Drop the image here",
  exampleOpen: "Open the example",
  exampleNote: "Sample photo drawn by this page — your own image replaces it the moment you choose one.",
  fileChosen: "Chosen: {name}",

  // — the editor: the canvas and the box —
  canvasLabel: "Your picture, with the selection box drawn on it",
  canvasHint: "Click the words in the image you want to change, or drag a box around them — even while zoomed in. Arrow keys nudge the box; hold Shift to stretch it; the Move button drags the picture around.",
  boxReady: "Box set: {x}, {y}, {w} × {h} px",
  selectionFound: "Words found under the click — type the new text below and apply the fix.",
  selectionMiss: "No words found under the click — drag a box around them instead.",
  addBoxHint: "You can draw again after applying — each fix is one box.",
  clearBox: "Clear the box (Esc)",

  // — the editor: the fields —
  replacementPlaceholder: "Type the new words",
  selectionPlaceholder: "x, y, w × h — or drag a box",
  fontSizePlaceholder: "Original",
  textColorEyedropper: "Pick from image",
  labelSource: "Your image",
  labelSelection: "Selection",
  labelReplacement: "New text",
  labelFontsize: "Font size",
  labelTextcolor: "Text colour",
  advancedNote: "Leave the size and colour empty to match the original words automatically.",

  // — the editor: running —
  applyButton: "Apply the fix",
  applyWorking: "Matching the background…",
  downloadButton: "Download PNG",
  undoButton: "Undo last",
  resetButton: "Start over",
  toolbarLabel: "Editor actions",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  zoomFit: "Fit",
  panTool: "Move",
  panHint: "Zoomed in — drag still draws a new box; switch to Move (or press the middle mouse button) to drag the picture around.",
  panModeHint: "Move mode — drag pans the picture; switch Move off to draw a new box.",
  resultEmpty: "Your edited picture appears here.",
  resultReady: "Edited copy, original size, watermark-free.",
  exported: "Saved as {name}",

  // — the editor: what the engine matched —
  notesLine: "Matched {font} {weight} · {size} px · {patch} · ink {color}",
  patchFlat: "flat background patch",
  patchGradient: "gradient background patch",
  patchNearby: "nearby-sample patch",
  patchErased: "words erased, background filled",

  // — the editor: errors —
  errNoImage: "Choose an image first — JPG, PNG or WebP.",
  errBadType: "Use a JPG, PNG or WebP image.",
  errTooLarge: "That file is too large for the browser editor.",
  errNoSelection: "Draw a box over the words first, then apply.",
  errNoText: "Type the new words, or leave the box empty to erase the old ones.",
  errDecode: "This picture could not be opened. Try a different file.",

  // — the contact form —
  formEmail: "Your email",
  formEmailPlaceholder: "you@example.com",
  formMessage: "Message",
  formMessagePlaceholder: "What can we help with?",
  formSend: "Send message",
  formSending: "Sending…",
  formSent: "Thanks — your message reached the owner. A reply goes to {email}.",
  formErrEmail: "Enter a valid email address.",
  formErrMessage: "Write your message first.",
  formErrFailed: "The message could not be sent just now. Try again shortly.",
  formStatusIdle: "",

  // — pricing —
  periodMonth: "Monthly",
  periodYear: "Yearly",
  planAsk: "Ask about this plan",
  planStart: "Start editing",
  planSelectNote: "Checkout is not open yet. Ask about a plan and the owner replies with the steps.",
  planSubTitle: "Subscription",
  billingLabel: "Billing",
  tableFeature: "Feature",
  tableChecked: "Checked {date}",

  // — legal pages —
  legalUpdated: "Last updated {date}",

  // — the closing band —
  closingTitle: "Your image is waiting",
  closingLine: "Open it above, frame the words, download the fix — free, no watermark, no sign-up.",
  closingAction: "Fix your image now",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word: its examples, units and
 * genres are the ones its visitors know. A key left out shows the primary
 * text, which QA reports on that locale's pages. */
const translations: Record<string, Partial<UiStrings>> = {
};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots: formatMessage(t.toolErrorTooLarge, { limit: "50 MB" }). */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

/** A number as this language writes it (1,234.5 or 1.234,5). */
export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

/** A price in its own currency, as this language writes it (R$ 29,90, 9,99 €). */
export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}
