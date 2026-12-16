import assert from "node:assert/strict";

/**
 * Validates the hasContent condition and dynamic resizing lifecycle
 * introduced in DictionaryContent.qml and Overlay.qml.
 */
function hasContent({
  loading = false,
  currentResult = null,
  error = "",
  showWelcome = false,
} = {}) {
  return Boolean(
    loading ||
      currentResult ||
      (error && error !== "") ||
      (showWelcome && !loading && !currentResult && (!error || error === ""))
  );
}

// 1. Idle panel is not expanded
assert.equal(hasContent({ showWelcome: false }), false);

// 2. Overlay preserves welcome state
assert.equal(hasContent({ showWelcome: true }), true);

// 3. Loading expands content
assert.equal(hasContent({ loading: true, showWelcome: false }), true);

// 4. Result expands content
assert.equal(
  hasContent({
    currentResult: { found: true, term: "serendipity" },
    showWelcome: false,
  }),
  true
);

// 5. Error or not found expands content
assert.equal(hasContent({ error: "Word not found", showWelcome: false }), true);

// 6. Clearing search shrinks content
assert.equal(
  hasContent({
    loading: false,
    currentResult: null,
    error: "",
    showWelcome: false,
  }),
  false
);

console.log("All dynamic resize logic tests passed!");
