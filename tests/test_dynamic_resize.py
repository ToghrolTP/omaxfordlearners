#!/usr/bin/env python3
import unittest


class TestDynamicResizeLogic(unittest.TestCase):
    """
    Validates the hasContent condition and dynamic resizing lifecycle
    introduced in DictionaryContent.qml and Overlay.qml.
    """

    def has_content(self, loading=False, current_result=None, error="", show_welcome=False):
        return bool(
            loading
            or current_result
            or (error and error != "")
            or (show_welcome and not loading and not current_result and (not error or error == ""))
        )

    def test_idle_panel_is_not_expanded(self):
        # When opening the panel initially with no search and no content,
        # hasContent must be False so results area and separator remain hidden.
        self.assertFalse(self.has_content(show_welcome=False))

    def test_overlay_preserves_welcome_state(self):
        # Fullscreen modal overlay enables show_welcome=True, so hasContent is True.
        self.assertTrue(self.has_content(show_welcome=True))

    def test_loading_expands_content(self):
        # As soon as search is initiated (loading=True), hasContent becomes True.
        self.assertTrue(self.has_content(loading=True, show_welcome=False))

    def test_result_expands_content(self):
        # When definition result arrives, hasContent is True to display results.
        self.assertTrue(
            self.has_content(
                current_result={"found": True, "term": "serendipity"},
                show_welcome=False,
            )
        )

    def test_error_or_not_found_expands_content(self):
        # Suggestions or error message should expand results.
        self.assertTrue(self.has_content(error="Word not found", show_welcome=False))

    def test_clearing_search_shrinks_content(self):
        # Clearing input or pressing Enter on empty field collapses hasContent back to False.
        self.assertFalse(
            self.has_content(
                loading=False,
                current_result=None,
                error="",
                show_welcome=False,
            )
        )


if __name__ == "__main__":
    unittest.main()
