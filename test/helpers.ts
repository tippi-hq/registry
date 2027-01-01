import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const SQUARE_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect width="24" height="24" fill="#123456"/></svg>';

export const HOSTED = {
  name: "Example",
  description: "An example hosted server.",
  category: "developer-tools-and-devops",
  url: "https://mcp.example.com/mcp",
};

export const REGIONAL = {
  name: "Example Regional",
  description: "An example server with an address per data centre.",
  category: "crm",
  urlTemplate: "https://mcp.example.{inputs.region}/mcp",
  inputs: [
    {
      id: "region",
      label: "Data centre",
      options: [
        { value: "com", label: "United States" },
        { value: "co.in", label: "India" },
      ],
    },
  ],
};

export const LOCAL = {
  name: "Example Local",
  description: "An example local server.",
  category: "productivity-and-project-management",
  package: "npm:@example/mcp@1.2.3",
  env: { EXAMPLE_KEY: "{inputs.apiKey}" },
  inputs: [{ id: "apiKey", label: "API key" }],
};

/** A PNG header with the given dimensions (only the header is ever read). */
export function pngHeader(width: number, height: number): Buffer {
  const buf = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
  buf.writeUInt32BE(13, 8);
  buf.write("IHDR", 12, "ascii");
  buf.writeUInt32BE(width, 16);
  buf.writeUInt32BE(height, 20);
  return buf;
}

export type FolderFiles = Record<string, string | Buffer | object>;

/** Creates a temporary repo root with connectors/<id>/<file> for each entry. */
export async function makeRegistry(folders: Record<string, FolderFiles>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "tippi-registry-test-"));
  await mkdir(join(root, "connectors"));
  for (const [id, files] of Object.entries(folders)) {
    const dir = join(root, "connectors", id);
    await mkdir(dir, { recursive: true });
    for (const [name, content] of Object.entries(files)) {
      const data = Buffer.isBuffer(content) || typeof content === "string" ? content : JSON.stringify(content, null, 2);
      await writeFile(join(dir, name), data);
    }
  }
  return root;
}

/** A complete, valid folder for `connector`. */
export function folder(connector: object, extra: FolderFiles = {}): FolderFiles {
  return { "connector.json": connector, "logo.svg": SQUARE_SVG, ...extra };
}
