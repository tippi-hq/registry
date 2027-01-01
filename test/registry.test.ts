import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { buildRegistry } from "../src/build.ts";
import type { RegistryIndex } from "../src/types.ts";
import { loadRegistry } from "../src/validate.ts";
import { folder, HOSTED, LOCAL, REGIONAL, makeRegistry, pngHeader, SQUARE_SVG } from "./helpers.ts";

async function issuesFor(folders: Parameters<typeof makeRegistry>[0]) {
  const { issues } = await loadRegistry(await makeRegistry(folders));
  return issues.map((i) => `${i.file}: ${i.message}`);
}

function assertSome(list: string[], pattern: RegExp) {
  assert.ok(list.some((s) => pattern.test(s)), `expected ${pattern}, got ${JSON.stringify(list)}`);
}

describe("connector folders", () => {
  it("loads valid folders", async () => {
    const { connectors, issues } = await loadRegistry(
      await makeRegistry({ example: folder(HOSTED, { "tippi.json": { official: true } }), "example-local": folder(LOCAL) }),
    );
    assert.deepEqual(issues, []);
    assert.deepEqual(connectors.map((c) => [c.id, c.tippi.official]), [["example", true], ["example-local", undefined]]);
  });

  it("checks the folder name as the id", async () => {
    for (const bad of ["Example", "a", "-x", "x-", "a--b", "a_b", "x".repeat(41)]) {
      assertSome(await issuesFor({ [bad]: folder(HOSTED) }), /is not a valid id/);
    }
  });

  it("allows only the known files", async () => {
    assertSome(await issuesFor({ example: folder(HOSTED, { "README.md": "hi" }) }), /README\.md: unexpected file/);
  });

  it("requires exactly one logo", async () => {
    assertSome(await issuesFor({ example: { "connector.json": HOSTED } }), /missing logo/);
    assertSome(await issuesFor({ example: folder(HOSTED, { "logo.png": pngHeader(256, 256) }) }), /both logo\.svg and logo\.png/);
  });

  it("validates tippi.json", async () => {
    assertSome(await issuesFor({ example: folder(HOSTED, { "tippi.json": { official: true, hidden: true } }) }), /unknown field "hidden"/);
  });

  it("reports invalid JSON", async () => {
    assertSome(await issuesFor({ example: folder(HOSTED, { "connector.json": "{ nope" }) }), /invalid JSON/);
  });

  it("rejects duplicate names, URLs and packages", async () => {
    assertSome(
      await issuesFor({ a1: folder(HOSTED), b1: folder({ ...HOSTED, url: `${HOSTED.url}/` , name: "Other" }) }),
      /same url as connectors\/a1/,
    );
    assertSome(await issuesFor({ a1: folder(HOSTED), b1: folder({ ...HOSTED, url: "https://other.example.com" }) }), /same name/);
    assertSome(
      await issuesFor({ a1: folder(LOCAL), b1: folder({ ...LOCAL, name: "Other", package: "npm:@example/mcp@9.9.9" }) }),
      /same package/,
    );
    assertSome(
      await issuesFor({ a1: folder({ ...HOSTED, url: "https://mcp.example.co.in/mcp" }), b1: folder(REGIONAL) }),
      /same url as connectors\/a1/,
    );
  });
});

describe("build", () => {
  it("publishes choices, without a url that older apps would use", async () => {
    const root = await makeRegistry({ regional: folder(REGIONAL) });
    const { connectors } = await loadRegistry(root);
    const { connectors: [entry] } = await buildRegistry(connectors, { baseUrl: "https://cdn.example", outDir: join(root, "dist") });
    assert.equal(entry!.urlTemplate, REGIONAL.urlTemplate);
    assert.equal("url" in entry!, false);
    assert.deepEqual(entry!.inputs, [{ ...REGIONAL.inputs[0], secret: false }]);
  });

  it("writes the index, hashed logos and the schema", async () => {
    const root = await makeRegistry({
      zeta: folder(HOSTED, { "tippi.json": { official: true } }),
      alpha: { "connector.json": LOCAL, "logo.png": pngHeader(256, 256) },
    });
    const { connectors } = await loadRegistry(root);
    const outDir = join(root, "dist", "registry");
    await buildRegistry(connectors, { baseUrl: "https://cdn.example/registry", outDir, generatedAt: new Date(0) });

    const index = JSON.parse(await readFile(join(outDir, "v1/index.json"), "utf8")) as RegistryIndex;
    assert.equal(await readFile(join(outDir, "index.json"), "utf8"), await readFile(join(outDir, "v1/index.json"), "utf8"));
    assert.equal(index.schemaVersion, 1);
    assert.equal(index.generatedAt, "1970-01-01T00:00:00.000Z");
    assert.ok(index.categories.length > 0);
    assert.deepEqual(index.connectors.map((c) => c.id), ["alpha", "zeta"]);

    const [alpha, zeta] = index.connectors;
    assert.equal(alpha!.official, false);
    assert.deepEqual(alpha!.inputs, [{ id: "apiKey", label: "API key", secret: true }]);
    assert.match(alpha!.logo, /^https:\/\/cdn\.example\/registry\/logos\/alpha\.[0-9a-f]{12}\.png$/);
    assert.equal(zeta!.official, true);
    assert.match(zeta!.logo, /\/logos\/zeta\.[0-9a-f]{12}\.svg$/);
    assert.equal("$schema" in zeta!, false);

    const logos = await readdir(join(outDir, "logos"));
    assert.equal(logos.length, 2);
    const svgOut = await readFile(join(outDir, "logos", logos.find((l) => l.endsWith(".svg"))!), "utf8");
    assert.ok(svgOut.length <= SQUARE_SVG.length);
    assert.match(svgOut, /viewBox/);

    const schema = JSON.parse(await readFile(join(outDir, "schemas/connector/v1.json"), "utf8"));
    assert.equal(schema.$id, "https://cdn.tippi.dev/registry/schemas/connector/v1.json");
  });
});
