import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import {
  getCachePath,
  saveToCache,
  loadFromCache,
  clearCache,
  lookupWord,
} from "../lookup_cli.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cliPath = path.resolve(__dirname, "../lookup_cli.mjs");

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "omaxford-cli-test-"));

try {
  // 1. Pre-seeded Python-compatible cache hit via API & CLI
  const payload = {
    found: true,
    term: "test",
    pos: "noun",
    pronunciation: {
      uk: { phonetic: "/t/", audio: "https://audio.example.com/uk.mp3" },
      us: { phonetic: "/t/", audio: null },
    },
    senses: [{ grammar: "[c]", definition: "a trial", examples: [] }],
    word_origin: null,
  };
  payload.entries = [
    { term: payload.term, pos: payload.pos, pronunciation: payload.pronunciation, senses: payload.senses, word_origin: null },
  ];
  const cachePath = getCachePath("test", tempDir);
  saveToCache(payload, cachePath);
  assert.equal(fs.existsSync(cachePath), true);

  const loaded = loadFromCache(cachePath);
  assert.ok(loaded);
  assert.equal(loaded.found, true);
  assert.equal(loaded.term, "test");

  const cliOut = execFileSync("node", [cliPath, "test", "--cache-dir", tempDir], {
    encoding: "utf8",
  });
  const cliParsed = JSON.parse(cliOut);
  assert.deepEqual(cliParsed, payload);

  // 2. Cache sanitization rejects unsafe audio URLs on read
  const unsafePath = getCachePath("unsafe", tempDir);
  saveToCache(
    {
      found: true,
      term: "unsafe",
      pos: "noun",
      pronunciation: {
        uk: { phonetic: "/u/", audio: "http://insecure.example.com/a.mp3" },
        us: { phonetic: "/u/", audio: "https://secure.example.com/a.mp3" },
      },
      senses: [{ definition: "x", examples: [] }],
      word_origin: null,
      entries: [],
    },
    unsafePath
  );
  const loadedUnsafe = loadFromCache(unsafePath);
  assert.equal(loadedUnsafe.pronunciation.uk.audio, null);
  assert.equal(loadedUnsafe.pronunciation.us.audio, "https://secure.example.com/a.mp3");

  // 2b. Legacy single-entry cache files are treated as a miss so other parts of speech get fetched
  const legacyPath = getCachePath("legacy", tempDir);
  saveToCache({ found: true, term: "legacy", pos: "noun", senses: [{ definition: "x", examples: [] }] }, legacyPath);
  assert.equal(loadFromCache(legacyPath), null);

  // 3. Invalid binary and HTML-markup inputs return sanitized error payloads
  const binaryData = "\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x04\x00";
  const binaryRes = lookupWord(binaryData, { useCache: true, cacheDir: tempDir });
  assert.equal(binaryRes.found, false);
  assert.ok(binaryRes.error.includes("Invalid search term"));
  assert.deepEqual(binaryRes.suggestions, []);

  const htmlMarkup = '<img src="https://attacker.site/track.png">';
  const markupRes = lookupWord(htmlMarkup, { useCache: true, cacheDir: tempDir });
  assert.equal(markupRes.found, false);
  assert.ok(markupRes.error.includes("Invalid search term"));
  assert.equal(markupRes.term.includes("<"), false);
  assert.equal(markupRes.term.includes(">"), false);
  assert.equal(markupRes.term.includes("img"), false);

  // 4. --clear-cache clears JSON entries
  const clearOut = execFileSync("node", [cliPath, "--clear-cache", "--cache-dir", tempDir], {
    encoding: "utf8",
  });
  const clearParsed = JSON.parse(clearOut);
  assert.equal(clearParsed.cleared, 3);
  assert.equal(clearCache(tempDir), 0);

  // 5. --help exits 0 and missing word exits non-zero
  const helpRes = spawnSync("node", [cliPath, "--help"], { encoding: "utf8" });
  assert.equal(helpRes.status, 0);
  assert.ok(helpRes.stdout.includes("Usage:"));

  const missingWordRes = spawnSync("node", [cliPath], { encoding: "utf8" });
  assert.notEqual(missingWordRes.status, 0);

  console.log("All lookup_cli.mjs tests passed!");
} finally {
  fs.rmSync(tempDir, { recursive: true, force: true });
}
