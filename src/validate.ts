import { readdir, readFile, stat } from "node:fs/promises";
import { join, relative } from "node:path";
import { Ajv2020, type ErrorObject, type ValidateFunction } from "ajv/dist/2020.js";
import addFormatsModule, { type FormatsPlugin } from "ajv-formats";
import connectorSchema from "../schema/connector.v1.json" with { type: "json" };
import tippiSchema from "../schema/tippi.v1.json" with { type: "json" };
import { checkPng, checkSvg } from "./logo.ts";
import { findSecrets, findUrlCredentials } from "./secrets.ts";
import type { ConnectorFile, TippiFile } from "./types.ts";

// ajv-formats is CommonJS; its default export is nested under ESM interop.
const addFormats: FormatsPlugin =
  (addFormatsModule as unknown as { default?: FormatsPlugin }).default ?? (addFormatsModule as unknown as FormatsPlugin);

export const ID_PATTERN = /^[a-z0-9](?:[a-z0-9]|-(?!-)){0,38}[a-z0-9]$/;
const ALLOWED_FILES = new Set(["connector.json", "tippi.json", "logo.svg", "logo.png"]);
const PLACEHOLDER = /\{inputs\.([^}]*)\}/g;
/** Every address a urlTemplate can give is checked, so there can't be many. */
const MAX_ADDRESSES = 100;

export interface Issue {
  /** Path relative to the repo root. */
  file: string;
  message: string;
}

export interface LoadedConnector {
  id: string;
  connector: ConnectorFile;
  tippi: TippiFile;
  logo: { ext: "svg" | "png"; bytes: Buffer };
}

export interface LoadResult {
  connectors: LoadedConnector[];
  issues: Issue[];
}

let validators: { connector: ValidateFunction; tippi: ValidateFunction; url: ValidateFunction } | undefined;

function getValidators() {
  if (!validators) {
    const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false });
    addFormats(ajv);
    validators = {
      connector: ajv.compile(connectorSchema),
      tippi: ajv.compile(tippiSchema),
      url: ajv.compile({ $ref: `${connectorSchema.$id}#/$defs/httpsUrl` }),
    };
  }
  return validators;
}

/** Loads and validates every connector under `<root>/connectors`. */
export async function loadRegistry(root: string): Promise<LoadResult> {
  const connectorsDir = join(root, "connectors");
  const issues: Issue[] = [];
  const connectors: LoadedConnector[] = [];

  const entries = await readdir(connectorsDir, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const rel = relative(root, join(connectorsDir, entry.name));
    if (!entry.isDirectory()) {
      issues.push({ file: rel, message: "only connector folders belong in connectors/" });
      continue;
    }
    const result = await loadConnector(root, entry.name);
    issues.push(...result.issues);
    if (result.connector) connectors.push(result.connector);
  }

  issues.push(...checkDuplicates(connectors));
  return { connectors, issues };
}

/** Loads and validates one folder, connectors/<id>. */
export async function loadConnector(
  root: string,
  id: string,
): Promise<{ connector?: LoadedConnector; issues: Issue[] }> {
  const dir = join(root, "connectors", id);
  const rel = (f: string) => relative(root, join(dir, f));
  const issues: Issue[] = [];
  const add = (file: string, message: string) => issues.push({ file: rel(file), message });

  if (!ID_PATTERN.test(id)) {
    add("", `folder name "${id}" is not a valid id: use 2–40 lowercase letters, digits and single hyphens`);
  }

  const files = await readdir(dir, { withFileTypes: true });
  for (const f of files) {
    if (!f.isFile() || !ALLOWED_FILES.has(f.name)) {
      add(f.name, `unexpected ${f.isDirectory() ? "folder" : "file"}; a connector folder holds only connector.json, tippi.json and logo.svg or logo.png`);
    }
  }
  const names = new Set(files.filter((f) => f.isFile()).map((f) => f.name));

  // connector.json
  let connector: ConnectorFile | undefined;
  if (!names.has("connector.json")) {
    add("connector.json", "missing connector.json");
  } else {
    const parsed = await readJson(join(dir, "connector.json"));
    if ("error" in parsed) {
      add("connector.json", parsed.error);
    } else {
      const problems = checkConnector(parsed.value);
      problems.forEach((m) => add("connector.json", m));
      if (problems.length === 0) connector = parsed.value as ConnectorFile;
    }
  }

  // tippi.json (optional, maintainers only)
  let tippi: TippiFile = {};
  if (names.has("tippi.json")) {
    const parsed = await readJson(join(dir, "tippi.json"));
    if ("error" in parsed) {
      add("tippi.json", parsed.error);
    } else {
      const v = getValidators().tippi;
      if (v(parsed.value)) tippi = parsed.value as TippiFile;
      else formatAjvErrors(v.errors ?? []).forEach((m) => add("tippi.json", m));
    }
  }

  // logo
  let logo: LoadedConnector["logo"] | undefined;
  const hasSvg = names.has("logo.svg");
  const hasPng = names.has("logo.png");
  if (hasSvg && hasPng) {
    add("", "has both logo.svg and logo.png; keep exactly one");
  } else if (!hasSvg && !hasPng) {
    add("", "missing logo: add logo.svg or logo.png");
  } else {
    const ext = hasSvg ? "svg" : "png";
    const bytes = await readFile(join(dir, `logo.${ext}`));
    const problems = ext === "svg" ? checkSvg(bytes) : checkPng(bytes);
    problems.forEach((m) => add(`logo.${ext}`, m));
    if (problems.length === 0) logo = { ext, bytes };
  }

  if (issues.length > 0 || !connector || !logo) return { issues };
  return { connector: { id, connector, tippi, logo }, issues };
}

/** Schema validation plus the rules JSON Schema can't express. Returns problem messages. */
export function checkConnector(value: unknown): string[] {
  const v = getValidators().connector;
  if (!v(value)) return formatAjvErrors(v.errors ?? [], value);

  const c = value as ConnectorFile;
  const problems: string[] = [];

  // Inputs: unique ids, every placeholder declared, every input used.
  const inputIds = (c.inputs ?? []).map((i) => i.id);
  const declared = new Set(inputIds);
  const dupes = inputIds.filter((id, i) => inputIds.indexOf(id) !== i);
  for (const id of new Set(dupes)) problems.push(`inputs: id "${id}" is used more than once`);

  for (const input of c.inputs ?? []) {
    if (!input.options) continue;
    if (input.secret) problems.push(`inputs: "${input.id}" has options, so it can't be secret`);
    for (const key of ["value", "label"] as const) {
      const all = input.options.map((o) => o[key]);
      for (const dupe of new Set(all.filter((v, i) => all.indexOf(v) !== i))) {
        problems.push(`inputs: "${input.id}" has two options with the ${key} "${dupe}"`);
      }
    }
  }

  const used = new Set<string>();
  const placeholderSites: [string, string][] = [
    ...(c.urlTemplate ? [["urlTemplate", c.urlTemplate] as [string, string]] : []),
    ...Object.entries(c.headers ?? {}).map(([k, val]): [string, string] => [`headers.${k}`, val]),
    ...Object.entries(c.env ?? {}).map(([k, val]): [string, string] => [`env.${k}`, val]),
    ...(c.args ?? []).map((val, i): [string, string] => [`args[${i}]`, val]),
  ];
  for (const [path, val] of placeholderSites) {
    for (const m of val.matchAll(PLACEHOLDER)) {
      const ref = m[1]!;
      if (!declared.has(ref)) problems.push(`${path} uses {inputs.${ref}}, but no input has id "${ref}"`);
      used.add(ref);
    }
    const stripped = val.replace(PLACEHOLDER, "");
    if (/\{\s*inputs\b/.test(stripped)) problems.push(`${path} has a malformed placeholder; write {inputs.<id>}`);
  }
  for (const id of declared) {
    if (!used.has(id)) problems.push(`inputs: "${id}" is never used in urlTemplate, headers, env or args`);
  }

  // Apps from before options would ask for it as text.
  for (const [name, val] of Object.entries(c.headers ?? {})) {
    for (const { id } of (c.inputs ?? []).filter((i) => i.options && val.includes(`{inputs.${i.id}}`))) {
      problems.push(`headers.${name} uses {inputs.${id}}, which has options; for a hosted server, a choice goes only in urlTemplate`);
    }
  }

  // What the user types must never decide which server gets their sign-in or key.
  if (c.urlTemplate) {
    const inUrl = new Set([...c.urlTemplate.matchAll(PLACEHOLDER)].map((m) => m[1]!));
    if (inUrl.size === 0) problems.push("urlTemplate has no {inputs.<id>}; use url");
    if (inUrl.size > 2) problems.push("urlTemplate can depend on at most two inputs");
    const addresses = (c.inputs ?? []).reduce((n, i) => (inUrl.has(i.id) ? n * (i.options?.length ?? 1) : n), 1);
    if (addresses > MAX_ADDRESSES) problems.push(`urlTemplate gives ${addresses} addresses; at most ${MAX_ADDRESSES} are allowed`);
    for (const input of c.inputs ?? []) {
      if (inUrl.has(input.id) && !input.options) problems.push(`urlTemplate uses {inputs.${input.id}}, which has no options to choose from`);
    }
    if (problems.length === 0) {
      // The same rules as url, on what the app will really open.
      for (const url of hostedUrls(c)) {
        if (getValidators().url(url) && URL.canParse(url)) {
          problems.push(...findUrlCredentials(url, "urlTemplate"), ...findSecrets(url, "urlTemplate", { generic: false }));
        } else problems.push(`urlTemplate gives an invalid address: ${url.slice(0, 200)}`);
      }
    }
  }

  // Placeholders anywhere else are not substituted, so reject them.
  for (const [path, val] of stringLeaves(c)) {
    const allowed = /^(urlTemplate$|headers\.|env\.|args\[)/.test(path);
    if (!allowed && /\{\s*inputs\b/.test(val)) {
      problems.push(`${path} can't use {inputs.…} placeholders; they work only in urlTemplate, headers, env and args`);
    }
  }

  // Secrets.
  for (const [path, val] of stringLeaves(c)) {
    problems.push(...findSecrets(val, path, { generic: /^(headers\.|env\.|args\[)/.test(path) }));
  }
  for (const key of ["url", "homepage", "support"] as const) {
    if (c[key]) problems.push(...findUrlCredentials(c[key], key));
  }
  for (const [i, input] of (c.inputs ?? []).entries()) {
    if (input.helpUrl) problems.push(...findUrlCredentials(input.helpUrl, `inputs[${i}].helpUrl`));
  }

  return [...new Set(problems)];
}

/** Every address a hosted connector can have: one, or one for each choice. */
export function hostedUrls(c: ConnectorFile): string[] {
  if (c.url) return [c.url];
  if (!c.urlTemplate) return [];
  let urls = [c.urlTemplate];
  for (const { id, options } of c.inputs ?? []) {
    if (!options || !c.urlTemplate.includes(`{inputs.${id}}`)) continue;
    urls = urls.flatMap((url) => options.map((o) => url.replaceAll(`{inputs.${id}}`, o.value)));
  }
  return urls;
}

/** Names, hosted URLs and packages (ignoring version) must be unique across the registry. */
function checkDuplicates(connectors: LoadedConnector[]): Issue[] {
  const issues: Issue[] = [];
  const seen = new Map<string, string>();
  for (const { id, connector: c } of connectors) {
    const keys: [string, string][] = [["name", c.name.toLowerCase()]];
    for (const url of new Set(hostedUrls(c).map(normaliseUrl))) keys.push(["url", url]);
    if (c.package) keys.push(["package", c.package.replace(/@(?:sha256:)?[^@/]+$/, "")]);
    for (const [kind, key] of keys) {
      const owner = seen.get(`${kind}:${key}`);
      if (owner) {
        issues.push({ file: `connectors/${id}/connector.json`, message: `same ${kind} as connectors/${owner}` });
      } else {
        seen.set(`${kind}:${key}`, id);
      }
    }
  }
  return issues;
}

function normaliseUrl(url: string): string {
  try {
    const u = new URL(url);
    return `${u.host.toLowerCase()}${u.pathname.replace(/\/+$/, "")}${u.search}`;
  } catch {
    return url;
  }
}

function* stringLeaves(value: unknown, path = ""): Generator<[string, string]> {
  if (typeof value === "string") {
    yield [path, value];
  } else if (Array.isArray(value)) {
    for (const [i, v] of value.entries()) yield* stringLeaves(v, `${path}[${i}]`);
  } else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) yield* stringLeaves(v, path ? `${path}.${k}` : k);
  }
}

async function readJson(file: string): Promise<{ value: unknown } | { error: string }> {
  const info = await stat(file);
  if (info.size > 64 * 1024) return { error: "file is larger than 64 KB" };
  const text = await readFile(file, "utf8");
  try {
    return { value: JSON.parse(text) };
  } catch (e) {
    return { error: `invalid JSON: ${(e as Error).message}` };
  }
}

/** Turns ajv errors into short, contributor-friendly messages. */
export function formatAjvErrors(errors: ErrorObject[], value?: unknown): string[] {
  const out: string[] = [];
  const obj = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const hasUrl = "url" in obj || "urlTemplate" in obj;
  const hasPackage = "package" in obj;

  for (const e of errors) {
    const path = e.instancePath ? e.instancePath.slice(1).replace(/\//g, ".") : "";
    const at = path || "connector";

    // url/package exclusivity produces several noisy errors; replace them with one.
    if (e.schemaPath.startsWith("#/oneOf")) {
      if ("url" in obj && "urlTemplate" in obj) out.push("give either url or urlTemplate, not both");
      else if (hasUrl && hasPackage) out.push("give either url (hosted server) or package (local server), not both");
      else if (!hasUrl && !hasPackage) out.push("needs either url (hosted server) or package (local server)");
      continue;
    }
    if (e.keyword === "if") continue;
    if (e.keyword === "false schema") {
      const field = path.split(".")[0];
      out.push(
        field === "headers"
          ? "headers are for hosted servers only (url); local servers use env"
          : `${field} is for local servers only (package); hosted servers use headers`,
      );
      continue;
    }

    switch (e.keyword) {
      case "additionalProperties":
        out.push(`${at}: unknown field "${(e.params as { additionalProperty: string }).additionalProperty}"`);
        break;
      case "required":
        out.push(`${at}: missing required field "${(e.params as { missingProperty: string }).missingProperty}"`);
        break;
      case "enum":
        out.push(`${at} must be one of: ${(e.params as { allowedValues: string[] }).allowedValues.join(", ")}`);
        break;
      case "pattern":
      case "format":
        if (path === "package" || e.schemaPath.includes("/package/")) {
          out.push(
            "package must be npm:<name>@<exact version>, pypi:<name>@<exact version> or oci:<image>@sha256:<digest> (no ranges, tags or \"latest\")",
          );
        } else if (e.schemaPath.includes("httpsUrl") || path === "urlTemplate") {
          out.push(`${at} must be an https:// URL`);
        } else {
          out.push(`${at} ${e.message}`);
        }
        break;
      case "anyOf":
        break; // reported by the pattern errors above
      default:
        out.push(`${at} ${e.message}`);
    }
  }
  return [...new Set(out)];
}
