# tippi Registry

An open list of MCP servers that fills the ready-made connector list in the [tippi](https://tippi.dev) app, so users can connect a tool without knowing any MCP URLs or setup.

- **One folder per connector** under [`connectors/`](connectors/): a `connector.json` and its logo.
- **Static JSON, no server.** When a pull request is merged, CI builds one combined list and publishes it to the CDN. The app fetches it, so new connectors appear without an app update.
- **Small files.** Anything the server publishes itself (its tools, which are destructive, its sign-in type, its version) is read from the server by the app, not written here.
- **Best-effort review.** tippi maintainers review contributions as time allows. There is no formal verification.

To add or fix a connector, see [CONTRIBUTING.md](CONTRIBUTING.md).

## Published files

| URL | What it is | Cache |
| --- | --- | --- |
| `https://cdn.tippi.dev/registry/v1/index.json` | The combined list, v1 shape | 5 min |
| `https://cdn.tippi.dev/registry/index.json` | Same as `v1/index.json` while v1 is current | 5 min |
| `https://cdn.tippi.dev/registry/schemas/connector/v1.json` | JSON Schema for `connector.json` | 1 hour |
| `https://cdn.tippi.dev/registry/logos/<id>.<hash>.<ext>` | Logos, named by content hash | 1 year, immutable |

A new schema version gets new paths (`v2/index.json`, `schemas/connector/v2.json`). Old ones stay, so older app builds keep working.

### `v1/index.json`

```jsonc
{
  "schemaVersion": 1,
  "generatedAt": "2026-12-20T00:00:00.000Z",
  "categories": [{ "id": "developer-tools-and-devops", "name": "Developer Tools & DevOps" }, …],
  "connectors": [
    {
      "id": "linear",                 // the folder name
      "name": "Linear",
      "description": "Read, create and update Linear issues, projects and comments.",
      "category": "productivity-and-project-management",
      "logo": "https://cdn.tippi.dev/registry/logos/linear.183ae773c942.svg",
      "official": true,               // from tippi.json, set by maintainers
      "url": "https://mcp.linear.app/mcp",   // or "urlTemplate" if it depends on a choice, or "package" for local servers
      // optional, as in connector.json: inputs (with "secret" always present, and "options" for a choice), headers, args, env, homepage, support
    }
  ]
}
```

Connectors are sorted by id. TypeScript types for the index are in [`src/types.ts`](src/types.ts).

## Development

Needs Node 24 and pnpm.

```sh
pnpm install
pnpm validate     # check every connector folder (what the PR check runs)
pnpm test         # unit tests
pnpm typecheck
pnpm build        # write dist/registry/
DRY_RUN=1 pnpm publish:r2   # list what would be uploaded
```

| Path | Purpose |
| --- | --- |
| `schema/connector.v1.json` | The published connector schema |
| `schema/tippi.v1.json` | Schema for maintainer-only `tippi.json` (not published) |
| `src/validate.ts` | Folder, schema and rule checks |
| `src/logo.ts` | SVG and PNG logo checks |
| `src/secrets.ts` | Secret detection |
| `src/build.ts` | Builds the index, logos and schema |
| `scripts/` | `validate`, `build` and `publish` entry points |

## CI

- **Validate** ([`.github/workflows/validate.yml`](.github/workflows/validate.yml)) runs on every pull request. It runs the validator, type check, tests and build, with no network calls to connectors. It fails if someone without write access to the repo changes a `tippi.json`.
- **Publish** ([`.github/workflows/publish.yml`](.github/workflows/publish.yml)) runs on every push to `main`. It builds and uploads to Cloudflare R2 over its S3-compatible API. Logos and the schema are uploaded first and the index last. Old logos are left in place, because cached older indexes may still point to them.

Publishing needs these repository secrets:

| Secret | Value |
| --- | --- |
| `R2_ACCOUNT_ID` | Cloudflare account id |
| `R2_ACCESS_KEY_ID` | R2 API token access key id (Object Read & Write on the bucket) |
| `R2_SECRET_ACCESS_KEY` | R2 API token secret |
| `R2_BUCKET` | The bucket behind `cdn.tippi.dev` |

Objects go under the `registry/` prefix.

## Licence

Code is under the [Apache 2.0 licence](LICENSE). The connector data (`connectors/*/connector.json`, `tippi.json`) is dedicated to the public domain under [CC0 1.0](LICENSE-DATA). Logos are trademarks of their owners and are used only to identify their products.
