import assert from "node:assert/strict";
import { describe, it } from "node:test";
import schema from "../schema/connector.v1.json" with { type: "json" };
import { CATEGORIES } from "../src/categories.ts";
import { checkConnector } from "../src/validate.ts";
import { HOSTED, LOCAL, REGIONAL } from "./helpers.ts";

function expectProblem(value: object, pattern: RegExp) {
  const problems = checkConnector(value);
  assert.ok(
    problems.some((p) => pattern.test(p)),
    `expected a problem matching ${pattern}, got: ${JSON.stringify(problems)}`,
  );
}

describe("connector.json", () => {
  it("category enum matches CATEGORIES", () => {
    assert.deepEqual(schema.properties.category.enum, CATEGORIES.map((c) => c.id));
  });

  it("accepts valid hosted and local connectors", () => {
    assert.deepEqual(checkConnector(HOSTED), []);
    assert.deepEqual(checkConnector(LOCAL), []);
    assert.deepEqual(
      checkConnector({
        ...HOSTED,
        $schema: "https://cdn.tippi.dev/registry/schemas/connector/v1.json",
        headers: { Authorization: "Bearer {inputs.token}" },
        inputs: [{ id: "token", label: "Token", helpUrl: "https://example.com/keys", secret: true }],
        homepage: "https://example.com",
        support: "https://example.com/help",
      }),
      [],
    );
  });

  it("requires name, description and category", () => {
    expectProblem({ url: HOSTED.url, description: "x", category: "crm" }, /missing required field "name"/);
  });

  it("rejects unknown fields", () => {
    expectProblem({ ...HOSTED, official: true }, /unknown field "official"/);
  });

  it("needs exactly one of url or package", () => {
    const { url: _url, ...neither } = HOSTED;
    expectProblem(neither, /needs either url .* or package/);
    expectProblem({ ...HOSTED, package: "npm:x@1.0.0" }, /not both/);
  });

  it("limits the description to one line of 140 characters", () => {
    expectProblem({ ...HOSTED, description: "x".repeat(141) }, /description/);
    expectProblem({ ...HOSTED, description: "two\nlines" }, /description/);
  });

  it("rejects unknown categories", () => {
    expectProblem({ ...HOSTED, category: "search" }, /category must be one of/);
  });

  it("requires HTTPS URLs", () => {
    expectProblem({ ...HOSTED, url: "http://mcp.example.com/mcp" }, /url must be an https:\/\/ URL/);
    expectProblem({ ...HOSTED, homepage: "http://example.com" }, /homepage must be an https:\/\/ URL/);
    expectProblem({ ...HOSTED, support: "mailto:help@example.com" }, /support must be an https:\/\/ URL/);
  });

  it("accepts only exact package versions", () => {
    for (const ok of [
      "npm:plain-name@0.0.88",
      "npm:@scope/name@1.2.3-beta.1",
      "pypi:mcp-server-example@1.4",
      "pypi:example@2.0.0rc1",
      `oci:ghcr.io/org/image@sha256:${"a".repeat(64)}`,
      `oci:mcp/brave-search@sha256:${"b".repeat(64)}`,
    ]) {
      const { env: _e, inputs: _i, ...rest } = LOCAL;
      assert.deepEqual(checkConnector({ ...rest, package: ok }), [], ok);
    }
    for (const bad of [
      "npm:@scope/name@latest",
      "npm:@scope/name@^1.2.3",
      "npm:@scope/name",
      "pypi:example@>=1.0",
      "oci:ghcr.io/org/image:1.2.3",
      "oci:ghcr.io/org/image:latest",
      "cargo:thing@1.0.0",
    ]) {
      expectProblem({ ...LOCAL, package: bad }, /package must be npm:/);
    }
  });

  it("keeps headers for hosted servers and args/env for local ones", () => {
    expectProblem({ ...LOCAL, headers: { "X-Key": "{inputs.apiKey}" } }, /headers are for hosted servers only/);
    expectProblem({ ...HOSTED, env: { A: "b" } }, /env is for local servers only/);
    expectProblem({ ...HOSTED, args: ["--x"] }, /args is for local servers only/);
  });

  it("checks placeholders against inputs", () => {
    expectProblem({ ...LOCAL, env: { EXAMPLE_KEY: "{inputs.missing}" } }, /no input has id "missing"/);
    expectProblem({ ...LOCAL, env: { OTHER: "value" } }, /"apiKey" is never used/);
    expectProblem({ ...LOCAL, env: { EXAMPLE_KEY: "{inputs.apiKey}", B: "{ inputs.apiKey }" } }, /malformed placeholder/);
    expectProblem(
      { ...LOCAL, inputs: [...LOCAL.inputs, { id: "apiKey", label: "Again" }] },
      /id "apiKey" is used more than once/,
    );
  });

  it("rejects placeholders outside headers, env and args", () => {
    expectProblem({ ...HOSTED, url: "https://{inputs.sub}.example.com/mcp" }, /url/);
    expectProblem({ ...HOSTED, name: "{inputs.apiKey}" }, /name can't use \{inputs/);
  });

  it("accepts an address that depends on a choice", () => {
    assert.deepEqual(checkConnector(REGIONAL), []);
    const [region] = REGIONAL.inputs;
    const token = { id: "token", label: "Token" };
    assert.deepEqual(
      checkConnector({ ...REGIONAL, inputs: [region, token], headers: { Authorization: "Bearer {inputs.token}" } }),
      [],
    );
  });

  it("puts only listed choices in an address", () => {
    const [region] = REGIONAL.inputs;
    const { options: _options, ...typed } = region!;
    expectProblem({ ...REGIONAL, inputs: [typed] }, /has no options to choose from/);
    expectProblem({ ...REGIONAL, inputs: undefined }, /no input has id "region"/);
    expectProblem({ ...HOSTED, urlTemplate: REGIONAL.urlTemplate, inputs: REGIONAL.inputs }, /either url or urlTemplate/);
    expectProblem({ ...REGIONAL, package: LOCAL.package }, /not both/);
    expectProblem({ ...REGIONAL, env: { A: "b" } }, /env is for local servers only/);
    expectProblem({ ...REGIONAL, inputs: undefined, urlTemplate: HOSTED.url }, /use url/);
    expectProblem({ ...REGIONAL, urlTemplate: "http://mcp.example.{inputs.region}" }, /urlTemplate must be an https/);
    expectProblem({ ...REGIONAL, urlTemplate: "https://mcp.example.com:{inputs.region}/mcp" }, /invalid address/);
    expectProblem({ ...REGIONAL, urlTemplate: `${REGIONAL.urlTemplate}?api_key=abc` }, /credentials in the query string/);
    const split = [{ value: "a".repeat(36), label: "A" }, { value: "b", label: "B" }];
    expectProblem(
      { ...REGIONAL, urlTemplate: "https://mcp.example.com/ghp_{inputs.region}", inputs: [{ ...region, options: split }] },
      /urlTemplate looks like it contains a GitHub token/,
    );
    // A browser reads a backslash after https:// as a slash, so what follows would become a user name or the host.
    for (const start of ["https://\\/good.com@evil", "https://\\/user:pass@evil", "https://\\/evil"]) {
      expectProblem({ ...REGIONAL, urlTemplate: `${start}.{inputs.region}/mcp` }, /invalid address/);
    }
    expectProblem({ ...REGIONAL, urlTemplate: `https://mcp.example.com/${"{inputs.region}".repeat(130)}`,
      inputs: [{ ...region, options: [{ value: "a".repeat(20), label: "A" }, { value: "b", label: "B" }] }] }, /invalid address/);
  });

  it("keeps choices out of headers, where older apps would ask for them as text", () => {
    expectProblem({ ...REGIONAL, headers: { "X-Region": "{inputs.region}" } }, /a choice goes only in urlTemplate/);
  });

  it("checks the options", () => {
    const [region] = REGIONAL.inputs;
    const three = ["a", "b", "c"].map((id) => ({ ...region, id }));
    expectProblem(
      { ...REGIONAL, urlTemplate: "https://{inputs.a}.{inputs.b}.{inputs.c}/mcp", inputs: three },
      /at most two inputs/,
    );
    const eleven = Array.from({ length: 11 }, (_, i) => ({ value: `r${i}`, label: `Region ${i}` }));
    const two = ["a", "b"].map((id) => ({ ...region, id, options: eleven }));
    expectProblem({ ...REGIONAL, urlTemplate: "https://{inputs.a}.example.com/{inputs.b}", inputs: two }, /121 addresses; at most 100/);
    const withOptions = (options: object[], more = {}) => ({ ...REGIONAL, inputs: [{ ...region, ...more, options }] });
    const us = { value: "com", label: "United States" };
    expectProblem(withOptions([us]), /fewer than 2/);
    expectProblem(withOptions([us, { value: "com", label: "India" }]), /two options with the value "com"/);
    expectProblem(withOptions([us, { value: "in", label: "United States" }]), /two options with the label/);
    expectProblem(withOptions([us, { value: "evil.example/x", label: "Other" }]), /options\.1\.value/);
    expectProblem(withOptions(region!.options, { secret: true }), /can't be secret/);
  });

  it("doesn't mistake URL paths for secrets", () => {
    assert.deepEqual(
      checkConnector({ ...LOCAL, env: { EXAMPLE_KEY: "{inputs.apiKey}/wp-json/mcp/mcp-adapter-default-server" } }),
      [],
    );
  });

  it("rejects secrets", () => {
    expectProblem({ ...LOCAL, env: { EXAMPLE_KEY: "{inputs.apiKey}", GH: `ghp_${"a".repeat(36)}` } }, /GitHub token/);
    expectProblem(
      { ...HOSTED, headers: { Authorization: "Bearer abcdefghijklmnopqrstuvwxyz0123456789ABCD" } },
      /hard-coded secret/,
    );
    expectProblem({ ...LOCAL, env: { EXAMPLE_KEY: "{inputs.apiKey}", HEX: "0123456789abcdef0123456789abcdef" } }, /hard-coded secret/);
    expectProblem({ ...HOSTED, url: "https://mcp.example.com/mcp?api_key=abc" }, /credentials in the query string/);
    expectProblem({ ...HOSTED, description: "Uses key sk-abcdefghijklmnopqrstuvwxyz1234" }, /API key/);
  });
});
