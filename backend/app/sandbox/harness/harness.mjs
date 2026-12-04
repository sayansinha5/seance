// Differential-testing harness for JavaScript units (Req 4.2).
//
// Usage: node harness.mjs --code-dir DIR --unit path/to/file.js:func[.attr] --input FILE [--legacy]
//
// Same JSON protocol as harness.py: FILE holds one case envelope
// {"args": [...], "kwargs": {...}} or a list of envelopes. Exactly one JSON line
// is printed: {"ok":true,"value":V} | {"ok":false,"error_type":"TypeError","message":"..."}
// (a list of those for a batch). JS has no kwargs; a non-empty "kwargs" object is
// appended as a trailing options argument.
//
// Modules load via dynamic import() (ES modules and CommonJS). With --legacy the
// file is instead evaluated as a classic script against a minimal DOM shim so
// jQuery-era global functions can be called. No network APIs are exposed.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { pathToFileURL } from "node:url";

function parseArgs(argv) {
  const out = { legacy: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--legacy") out.legacy = true;
    else if (a === "--code-dir") out.codeDir = argv[++i];
    else if (a === "--unit") out.unit = argv[++i];
    else if (a === "--input") out.input = argv[++i];
  }
  if (!out.codeDir || !out.unit || !out.input) {
    throw new Error("usage: --code-dir DIR --unit file:func --input FILE [--legacy]");
  }
  return out;
}

// ---- normalization (mirrors harness.py) ----------------------------------
const MAX_DEPTH = 50;
class Unserializable extends Error {}

function canon(v) {
  return JSON.stringify(v, (_k, x) =>
    x && typeof x === "object" && !Array.isArray(x)
      ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, x[k]]))
      : x,
  );
}

function normalize(value, depth = 0) {
  if (depth > MAX_DEPTH) throw new Unserializable("value nested too deeply or cyclic");
  const d = depth + 1;
  if (value === null || value === undefined) return null;
  switch (typeof value) {
    case "boolean":
    case "string":
      return value;
    case "number":
      if (Number.isNaN(value)) return { __float__: "nan" };
      if (!Number.isFinite(value)) return { __float__: value > 0 ? "inf" : "-inf" };
      return value;
    case "bigint":
      return Number.isSafeInteger(Number(value)) ? Number(value) : String(value);
    case "function":
    case "symbol":
      throw new Unserializable("unserializable result of type " + typeof value);
  }
  if (Array.isArray(value)) return value.map((v) => normalize(v, d));
  if (value instanceof Set) {
    return [...value].map((v) => normalize(v, d)).sort((a, b) => (canon(a) < canon(b) ? -1 : canon(a) > canon(b) ? 1 : 0));
  }
  if (value instanceof Map) {
    const o = {};
    for (const [k, v] of value) {
      const nk = normalize(k, d);
      o[typeof nk === "string" ? nk : canon(nk)] = normalize(v, d);
    }
    return sortKeys(o);
  }
  if (value instanceof Date) return value.toISOString();
  if (ArrayBuffer.isView(value)) return Array.from(value, (v) => normalize(v, d));
  const o = {};
  for (const k of Object.keys(value)) o[k] = normalize(value[k], d);
  return sortKeys(o);
}

function sortKeys(o) {
  return Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));
}

const BUILTIN_ERRORS = new Set([
  "Error", "TypeError", "RangeError", "SyntaxError", "ReferenceError", "EvalError", "URIError",
]);

function errorCategory(e) {
  for (let p = e && typeof e === "object" ? Object.getPrototypeOf(e) : null; p; p = Object.getPrototypeOf(p)) {
    const n = p.constructor && p.constructor.name;
    if (BUILTIN_ERRORS.has(n)) return n;
  }
  return "Error";
}

function errorResult(e) {
  const msg = e && e.message !== undefined ? String(e.message) : String(e);
  return { ok: false, error_type: errorCategory(e), message: msg.slice(0, 500) };
}

// ---- minimal DOM shim for legacy (jQuery-era) scripts --------------------
function makeShim() {
  const noop = () => undefined;
  const el = () => ({
    style: {}, children: [], childNodes: [], attributes: {},
    setAttribute: noop, getAttribute: () => null, appendChild: (c) => c,
    addEventListener: noop, removeEventListener: noop, querySelector: () => null,
    querySelectorAll: () => [],
  });
  const document = {
    createElement: el, createTextNode: (t) => ({ nodeValue: t }), getElementById: () => null,
    getElementsByTagName: () => [], querySelector: () => null, querySelectorAll: () => [],
    addEventListener: noop, removeEventListener: noop, readyState: "complete",
    documentElement: el(), body: el(), head: el(), cookie: "",
  };
  const sandbox = {
    console: { log: noop, info: noop, warn: noop, error: noop, debug: noop },
    document, navigator: { userAgent: "node", platform: "node" },
    location: { href: "about:blank", protocol: "about:", hostname: "", search: "", hash: "" },
    setTimeout, clearTimeout, setInterval, clearInterval,
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  return sandbox;
}

// Node reads a `.js` file as CommonJS unless a package.json says "type": "module",
// so generated ES modules named `.js` fail with "Unexpected token 'export'". On that
// SyntaxError the code dir is copied once to /tmp with a module-typed package.json
// and the import is retried there (CommonJS keeps working: it imports first).
let esmRoot = null;
let esmSource = null;
function esmCopy(file) {
  if (esmRoot === null) {
    esmRoot = "/tmp/seance-esm";
    fs.rmSync(esmRoot, { recursive: true, force: true });
    fs.cpSync(esmSource, esmRoot, { recursive: true });
    fs.writeFileSync(path.join(esmRoot, "package.json"), '{"type":"module"}');
  }
  return path.join(esmRoot, path.relative(esmSource, file));
}

async function importModern(file) {
  try {
    return await import(pathToFileURL(file).href);
  } catch (e) {
    if (!(e instanceof SyntaxError) || !esmSource || !file.startsWith(esmSource + path.sep)) throw e;
    return import(pathToFileURL(esmCopy(file)).href);
  }
}

async function loadModule(file, legacy) {
  if (legacy) {
    const ctx = vm.createContext(makeShim());
    vm.runInContext(fs.readFileSync(file, "utf8"), ctx, { filename: file, timeout: 5000 });
    return ctx;
  }
  return importModern(file);
}

function lookup(mod, attrPath) {
  const parts = attrPath.split(".");
  const roots = [mod, mod && mod.default];
  for (const root of roots) {
    let t = root;
    let ok = true;
    for (const p of parts) {
      if (t === null || t === undefined || !(p in Object(t))) { ok = false; break; }
      t = t[p];
    }
    if (ok && typeof t === "function") return t;
  }
  throw new TypeError("unit " + attrPath + " is not an exported function");
}

// Modern code is normally an ES module/CommonJS export. If the unit cannot be
// found that way (the file is a classic script declaring global functions, or
// touches `window` at load time), retry against the same minimal DOM shim the
// legacy path uses, and report the original error if that fails too.
async function resolveUnit(file, legacy, attrPath) {
  if (legacy) return lookup(await loadModule(file, true), attrPath);
  let first;
  try {
    return lookup(await loadModule(file, false), attrPath);
  } catch (e) {
    first = e;
  }
  try {
    return lookup(await loadModule(file, true), attrPath);
  } catch (_e) {
    throw first;
  }
}

async function callCase(fn, c) {
  try {
    if (c === null || typeof c !== "object" || Array.isArray(c)) throw new RangeError("case envelope must be an object");
    const args = c.args === undefined ? [] : c.args;
    const kwargs = c.kwargs === undefined ? {} : c.kwargs;
    if (!Array.isArray(args) || kwargs === null || typeof kwargs !== "object") {
      throw new RangeError("'args' must be a list and 'kwargs' an object");
    }
    const callArgs = Object.keys(kwargs).length ? [...args, kwargs] : args;
    const realLog = console.log;
    console.log = (...a) => console.error(...a); // keep stdout for the result line
    try {
      return { ok: true, value: normalize(await fn(...callArgs)) };
    } finally {
      console.log = realLog;
    }
  } catch (e) {
    if (e instanceof Unserializable) return { ok: false, error_type: "UnserializableResult", message: e.message };
    return errorResult(e);
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const payload = JSON.parse(fs.readFileSync(opts.input, "utf8"));
  const idx = opts.unit.lastIndexOf(":");
  let out;
  let fn;
  try {
    if (idx < 0) throw new TypeError("unit must look like 'file.js:function'");
    esmSource = path.resolve(opts.codeDir);
    const file = path.resolve(opts.codeDir, opts.unit.slice(0, idx));
    if (!file.startsWith(path.resolve(opts.codeDir) + path.sep)) throw new RangeError("unit path escapes code dir");
    fn = await resolveUnit(file, opts.legacy, opts.unit.slice(idx + 1));
  } catch (e) {
    const err = errorResult(e);
    out = Array.isArray(payload) ? payload.map(() => err) : err;
  }
  if (out === undefined) {
    out = Array.isArray(payload)
      ? await payload.reduce(async (acc, c) => [...(await acc), await callCase(fn, c)], Promise.resolve([]))
      : await callCase(fn, payload);
  }
  process.stdout.write(JSON.stringify(out) + "\n");
}

main().catch((e) => {
  process.stdout.write(JSON.stringify(errorResult(e)) + "\n");
  process.exitCode = 0;
});
