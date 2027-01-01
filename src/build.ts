import { createHash } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { optimize } from "svgo";
import connectorSchema from "../schema/connector.v1.json" with { type: "json" };
import { CATEGORIES } from "./categories.ts";
import { checkSvg } from "./logo.ts";
import type { IndexEntry, RegistryIndex } from "./types.ts";
import type { LoadedConnector } from "./validate.ts";

export const DEFAULT_BASE_URL = "https://cdn.tippi.dev/registry";

export interface BuildOptions {
  /** Public URL that dist/registry is served from, without a trailing slash. */
  baseUrl: string;
  /** Output folder; everything in it is uploaded under the registry prefix. */
  outDir: string;
  generatedAt?: Date;
}

/**
 * Writes:
 *   v1/index.json              the combined list
 *   index.json                 alias of v1/index.json while v1 is current
 *   logos/<id>.<hash>.<ext>    content-hashed, cache forever
 *   schemas/connector/v1.json  the published schema
 */
export async function buildRegistry(connectors: LoadedConnector[], opts: BuildOptions): Promise<RegistryIndex> {
  await rm(opts.outDir, { recursive: true, force: true });

  const entries: IndexEntry[] = [];
  for (const c of [...connectors].sort((a, b) => a.id.localeCompare(b.id))) {
    const bytes = c.logo.ext === "svg" ? optimiseSvg(c.logo.bytes, c.id) : c.logo.bytes;
    const hash = createHash("sha256").update(bytes).digest("hex").slice(0, 12);
    const logoPath = `logos/${c.id}.${hash}.${c.logo.ext}`;
    await writeOut(join(opts.outDir, logoPath), bytes);
    entries.push(toEntry(c, `${opts.baseUrl}/${logoPath}`));
  }

  const index: RegistryIndex = {
    schemaVersion: 1,
    generatedAt: (opts.generatedAt ?? new Date()).toISOString(),
    categories: CATEGORIES.map((c) => ({ id: c.id, name: c.name })),
    connectors: entries,
  };
  const json = `${JSON.stringify(index, null, 2)}\n`;
  await writeOut(join(opts.outDir, "v1/index.json"), json);
  await writeOut(join(opts.outDir, "index.json"), json);
  await writeOut(join(opts.outDir, "schemas/connector/v1.json"), `${JSON.stringify(connectorSchema, null, 2)}\n`);
  return index;
}

function toEntry({ id, connector: c, tippi, }: LoadedConnector, logo: string): IndexEntry {
  // Fixed key order keeps the published file easy to diff.
  const entry: IndexEntry = {
    id,
    name: c.name,
    description: c.description,
    category: c.category,
    logo,
    official: tippi.official === true,
  };
  if (c.url) entry.url = c.url;
  if (c.urlTemplate) entry.urlTemplate = c.urlTemplate;
  if (c.package) entry.package = c.package;
  if (c.inputs) {
    entry.inputs = c.inputs.map((i) => ({
      id: i.id,
      label: i.label,
      ...(i.helpUrl ? { helpUrl: i.helpUrl } : {}),
      secret: i.secret ?? !i.options,
      ...(i.options ? { options: i.options } : {}),
    }));
  }
  if (c.headers) entry.headers = c.headers;
  if (c.args) entry.args = c.args;
  if (c.env) entry.env = c.env;
  if (c.homepage) entry.homepage = c.homepage;
  if (c.support) entry.support = c.support;
  return entry;
}

/** Minifies an already-validated SVG, then re-checks the result. */
export function optimiseSvg(bytes: Buffer, id: string): Buffer {
  const { data } = optimize(bytes.toString("utf8"), {
    multipass: true,
    plugins: ["preset-default", "removeScripts", "removeDimensions"],
  });
  const out = Buffer.from(data, "utf8");
  const problems = checkSvg(out);
  if (problems.length > 0) {
    throw new Error(`connectors/${id}/logo.svg failed checks after optimisation: ${problems.join("; ")}`);
  }
  return out;
}

async function writeOut(file: string, data: string | Buffer): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, data);
}
