import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkPng, checkSvg } from "../src/logo.ts";
import { pngHeader, SQUARE_SVG } from "./helpers.ts";

const svg = (body: string, viewBox = "0 0 24 24") =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="${viewBox}">${body}</svg>`);

function expectSvgProblem(bytes: Buffer, pattern: RegExp) {
  const problems = checkSvg(bytes);
  assert.ok(problems.some((p) => pattern.test(p)), `expected ${pattern}, got ${JSON.stringify(problems)}`);
}

describe("logo.svg", () => {
  it("accepts a clean square SVG, including internal references", () => {
    assert.deepEqual(checkSvg(Buffer.from(SQUARE_SVG)), []);
    assert.deepEqual(
      checkSvg(svg('<defs><linearGradient id="g"/></defs><rect fill="url(#g)" width="1" height="1"/><use href="#g"/>')),
      [],
    );
  });

  it("requires a square viewBox", () => {
    expectSvgProblem(svg("", "0 0 98 96"), /must be square/);
    expectSvgProblem(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), /needs a viewBox/);
  });

  it("rejects scripts, handlers and external content", () => {
    expectSvgProblem(svg("<script>alert(1)</script>"), /<script>/);
    expectSvgProblem(svg('<rect onclick="x()"/>'), /event handler/);
    expectSvgProblem(svg('<image href="https://example.com/a.png"/>'), /<image>/);
    expectSvgProblem(svg('<use xlink:href="https://example.com/s.svg#a"/>'), /external resources/);
    expectSvgProblem(svg('<rect style="fill:url(https://example.com/x)"/>'), /external resources/);
    expectSvgProblem(svg("<style>@import url(https://example.com/x.css);</style>"), /@import/);
    expectSvgProblem(svg("<foreignObject><div/></foreignObject>"), /foreignObject/);
    expectSvgProblem(svg('<a href="javascript:alert(1)"><rect/></a>'), /javascript:/);
  });

  it("rejects DOCTYPE/ENTITY, broken XML, non-SVG roots and large files", () => {
    expectSvgProblem(Buffer.from('<!DOCTYPE svg [<!ENTITY x "y">]><svg viewBox="0 0 1 1"/>'), /DOCTYPE/);
    expectSvgProblem(Buffer.from("<svg viewBox='0 0 1 1'><g></svg>"), /well-formed/);
    expectSvgProblem(Buffer.from('<html viewBox="0 0 1 1"/>'), /single <svg> root/);
    expectSvgProblem(svg(`<!-- ${"x".repeat(33 * 1024)} -->`), /limit is 32\.0 KB/);
  });
});

describe("logo.png", () => {
  it("accepts a square PNG of at least 256 px", () => {
    assert.deepEqual(checkPng(pngHeader(512, 512)), []);
  });

  it("rejects non-square, small, large and non-PNG files", () => {
    assert.match(checkPng(pngHeader(512, 256)).join(), /must be square/);
    assert.match(checkPng(pngHeader(128, 128)).join(), /at least 256/);
    assert.match(checkPng(Buffer.concat([pngHeader(512, 512), Buffer.alloc(101 * 1024)])).join(), /limit is 100\.0 KB/);
    assert.match(checkPng(Buffer.from("GIF89a....")).join(), /not a valid PNG/);
  });
});
