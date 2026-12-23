/**
 * Uploads dist/registry to Cloudflare R2 through its S3-compatible API.
 *   pnpm build && pnpm publish:r2
 *
 * Environment:
 *   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET  (required)
 *   R2_PREFIX  key prefix in the bucket (default "registry")
 *   DRY_RUN=1  list what would be uploaded without uploading
 *
 * Logos and the schema go up first and the index files last, so an index
 * never points at a logo that isn't there yet. Old logos are left in place:
 * cached copies of older indexes may still reference them.
 */
import { readdir, readFile } from "node:fs/promises";
import { extname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

const root = fileURLToPath(new URL("..", import.meta.url));
const distDir = join(root, "dist", "registry");
const dryRun = process.env.DRY_RUN === "1";
const prefix = (process.env.R2_PREFIX ?? "registry").replace(/^\/+|\/+$/g, "");

const CONTENT_TYPES: Record<string, string> = {
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
};

function cacheControl(key: string): string {
  if (key.startsWith("logos/")) return "public, max-age=31536000, immutable"; // content-hashed
  if (key.startsWith("schemas/")) return "public, max-age=3600";
  return "public, max-age=300"; // index files
}

async function listFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  return entries
    .filter((e) => e.isFile())
    .map((e) => relative(distDir, join(e.parentPath, e.name)).split(sep).join("/"));
}

function required(name: string): string {
  const v = process.env[name];
  if (!v) {
    console.error(`Missing environment variable ${name}`);
    process.exit(1);
  }
  return v;
}

const files = await listFiles(distDir).catch(() => {
  console.error("dist/registry not found: run pnpm build first");
  process.exit(1);
});
const isIndex = (k: string) => k === "index.json" || /^v\d+\/index\.json$/.test(k);
const ordered = [...files.filter((k) => !isIndex(k)).sort(), ...files.filter(isIndex).sort()];

const client = dryRun
  ? undefined
  : new S3Client({
      region: "auto",
      endpoint: `https://${required("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: required("R2_ACCESS_KEY_ID"),
        secretAccessKey: required("R2_SECRET_ACCESS_KEY"),
      },
    });
const bucket = dryRun ? "(dry run)" : required("R2_BUCKET");

for (const key of ordered) {
  const objectKey = prefix ? `${prefix}/${key}` : key;
  const contentType = CONTENT_TYPES[extname(key)] ?? "application/octet-stream";
  const cache = cacheControl(key);
  if (client) {
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: objectKey,
        Body: await readFile(join(distDir, key)),
        ContentType: contentType,
        CacheControl: cache,
      }),
    );
  }
  console.log(`${dryRun ? "would upload" : "uploaded"} ${objectKey}  (${contentType}; ${cache})`);
}
console.log(`✓ ${ordered.length} files ${dryRun ? "checked" : `published to ${bucket}/${prefix}`}`);
