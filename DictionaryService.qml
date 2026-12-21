import QtQuick
import Quickshell
import Quickshell.Io
import "Model.js" as Model

Item {
  id: root

  property bool cacheEnabled: true
  property string preferredAccent: "uk"
  property bool autoPlayAudio: false

  property bool loading: false
  property var currentResult: null
  property string error: ""
  property var recentWords: []
  property int lookupSeq: 0

  readonly property int maxMemoryCacheEntries: 200
  property var memoryCache: ({})
  property var memoryCacheOrder: []

  property var activeDiskRead: null
  property var queuedDiskRead: null

  property bool cacheDirReady: false
  property bool writeInFlight: false
  property var pendingWrites: []

  property var activeCurlJob: null
  property var queuedCurlJob: null

  // Suggestions while typing (Oxford autocomplete)
  property var suggestions: []
  property string pendingPrefix: ""
  property var suggestRun: null
  readonly property int maxSuggestionCacheEntries: 100
  property var suggestionCache: ({})
  property var suggestionCacheOrder: []

  readonly property string cacheDir: {
    var xdg = Quickshell.env("XDG_CACHE_HOME")
    var base = (xdg && String(xdg).trim() !== "") ? String(xdg).trim() : (String(Quickshell.env("HOME") || "") + "/.cache")
    return base + "/omaxfordlearners"
  }

  signal lookupFinished(var result)

  function cachePathFor(term) {
    var normalized = String(term || "").trim().toLowerCase()
    if (!normalized || !root.cacheDir) return ""
    return root.cacheDir + "/" + Model.cacheFilename(normalized, Qt.md5(normalized))
  }

  function getMemoryCache(key) {
    if (!root.cacheEnabled) return null
    if (!Object.prototype.hasOwnProperty.call(root.memoryCache, key)) return null
    var idx = root.memoryCacheOrder.indexOf(key)
    if (idx !== -1) {
      var order = root.memoryCacheOrder.slice()
      order.splice(idx, 1)
      order.push(key)
      root.memoryCacheOrder = order
    }
    return root.memoryCache[key]
  }

  function putMemoryCache(key, payload) {
    if (!root.cacheEnabled || !key || !payload) return
    var cache = Object.assign({}, root.memoryCache)
    var order = root.memoryCacheOrder.slice()
    var existingIdx = order.indexOf(key)
    if (existingIdx !== -1) {
      order.splice(existingIdx, 1)
    }
    order.push(key)
    cache[key] = payload
    while (order.length > root.maxMemoryCacheEntries) {
      var oldest = order.shift()
      delete cache[oldest]
    }
    root.memoryCache = cache
    root.memoryCacheOrder = order
  }

  function playAudio(url) {
    if (!url) return
    var cleanUrl = String(url).trim()
    if (!Model.isSafeAudioUrl(cleanUrl)) return
    audioProcess.running = false
    audioProcess.command = ["mpv", "--no-video", "--really-quiet", "--", cleanUrl]
    audioProcess.running = true
  }

  function normalizePrefix(text) {
    return Model.cleanWord(text).toLowerCase()
  }

  function requestSuggestions(text) {
    var prefix = root.normalizePrefix(text)
    root.pendingPrefix = prefix
    if (prefix.length < Model.MIN_AUTOCOMPLETE_CHARS) {
      suggestTimer.stop()
      root.suggestions = []
      return
    }
    if (Object.prototype.hasOwnProperty.call(root.suggestionCache, prefix)) {
      suggestTimer.stop()
      root.suggestions = root.suggestionCache[prefix]
      return
    }
    suggestTimer.restart()
  }

  function clearSuggestions() {
    suggestTimer.stop()
    root.pendingPrefix = ""
    root.suggestions = []
  }

  function cacheSuggestions(prefix, list) {
    var cache = Object.assign({}, root.suggestionCache)
    var order = root.suggestionCacheOrder.filter(function(p) { return p !== prefix })
    order.push(prefix)
    cache[prefix] = list
    while (order.length > root.maxSuggestionCacheEntries) {
      delete cache[order.shift()]
    }
    root.suggestionCache = cache
    root.suggestionCacheOrder = order
  }

  function startSuggestionFetch() {
    var prefix = root.pendingPrefix
    if (prefix.length < Model.MIN_AUTOCOMPLETE_CHARS) return
    // One request at a time; when it ends, onExited fetches the newest prefix.
    if (suggestProcess.running) return
    root.suggestRun = { prefix: prefix, text: "", streamDone: false, exited: false, exitCode: 0 }
    suggestProcess.command = Model.buildAutocompleteCurlArgs(prefix)
    suggestProcess.running = true
  }

  function clearRecent() {
    root.recentWords = []
  }

  function finishWithResult(parsed, seq) {
    if (seq !== root.lookupSeq) return
    root.loading = false
    root.currentResult = parsed
    if (!parsed.found) {
      root.error = parsed.error || "Word not found"
    } else {
      root.error = ""
      if (root.autoPlayAudio && parsed.pronunciation) {
        var accent = root.preferredAccent === "us" ? "us" : "uk"
        var audioUrl = parsed.pronunciation[accent] ? parsed.pronunciation[accent].audio : null
        if (audioUrl) root.playAudio(audioUrl)
      }
    }
    root.lookupFinished(parsed)
  }

  function startDiskRead(job) {
    if (!job || job.seq !== root.lookupSeq) return
    root.queuedDiskRead = job
    if (root.activeDiskRead !== null) return
    Qt.callLater(root.dispatchDiskRead)
  }

  function dispatchDiskRead() {
    if (root.activeDiskRead !== null) return
    var job = root.queuedDiskRead
    root.queuedDiskRead = null
    if (!job || job.seq !== root.lookupSeq) return
    root.activeDiskRead = job
    if (cacheReadFile.path === job.path) {
      cacheReadFile.reload()
    } else {
      cacheReadFile.path = job.path
    }
  }

  function enqueueCacheWrite(path, payload) {
    if (!root.cacheEnabled || !path || !payload) return
    var jsonText = JSON.stringify(payload, null, 2) + "\n"
    var queue = root.pendingWrites.slice()
    for (var i = 0; i < queue.length; i++) {
      if (queue[i].path === path) {
        queue[i] = { path: path, text: jsonText }
        root.pendingWrites = queue
        ensureCacheDirAndFlush()
        return
      }
    }
    queue.push({ path: path, text: jsonText })
    root.pendingWrites = queue
    ensureCacheDirAndFlush()
  }

  function ensureCacheDirAndFlush() {
    if (!root.cacheDirReady) {
      if (!mkdirProc.running) {
        mkdirProc.running = true
      }
      return
    }
    flushNextWrite()
  }

  function flushNextWrite() {
    if (root.writeInFlight || !root.cacheDirReady || root.pendingWrites.length === 0) return
    var queue = root.pendingWrites.slice()
    var item = queue.shift()
    root.pendingWrites = queue
    root.writeInFlight = true
    cacheWriteFile.path = item.path
    cacheWriteFile.setText(item.text)
  }

  function startNetworkLookup(term, key, cachePath, seq) {
    if (seq !== root.lookupSeq) return
    var job = {
      seq: seq,
      term: term,
      key: key,
      cachePath: cachePath,
      stdoutDone: false,
      stderrDone: false,
      exited: false,
      exitCode: 0,
      stdoutText: "",
      stderrText: ""
    }
    if (curlProcess.running || root.activeCurlJob !== null) {
      root.queuedCurlJob = job
      if (curlProcess.running) {
        curlProcess.running = false
      }
      return
    }
    launchCurlJob(job)
  }

  function launchCurlJob(job) {
    if (!job || job.seq !== root.lookupSeq) return
    root.activeCurlJob = job
    curlProcess.command = job.relatedUrls ? Model.buildCurlArgsForUrls(job.relatedUrls) : Model.buildCurlArgs(job.term)
    curlProcess.running = true
  }

  function maybeCompleteCurl(job) {
    if (!job || job !== root.activeCurlJob) return
    if (!job.stdoutDone || !job.stderrDone || !job.exited) return

    root.activeCurlJob = null

    if (root.queuedCurlJob !== null) {
      var nextJob = root.queuedCurlJob
      root.queuedCurlJob = null
      if (nextJob.seq === root.lookupSeq) {
        Qt.callLater(function() { root.launchCurlJob(nextJob) })
      }
      return
    }

    if (job.seq !== root.lookupSeq) return

    if (job.relatedUrls) {
      root.completeRelatedFetch(job)
      return
    }

    if (job.exitCode !== 0) {
      root.loading = false
      root.currentResult = null
      var errDetail = String(job.stderrText || "").trim()
      root.error = "Network error: " + (errDetail !== "" ? errDetail : ("curl exited with code " + job.exitCode))
      return
    }

    var resp = Model.extractCurlResponse(job.stdoutText)
    if (resp.httpCode === 404) {
      var notFoundParsed = Model.parseDictionaryHtml(resp.body, job.term)
      root.finishWithResult(notFoundParsed, job.seq)
      return
    }
    if (resp.httpCode >= 400 || resp.httpCode === 0) {
      root.loading = false
      root.currentResult = null
      root.error = "HTTP error " + resp.httpCode
      return
    }

    var parsed = Model.parseDictionaryHtml(resp.body, job.term)
    if (!parsed.found) {
      root.finishWithResult(parsed, job.seq)
      return
    }

    // Other parts of speech (e.g. "tail" verb) are separate Oxford pages.
    var relatedUrls = Model.parseRelatedEntryUrls(resp.body)
    if (relatedUrls.length > 0) {
      root.startRelatedFetch(job, parsed, relatedUrls)
      return
    }
    root.storeAndFinish(job, Model.combineEntries(parsed, []))
  }

  function storeAndFinish(job, result) {
    if (root.cacheEnabled) {
      root.putMemoryCache(job.key, result)
      root.enqueueCacheWrite(job.cachePath, result)
    }
    root.finishWithResult(result, job.seq)
  }

  function startRelatedFetch(job, primary, urls) {
    var relatedJob = {
      seq: job.seq,
      term: job.term,
      key: job.key,
      cachePath: job.cachePath,
      primary: primary,
      relatedUrls: urls,
      stdoutDone: false,
      stderrDone: false,
      exited: false,
      exitCode: 0,
      stdoutText: "",
      stderrText: ""
    }
    // The process has just exited; relaunch on the next tick.
    Qt.callLater(function() { root.launchCurlJob(relatedJob) })
  }

  function completeRelatedFetch(job) {
    if (job.exitCode !== 0) {
      // Show the main entry anyway, but do not cache an incomplete result.
      console.warn("[omaxfordlearners] Failed to fetch other parts of speech for " + job.term + ": " + String(job.stderrText || "").trim())
      root.finishWithResult(Model.combineEntries(job.primary, []), job.seq)
      return
    }
    var extras = []
    var responses = Model.extractCurlResponses(job.stdoutText)
    for (var i = 0; i < responses.length; i++) {
      if (responses[i].httpCode === 200) {
        extras.push(Model.parseDictionaryHtml(responses[i].body, ""))
      }
    }
    root.storeAndFinish(job, Model.combineEntries(job.primary, extras))
  }

  function lookup(term) {
    var cleanTerm = Model.cleanWord(term)
    if (!cleanTerm || !Model.isValidWord(cleanTerm)) {
      root.loading = false
      root.error = "Invalid search term (contains binary or unsupported characters)."
      root.currentResult = null
      return
    }

    lookupSeq++
    var seq = lookupSeq
    loading = true
    error = ""
    currentResult = null

    // Purge any invalid entries and add clean word to recentWords
    var list = root.recentWords.filter(function(w) { return Model.isValidWord(w) })
    var idx = list.indexOf(cleanTerm)
    if (idx !== -1) list.splice(idx, 1)
    list.unshift(cleanTerm)
    if (list.length > 8) list.pop()
    root.recentWords = list

    var key = cleanTerm.toLowerCase()
    var cached = getMemoryCache(key)
    if (cached) {
      root.queuedDiskRead = null
      root.queuedCurlJob = null
      if (curlProcess.running) curlProcess.running = false
      finishWithResult(cached, seq)
      return
    }

    var cachePath = cachePathFor(cleanTerm)
    if (root.cacheEnabled && cachePath !== "") {
      root.queuedCurlJob = null
      if (curlProcess.running) curlProcess.running = false
      startDiskRead({
        seq: seq,
        term: cleanTerm,
        key: key,
        path: cachePath
      })
      return
    }

    root.queuedDiskRead = null
    startNetworkLookup(cleanTerm, key, cachePath, seq)
  }

  FileView {
    id: cacheReadFile
    path: ""
    preload: true
    watchChanges: false
    printErrors: false

    onLoaded: {
      var job = root.activeDiskRead
      root.activeDiskRead = null
      if (!job) return

      if (root.queuedDiskRead !== null) {
        Qt.callLater(root.dispatchDiskRead)
        return
      }

      if (job.seq !== root.lookupSeq) return

      var raw = String(cacheReadFile.text() || "").trim()
      if (raw !== "") {
        try {
          var parsed = JSON.parse(raw)
          // Legacy cache files lack other parts of speech: refetch them.
          var validated = Model.isLegacyCachePayload(parsed) ? null : Model.validateCachedPayload(parsed)
          if (validated) {
            root.putMemoryCache(job.key, validated)
            root.finishWithResult(validated, job.seq)
            return
          }
        } catch (e) {
          console.warn("[omaxfordlearners] Invalid cached JSON for " + job.term + ": " + e)
        }
      }
      root.startNetworkLookup(job.term, job.key, job.path, job.seq)
    }

    onLoadFailed: {
      var job = root.activeDiskRead
      root.activeDiskRead = null
      if (!job) return

      if (root.queuedDiskRead !== null) {
        Qt.callLater(root.dispatchDiskRead)
        return
      }

      if (job.seq !== root.lookupSeq) return
      root.startNetworkLookup(job.term, job.key, job.path, job.seq)
    }
  }

  Process {
    id: mkdirProc
    running: false
    command: ["mkdir", "-p", root.cacheDir]
    onExited: function(exitCode, exitStatus) {
      if (exitCode === 0) {
        root.cacheDirReady = true
        root.flushNextWrite()
      } else {
        console.warn("[omaxfordlearners] Failed to create cache directory: " + root.cacheDir)
        root.pendingWrites = []
      }
    }
  }

  FileView {
    id: cacheWriteFile
    path: ""
    preload: false
    watchChanges: false
    atomicWrites: true
    printErrors: false

    onSaved: {
      root.writeInFlight = false
      Qt.callLater(root.flushNextWrite)
    }

    onSaveFailed: function(error) {
      console.warn("[omaxfordlearners] Cache write failed for " + cacheWriteFile.path + ": " + error)
      root.writeInFlight = false
      Qt.callLater(root.flushNextWrite)
    }
  }

  Process {
    id: curlProcess
    running: false
    command: []

    stdout: StdioCollector {
      id: stdoutCollector
      waitForEnd: true
      onStreamFinished: {
        var job = root.activeCurlJob
        if (!job) return
        job.stdoutText = String(stdoutCollector.text || "")
        job.stdoutDone = true
        root.maybeCompleteCurl(job)
      }
    }

    stderr: StdioCollector {
      id: stderrCollector
      waitForEnd: true
      onStreamFinished: {
        var job = root.activeCurlJob
        if (!job) return
        job.stderrText = String(stderrCollector.text || "")
        job.stderrDone = true
        root.maybeCompleteCurl(job)
      }
    }

    onExited: function(exitCode, exitStatus) {
      var job = root.activeCurlJob
      if (!job) return
      job.exitCode = exitCode
      job.exited = true
      root.maybeCompleteCurl(job)
    }
  }

  function finishSuggestionFetch(run) {
    if (!run || run !== root.suggestRun || !run.streamDone || !run.exited) return
    root.suggestRun = null
    if (run.exitCode === 0) {
      var list = Model.parseAutocompleteJson(run.text)
      root.cacheSuggestions(run.prefix, list)
      if (run.prefix === root.pendingPrefix) {
        root.suggestions = list
      }
    }
    // The user kept typing while this ran: fetch the newest prefix.
    var pending = root.pendingPrefix
    if (pending !== run.prefix && pending.length >= Model.MIN_AUTOCOMPLETE_CHARS &&
        !Object.prototype.hasOwnProperty.call(root.suggestionCache, pending)) {
      Qt.callLater(root.startSuggestionFetch)
    }
  }

  Timer {
    id: suggestTimer
    interval: 200
    repeat: false
    onTriggered: root.startSuggestionFetch()
  }

  Process {
    id: suggestProcess
    running: false
    command: []

    stdout: StdioCollector {
      id: suggestCollector
      waitForEnd: true
      onStreamFinished: {
        var run = root.suggestRun
        if (!run) return
        run.text = String(suggestCollector.text || "")
        run.streamDone = true
        root.finishSuggestionFetch(run)
      }
    }

    onExited: function(exitCode, exitStatus) {
      var run = root.suggestRun
      if (!run) return
      run.exitCode = exitCode
      run.exited = true
      root.finishSuggestionFetch(run)
    }
  }

  Process {
    id: audioProcess
    running: false
    command: []
  }
}
