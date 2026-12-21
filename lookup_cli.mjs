#!/usr/bin/env node
/**
 * Oxford Learner's Dictionary CLI Backend Engine
 * Uses shared Model.js parsing/validation with curl for network lookups
 * and shares ~/.cache/omaxfordlearners/ with DictionaryService.qml.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const modelPath = path.resolve(__dirname, "Model.js");
const modelCode = fs.readFileSync(modelPath, "utf8").replace(/\.pragma library\s*/, "");

const Model = {};
vm.createContext(Model);
vm.runInContext(modelCode, Model);

export { Model };

export function getCacheDir(customDir = null) {
  let base;
  if (customDir) {
    base = path.resolve(customDir);
  } else if (process.env.XDG_CACHE_HOME && process.env.XDG_CACHE_HOME.trim() !== "") {
    base = path.join(process.env.XDG_CACHE_HOME.trim(), "omaxfordlearners");
  } else {
    base = path.join(os.homedir(), ".cache", "omaxfordlearners");
  }
  fs.mkdirSync(base, { recursive: true });
  return base;
}

export function getCachePath(term, cacheDir = null) {
  const normalized = String(term || "").trim().toLowerCase();
  const digest = crypto.createHash("md5").update(normalized, "utf8").digest("hex");
  const filename = Model.cacheFilename(normalized, digest);
  return path.join(getCacheDir(cacheDir), filename);
}

export function saveToCache(payload, cachePath) {
  try {
    fs.writeFileSync(cachePath, JSON.stringify(payload, null, 2) + "\n", "utf8");
  } catch (err) {
    process.stderr.write(`Warning: Failed to write to cache: ${err.message}\n`);
  }
}

export function loadFromCache(cachePath) {
  if (!fs.existsSync(cachePath)) return null;
  try {
    const raw = fs.readFileSync(cachePath, "utf8");
    const parsed = JSON.parse(raw);
    // Cache files written before multi-entry support lack other parts of speech.
    if (Model.isLegacyCachePayload(parsed)) return null;
    return Model.validateCachedPayload(parsed);
  } catch (err) {
    process.stderr.write(`Warning: Failed to read from cache: ${err.message}\n`);
    return null;
  }
}

export function clearCache(cacheDir = null) {
  const cdir = getCacheDir(cacheDir);
  let count = 0;
  for (const entry of fs.readdirSync(cdir)) {
    if (!entry.endsWith(".json")) continue;
    try {
      fs.unlinkSync(path.join(cdir, entry));
      count++;
    } catch {
      // Ignore individual unlink failures
    }
  }
  return count;
}

export function fetchOxfordHtml(term) {
  const args = Model.buildCurlArgs(term);
  try {
    const stdout = execFileSync(args[0], args.slice(1), {
      encoding: "utf8",
      maxBuffer: Model.MAX_HTML_BYTES + 65536,
    });
    const resp = Model.extractCurlResponse(stdout);
    if (resp.httpCode === 404) {
      return resp.body || "";
    }
    if (resp.httpCode >= 400 || resp.httpCode === 0) {
      throw new Error(`HTTP error ${resp.httpCode}`);
    }
    return resp.body;
  } catch (err) {
    if (err && typeof err.status === "number") {
      const stderrText = err.stderr ? String(err.stderr).trim() : "";
      throw new Error(`Network error: ${stderrText || `curl exited with code ${err.status}`}`);
    }
    throw new Error(`Network error: ${err.message}`);
  }
}

export function fetchRelatedEntries(html) {
  const urls = Model.parseRelatedEntryUrls(html);
  if (urls.length === 0) return [];
  const args = Model.buildCurlArgsForUrls(urls);
  try {
    const stdout = execFileSync(args[0], args.slice(1), {
      encoding: "utf8",
      maxBuffer: (Model.MAX_HTML_BYTES + 65536) * urls.length,
    });
    return Model.extractCurlResponses(stdout)
      .filter((resp) => resp.httpCode === 200)
      .map((resp) => Model.parseDictionaryHtml(resp.body, ""));
  } catch (err) {
    process.stderr.write(`Warning: Failed to fetch other parts of speech: ${err.message}\n`);
    return [];
  }
}

export function lookupWord(term, { useCache = true, cacheDir = null } = {}) {
  const trimmed = String(term || "").trim();
  if (!trimmed) {
    return { found: false, term: "", error: "No word provided." };
  }

  if (!Model.isValidTerm(trimmed)) {
    return {
      found: false,
      term: Model.sanitizeInvalidTermPreview(trimmed),
      error: "Invalid search term (contains binary or unsupported characters).",
      suggestions: [],
    };
  }

  const cacheFile = getCachePath(trimmed, cacheDir);
  if (useCache) {
    const cached = loadFromCache(cacheFile);
    if (cached) return cached;
  }

  try {
    const htmlContent = fetchOxfordHtml(trimmed);
    if (!htmlContent) {
      return { found: false, term: trimmed, error: "Word not found", suggestions: [] };
    }
    const primary = Model.parseDictionaryHtml(htmlContent, trimmed);
    if (!primary.found) return primary;
    const result = Model.combineEntries(primary, fetchRelatedEntries(htmlContent));
    if (useCache) {
      saveToCache(result, cacheFile);
    }
    return result;
  } catch (err) {
    return { found: false, term: trimmed, error: err.message || String(err), suggestions: [] };
  }
}

export function playAudio(url) {
  if (!Model.isSafeAudioUrl(url)) return false;
  try {
    const child = spawn("mpv", ["--no-video", "--really-quiet", "--", url], {
      detached: true,
      stdio: "ignore",
    });
    child.on("error", (err) => {
      process.stderr.write(`Audio playback error: ${err.message}\n`);
    });
    child.unref();
    return true;
  } catch (err) {
    process.stderr.write(`Audio playback error: ${err.message}\n`);
    return false;
  }
}

function printHelp(stream = process.stdout) {
  stream.write(
`Usage: lookup_cli.mjs [options] [word]

Oxford Learner's Dictionary CLI & Backend Engine

Arguments:
  word                 Word to look up

Options:
  --no-cache           Bypass local cache
  --clear-cache        Clear cached words
  --play-uk            Play UK pronunciation after lookup
  --play-us            Play US pronunciation after lookup
  --cache-dir <dir>    Custom cache directory
  --audio-url <url>    Directly play an audio URL
  -h, --help           Show this help message
`
  );
}

function parseArgs(argv) {
  const opts = {
    word: "",
    noCache: false,
    clearCache: false,
    playUk: false,
    playUs: false,
    cacheDir: null,
    audioUrl: null,
    help: false,
  };
  const positional = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help") {
      opts.help = true;
    } else if (arg === "--no-cache") {
      opts.noCache = true;
    } else if (arg === "--clear-cache") {
      opts.clearCache = true;
    } else if (arg === "--play-uk") {
      opts.playUk = true;
    } else if (arg === "--play-us") {
      opts.playUs = true;
    } else if (arg === "--cache-dir") {
      if (i + 1 >= argv.length) throw new Error("Missing value for --cache-dir");
      opts.cacheDir = argv[++i];
    } else if (arg.startsWith("--cache-dir=")) {
      opts.cacheDir = arg.slice("--cache-dir=".length);
    } else if (arg === "--audio-url") {
      if (i + 1 >= argv.length) throw new Error("Missing value for --audio-url");
      opts.audioUrl = argv[++i];
    } else if (arg.startsWith("--audio-url=")) {
      opts.audioUrl = arg.slice("--audio-url=".length);
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      positional.push(arg);
    }
  }

  if (positional.length > 0) {
    opts.word = positional[0];
  }
  return opts;
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`Error: ${err.message}\n`);
    printHelp(process.stderr);
    process.exit(1);
  }

  if (opts.help) {
    printHelp(process.stdout);
    process.exit(0);
  }

  if (opts.audioUrl !== null) {
    const ok = playAudio(opts.audioUrl);
    process.exit(ok ? 0 : 1);
  }

  if (opts.clearCache) {
    const cleared = clearCache(opts.cacheDir);
    console.log(JSON.stringify({ cleared, message: `Cleared ${cleared} cached entries.` }));
    process.exit(0);
  }

  if (!opts.word) {
    process.stderr.write("Error: No word provided.\n");
    printHelp(process.stderr);
    process.exit(1);
  }

  const payload = lookupWord(opts.word, {
    useCache: !opts.noCache,
    cacheDir: opts.cacheDir,
  });

  console.log(JSON.stringify(payload, null, 2));

  if (payload.found && payload.pronunciation) {
    if (opts.playUk && payload.pronunciation.uk && payload.pronunciation.uk.audio) {
      playAudio(payload.pronunciation.uk.audio);
    } else if (opts.playUs && payload.pronunciation.us && payload.pronunciation.us.audio) {
      playAudio(payload.pronunciation.us.audio);
    }
  }
}

const isEntrypoint = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntrypoint) {
  main();
}
