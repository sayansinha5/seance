// DOM scenario harness for jQuery-era projects (kind "dom" units).
//
// Usage: node dom_harness.mjs --code-dir DIR --input FILE
//
// FILE: {"side": "legacy" | "modern", "module": "path/to/x.dom.js" (modern),
//        "scenarios": [{name, html, page_dir, discover_scripts, scripts: [path...],
//                       jquery: "1" | "3" | "none", steps: [...], observe: [...]}]}
//
// Each scenario gets a fresh jsdom page. LEGACY: the page's own scripts (plus an
// offline jQuery from the image when the project does not ship one) are evaluated
// inside the jsdom window. MODERN: scripts are stripped and the generated module's
// `mount(root)` is called on the same markup. Then the steps are replayed and a
// snapshot (observed values, side effects, uncaught error count) is taken before
// the first step and after every step. Output: one JSON line,
//   {"ok": true, "results": [{name, ok: true, snapshots: [...], notes: {...}}
//                           | {name, ok: false, phase, error_type, message}]}
//
// Determinism and safety: timers, requestAnimationFrame and jQuery animations are
// virtual (`wait` steps advance the clock); XMLHttpRequest / fetch / alert are
// recording stubs; scripts only run via `window.eval` (runScripts "outside-only")
// so nothing in the fixture executes by itself. The container has no network.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const { JSDOM, VirtualConsole } = require("jsdom");
const VENDOR = process.env.SEANCE_VENDOR || "/opt/vendor/node_modules";
const MAX_ELEMS = 20;
const MAX_TEXT = 200;
const MAX_TIMER_RUNS = 5000;
const KEYCODES = { Enter: 13, Escape: 27, Tab: 9, Backspace: 8, " ": 32, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Delete: 46, Home: 36, End: 35 };

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--code-dir") out.codeDir = argv[++i];
    else if (argv[i] === "--input") out.input = argv[++i];
  }
  if (!out.codeDir || !out.input) throw new Error("usage: --code-dir DIR --input FILE");
  return out;
}

const cat = (e) => {
  for (let p = e && typeof e === "object" ? Object.getPrototypeOf(e) : null; p; p = Object.getPrototypeOf(p)) {
    const n = p.constructor && p.constructor.name;
    if (["TypeError", "RangeError", "SyntaxError", "ReferenceError", "EvalError", "URIError", "Error"].includes(n)) return n;
  }
  return "Error";
};
const msgOf = (e) => String(e && e.message !== undefined ? e.message : e).slice(0, 300);

// ---- virtual clock -----------------------------------------------------------
function makeClock() {
  let now = 0;
  let seq = 0;
  const timers = new Map();
  const add = (fn, ms, args, every) => {
    const id = ++seq;
    const delay = Math.max(0, Number(ms) || 0);
    timers.set(id, { id, at: now + delay, order: id, fn, args, every: every ? Math.max(1, delay) : 0 });
    return id;
  };
  return {
    setTimeout: (fn, ms, ...a) => add(fn, ms, a, false),
    setInterval: (fn, ms, ...a) => add(fn, ms, a, true),
    clear: (id) => { timers.delete(id); },
    advance(ms, onError) {
      const limit = now + Math.max(0, ms);
      let runs = 0;
      for (;;) {
        let next = null;
        for (const t of timers.values()) {
          if (t.at <= limit && (!next || t.at < next.at || (t.at === next.at && t.order < next.order))) next = t;
        }
        if (!next || ++runs > MAX_TIMER_RUNS) break;
        now = Math.max(now, next.at);
        if (next.every) { next.at = now + next.every; next.order = ++seq; } else timers.delete(next.id);
        try { if (typeof next.fn === "function") next.fn(...next.args); } catch (e) { onError(e); }
      }
      now = limit;
    },
  };
}

// ---- page construction ---------------------------------------------------------
function installStubs(win, clock, effects, state) {
  win.setTimeout = (fn, ms, ...a) => clock.setTimeout(typeof fn === "string" ? () => win.eval(fn) : fn, ms, ...a);
  win.setInterval = (fn, ms, ...a) => clock.setInterval(typeof fn === "string" ? () => win.eval(fn) : fn, ms, ...a);
  win.clearTimeout = clock.clear;
  win.clearInterval = clock.clear;
  win.requestAnimationFrame = (fn) => clock.setTimeout(() => fn(0), 16);
  win.cancelAnimationFrame = clock.clear;
  win.alert = (m) => { effects.push("alert:" + String(m).slice(0, 100)); };
  win.confirm = (m) => { effects.push("confirm:" + String(m).slice(0, 100)); return true; };
  win.prompt = (m) => { effects.push("prompt:" + String(m).slice(0, 100)); return null; };
  win.open = (u) => { effects.push("open:" + String(u).slice(0, 100)); return null; };
  win.scrollTo = () => {};
  win.scroll = () => {};
  win.HTMLElement.prototype.scrollIntoView = function () { effects.push("scrollIntoView:" + (this.id || this.tagName.toLowerCase())); };
  win.XMLHttpRequest = class {
    constructor() { this.readyState = 0; this.status = 0; this.responseText = ""; this._h = {}; }
    open(method, url) { this._m = String(method).toUpperCase(); this._u = String(url).slice(0, 120); this.readyState = 1; }
    setRequestHeader() {}
    getAllResponseHeaders() { return ""; }
    send() { effects.push("xhr:" + this._m + " " + this._u); }
    abort() {}
    addEventListener() {}
    removeEventListener() {}
  };
  win.fetch = (u, o) => { effects.push("fetch:" + String((o && o.method) || "GET").toUpperCase() + " " + String(u && u.url ? u.url : u).slice(0, 120)); return new Promise(() => {}); };
  win.navigator.sendBeacon = (u) => { effects.push("beacon:" + String(u).slice(0, 120)); return true; };
  win.addEventListener("error", () => { state.errors += 1; });
}

function readVendor(name, file) {
  return fs.readFileSync(path.join(VENDOR, name, "dist", file), "utf8");
}

function jqMajorOf(src) {
  const m = /(\d+)\.(\d+)(?:\.\d+)?/.exec(src || "");
  return m ? { major: Number(m[1]), minor: Number(m[2]) } : null;
}

function insideRoot(root, p) {
  const r = path.resolve(root);
  const f = path.resolve(p);
  return f === r || f.startsWith(r + path.sep);
}

// Collect the scripts to run (document order) and strip every <script> from the page.
function collectScripts(doc, sc, codeDir, notes) {
  const found = [];
  if (sc.discover_scripts) {
    for (const el of [...doc.querySelectorAll("script")]) {
      const src = el.getAttribute("src");
      found.push(src ? { src } : { inline: el.textContent || "" });
    }
  }
  for (const el of [...doc.querySelectorAll("script")]) el.remove();
  for (const p of sc.scripts || []) found.push({ file: p });

  const pageDir = path.join(codeDir, sc.page_dir || "");
  const plan = [];
  let hasJq = false;
  let addedMigrate = false;
  const vendorJq = (hint) => {
    const v = jqMajorOf(hint);
    const major = sc.jquery === "3" ? 3 : sc.jquery === "1" ? 1 : v ? (v.major >= 3 ? 3 : 1) : 1;
    plan.push({ label: "vendor:jquery" + major, code: readVendor("jq" + (major >= 3 ? "3" : "1"), "jquery.js"), jq: true });
    if (major === 1 && (!v || v.minor < 9) && !addedMigrate) {
      addedMigrate = true;
      plan.push({ label: "vendor:jquery-migrate", code: readVendor("jq1migrate", "jquery-migrate.js"), migrate: true });
    }
    hasJq = true;
  };
  for (const s of found) {
    if (s.inline !== undefined) { plan.push({ label: "inline", code: s.inline, inline: true }); continue; }
    const ref = s.file !== undefined ? s.file : s.src;
    const clean = String(ref).split(/[?#]/)[0];
    const external = /^(https?:)?\/\//i.test(clean) || /^data:/i.test(clean);
    if (!external) {
      const abs = clean.startsWith("/") && s.file === undefined ? path.join(codeDir, clean) : s.file !== undefined ? path.join(codeDir, clean) : path.join(pageDir, clean);
      if (insideRoot(codeDir, abs) && fs.existsSync(abs) && fs.statSync(abs).isFile()) {
        const isJq = /jquery/i.test(path.basename(abs)) && !/migrate/i.test(path.basename(abs));
        if (isJq) hasJq = true;
        plan.push({ label: clean, code: fs.readFileSync(abs, "utf8"), file: true, jq: isJq });
        continue;
      }
    }
    if (/jquery[-.]?migrate/i.test(clean)) { if (!addedMigrate && hasJq) notes.migrate_requested = true; continue; }
    if (/jquery/i.test(clean) && !hasJq) { vendorJq(clean); continue; }
    if (/jquery/i.test(clean)) continue;
    notes.unresolved = [...(notes.unresolved || []), clean.slice(0, 120)].slice(0, 5);
  }
  if (sc.jquery !== "none" && !hasJq && plan.some((p) => /(?:\bjQuery|\$)\s*[(.]/.test(p.code))) {
    const saved = plan.splice(0, plan.length);
    vendorJq("");
    plan.push(...saved);
  }
  // jQuery must come first: reorder so vendor/local jquery precede the rest.
  plan.sort((a, b) => Number(!!b.jq) - Number(!!a.jq) || Number(!!b.migrate) - Number(!!a.migrate));
  return plan;
}

// ---- snapshots ---------------------------------------------------------------
function isHidden(win, el) {
  for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
    if (n.hidden === true) return true;
    let cs;
    try { cs = win.getComputedStyle(n); } catch { cs = null; }
    if (cs && (cs.display === "none" || cs.visibility === "hidden")) return true;
  }
  return false;
}

function observeOne(win, doc, ob) {
  let els;
  try { els = [...doc.querySelectorAll(ob.selector)]; } catch (e) { return { error: "bad selector" }; }
  if (ob.what === "count") return els.length;
  els = els.slice(0, MAX_ELEMS);
  if (ob.what === "text") return els.map((e) => (e.textContent || "").replace(/\s+/g, " ").trim().slice(0, MAX_TEXT));
  if (ob.what === "class") return els.map((e) => [...new Set([...e.classList])].sort());
  if (ob.what === "hidden") return els.map((e) => isHidden(win, e));
  if (ob.what === "value") return els.map((e) => (e.value === undefined ? null : String(e.value).slice(0, MAX_TEXT)));
  if (ob.what.startsWith("attr:")) {
    const n = ob.what.slice(5);
    return els.map((e) => { const v = e.getAttribute(n); return v === null ? null : String(v).slice(0, MAX_TEXT); });
  }
  return { error: "bad observer" };
}

function snapshot(win, doc, sc, effects, state, stepOk) {
  return {
    step_ok: stepOk,
    obs: sc.observe.map((ob) => observeOne(win, doc, ob)),
    effects: effects.slice(-30),
    errors: state.errors,
  };
}

// ---- steps ---------------------------------------------------------------------
function target(win, doc, sel) {
  if (sel === "document") return doc;
  if (sel === "window") return win;
  try { return doc.querySelector(sel); } catch { return null; }
}

function keyEvent(win, type, key) {
  const code = KEYCODES[key] !== undefined ? KEYCODES[key] : key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0;
  const ev = new win.KeyboardEvent(type, { key, code: key, bubbles: true, cancelable: true, keyCode: code, which: code });
  for (const k of ["keyCode", "which"]) {
    if (ev[k] !== code) Object.defineProperty(ev, k, { get: () => code });
  }
  return ev;
}

function runStep(win, doc, clock, step) {
  if (step.action === "wait") { clock.advance(Number(step.value || 0), () => {}); return true; }
  const el = target(win, doc, step.selector);
  if (!el) return false;
  const ev = (T, type, init) => el.dispatchEvent(new win[T](type, { bubbles: true, cancelable: true, view: win, ...init }));
  switch (step.action) {
    case "click": ev("MouseEvent", "click", { button: 0 }); break;
    case "dblclick": ev("MouseEvent", "dblclick", { button: 0 }); break;
    case "input":
      el.value = step.value;
      ev("Event", "input");
      break;
    case "change":
      if (step.value !== null && step.value !== undefined) {
        if (el.type === "checkbox" || el.type === "radio") el.checked = step.value === "true";
        else el.value = step.value;
      }
      ev("Event", "change");
      break;
    case "keydown": el.dispatchEvent(keyEvent(win, "keydown", step.value || "Enter")); break;
    case "keyup": el.dispatchEvent(keyEvent(win, "keyup", step.value || "Enter")); break;
    case "focus": if (el.focus) el.focus(); break;
    case "blur": if (el.blur) el.blur(); break;
    case "submit": ev("Event", "submit"); break;
    case "mouseover":
      ev("MouseEvent", "mouseover");
      el.dispatchEvent(new win.MouseEvent("mouseenter", { bubbles: false, view: win }));
      break;
    case "mouseout":
      ev("MouseEvent", "mouseout");
      el.dispatchEvent(new win.MouseEvent("mouseleave", { bubbles: false, view: win }));
      break;
    default: return false;
  }
  return true;
}

// ---- one scenario ----------------------------------------------------------------
async function runScenario(input, sc, idx, codeDir, modernRoot) {
  const notes = {};
  const effects = [];
  const state = { errors: 0 };
  const clock = makeClock();
  let phase = "load";
  try {
    const vc = new VirtualConsole();
    const dom = new JSDOM(sc.html, { url: "http://localhost/", runScripts: "outside-only", pretendToBeVisual: true, virtualConsole: vc });
    const win = dom.window;
    const doc = win.document;
    installStubs(win, clock, effects, state);
    const onTimerError = () => { state.errors += 1; };

    if (input.side === "legacy") {
      const plan = collectScripts(doc, sc, codeDir, notes);
      const loadErrors = [];
      for (const s of plan) {
        const before = state.errors;
        try {
          win.eval(s.code);
        } catch (e) {
          if (!s.inline) loadErrors.push(s.label.slice(0, 80) + ": " + cat(e) + ": " + msgOf(e).slice(0, 120));
          else state.errors = before;
        }
        if (s.jq && win.jQuery) {
          win.jQuery.fx.off = true;
          win.jQuery.migrateMute = true;
        }
      }
      if (win.jQuery) win.jQuery.fx.off = true;
      if (loadErrors.length) {
        return { name: sc.name, ok: false, phase: "load", error_type: "ScriptError", message: loadErrors.slice(0, 3).join("; ") };
      }
      if (doc.readyState !== "complete") {
        await new Promise((resolve) => {
          const t = setTimeout(resolve, 2000);
          win.addEventListener("load", () => { clearTimeout(t); resolve(); });
        });
      }
      clock.advance(0, onTimerError);
    } else {
      for (const el of [...doc.querySelectorAll("script")]) el.remove();
      if (doc.readyState !== "complete") {
        await new Promise((resolve) => {
          const t = setTimeout(resolve, 2000);
          win.addEventListener("load", () => { clearTimeout(t); resolve(); });
        });
      }
      phase = "import";
      const g = globalThis;
      const set = (k, v) => Object.defineProperty(g, k, { value: v, configurable: true, writable: true });
      for (const k of ["window", "document", "alert", "confirm", "prompt", "fetch", "XMLHttpRequest", "requestAnimationFrame", "cancelAnimationFrame", "getComputedStyle", "localStorage", "sessionStorage", "location", "history", "navigator", "CustomEvent", "Event", "KeyboardEvent", "MouseEvent", "HTMLElement", "Element", "Node", "NodeList", "MutationObserver", "DOMParser"]) {
        if (win[k] !== undefined) set(k, typeof win[k] === "function" && !/^[A-Z]/.test(k) ? win[k].bind(win) : win[k]);
      }
      set("self", win);
      set("setTimeout", win.setTimeout);
      set("setInterval", win.setInterval);
      set("clearTimeout", win.clearTimeout);
      set("clearInterval", win.clearInterval);
      const file = path.resolve(modernRoot, input.module);
      if (!insideRoot(modernRoot, file)) throw new RangeError("module path escapes code dir");
      const mod = await import(pathToFileURL(file).href + "?s=" + idx);
      if (typeof mod.mount !== "function") throw new TypeError("module does not export a mount(root) function");
      phase = "mount";
      await mod.mount(doc.body);
      clock.advance(0, onTimerError);
    }

    phase = "steps";
    const snaps = [snapshot(win, doc, sc, effects, state, true)];
    for (const step of sc.steps) {
      let ok;
      try {
        ok = runStep(win, doc, clock, step);
      } catch (e) {
        ok = false;
        state.errors += 1;
      }
      clock.advance(0, onTimerError);
      snaps.push(snapshot(win, doc, sc, effects, state, ok));
    }
    win.close();
    return { name: sc.name, ok: true, snapshots: snaps, notes };
  } catch (e) {
    return { name: sc.name, ok: false, phase, error_type: cat(e), message: msgOf(e) };
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const input = JSON.parse(fs.readFileSync(opts.input, "utf8"));
  const codeDir = path.resolve(opts.codeDir);
  let modernRoot = codeDir;
  if (input.side === "modern") {
    // Node reads .js as CommonJS unless a package.json says "type": "module".
    modernRoot = "/tmp/seance-modern";
    fs.rmSync(modernRoot, { recursive: true, force: true });
    fs.cpSync(codeDir, modernRoot, { recursive: true });
    fs.writeFileSync(path.join(modernRoot, "package.json"), '{"type":"module"}');
  }
  const results = [];
  const realLog = console.log;
  console.log = (...a) => console.error(...a);
  try {
    for (let i = 0; i < input.scenarios.length; i++) {
      results.push(await runScenario(input, input.scenarios[i], i, codeDir, modernRoot));
    }
  } finally {
    console.log = realLog;
  }
  process.stdout.write(JSON.stringify({ ok: true, results }) + "\n");
  process.exit(0);
}

main().catch((e) => {
  process.stdout.write(JSON.stringify({ ok: false, error_type: cat(e), message: msgOf(e) }) + "\n");
  process.exit(0);
});
