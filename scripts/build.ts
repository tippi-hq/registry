/**
 * Builds dist/registry from connectors/. Fails if any connector is invalid.
 *   pnpm build
 * REGISTRY_BASE_URL overrides the public URL used for logo addresses.
 */
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { buildRegistry, DEFAULT_BASE_URL } from "../src/build.ts";
import { loadRegistry } from "../src/validate.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const { connectors, issues } = await loadRegistry(root);
if (issues.length > 0) {
  for (const i of issues) console.error(`✗ ${i.file}: ${i.message}`);
  console.error("\nBuild stopped: run pnpm validate for details.");
  process.exit(1);
}

const baseUrl = (process.env.REGISTRY_BASE_URL ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
const outDir = join(root, "dist", "registry");
const index = await buildRegistry(connectors, { baseUrl, outDir });
console.log(`✓ built ${index.connectors.length} connectors into dist/registry (logos at ${baseUrl}/logos/)`);
