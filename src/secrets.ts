/** Well-known credential formats. A match anywhere in connector.json fails the check. */
const KNOWN_SECRET_PATTERNS: [string, RegExp][] = [
  ["a private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["a GitHub token", /\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/],
  ["an OpenAI/Anthropic-style API key", /\bsk-[A-Za-z0-9_-]{20,}/],
  ["a Stripe key", /\b[sr]k_(live|test)_[A-Za-z0-9]{10,}/],
  ["a Slack token", /\bxox[abeprs]-[A-Za-z0-9-]{10,}/],
  ["an AWS access key", /\b(AKIA|ASIA)[0-9A-Z]{16}\b/],
  ["a Google API key", /\bAIza[0-9A-Za-z_-]{35}\b/],
  ["a Linear API key", /\blin_api_[A-Za-z0-9]{20,}/],
  ["a JSON Web Token", /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
];

/** A long run of token-like characters left after placeholders are removed. */
const TOKEN_RUN = /[A-Za-z0-9+/_=-]{32,}/g;

/** Real keys are long hex, or mix upper case, lower case and digits; URL paths and words don't. */
function looksLikeToken(run: string): boolean {
  if (/[0-9a-fA-F]{32,}/.test(run)) return true;
  return /[A-Z]/.test(run) && /[a-z]/.test(run) && /[0-9]/.test(run);
}

/** Query parameter names that carry credentials. */
const CREDENTIAL_PARAM = /^(api[_-]?key|apikey|key|token|access[_-]?token|auth|secret|password|sig|signature)$/i;

/** Returns problems for one string value at `path`. */
export function findSecrets(value: string, path: string, opts: { generic: boolean }): string[] {
  const problems: string[] = [];
  for (const [what, pattern] of KNOWN_SECRET_PATTERNS) {
    if (pattern.test(value)) problems.push(`${path} looks like it contains ${what}; the file must never hold secrets`);
  }
  if (opts.generic && problems.length === 0) {
    const withoutPlaceholders = value.replace(/\{inputs\.[^}]*\}/g, "");
    if ((withoutPlaceholders.match(TOKEN_RUN) ?? []).some(looksLikeToken)) {
      problems.push(`${path} looks like a hard-coded secret; take it from an input such as {inputs.apiKey}`);
    }
  }
  return problems;
}

/** Credentials passed in a URL's query string or user-info. */
export function findUrlCredentials(url: string, path: string): string[] {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return [];
  }
  const problems: string[] = [];
  if (parsed.username || parsed.password) problems.push(`${path} must not contain a user name or password`);
  for (const name of parsed.searchParams.keys()) {
    if (CREDENTIAL_PARAM.test(name)) {
      problems.push(`${path} must not carry credentials in the query string (${name}=…); use headers and inputs`);
    }
  }
  return problems;
}
