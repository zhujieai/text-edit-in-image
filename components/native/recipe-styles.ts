// The site's own visual recipe, written by the design stage and owned by the
// site's engineer from then on. PageRenderer links it in every page's <head>.
// The page's geometry is the platform's layout kit (app/frame.css); the site's
// look is this recipe and the styles its engineer writes. Rules that fetch,
// execute or cover the page are not allowed in it.
export const recipeStyles: string = `
:root{
  --background:#eef1f5;--surface:#ffffff;--surface-alt:#f7f9fb;
  --text:#1b2430;--text-soft:#43505e;--text-muted:#5b6875;
  --accent:#0d7a5f;--accent-ink:#0a644e;--accent-soft:#e3efe9;--accent-line:#bfd8cd;--on-accent:#ffffff;
  --secondary:#43505e;--secondary-ink:#333e4a;--secondary-soft:#e9eef3;--secondary-line:#cfd8e0;
  --ok:#0d7a5f;--ok-soft:#e3efe9;--ok-ink:#0a5c48;--ok-line:#bfd8cd;
  --warn:#8a5a00;--warn-soft:#f6ecd9;--warn-ink:#6d4700;--warn-line:#e2cba0;
  --bad:#b23a2e;--bad-soft:#f7e4e1;--bad-ink:#8f2d23;--bad-line:#e5b8b2;
  --line:#d4dbe3;--radius:10px;--radius-small:6px;--radius-control:6px;
  --marquee:#0d7a5f;--band:#17222c;--band-ink:#dfe6ec;--band-soft:#aebbc6;--band-line:#2e3d4a;--band-link:#bcd6cc;
  --shadow:0 1px 2px rgba(27,36,48,.05),0 10px 28px rgba(27,36,48,.08);
  --font-display:'Bricolage Grotesque',sans-serif;--font-body:'Public Sans',sans-serif;
  --mono:ui-monospace,'SFMono-Regular',Menlo,Consolas,monospace;
}
html{background:var(--background);color:var(--text);font-family:var(--font-body);font-size:17px;line-height:1.6;}
h1,h2,h3{font-family:var(--font-display);font-weight:700;letter-spacing:-0.02em;line-height:1.15;}
a{color:var(--accent);text-underline-offset:2px;}
::selection{background:var(--accent);color:var(--on-accent);}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px;}
code,kbd,.num{font-family:var(--mono);}

/* — the shell — */
.ss-skip{position:absolute;left:12px;top:-48px;z-index:60;background:var(--accent);color:var(--on-accent);
  padding:10px 16px;border-radius:var(--radius-small);font-weight:700;transition:top .15s ease;}
.ss-skip:focus{top:12px;}
.ss-header{background:var(--surface);border-bottom:1px solid var(--line);}
.ss-brand .ss-brand-name{font-family:var(--font-display);font-weight:700;letter-spacing:-0.02em;color:var(--text);}
.ss-header a{color:var(--text-soft);font-weight:600;}
.ss-header a:hover{color:var(--accent);}
.ss-header a[aria-current="page"]{color:var(--accent);}
.ss-header :focus-visible{outline-color:var(--accent);}
footer,.ss-closing,.closing-band{background:var(--band);color:var(--band-ink);}
footer a,.closing-band a,.ss-closing a{color:var(--band-link);}
footer :focus-visible,.closing-band :focus-visible,.ss-closing :focus-visible{outline-color:var(--band-link);}
.ss-closing h2,.ss-closing .ss-head h2{color:#ffffff;}
.ss-closing .ss-lead,.ss-closing p{color:var(--band-ink);}

/* — controls — */
button,.ss-primary,.ss-secondary,input,select,textarea{font:inherit;}
.ss-primary{background:var(--accent);color:var(--on-accent);border-radius:var(--radius-small);
  border:1px solid var(--accent);font-weight:700;cursor:pointer;
  transition:background .15s ease,transform .05s ease;}
.ss-primary:hover{background:var(--accent-ink);}
.ss-primary:active{transform:translateY(1px);}
.ss-secondary{background:var(--surface);color:var(--text);border:1px solid var(--line);
  border-radius:var(--radius-small);font-weight:600;cursor:pointer;transition:border-color .15s ease,background .15s ease;}
.ss-secondary:hover{border-color:var(--accent);background:var(--surface-alt);}
.ss-secondary[disabled]{color:var(--text-muted);cursor:not-allowed;border-color:var(--line);background:var(--surface);}
input,select,textarea{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius-small);
  color:var(--text);padding:9px 12px;}
input:hover,select:hover,textarea:hover{border-color:var(--secondary-line);}
input:focus-visible,select:focus-visible,textarea:focus-visible{border-color:var(--accent);outline:2px solid var(--accent);outline-offset:1px;}
input[type="color"]{padding:3px;height:42px;width:56px;cursor:pointer;}
input[type="number"]{font-variant-numeric:tabular-nums;}

/* — the tool frame — */
.ss-tool{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);box-shadow:var(--shadow);}
.ss-tool[data-state="error"]{border-color:var(--bad-line);}
.ss-drop{background:var(--surface-alt);border:1.5px dashed var(--line);border-radius:var(--radius-small);
  transition:border-color .15s ease,background .15s ease;}
.ss-drop:hover,.ss-drop:focus-within{border-color:var(--accent);background:var(--accent-soft);}
.ss-drop[data-over]{border-color:var(--accent);background:var(--accent-soft);}

/* — the signature: a live selection box draws marching ants and four handles — */
@keyframes ss-ants{to{stroke-dashoffset:-20;}}
.ss-marquee-svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible;}
.ss-marquee-svg rect{fill:none;stroke:var(--marquee);stroke-width:1.5;stroke-dasharray:6 4;animation:ss-ants .7s linear infinite;}
.ss-handle{position:absolute;width:10px;height:10px;background:#fff;border:1.5px solid var(--marquee);
  border-radius:2px;box-shadow:0 1px 2px rgba(27,36,48,.25);}
.ss-editor-stage{position:relative;background:
  linear-gradient(45deg,#f2f5f8 25%,transparent 25%,transparent 75%,#f2f5f8 75%),
  linear-gradient(45deg,#f2f5f8 25%,transparent 25%,transparent 75%,#f2f5f8 75%);
  background-size:16px 16px;background-position:0 0,8px 8px;border:1px solid var(--line);
  border-radius:var(--radius-small);overflow:hidden;touch-action:none;}
.ss-editor-stage canvas{display:block;max-width:100%;height:auto;}
.ss-editor-stage:focus-visible{outline:2px solid var(--accent);outline-offset:2px;}

/* — the editor toolbar: undo, start over and the zoom controls — */
.ed-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-block-end:10px;}
.ed-tool-btn{display:inline-flex;align-items:center;gap:6px;padding:6px 12px;font-size:.92rem;}
.ed-tool-btn:disabled{opacity:.45;cursor:not-allowed;}
.ed-tool-btn[aria-pressed="true"]{background:var(--accent-soft);color:var(--accent-ink);border-color:var(--accent);}
.ed-icon{inline-size:16px;block-size:16px;flex:none;}
.ed-toolbar-sep{inline-size:1px;align-self:stretch;background:var(--line);}
.ed-zoom-indicator{min-inline-size:44px;text-align:center;font-variant-numeric:tabular-nums;font-size:.92rem;color:var(--text-muted);}
.ed-zoom-note{margin:0 0 8px;}
.ed-stage-inner{position:relative;width:fit-content;max-width:100%;transform-origin:0 0;}
.ss-editor-stage[data-zoomed]{cursor:crosshair;}
.ss-editor-stage[data-panning],.ss-editor-stage[data-zoomed][data-panning]{cursor:grab;}
.ss-editor-stage[data-panning]:active{cursor:grabbing;}

/* — tool states and notes — */
.ss-note{font-size:.85rem;color:var(--text-muted);}
.ss-note .num{font-variant-numeric:tabular-nums;}
.ss-status{border-radius:var(--radius-small);padding:10px 12px;font-size:.92rem;}
.ss-status-ok{background:var(--ok-soft);color:var(--ok-ink);border:1px solid var(--ok-line);}
.ss-status-warn{background:var(--warn-soft);color:var(--warn-ink);border:1px solid var(--warn-line);}
.ss-status-bad{background:var(--bad-soft);color:var(--bad-ink);border:1px solid var(--bad-line);}
.ss-progress{height:6px;border-radius:3px;background:var(--secondary-soft);overflow:hidden;}
.ss-progress>span{display:block;height:100%;background:var(--accent);transition:width .3s ease;}

/* — reading sections — */
.ss-band{background:var(--surface-alt);}
.ss-faq-item summary{font-family:var(--font-display);font-weight:700;color:var(--text);}
.ss-faq-item[open] summary{color:var(--accent-ink);}
.ss-plan{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);}
.ss-plan[data-featured]{border-color:var(--accent);box-shadow:var(--shadow);}
.ss-plan-amount{font-family:var(--font-display);font-weight:700;font-variant-numeric:tabular-nums;}
.ss-plan-period,.ss-plan-terms{color:var(--text-muted);font-variant-numeric:tabular-nums;}
.ss-plan-features li::marker{color:var(--accent);}
.ss-cta{background:var(--accent);color:var(--on-accent);border-radius:var(--radius-small);padding:12px 20px;
  font-weight:700;display:inline-block;border:1px solid var(--accent);transition:background .15s ease;}
.ss-cta:hover{background:var(--accent-ink);color:var(--on-accent);}
.ss-cta-ghost{background:var(--surface);color:var(--accent-ink);border:1px solid var(--accent-line);
  border-radius:var(--radius-small);padding:11px 18px;font-weight:600;display:inline-block;transition:border-color .15s ease;}
.ss-cta-ghost:hover{border-color:var(--accent);}
.ss-closing .ss-cta-ghost{background:transparent;color:#ffffff;border-color:var(--band-line);}
.ss-closing .ss-cta-ghost:hover{border-color:var(--band-link);}
.ss-keyfacts{border-left:3px solid var(--accent);background:var(--surface);border-radius:0 var(--radius-small) var(--radius-small) 0;
  padding:12px 16px;}
.ss-keyfacts dt{font-weight:700;color:var(--text-soft);font-size:.85rem;text-transform:uppercase;letter-spacing:.04em;}
.ss-keyfacts dd{margin:0 0 8px;font-variant-numeric:tabular-nums;}
/* — the pricing page: three plan columns and the billing toggle — */
.ss-plans{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1.25rem;align-items:stretch;}
.ss-plan{padding:20px 20px 18px;display:flex;flex-direction:column;gap:10px;}
.ss-plan h2,.ss-plan h3{margin:0;}
.ss-plan h3{font-size:1.02rem;}
.ss-plan-price{margin:0;display:flex;align-items:baseline;gap:10px;}
.ss-plan-amount{font-size:2.3rem;line-height:1.1;letter-spacing:-0.02em;}
.ss-plan-was{color:var(--text-muted);font-size:1.1rem;}
.ss-plan-terms{margin:0;color:var(--text-soft);font-size:.95rem;}
.ss-plan-rows{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:14px;flex:1;}
.ss-plan-row{border-top:1px solid var(--line);padding-top:12px;}
.ss-plan .ss-cta,.ss-plan .ss-cta-ghost{margin-top:auto;align-self:flex-start;}
.ss-billing{display:flex;gap:16px;align-items:center;font-weight:600;margin:0 0 18px;}
.ss-billing label{display:flex;gap:8px;align-items:center;min-height:44px;}
@media (max-width:900px){.ss-plans{grid-template-columns:1fr;}}
/* Contact page: what-to-write cards beside the form, the send status under
   the button; policy pages: the item lists of the reading column. */
.ss-topics{list-style:none;margin:0;padding:0;display:grid;gap:12px;align-content:start;}
.ss-topics li{background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);padding:14px 16px;}
.ss-topics h3{margin:0 0 4px;font-size:1.02rem;}
.ss-topics p{margin:0;color:var(--text-muted);font-size:.95rem;}
.ss-form-status{margin:0;min-block-size:1.25em;}
.ss-form-status[data-err]{color:#9a3412;font-weight:600;}
.ss-policy-list{list-style:none;margin:0;padding:0;display:grid;gap:14px;}
.ss-policy-list h3{margin:0 0 2px;}
.ss-policy-list p{margin:0;color:var(--text-muted);}
@media (prefers-reduced-motion:reduce){.ss-marquee-svg rect{animation:none;}.ss-skip{transition:none;}}
`;
