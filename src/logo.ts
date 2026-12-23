import { XMLParser, XMLValidator } from "fast-xml-parser";

export const SVG_MAX_BYTES = 32 * 1024;
export const PNG_MAX_BYTES = 100 * 1024;
export const PNG_MIN_SIZE = 256;

/** Elements that can run code, load external content or embed rasters. */
const FORBIDDEN_ELEMENTS = new Set([
  "script",
  "foreignobject",
  "iframe",
  "embed",
  "object",
  "image",
  "feimage",
  "a",
  "animate",
  "animatemotion",
  "animatetransform",
  "set",
  "handler",
  "listener",
]);

type XmlNode = Record<string, unknown>;

/** Returns a list of problems; empty means the SVG is acceptable. */
export function checkSvg(bytes: Buffer): string[] {
  const problems: string[] = [];
  if (bytes.length > SVG_MAX_BYTES) {
    problems.push(`logo.svg is ${kb(bytes.length)}; the limit is ${kb(SVG_MAX_BYTES)}`);
  }
  const text = bytes.toString("utf8");
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) {
    problems.push("logo.svg must not contain a DOCTYPE or ENTITY declaration");
    return problems;
  }
  const valid = XMLValidator.validate(text);
  if (valid !== true) {
    problems.push(`logo.svg is not well-formed XML: ${valid.err.msg} (line ${valid.err.line})`);
    return problems;
  }

  const parser = new XMLParser({
    preserveOrder: true,
    ignoreAttributes: false,
    attributeNamePrefix: "",
    allowBooleanAttributes: true,
    processEntities: false,
    commentPropName: "#comment",
  });
  const top = parser.parse(text) as XmlNode[];
  const roots = top.filter((n) => elementName(n) !== null);
  if (roots.length !== 1 || localName(elementName(roots[0]!)!) !== "svg") {
    problems.push("logo.svg must have a single <svg> root element");
    return problems;
  }

  const root = roots[0]!;
  const viewBox = attrs(root)["viewBox"];
  const parts = typeof viewBox === "string" ? viewBox.trim().split(/[\s,]+/).map(Number) : [];
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
    problems.push("logo.svg needs a viewBox on the <svg> element");
  } else if (!(parts[2]! > 0) || parts[2] !== parts[3]) {
    problems.push(`logo.svg must be square: its viewBox is ${parts[2]}×${parts[3]}`);
  }

  walk(root, problems);
  return [...new Set(problems)];
}

function walk(node: XmlNode, problems: string[]): void {
  const name = elementName(node);
  if (name === null) return;
  const local = localName(name).toLowerCase();

  if (FORBIDDEN_ELEMENTS.has(local)) {
    problems.push(`logo.svg must not contain <${name}> elements`);
  }

  for (const [attr, raw] of Object.entries(attrs(node))) {
    const value = String(raw);
    const attrLocal = localName(attr).toLowerCase();
    if (attrLocal.startsWith("on")) {
      problems.push(`logo.svg must not use event handler attributes (${attr})`);
    }
    if (attrLocal === "href" && !value.startsWith("#")) {
      problems.push(`logo.svg must not link to external resources (${attr}="${truncate(value)}")`);
    }
    problems.push(...checkCssLike(value, `attribute ${attr}`));
  }

  const children = node[name];
  if (Array.isArray(children)) {
    for (const child of children as XmlNode[]) {
      if (local === "style" && "#text" in child) {
        problems.push(...checkCssLike(String(child["#text"]), "<style>"));
      }
      walk(child, problems);
    }
  }
}

function checkCssLike(value: string, where: string): string[] {
  const problems: string[] = [];
  if (/javascript:/i.test(value)) problems.push(`logo.svg must not contain javascript: URLs (${where})`);
  if (/@import/i.test(value)) problems.push(`logo.svg must not use @import (${where})`);
  if (/expression\s*\(/i.test(value)) problems.push(`logo.svg must not use CSS expressions (${where})`);
  for (const m of value.matchAll(/url\(\s*(['"]?)([^)'"]*)\1\s*\)/gi)) {
    if (!m[2]!.startsWith("#")) {
      problems.push(`logo.svg must not reference external resources (${where}: url(${truncate(m[2]!)}))`);
    }
  }
  return problems;
}

/** Returns a list of problems; empty means the PNG is acceptable. */
export function checkPng(bytes: Buffer): string[] {
  const problems: string[] = [];
  if (bytes.length > PNG_MAX_BYTES) {
    problems.push(`logo.png is ${kb(bytes.length)}; the limit is ${kb(PNG_MAX_BYTES)}`);
  }
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (bytes.length < 24 || !bytes.subarray(0, 8).equals(signature) || bytes.toString("ascii", 12, 16) !== "IHDR") {
    problems.push("logo.png is not a valid PNG file");
    return problems;
  }
  const width = bytes.readUInt32BE(16);
  const height = bytes.readUInt32BE(20);
  if (width !== height) problems.push(`logo.png must be square: it is ${width}×${height}`);
  if (Math.min(width, height) < PNG_MIN_SIZE) {
    problems.push(`logo.png must be at least ${PNG_MIN_SIZE}×${PNG_MIN_SIZE}: it is ${width}×${height}`);
  }
  return problems;
}

function elementName(node: XmlNode): string | null {
  for (const key of Object.keys(node)) {
    if (key !== ":@" && key !== "#text" && key !== "#comment" && !key.startsWith("?")) return key;
  }
  return null;
}

function attrs(node: XmlNode): Record<string, unknown> {
  return (node[":@"] as Record<string, unknown> | undefined) ?? {};
}

function localName(name: string): string {
  const i = name.indexOf(":");
  return i === -1 ? name : name.slice(i + 1);
}

function kb(n: number): string {
  return `${(n / 1024).toFixed(1)} KB`;
}

function truncate(s: string): string {
  return s.length > 60 ? `${s.slice(0, 57)}...` : s;
}
