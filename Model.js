// Model.js - Helper functions and icon constants for omaxfordlearners

.pragma library

var GLYPH_BOOK = "󰏪";
var GLYPH_AUDIO = "󰕾";
var GLYPH_SEARCH = "󰍉";
var GLYPH_CLEAR = "󰅖";
var GLYPH_HISTORY = "󰋚";
var GLYPH_LIGHTBULB = "󰌵";
var GLYPH_ORIGIN = "󰦪";
var GLYPH_ARROW_RIGHT = "󰁔";
var GLYPH_CHECK = "󰄬";
var GLYPH_WARN = "󰀦";

function formatPos(pos) {
  if (!pos) return "";
  var p = String(pos).trim().toLowerCase();
  switch (p) {
    case "noun": return "n.";
    case "verb": return "v.";
    case "adjective": return "adj.";
    case "adverb": return "adv.";
    case "preposition": return "prep.";
    case "conjunction": return "conj.";
    case "pronoun": return "pron.";
    case "exclamation":
    case "interjection": return "excl.";
    default: return p;
  }
}

// Detect binary, control characters, or non-text garbage
function isBinaryOrGarbage(text) {
  if (!text) return true;
  var s = String(text);
  // Check for null bytes, unprintable control characters, or Unicode replacement char
  if (/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\uFFFD]/.test(s)) return true;
  // Common binary file signatures (PNG, GIF, PDF, ELF, ZIP)
  if (/^(\x89PNG|GIF8|%PDF|\x7fELF|PK\x03\x04)/.test(s)) return true;
  // If exceptionally long without whitespace, or overall too long for any dictionary term
  if (s.length > 80) return true;
  return false;
}

function cleanWord(text) {
  if (!text) return "";
  var s = String(text);
  if (isBinaryOrGarbage(s)) return "";

  // Decode basic HTML entities for angle brackets so encoded tags are caught
  s = s.replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").replace(/&amp;/gi, "&");

  // Strip all HTML tags
  s = s.replace(/<[^>]*>/g, " ");

  // Strip any remaining angle brackets and HTML entity references
  s = s.replace(/[<>]/g, " ");
  s = s.replace(/&[a-zA-Z0-9#]+;/g, " ");

  // Normalize whitespace (newlines, tabs, and non-breaking spaces)
  s = s.replace(/[\r\n\t\u00A0]+/g, " ");

  // Filter out any characters not allowed in dictionary terms
  // Allowed: letters (ASCII + Latin unicode), numbers, spaces, hyphens, apostrophes, periods
  s = s.replace(/[^a-zA-Z0-9\u00C0-\u024F\s\x27\-\.]/g, " ");

  // Strip leading and trailing non-alphanumeric characters
  s = s.replace(/^[^a-zA-Z0-9\u00C0-\u024F]+|[^a-zA-Z0-9\u00C0-\u024F]+$/g, "");

  // Collapse multiple spaces and trim
  s = s.replace(/\s+/g, " ").trim();

  // If length exceeds 64 characters or empty, reject
  if (s.length === 0 || s.length > 64) return "";

  // Must contain at least one letter or accented character
  if (!/[a-zA-Z\u00C0-\u024F]/.test(s)) return "";

  return s;
}

function isValidWord(text) {
  if (!text) return false;
  var s = String(text);
  // Reject terms containing HTML angle brackets or tag delimiters
  if (/[<>]/.test(s)) return false;
  var clean = cleanWord(s);
  if (clean.length === 0 || clean.length > 64) return false;
  if (!/^[a-zA-Z0-9\u00C0-\u024F\s\x27\-\.]+$/.test(clean)) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Oxford Learner's Dictionary lookup, parsing, curl, and cache helpers
// ---------------------------------------------------------------------------

var OXFORD_SEARCH_BASE = "https://www.oxfordlearnersdictionaries.com/search/english/?q=";
var OXFORD_USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0";
var CURL_STATUS_MARKER = "__OMARCHY_HTTP_STATUS__:";
var MAX_HTML_BYTES = 2097152;
var MAX_SENSES = 100;
var MAX_EXAMPLES_PER_SENSE = 30;
var MAX_SUGGESTIONS = 50;
// Other parts of speech for the same headword (e.g. tail_2 = verb) live on separate pages.
var MAX_EXTRA_ENTRIES = 5;
var OXFORD_ENTRY_URL_RE = /^https:\/\/www\.oxfordlearnersdictionaries\.com\/definition\/english\/[A-Za-z0-9_-]+$/;

var NAMED_HTML_ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: "\"",
  apos: "'",
  nbsp: "\u00A0",
  ndash: "\u2013",
  mdash: "\u2014",
  lsquo: "\u2018",
  rsquo: "\u2019",
  ldquo: "\u201C",
  rdquo: "\u201D",
  hellip: "\u2026",
  bull: "\u2022",
  middot: "\u00B7",
  copy: "\u00A9",
  reg: "\u00AE",
  trade: "\u2122",
  deg: "\u00B0",
  times: "\u00D7",
  divide: "\u00F7",
  plusmn: "\u00B1",
  frac12: "\u00BD",
  frac14: "\u00BC",
  frac34: "\u00BE",
  euro: "\u20AC",
  pound: "\u00A3",
  yen: "\u00A5",
  cent: "\u00A2",
  sect: "\u00A7",
  para: "\u00B6",
  laquo: "\u00AB",
  raquo: "\u00BB",
  shy: "\u00AD",
  thinsp: "\u2009",
  ensp: "\u2002",
  emsp: "\u2003",
  zwj: "\u200D",
  zwnj: "\u200C",
  OElig: "\u0152",
  oelig: "\u0153",
  Agrave: "\u00C0",
  Aacute: "\u00C1",
  Acirc: "\u00C2",
  Atilde: "\u00C3",
  Auml: "\u00C4",
  Aring: "\u00C5",
  AElig: "\u00C6",
  Ccedil: "\u00C7",
  Egrave: "\u00C8",
  Eacute: "\u00C9",
  Ecirc: "\u00CA",
  Euml: "\u00CB",
  Igrave: "\u00CC",
  Iacute: "\u00CD",
  Icirc: "\u00CE",
  Iuml: "\u00CF",
  ETH: "\u00D0",
  Ntilde: "\u00D1",
  Ograve: "\u00D2",
  Oacute: "\u00D3",
  Ocirc: "\u00D4",
  Otilde: "\u00D5",
  Ouml: "\u00D6",
  Oslash: "\u00D8",
  Ugrave: "\u00D9",
  Uacute: "\u00DA",
  Ucirc: "\u00DB",
  Uuml: "\u00DC",
  Yacute: "\u00DD",
  THORN: "\u00DE",
  szlig: "\u00DF",
  agrave: "\u00E0",
  aacute: "\u00E1",
  acirc: "\u00E2",
  atilde: "\u00E3",
  auml: "\u00E4",
  aring: "\u00E5",
  aelig: "\u00E6",
  ccedil: "\u00E7",
  egrave: "\u00E8",
  eacute: "\u00E9",
  ecirc: "\u00EA",
  euml: "\u00EB",
  igrave: "\u00EC",
  iacute: "\u00ED",
  icirc: "\u00EE",
  iuml: "\u00EF",
  eth: "\u00F0",
  ntilde: "\u00F1",
  ograve: "\u00F2",
  oacute: "\u00F3",
  ocirc: "\u00F4",
  otilde: "\u00F5",
  ouml: "\u00F6",
  oslash: "\u00F8",
  ugrave: "\u00F9",
  uacute: "\u00FA",
  ucirc: "\u00FB",
  uuml: "\u00FC",
  yacute: "\u00FD",
  thorn: "\u00FE",
  yuml: "\u00FF"
};

function decodeHtmlEntities(str) {
  if (!str) return "";
  return String(str).replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[A-Za-z][A-Za-z0-9]*);/g, function(match, entity) {
    if (entity.charAt(0) === "#") {
      var cp = (entity.charAt(1) === "x" || entity.charAt(1) === "X")
        ? parseInt(entity.slice(2), 16)
        : parseInt(entity.slice(1), 10);
      if (!isNaN(cp) && cp >= 0 && cp <= 0x10FFFF && !(cp >= 0xD800 && cp <= 0xDFFF)) {
        return String.fromCodePoint(cp);
      }
      return match;
    }
    if (Object.prototype.hasOwnProperty.call(NAMED_HTML_ENTITIES, entity)) {
      return NAMED_HTML_ENTITIES[entity];
    }
    return match;
  });
}

function cleanText(rawHtml) {
  if (!rawHtml) return "";
  var noTags = String(rawHtml).replace(/<[^>]+>/g, "");
  var unescaped = decodeHtmlEntities(noTags);
  return unescaped.replace(/\s+/g, " ").trim();
}

function isSafeAudioUrl(url) {
  if (typeof url !== "string") return false;
  if (url.length === 0 || url.length > 512) return false;
  if (/[\x00-\x1F\x7F]/.test(url)) return false;
  return /^https:\/\/[^\s"'<>]+$/.test(url);
}

function hasLoneSurrogate(str) {
  for (var i = 0; i < str.length; i++) {
    var code = str.charCodeAt(i);
    if (code >= 0xD800 && code <= 0xDBFF) {
      if (i + 1 < str.length) {
        var next = str.charCodeAt(i + 1);
        if (next >= 0xDC00 && next <= 0xDFFF) {
          i++;
          continue;
        }
      }
      return true;
    }
    if (code >= 0xDC00 && code <= 0xDFFF) {
      return true;
    }
  }
  return false;
}

function isValidTerm(term) {
  if (!term || typeof term !== "string") return false;
  if (term.length > 80) return false;
  if (hasLoneSurrogate(term)) return false;
  for (var i = 0; i < term.length; i++) {
    var code = term.charCodeAt(i);
    if (code < 32 && code !== 32 && code !== 9) return false;
    if (code === 0xFFFD || code === 0) return false;
  }
  if (term.indexOf("<") !== -1 || term.indexOf(">") !== -1) return false;
  if (/^(\x89PNG|GIF8|%PDF|\x7fELF|PK\x03\x04)/.test(term)) return false;
  if (!/[A-Za-z0-9\u00C0-\u024F_]/.test(term)) return false;
  return true;
}

function sanitizeInvalidTermPreview(term) {
  var preview = cleanText(term).replace(/[<>]/g, "");
  if (preview.length > 24) {
    preview = preview.slice(0, 24) + "\u2026";
  }
  var safe = "";
  for (var i = 0; i < preview.length; i++) {
    var code = preview.charCodeAt(i);
    if (code >= 0xD800 && code <= 0xDBFF) {
      if (i + 1 < preview.length) {
        var next = preview.charCodeAt(i + 1);
        if (next >= 0xDC00 && next <= 0xDFFF) {
          safe += preview.charAt(i) + preview.charAt(i + 1);
          i++;
          continue;
        }
      }
      safe += "?";
      continue;
    }
    if (code >= 0xDC00 && code <= 0xDFFF) {
      safe += "?";
      continue;
    }
    if (code < 32 || code === 0x7F) {
      safe += "?";
    } else {
      safe += preview.charAt(i);
    }
  }
  return safe;
}

function buildLookupUrl(term) {
  return OXFORD_SEARCH_BASE + encodeURIComponent(String(term || "").trim());
}

function baseCurlArgs() {
  return [
    "curl", "-sS", "-L", "--compressed",
    "--proto", "=https", "--proto-redir", "=https",
    "--max-redirs", "5",
    "--connect-timeout", "8",
    "--max-time", "12",
    "--max-filesize", String(MAX_HTML_BYTES),
    "-A", OXFORD_USER_AGENT,
    "-H", "Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "-H", "Accept-Language: en-US,en;q=0.5",
    "-w", "\n" + CURL_STATUS_MARKER + "%{http_code}"
  ];
}

function buildCurlArgs(term) {
  return baseCurlArgs().concat(["--url", buildLookupUrl(term)]);
}

// One curl process fetches every URL in order; -w prints a status marker after each transfer.
function buildCurlArgsForUrls(urls) {
  var args = baseCurlArgs();
  var list = Array.isArray(urls) ? urls : [];
  for (var i = 0; i < list.length && i < MAX_EXTRA_ENTRIES; i++) {
    if (OXFORD_ENTRY_URL_RE.test(list[i])) {
      args.push("--url", list[i]);
    }
  }
  return args;
}

// ---------------------------------------------------------------------------
// Autocomplete (suggestions while typing), same source as Oxford's search box
// ---------------------------------------------------------------------------

var OXFORD_AUTOCOMPLETE_BASE = "https://www.oxfordlearnersdictionaries.com/autocomplete/english/?q=";
var MAX_AUTOCOMPLETE_BYTES = 65536;
var MAX_AUTOCOMPLETE_RESULTS = 10;
var MIN_AUTOCOMPLETE_CHARS = 2;

function buildAutocompleteUrl(prefix) {
  return OXFORD_AUTOCOMPLETE_BASE + encodeURIComponent(String(prefix || "").trim()) +
    "&contentType=" + encodeURIComponent("application/json; charset=utf-8");
}

// Small, fast, fixed endpoint: no redirects, short timeouts, tiny size cap, fail on HTTP errors.
function buildAutocompleteCurlArgs(prefix) {
  return [
    "curl", "-sS", "-f", "--compressed",
    "--proto", "=https",
    "--connect-timeout", "4",
    "--max-time", "5",
    "--max-filesize", String(MAX_AUTOCOMPLETE_BYTES),
    "-A", OXFORD_USER_AGENT,
    "-H", "Accept: application/json",
    "--url", buildAutocompleteUrl(prefix)
  ];
}

function parseAutocompleteJson(text) {
  var raw = String(text || "");
  if (raw.length === 0 || raw.length > MAX_AUTOCOMPLETE_BYTES) return [];
  var data;
  try {
    data = JSON.parse(raw);
  } catch (e) {
    return [];
  }
  if (!data || typeof data !== "object" || !Array.isArray(data.results)) return [];

  var out = [];
  for (var i = 0; i < data.results.length && out.length < MAX_AUTOCOMPLETE_RESULTS; i++) {
    var item = data.results[i];
    if (!item || typeof item.searchtext !== "string") continue;
    if (/[<>]/.test(item.searchtext)) continue;
    var word = cleanText(item.searchtext);
    if (word.length === 0 || word.length > 64 || /[<>]/.test(word)) continue;
    if (out.indexOf(word) !== -1) continue;
    out.push(word);
  }
  return out;
}

function extractCurlResponse(rawStdout) {
  var text = String(rawStdout || "");
  var markerRegex = /(?:^|\r?\n)__OMARCHY_HTTP_STATUS__:(\d{3})\s*$/;
  var match = text.match(markerRegex);
  var httpCode = 0;
  var body = text;
  if (match) {
    httpCode = parseInt(match[1], 10);
    if (isNaN(httpCode)) httpCode = 0;
    body = text.slice(0, match.index);
  }
  if (body.length > MAX_HTML_BYTES) {
    body = body.slice(0, MAX_HTML_BYTES);
  }
  return {
    httpCode: httpCode,
    body: body
  };
}

function extractCurlResponses(rawStdout) {
  var text = String(rawStdout || "");
  var markerRegex = /\r?\n__OMARCHY_HTTP_STATUS__:(\d{3})/g;
  var responses = [];
  var start = 0;
  var m;
  while ((m = markerRegex.exec(text)) !== null) {
    var body = text.slice(start, m.index);
    if (body.length > MAX_HTML_BYTES) body = body.slice(0, MAX_HTML_BYTES);
    var code = parseInt(m[1], 10);
    responses.push({ httpCode: isNaN(code) ? 0 : code, body: body });
    start = markerRegex.lastIndex;
  }
  return responses;
}

function cacheFilename(term, md5Hex) {
  var normalized = String(term || "").trim().toLowerCase();
  var cleanKey = normalized.replace(/[^a-z0-9\u00C0-\u024F_-]/g, "_");
  var digest = String(md5Hex || "").slice(0, 8);
  return cleanKey + "_" + digest + ".json";
}

// Inflected forms ("got", "went", "mice") have no definition of their own, only a
// cross-reference such as "past tense, past participle of get".
function parseXrefSense(block) {
  if (!/<span class="xrefs"/.test(block)) return null;
  var prefixMatch = block.match(/<span class="prefix"[^>]*>([\s\S]*?)<\/span>/);
  var targets = [];
  var xhRegex = /<span class="xh"[^>]*>([\s\S]*?)<\/span>/g;
  var m;
  while ((m = xhRegex.exec(block)) !== null) {
    var t = cleanText(m[1]);
    if (t) targets.push(t);
  }
  var prefix = prefixMatch ? cleanText(prefixMatch[1]) : "";
  var definition = (prefix + " " + targets.join(", ")).trim();
  if (!definition) return null;

  var sense = { definition: definition, examples: [] };
  if (targets.length > 0 && isValidWord(targets[0])) {
    sense.see = targets[0];
  }
  return sense;
}

function parseDictionaryHtml(htmlContent, term) {
  var html = String(htmlContent || "");
  if (html.length > MAX_HTML_BYTES) {
    html = html.slice(0, MAX_HTML_BYTES);
  }

  var hwMatch = html.match(/<h1 class="headword"[^>]*>([\s\S]*?)<\/h1>/);
  if (!hwMatch) {
    var rawSuggestions = [];
    var dymRegex = /<a[^>]*class="dym-link"[^>]*>([^<]+)<\/a>/g;
    var m;
    while ((m = dymRegex.exec(html)) !== null) {
      rawSuggestions.push(m[1]);
    }
    if (rawSuggestions.length === 0) {
      var fallbackRegex = /<li[^>]*><a[^>]*href="[^"]*\/definition\/english\/[^"]*"[^>]*>([^<]+)<\/a>/g;
      while ((m = fallbackRegex.exec(html)) !== null) {
        rawSuggestions.push(m[1]);
      }
    }

    var cleanSuggestions = [];
    var seen = {};
    for (var i = 0; i < rawSuggestions.length; i++) {
      var cleaned = cleanText(rawSuggestions[i]);
      if (cleaned && cleaned.toLowerCase() !== "english" && !seen[cleaned]) {
        seen[cleaned] = true;
        cleanSuggestions.push(cleaned);
        if (cleanSuggestions.length >= MAX_SUGGESTIONS) break;
      }
    }

    return {
      found: false,
      term: cleanText(term).replace(/[<>]/g, ""),
      error: "Word not found",
      suggestions: cleanSuggestions
    };
  }

  var headword = cleanText(hwMatch[1]);

  var posMatch = html.match(/<span class="pos"[^>]*>([\s\S]*?)<\/span>/);
  var pos = posMatch ? cleanText(posMatch[1]) : "unknown";

  var ukPhonMatch = html.match(/<div class="phons_br"[^>]*>[\s\S]*?<span class="phon">([\s\S]*?)<\/span>/);
  var ukAudioMatch = html.match(/<div class="phons_br"[^>]*>[\s\S]*?data-src-mp3="([^"]+)"/);
  var ukPhon = ukPhonMatch ? cleanText(ukPhonMatch[1]) : null;
  var ukAudioRaw = ukAudioMatch ? ukAudioMatch[1] : null;
  var ukAudio = isSafeAudioUrl(ukAudioRaw) ? ukAudioRaw : null;

  var namPhonMatch = html.match(/<div class="phons_n_am"[^>]*>[\s\S]*?<span class="phon">([\s\S]*?)<\/span>/);
  var namAudioMatch = html.match(/<div class="phons_n_am"[^>]*>[\s\S]*?data-src-mp3="([^"]+)"/);
  var namPhon = namPhonMatch ? cleanText(namPhonMatch[1]) : null;
  var namAudioRaw = namAudioMatch ? namAudioMatch[1] : null;
  var namAudio = isSafeAudioUrl(namAudioRaw) ? namAudioRaw : null;

  var topGrammarMatch = html.match(/<span class="grammar"[^>]*>([\s\S]*?)<\/span>/);
  var topGrammar = topGrammarMatch ? cleanText(topGrammarMatch[1]) : null;

  var originText = null;
  var originMatch = html.match(/<span class="unbox"[^>]*unboxtype="wordorigin"[^>]*>[\s\S]*?<span class="body">([\s\S]*?)<\/span>\s*<\/span>/);
  if (!originMatch) {
    originMatch = html.match(/Word Origin[\s\S]*?<span class="body">([\s\S]*?)<\/span>/);
  }
  if (!originMatch) {
    originMatch = html.match(/<div[^>]*class="[^"]*wordorigin[^"]*"[^>]*>([\s\S]*?)<\/div>/);
  }
  if (originMatch) {
    originText = cleanText(originMatch[1]);
  }

  var senses = [];
  var senseRegex = /<li[^>]*class="[^"]*sense[^"]*"[^>]*>([\s\S]*?)<\/li>/g;
  var senseMatch;
  while ((senseMatch = senseRegex.exec(html)) !== null) {
    var block = senseMatch[1];
    var defMatch = block.match(/<span class="def"[^>]*>([\s\S]*?)<\/span>/);
    if (!defMatch) {
      var xrefSense = parseXrefSense(block);
      if (xrefSense) {
        senses.push(xrefSense);
        if (senses.length >= MAX_SENSES) break;
      }
      continue;
    }
    var definition = cleanText(defMatch[1]);

    var senseGramMatch = block.match(/<span class="grammar"[^>]*>([\s\S]*?)<\/span>/);
    var senseGrammar = senseGramMatch ? cleanText(senseGramMatch[1]) : topGrammar;

    var cleanExamples = [];
    var exRegex = /<span class="x"[^>]*>([\s\S]*?)<\/span>/g;
    var exMatch;
    while ((exMatch = exRegex.exec(block)) !== null) {
      var exText = cleanText(exMatch[1]);
      if (exText) {
        cleanExamples.push(exText);
        if (cleanExamples.length >= MAX_EXAMPLES_PER_SENSE) break;
      }
    }

    var senseObj = {
      definition: definition,
      examples: cleanExamples
    };
    if (senseGrammar) {
      senseObj.grammar = senseGrammar;
    }
    senses.push(senseObj);
    if (senses.length >= MAX_SENSES) break;
  }

  return {
    found: true,
    term: headword,
    pos: pos,
    pronunciation: {
      uk: {
        phonetic: ukPhon,
        audio: ukAudio
      },
      us: {
        phonetic: namPhon,
        audio: namAudio
      }
    },
    senses: senses,
    word_origin: originText
  };
}

// Oxford's "Other results" box marks the same headword with another part of
// speech as class "arl1" (e.g. tail_1 noun -> tail_2 verb).
function parseRelatedEntryUrls(htmlContent) {
  var html = String(htmlContent || "");
  if (html.length > MAX_HTML_BYTES) html = html.slice(0, MAX_HTML_BYTES);
  var linkRegex = /<a[^>]*href="([^"]+)"[^>]*>\s*<span class=['"]arl1['"]/g;
  var urls = [];
  var m;
  while ((m = linkRegex.exec(html)) !== null) {
    var url = m[1].split("#")[0];
    if (!OXFORD_ENTRY_URL_RE.test(url)) continue;
    if (urls.indexOf(url) !== -1) continue;
    urls.push(url);
    if (urls.length >= MAX_EXTRA_ENTRIES) break;
  }
  return urls;
}

function toEntry(parsed) {
  return {
    term: parsed.term,
    pos: parsed.pos,
    pronunciation: parsed.pronunciation,
    senses: parsed.senses,
    word_origin: parsed.word_origin
  };
}

// Top-level fields mirror the primary entry so older readers keep working.
function combineEntries(primary, extras) {
  var entries = [toEntry(primary)];
  var list = Array.isArray(extras) ? extras : [];
  for (var i = 0; i < list.length && entries.length <= MAX_EXTRA_ENTRIES; i++) {
    var e = list[i];
    if (!e || e.found !== true || !Array.isArray(e.senses) || e.senses.length === 0) continue;
    entries.push(toEntry(e));
  }
  var result = toEntry(primary);
  result.found = true;
  result.entries = entries;
  return result;
}

// Older versions wrote files without `entries`, or with no senses for inflected
// forms like "got"; treat both as a miss so they are fetched again.
function isLegacyCachePayload(obj) {
  return !obj || !Array.isArray(obj.entries) || !Array.isArray(obj.senses) || obj.senses.length === 0;
}

function validateEntry(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
  if (!Array.isArray(obj.senses)) return null;

  var term = (typeof obj.term === "string" && obj.term.length <= 120 && !/[<>]/.test(obj.term)) ? obj.term : "";
  var pos = (typeof obj.pos === "string" && obj.pos.length > 0) ? obj.pos : "unknown";

  var pronIn = (obj.pronunciation && typeof obj.pronunciation === "object") ? obj.pronunciation : {};
  var ukIn = (pronIn.uk && typeof pronIn.uk === "object") ? pronIn.uk : {};
  var usIn = (pronIn.us && typeof pronIn.us === "object") ? pronIn.us : {};

  var ukPhon = (typeof ukIn.phonetic === "string") ? ukIn.phonetic : null;
  var ukAudio = isSafeAudioUrl(ukIn.audio) ? ukIn.audio : null;
  var usPhon = (typeof usIn.phonetic === "string") ? usIn.phonetic : null;
  var usAudio = isSafeAudioUrl(usIn.audio) ? usIn.audio : null;

  var sensesOut = [];
  var senseLimit = Math.min(obj.senses.length, MAX_SENSES);
  for (var i = 0; i < senseLimit; i++) {
    var s = obj.senses[i];
    if (!s || typeof s !== "object") continue;
    if (typeof s.definition !== "string") continue;

    var exOut = [];
    if (Array.isArray(s.examples)) {
      var exLimit = Math.min(s.examples.length, MAX_EXAMPLES_PER_SENSE);
      for (var j = 0; j < exLimit; j++) {
        if (typeof s.examples[j] === "string") {
          exOut.push(s.examples[j]);
        }
      }
    }

    var senseObj = {
      definition: s.definition,
      examples: exOut
    };
    if (typeof s.grammar === "string" && s.grammar.length > 0) {
      senseObj.grammar = s.grammar;
    }
    if (typeof s.see === "string" && isValidWord(s.see)) {
      senseObj.see = s.see;
    }
    sensesOut.push(senseObj);
  }

  var origin = (typeof obj.word_origin === "string" && obj.word_origin.length > 0) ? obj.word_origin : null;

  return {
    term: term,
    pos: pos,
    pronunciation: {
      uk: {
        phonetic: ukPhon,
        audio: ukAudio
      },
      us: {
        phonetic: usPhon,
        audio: usAudio
      }
    },
    senses: sensesOut,
    word_origin: origin
  };
}

function validateCachedPayload(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
  if (obj.found !== true) return null;
  if (typeof obj.term !== "string" || obj.term.length === 0 || obj.term.length > 120) return null;
  if (/[<>]/.test(obj.term)) return null;

  var primary = validateEntry(obj);
  if (!primary) return null;
  primary.term = obj.term;

  var entries = [primary];
  if (Array.isArray(obj.entries)) {
    // entries[0] duplicates the top-level primary; validate the rest.
    for (var i = 1; i < obj.entries.length && entries.length <= MAX_EXTRA_ENTRIES; i++) {
      var e = validateEntry(obj.entries[i]);
      if (e) {
        if (!e.term) e.term = obj.term;
        entries.push(e);
      }
    }
  }

  var result = toEntry(primary);
  result.found = true;
  result.entries = entries;
  return result;
}
