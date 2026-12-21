import QtQuick
import qs.Commons

// Read-only text the user can select with the mouse and copy with Ctrl+C.
// Always plain text: dictionary content comes from the network and must never
// be interpreted as rich text.
TextEdit {
  id: root

  property color accentColor: Color.accent

  signal escapePressed()

  readOnly: true
  selectByMouse: true
  selectByKeyboard: true
  persistentSelection: false
  activeFocusOnPress: true
  textFormat: TextEdit.PlainText
  wrapMode: TextEdit.Wrap
  selectionColor: Qt.rgba(accentColor.r, accentColor.g, accentColor.b, 0.45)
  selectedTextColor: color

  // Clear the selection when focus moves elsewhere, so only one block looks selected.
  onActiveFocusChanged: {
    if (!activeFocus) root.deselect()
  }

  Keys.onEscapePressed: function(event) {
    if (root.selectedText.length > 0) {
      root.deselect()
    } else {
      root.escapePressed()
    }
    event.accepted = true
  }
}
