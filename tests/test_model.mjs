import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const modelPath = path.resolve(__dirname, "../Model.js");
const code = fs.readFileSync(modelPath, "utf-8").replace(/\.pragma library\s*/, "");

const context = {};
vm.createContext(context);
vm.runInContext(code, context);

const {
  cleanWord,
  isValidWord,
  isBinaryOrGarbage,
  formatPos,
  decodeHtmlEntities,
  cleanText,
  isSafeAudioUrl,
  isValidTerm,
  sanitizeInvalidTermPreview,
  buildLookupUrl,
  buildCurlArgs,
  extractCurlResponse,
  cacheFilename,
  parseDictionaryHtml,
  validateCachedPayload,
  isLegacyCachePayload,
  parseRelatedEntryUrls,
  buildCurlArgsForUrls,
  extractCurlResponses,
  combineEntries,
  MAX_EXTRA_ENTRIES,
  buildAutocompleteUrl,
  buildAutocompleteCurlArgs,
  parseAutocompleteJson,
  MAX_AUTOCOMPLETE_RESULTS,
  CURL_STATUS_MARKER,
  MAX_HTML_BYTES,
  MAX_SENSES,
  MAX_EXAMPLES_PER_SENSE,
} = context;

// Format POS tests
assert.equal(formatPos("noun"), "n.");
assert.equal(formatPos("phrasal verb"), "phrasal verb");

// Binary / garbage tests
assert.equal(isBinaryOrGarbage(""), true);
assert.equal(isBinaryOrGarbage(null), true);
assert.equal(isBinaryOrGarbage("\x89PNG\r\n\x1a\n"), true);
assert.equal(isBinaryOrGarbage("hello\x00world"), true);
assert.equal(isBinaryOrGarbage("serendipity"), false);

// HTML / XSS / Markup sanitization in cleanWord
assert.equal(cleanWord("<img src=\"http://attacker.com/leak\">"), "");
assert.equal(cleanWord("hello<img src=\"http://attacker.com/leak\">world"), "hello world");
assert.equal(cleanWord("<script>alert(1)</script>"), "alert 1");
assert.equal(cleanWord("<p>serendipity</p>"), "serendipity");
assert.equal(cleanWord("word<img src=\"x\">"), "word");
assert.equal(cleanWord("<img src=\"x\">word"), "word");
assert.equal(cleanWord("&lt;img src=&quot;x&quot;&gt;"), "");

// Valid dictionary word cleaning
assert.equal(cleanWord("  serendipity  "), "serendipity");
assert.equal(cleanWord('"serendipity"'), "serendipity");
assert.equal(cleanWord("'mother-in-law'"), "mother-in-law");
assert.equal(cleanWord("café"), "café");
assert.equal(cleanWord("ice cream"), "ice cream");
assert.equal(cleanWord("e.g."), "e.g");

// isValidWord validation
assert.equal(isValidWord("<img src=\"http://attacker.com/leak\">"), false);
assert.equal(isValidWord("word<img src=\"http://attacker.com/leak\">"), false);
assert.equal(isValidWord("<script>alert(1)</script>"), false);
assert.equal(isValidWord(""), false);
assert.equal(isValidWord("serendipity"), true);
assert.equal(isValidWord("mother-in-law"), true);
assert.equal(isValidWord("take off"), true);
assert.equal(isValidWord("café"), true);

// decodeHtmlEntities: named, decimal, hex, single-pass, invalid code points
assert.equal(decodeHtmlEntities("Tom &amp; Jerry &apos;s &mdash; &ldquo;hi&rdquo; &copy; &eacute; &OElig;"), "Tom & Jerry 's \u2014 \u201Chi\u201D \u00A9 \u00E9 \u0152");
assert.equal(decodeHtmlEntities("&#39;&#x27;&#8212;&#x1F600;"), "''\u2014\u{1F600}");
assert.equal(decodeHtmlEntities("&amp;lt;script&amp;gt;"), "&lt;script&gt;");
assert.equal(decodeHtmlEntities("&#99999999;&#xD800;&#xDFFF;&unknown;"), "&#99999999;&#xD800;&#xDFFF;&unknown;");
assert.equal(decodeHtmlEntities(""), "");
assert.equal(decodeHtmlEntities(null), "");

// cleanText HTML tag stripping and entity decoding parity
assert.equal(cleanText("<span>Hello &amp; <b>World!</b>&#39;s</span>\n  test  "), "Hello & World!'s test");
assert.equal(cleanText("a&nbsp;&nbsp;b"), "a b");
assert.equal(cleanText(""), "");
assert.equal(cleanText(null), "");

// isSafeAudioUrl
assert.equal(isSafeAudioUrl("https://www.oxfordlearnersdictionaries.com/media/english/uk_pron/c/cle/clear/clear__gb_1.mp3"), true);
assert.equal(isSafeAudioUrl("http://example.com/audio.mp3"), false);
assert.equal(isSafeAudioUrl("javascript:alert(1)"), false);
assert.equal(isSafeAudioUrl("https://example.com/a b.mp3"), false);
assert.equal(isSafeAudioUrl("https://example.com/\"x\".mp3"), false);
assert.equal(isSafeAudioUrl("https://example.com/a\nb.mp3"), false);
assert.equal(isSafeAudioUrl("https://example.com/" + "a".repeat(500)), false);
assert.equal(isSafeAudioUrl(""), false);
assert.equal(isSafeAudioUrl(null), false);

// isValidTerm parity
assert.equal(isValidTerm("serendipity"), true);
assert.equal(isValidTerm("take off"), true);
assert.equal(isValidTerm("mother-in-law"), true);
assert.equal(isValidTerm("café"), true);
assert.equal(isValidTerm(""), false);
assert.equal(isValidTerm("\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR"), false);
assert.equal(isValidTerm("hello\x00world"), false);
assert.equal(isValidTerm("a".repeat(101)), false);
assert.equal(isValidTerm("---"), false);
assert.equal(isValidTerm("line1\nline2"), false);
assert.equal(isValidTerm("<img src=\"http://attacker.com/leak\">"), false);
assert.equal(isValidTerm("word<img src=\"http://attacker.com/leak\">"), false);
assert.equal(isValidTerm("<script>alert(1)</script>"), false);
assert.equal(isValidTerm("<p>test</p>"), false);
assert.equal(isValidTerm("\uD800"), false);
assert.equal(isValidTerm("\uFFFD"), false);

// sanitizeInvalidTermPreview
assert.equal(sanitizeInvalidTermPreview("<img src=\"https://attacker.site/track.png\">"), "");
assert.equal(sanitizeInvalidTermPreview("a".repeat(30)), "a".repeat(24) + "\u2026");

// buildLookupUrl & buildCurlArgs
assert.equal(buildLookupUrl(" take off "), "https://www.oxfordlearnersdictionaries.com/search/english/?q=take%20off");
const curlArgs = buildCurlArgs("serendipity");
assert.equal(curlArgs[0], "curl");
assert.ok(curlArgs.includes("--compressed"));
assert.ok(!curlArgs.includes("-f"));
assert.ok(curlArgs.includes("--proto"));
assert.ok(curlArgs.includes("=https"));
assert.equal(curlArgs[curlArgs.length - 1], "https://www.oxfordlearnersdictionaries.com/search/english/?q=serendipity");

// extractCurlResponse
const okResp = extractCurlResponse(`<html>ok</html>\n${CURL_STATUS_MARKER}200\n`);
assert.equal(okResp.httpCode, 200);
assert.equal(okResp.body, "<html>ok</html>");
const empty404 = extractCurlResponse(`\n${CURL_STATUS_MARKER}404`);
assert.equal(empty404.httpCode, 404);
assert.equal(empty404.body, "");
const bigResp = extractCurlResponse(`${"x".repeat(MAX_HTML_BYTES + 100)}\n${CURL_STATUS_MARKER}200`);
assert.equal(bigResp.httpCode, 200);
assert.equal(bigResp.body.length, MAX_HTML_BYTES);

// cacheFilename parity with existing Python cache files
const clearMd5 = crypto.createHash("md5").update("clear", "utf8").digest("hex");
assert.equal(cacheFilename("Clear ", clearMd5), "clear_01bc6f8e.json");
const takeOffMd5 = crypto.createHash("md5").update("take off", "utf8").digest("hex");
assert.equal(cacheFilename("take off", takeOffMd5), `take_off_${takeOffMd5.slice(0, 8)}.json`);
const hyphenMd5 = crypto.createHash("md5").update("mother-in-law", "utf8").digest("hex");
assert.equal(cacheFilename("mother-in-law", hyphenMd5), `mother-in-law_${hyphenMd5.slice(0, 8)}.json`);

// parseDictionaryHtml - found word
const sampleFoundHtml = `
<html>
<body>
  <h1 class="headword">serendipity</h1>
  <span class="pos">noun</span>
  <div class="phons_br">
    <span class="phon">/ˌserənˈdɪpəti/</span>
    <div class="sound audio_play_button icon-audio" data-src-mp3="https://audio.example.com/uk.mp3"></div>
  </div>
  <div class="phons_n_am">
    <span class="phon">/ˌserənˈdɪpəti/</span>
    <div class="sound audio_play_button icon-audio" data-src-mp3="https://audio.example.com/us.mp3"></div>
  </div>
  <span class="grammar">[uncountable]</span>
  <ol class="senses_multiple">
    <li class="sense">
      <span class="def">the fact of something pleasant happening by chance</span>
      <ul class="examples">
        <li class="example"><span class="x">Meeting her was true serendipity!</span></li>
      </ul>
    </li>
    <li class="sense">
      <span class="grammar">[countable]</span>
      <span class="def">a second sense &amp; example</span>
    </li>
  </ol>
  <span class="unbox" unboxtype="wordorigin">
    <span class="box_title">Word Origin</span>
    <span class="body"><span class="p">Coined by Horace Walpole in 1754.</span></span>
  </span>
</body>
</html>
`;
const parsedFound = parseDictionaryHtml(sampleFoundHtml, "serendipity");
assert.equal(parsedFound.found, true);
assert.equal(parsedFound.term, "serendipity");
assert.equal(parsedFound.pos, "noun");
assert.equal(parsedFound.pronunciation.uk.phonetic, "/ˌserənˈdɪpəti/");
assert.equal(parsedFound.pronunciation.uk.audio, "https://audio.example.com/uk.mp3");
assert.equal(parsedFound.pronunciation.us.phonetic, "/ˌserənˈdɪpəti/");
assert.equal(parsedFound.pronunciation.us.audio, "https://audio.example.com/us.mp3");
assert.equal(parsedFound.senses.length, 2);
assert.equal(parsedFound.senses[0].grammar, "[uncountable]");
assert.equal(parsedFound.senses[0].definition, "the fact of something pleasant happening by chance");
assert.deepEqual([...parsedFound.senses[0].examples], ["Meeting her was true serendipity!"]);
assert.equal(parsedFound.senses[1].grammar, "[countable]");
assert.equal(parsedFound.senses[1].definition, "a second sense & example");
assert.deepEqual([...parsedFound.senses[1].examples], []);
assert.ok(parsedFound.word_origin.includes("1754"));

// parseDictionaryHtml - filters unsafe audio URLs
const unsafeAudioHtml = `
<h1 class="headword">test</h1>
<div class="phons_br"><span class="phon">/test/</span><div data-src-mp3="http://insecure.example.com/a.mp3"></div></div>
<div class="phons_n_am"><span class="phon">/test/</span><div data-src-mp3="javascript:alert(1)"></div></div>
`;
const parsedUnsafeAudio = parseDictionaryHtml(unsafeAudioHtml, "test");
assert.equal(parsedUnsafeAudio.pronunciation.uk.audio, null);
assert.equal(parsedUnsafeAudio.pronunciation.us.audio, null);

// parseDictionaryHtml - Did You Mean suggestions (dym-link & fallback)
const dymHtml = `
<html><body>
  <div id="didyoumean">Did you mean:</div>
  <ul class="result-list">
    <li><a href="..." class="dym-link">serendipity</a></li>
    <li><a href="..." class="dym-link">serendipity</a></li>
    <li><a href="..." class="dym-link">English</a></li>
    <li><a href="..." class="dym-link">serendipities</a></li>
  </ul>
</body></html>
`;
const parsedDym = parseDictionaryHtml(dymHtml, "serendipiti<script>");
assert.equal(parsedDym.found, false);
assert.equal(parsedDym.term, "serendipiti");
assert.deepEqual([...parsedDym.suggestions], ["serendipity", "serendipities"]);

const fallbackDymHtml = `
<html><body>
  <ul>
    <li><a href="https://www.oxfordlearnersdictionaries.com/definition/english/clear_1">clear</a></li>
    <li><a href="https://www.oxfordlearnersdictionaries.com/definition/english/clearly">clearly</a></li>
  </ul>
</body></html>
`;
const parsedFallbackDym = parseDictionaryHtml(fallbackDymHtml, "clera");
assert.equal(parsedFallbackDym.found, false);
assert.deepEqual([...parsedFallbackDym.suggestions], ["clear", "clearly"]);

// validateCachedPayload
const validCache = validateCachedPayload(parsedFound);
assert.ok(validCache);
assert.equal(validCache.term, "serendipity");
assert.equal(validateCachedPayload(null), null);
assert.equal(validateCachedPayload({ found: false, term: "x", senses: [] }), null);
assert.equal(validateCachedPayload({ found: true, term: "<script>", senses: [] }), null);
assert.equal(validateCachedPayload({ found: true, term: "ok", senses: "bad" }), null);

const taintedCache = validateCachedPayload({
  found: true,
  term: "test",
  pos: "noun",
  pronunciation: {
    uk: { phonetic: "/t/", audio: "http://evil.example/a.mp3" },
    us: { phonetic: "/t/", audio: "https://good.example/a.mp3" },
  },
  senses: Array.from({ length: MAX_SENSES + 10 }, (_, idx) => ({
    definition: `def ${idx}`,
    examples: Array.from({ length: MAX_EXAMPLES_PER_SENSE + 5 }, (__, j) => `ex ${j}`),
  })),
});
assert.equal(taintedCache.pronunciation.uk.audio, null);
assert.equal(taintedCache.pronunciation.us.audio, "https://good.example/a.mp3");
assert.equal(taintedCache.senses.length, MAX_SENSES);
assert.equal(taintedCache.senses[0].examples.length, MAX_EXAMPLES_PER_SENSE);

// parseRelatedEntryUrls: only same-headword entries (arl1), safe Oxford URLs, deduped
const relatedHtml = `
<div id="relatedentries"><ul>
<li><a href="https://www.oxfordlearnersdictionaries.com/definition/english/tail_2" title="tail verb definition"><span class='arl1'>tail <pos-g hclass="pos" htag="span"><pos>verb</pos></pos-g></span></a></li>
<li><a href="https://www.oxfordlearnersdictionaries.com/definition/english/tail_2#top_idmg_16"><span class='arl1'>tail <pos>verb</pos></span></a></li>
<li><a href="https://www.oxfordlearnersdictionaries.com/definition/english/tail-end"><span class='arl2'>tail end <pos>noun</pos></span></a></li>
<li><a href="https://www.oxfordlearnersdictionaries.com/definition/english/ladder_1"><span class='arl3'>tail</span></a></li>
<li><a href="https://evil.example/definition/english/tail_3"><span class='arl1'>tail <pos>noun</pos></span></a></li>
<li><a href="https://www.oxfordlearnersdictionaries.com/definition/english/tail_4?x=&quot;"><span class='arl1'>tail</span></a></li>
</ul></div>`;
assert.deepEqual([...parseRelatedEntryUrls(relatedHtml)], [
  "https://www.oxfordlearnersdictionaries.com/definition/english/tail_2",
]);
assert.deepEqual([...parseRelatedEntryUrls("<html></html>")], []);

const manyRelated = Array.from({ length: MAX_EXTRA_ENTRIES + 3 }, (_, i) =>
  `<li><a href="https://www.oxfordlearnersdictionaries.com/definition/english/run_${i + 2}"><span class='arl1'>run</span></a></li>`
).join("");
assert.equal(parseRelatedEntryUrls(`<div id="relatedentries">${manyRelated}</div>`).length, MAX_EXTRA_ENTRIES);

// buildCurlArgsForUrls: one --url per entry, https only, status marker after each transfer
const multiArgs = buildCurlArgsForUrls([
  "https://www.oxfordlearnersdictionaries.com/definition/english/fast_2",
  "https://www.oxfordlearnersdictionaries.com/definition/english/fast_3",
]);
assert.equal(multiArgs[0], "curl");
assert.equal(multiArgs.filter((a) => a === "--url").length, 2);
assert.ok(multiArgs.includes("=https"));
assert.ok(multiArgs.includes("https://www.oxfordlearnersdictionaries.com/definition/english/fast_3"));

// extractCurlResponses: splits concatenated bodies on per-transfer markers
const multiOut = `<html>A</html>\n${CURL_STATUS_MARKER}200<html>B</html>\n${CURL_STATUS_MARKER}404`;
const multiResp = extractCurlResponses(multiOut);
assert.equal(multiResp.length, 2);
assert.equal(multiResp[0].httpCode, 200);
assert.equal(multiResp[0].body, "<html>A</html>");
assert.equal(multiResp[1].httpCode, 404);
assert.equal(multiResp[1].body, "<html>B</html>");
assert.deepEqual([...extractCurlResponses("")], []);

// combineEntries: primary first, extras appended, top-level mirrors primary
const verbEntry = {
  found: true, term: "serendipity", pos: "verb",
  pronunciation: { uk: { phonetic: "/v/", audio: null }, us: { phonetic: null, audio: null } },
  senses: [{ definition: "to do it", examples: [] }],
  word_origin: null,
};
const combined = combineEntries(parsedFound, [verbEntry, { found: false }, { ...verbEntry, senses: [] }]);
assert.equal(combined.found, true);
assert.equal(combined.pos, "noun");
assert.equal(combined.entries.length, 2);
assert.equal(combined.entries[0].pos, "noun");
assert.equal(combined.entries[1].pos, "verb");
assert.equal(combined.entries[1].senses[0].definition, "to do it");
assert.equal(combineEntries(parsedFound, []).entries.length, 1);

// validateCachedPayload keeps and sanitizes entries
const cachedMulti = validateCachedPayload(JSON.parse(JSON.stringify({
  ...combined,
  entries: [...combined.entries, { pos: "adj", pronunciation: { uk: { audio: "http://evil/x.mp3" } }, senses: [{ definition: "d" }] }, "junk"],
})));
assert.equal(cachedMulti.entries.length, 3);
assert.equal(cachedMulti.entries[2].pronunciation.uk.audio, null);
assert.equal(cachedMulti.entries[0].pos, "noun");

// legacy single-entry cache files are valid but flagged for refresh
assert.equal(isLegacyCachePayload({ found: true, term: "x", senses: [] }), true);
assert.equal(isLegacyCachePayload(combined), false);
assert.equal(validateCachedPayload({ found: true, term: "x", pos: "noun", senses: [] }).entries.length, 1);

// Autocomplete: URL, curl args, JSON parsing and sanitizing
assert.equal(
  buildAutocompleteUrl(" tai "),
  "https://www.oxfordlearnersdictionaries.com/autocomplete/english/?q=tai&contentType=application%2Fjson%3B%20charset%3Dutf-8"
);
assert.ok(buildAutocompleteUrl("a&b=c").includes("q=a%26b%3Dc&"));
const acArgs = buildAutocompleteCurlArgs("tai");
assert.equal(acArgs[0], "curl");
assert.ok(acArgs.includes("=https"));
assert.equal(acArgs[acArgs.length - 1], buildAutocompleteUrl("tai"));
assert.ok(!acArgs.includes("-L"), "autocomplete should not follow redirects");

const acJson = JSON.stringify({ results: [
  { searchtext: "taiga" }, { searchtext: "tail" }, { searchtext: "tail" },
  { searchtext: "tail end" }, { searchtext: "<img src=x>" }, { searchtext: 42 },
  { nope: "x" }, "junk", { searchtext: "x".repeat(65) }, { searchtext: "caf&eacute;" },
] });
assert.deepEqual([...parseAutocompleteJson(acJson)], ["taiga", "tail", "tail end", "café"]);
assert.deepEqual([...parseAutocompleteJson("not json")], []);
assert.deepEqual([...parseAutocompleteJson("")], []);
assert.deepEqual([...parseAutocompleteJson('{"results":"bad"}')], []);
assert.deepEqual([...parseAutocompleteJson("[1,2]")], []);
const acMany = JSON.stringify({ results: Array.from({ length: 30 }, (_, i) => ({ searchtext: `word${i}` })) });
assert.equal(parseAutocompleteJson(acMany).length, MAX_AUTOCOMPLETE_RESULTS);

// Inflected forms ("got", "went", "mice"): senses with only a cross-reference, no def
const gotHtml = `
<h1 class="headword" id="got_h_1">got</h1> <span class="pos">verb</span>
<ol class="sense_single"><li class="sense" id="got_sng_1"><span class="sensetop"><span class="xrefs" xt="ptppof"><span class="prefix">past tense, past participle of</span> <a class="Ref" href="https://www.oxfordlearnersdictionaries.com/definition/english/get"><span class="xr-g"><span class="xh">get</span></span></a></span></span></li></ol>`;
const gotParsed = parseDictionaryHtml(gotHtml, "got");
assert.equal(gotParsed.found, true);
assert.equal(gotParsed.senses.length, 1);
assert.equal(gotParsed.senses[0].definition, "past tense, past participle of get");
assert.equal(gotParsed.senses[0].see, "get");
assert.deepEqual([...gotParsed.senses[0].examples], []);

// markup-shaped cross-reference target is dropped, the text line is kept
const badXref = parseDictionaryHtml(gotHtml.replace('<span class="xh">get</span>', '<span class="xh">&lt;img src=x&gt;</span>'), "got");
assert.equal(badXref.senses.length, 1);
assert.equal(badXref.senses[0].see, undefined);

// a sense with a real definition does not get a "see" link from inner xrefs
const defWithXref = parseDictionaryHtml(`<h1 class="headword">tail</h1><span class="pos">noun</span>
<li class="sense"><span class="def">the back part</span><span class="xrefs"><span class="prefix">see also</span><span class="xh">tailback</span></span></li>`, "tail");
assert.equal(defWithXref.senses[0].definition, "the back part");
assert.equal(defWithXref.senses[0].see, undefined);

// cache keeps a safe "see" and drops an unsafe one
const gotCached = validateCachedPayload(JSON.parse(JSON.stringify(combineEntries(gotParsed, []))));
assert.equal(gotCached.senses[0].see, "get");
assert.equal(gotCached.entries[0].senses[0].see, "get");
const badSee = validateCachedPayload({ found: true, term: "x", pos: "verb", entries: [], senses: [{ definition: "d", see: "<b>" }] });
assert.equal(badSee.senses[0].see, undefined);

// a cached result with no senses (written by the old parser) is refetched
assert.equal(isLegacyCachePayload({ found: true, term: "got", senses: [], entries: [{ senses: [] }] }), true);

console.log("All Model.js parsing, cache, security, and sanitization tests passed!");
