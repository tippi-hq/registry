# Adding a connector

Thanks for helping. A connector is one folder under `connectors/`. The folder name is the connector's id.

```
connectors/
  acme-notes/
    connector.json
    logo.svg        (or logo.png)
```

1. Fork the repo and add your folder.
2. Run `pnpm install && pnpm validate`.
3. Open a pull request and say who publishes the MCP server and where it's documented.

A check validates the files on every pull request. A tippi maintainer reviews contributions as time allows.

## The id (folder name)

2–40 lowercase letters, digits and single hyphens, such as `linear` or `brave-search`. It can't change later, so use the product's name.

## connector.json

The schema is at `https://cdn.tippi.dev/registry/schemas/connector/v1.json`. Add it as `$schema` and most editors will autocomplete and check the file.

| Field | Required | What it holds |
| --- | --- | --- |
| `name` | Yes | Display name, up to 60 characters |
| `description` | Yes | One line for the list, up to 140 characters |
| `category` | Yes | One of the categories below |
| `url` | One of `url`, `urlTemplate` or `package` | A hosted server's HTTPS address. Use the Streamable HTTP endpoint if there is one; an SSE endpoint is accepted. |
| `urlTemplate` | One of `url`, `urlTemplate` or `package` | Instead of `url`, when the address depends on a choice such as a data centre. See [Choices](#choices). |
| `package` | One of `url`, `urlTemplate` or `package` | A local server, run in the project sandbox, pinned to an exact version |
| `inputs` | No | What the user is asked before connecting: a value to enter, such as an API key, or a choice, such as a data centre |
| `headers` | No | Hosted servers only: extra HTTP headers |
| `args`, `env` | No | Local servers only: arguments and environment variables |
| `homepage` | No | The tool's website (HTTPS) |
| `support` | No | HTTPS link to the publisher's help page or issue tracker, shown as "Get help from &lt;publisher&gt;". No email addresses. |

Don't add anything the server publishes itself, such as its tools or sign-in type: the app reads those from the server.

### Packages

Always use an exact version. Ranges, tags and `latest` are rejected.

| Registry | Format | Example |
| --- | --- | --- |
| npm | `npm:<name>@<version>` | `npm:@acme/notes-mcp@1.4.2` |
| PyPI | `pypi:<name>@<version>` | `pypi:acme-notes-mcp@1.4.2` |
| Container | `oci:<image>@sha256:<digest>` | `oci:ghcr.io/acme/notes-mcp@sha256:3f1c…` |

### Inputs

Each input has an `id`, a `label`, and optionally a `helpUrl` (where to get the value) and `secret`. `secret` defaults to `true`, which means the value is stored in the Keychain. Set `"secret": false` only for values that aren't sensitive, such as a workspace subdomain.

Use an input as `{inputs.<id>}` in `headers`, `env` or `args`, and nowhere else. [Choices](#choices) are different: for a hosted server they go only in `urlTemplate`. Every placeholder must match an input, and every input must be used.

### Choices

Give an input `options` to have the user pick from a list instead of typing. Each option has a `value`, which takes the place of `{inputs.<id>}`, and a `label`, which the user sees. A choice is never secret.

If the server has a different address for each choice, such as one per data centre, use `urlTemplate` instead of `url`:

```json
{
  "name": "Acme CRM",
  "description": "Work with contacts and deals in Acme CRM.",
  "category": "crm",
  "urlTemplate": "https://mcp.acme.{inputs.dataCentre}/mcp",
  "inputs": [
    {
      "id": "dataCentre",
      "label": "Data centre",
      "helpUrl": "https://acme.example/help/data-centres",
      "options": [
        { "value": "com", "label": "United States" },
        { "value": "eu", "label": "Europe" }
      ]
    }
  ]
}
```

An address can depend on at most two choices, and give at most 100 addresses in all. List only ones the server really has. Values the user types can't go in the address, because they would then decide which server gets the user's sign-in.

App versions from before `urlTemplate` leave these connectors out of the list.

### Rules

- Unknown fields are rejected.
- Every URL must be HTTPS.
- **No secrets, ever.** The check rejects anything that looks like a token or key, and credentials in URLs.

### Examples

A hosted server that uses standard MCP sign-in:

```json
{
  "$schema": "https://cdn.tippi.dev/registry/schemas/connector/v1.json",
  "name": "Linear",
  "description": "Read, create and update Linear issues, projects and comments.",
  "category": "productivity-and-project-management",
  "url": "https://mcp.linear.app/mcp"
}
```

A hosted server that takes an API key header:

```json
{
  "name": "Acme Search",
  "description": "Search Acme's index from a hosted MCP server.",
  "category": "data-and-analytics",
  "url": "https://mcp.acme.example/mcp",
  "headers": { "Authorization": "Bearer {inputs.apiKey}" },
  "inputs": [{ "id": "apiKey", "label": "Acme API key", "helpUrl": "https://acme.example/settings/api" }]
}
```

A local server with an API key:

```json
{
  "name": "Acme Notes",
  "description": "Search and edit notes in Acme Notes from a local MCP server.",
  "category": "productivity-and-project-management",
  "package": "npm:@acme/notes-mcp@1.4.2",
  "env": { "ACME_API_KEY": "{inputs.apiKey}" },
  "inputs": [{ "id": "apiKey", "label": "Acme API key", "helpUrl": "https://acme.example/settings/api" }]
}
```

## Categories

These mirror Composio's toolkit categories, so both connector routes group the same way in the app.

| id | Shown as |
| --- | --- |
| `developer-tools-and-devops` | Developer Tools & DevOps |
| `collaboration-and-communication` | Collaboration & Communication |
| `ai-and-machine-learning` | AI & Machine Learning |
| `document-and-file-management` | Document & File Management |
| `productivity-and-project-management` | Productivity & Project Management |
| `crm` | CRM |
| `entertainment-and-media` | Entertainment & Media |
| `education-and-lms` | Education & LMS |
| `design-and-creative-tools` | Design & Creative Tools |
| `marketing-and-social-media` | Marketing & Social Media |
| `scheduling-and-booking` | Scheduling & Booking |
| `e-commerce` | E-commerce |
| `finance-and-accounting` | Finance & Accounting |
| `sales-and-customer-support` | Sales & Customer Support |
| `hr-and-recruiting` | HR & Recruiting |
| `social-media` | Social Media |
| `workflow-automation` | Workflow Automation |
| `data-and-analytics` | Data & Analytics |
| `advertising-and-marketing` | Advertising & Marketing |

## Logo

Add exactly one logo: `logo.svg` (preferred) or `logo.png`. Use the publisher's own mark from their brand or press kit. If there isn't one, use their site icon.

- **SVG:** square `viewBox`, at most 32 KB. No scripts, event handlers, `<image>`, `<foreignObject>`, links, animation, or external references (only `#id` references are allowed). The build minifies it.
- **PNG:** square, at least 256×256, at most 100 KB.
- It should be recognisable at small sizes and readable on both light and dark backgrounds. An app-icon style mark with its own background works best.

## tippi.json (maintainers only)

Maintainers add `tippi.json` after review, for example `{ "official": true }` when the tool's own company publishes the server. Pull requests from anyone else that add or change it fail the check.

## When a connector breaks

| What breaks | Who fixes it |
| --- | --- |
| The MCP server itself (it's down, has a bug, or its API changed) | The publisher: the tool's company or the package author |
| The listing (wrong URL, old package version, wrong API key steps) | The contributor, or tippi maintainers if they don't respond |
| tippi's connection code | tippi |
