/**
 * Validates every connector folder. Used by the PR check and locally:
 *   pnpm validate              all folders, plus cross-folder duplicate checks
 *   pnpm validate linear ...   only the named folders
 * Exits 1 if anything is wrong. In GitHub Actions, problems are also emitted
 * as file annotations so they show up on the pull request.
 */
import { fileURLToPath } from "node:url";
import { loadConnector, loadRegistry, type LoadResult } from "../src/validate.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const ids = process.argv.slice(2);
const { connectors, issues }: LoadResult = ids.length === 0 ? await loadRegistry(root) : await loadSome(ids);

async function loadSome(ids: string[]): Promise<LoadResult> {
  const result: LoadResult = { connectors: [], issues: [] };
  for (const id of ids) {
    const r = await loadConnector(root, id).catch((e: Error) => ({ issues: [{ file: `connectors/${id}`, message: e.message }] }));
    result.issues.push(...r.issues);
    if ("connector" in r && r.connector) result.connectors.push(r.connector);
  }
  return result;
}

if (issues.length === 0) {
  console.log(`✓ ${connectors.length} connectors valid`);
  process.exit(0);
}

const byFile = Map.groupBy(issues, (i) => i.file);
for (const [file, fileIssues] of byFile) {
  console.error(`\n${file}`);
  for (const { message } of fileIssues) {
    console.error(`  ✗ ${message}`);
    if (process.env.GITHUB_ACTIONS) {
      console.log(`::error file=${file}::${message.replace(/%/g, "%25").replace(/\r?\n/g, "%0A")}`);
    }
  }
}
console.error(`\n${issues.length} problem${issues.length === 1 ? "" : "s"} found`);
process.exit(1);
