import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import vm from "node:vm";
import ts from "typescript";

const require = createRequire(import.meta.url);
const sourcePath = new URL("./cron-run-label.ts", import.meta.url);
const source = readFileSync(sourcePath, "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const context = { exports: {}, URL: require("node:url").URL };
vm.runInNewContext(compiled, context);
const { getCronRunDisplayLabel } = context.exports;

test("shows the configured site hostname instead of a source ID", () => {
  const sources = new Map([[1, { id: 1, name: "Visit Schio", listUrl: "https://www.visitschio.it/events" }]]);

  assert.equal(getCronRunDisplayLabel("scrape-source:1", sources, null), "www.visitschio.it");
});

test("prefers the URL recorded on the run when the source configuration changes", () => {
  const sources = new Map([[1, { id: 1, name: "Other site", listUrl: "https://other.example/events" }]]);

  assert.equal(
    getCronRunDisplayLabel("scrape-source:1", sources, { sourceUrl: "https://historic.example/list" }),
    "historic.example",
  );
});

test("uses a visited link or source name when the configured source is unavailable", () => {
  const noSources = new Map();

  assert.equal(
    getCronRunDisplayLabel("scrape-source:9", noSources, { links: [{ url: "https://scanned.example/event" }] }),
    "scanned.example",
  );
  assert.equal(getCronRunDisplayLabel("scrape-source:9", noSources, { sourceName: "Sorgente storica" }), "Sorgente storica");
  assert.equal(getCronRunDisplayLabel("scrape-source:9", noSources, null), "Sito non disponibile");
});

test("keeps labels for non-source cron jobs and hides the default source key", () => {
  assert.equal(getCronRunDisplayLabel("daily-dispatch", new Map(), null), "daily-dispatch");
  assert.equal(getCronRunDisplayLabel("scrape-source:default", new Map(), null), "Sito predefinito");
});
