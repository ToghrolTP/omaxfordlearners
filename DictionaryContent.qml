import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import qs.Commons
import qs.Ui
import "Model.js" as Model

// Shared Dictionary Content View
// Used by both the Bar popup (Panel.qml) and the Fullscreen Overlay (Overlay.qml)
Column {
  id: root

  property var service: null
  property color foreground: Color.foreground
  property color accentColor: Color.accent
  property string fontFamily: Style.font.family
  property real maxFlickHeight: Style.space(460)
  property bool showWelcome: false

  // Each part of speech (noun, verb, ...) is its own entry; the POS tabs pick one.
  property int selectedEntry: 0
  readonly property var entries: (service && service.currentResult && service.currentResult.found)
    ? ((service.currentResult.entries && service.currentResult.entries.length > 0) ? service.currentResult.entries : [service.currentResult])
    : []
  readonly property var entry: entries.length > 0 ? entries[Math.min(selectedEntry, entries.length - 1)] : null

  Connections {
    target: root.service
    function onCurrentResultChanged() { root.selectedEntry = 0 }
    function onSuggestionsChanged() { root.highlightedSuggestion = -1 }
  }

  // Suggestions while typing: open on user edits, closed by a search, Esc, or clear.
  property bool suggestionsOpen: false
  property int highlightedSuggestion: -1
  readonly property var suggestionList: (service && service.suggestions) ? service.suggestions : []
  readonly property bool showSuggestions: suggestionsOpen && searchInput.activeFocus && suggestionList.length > 0

  function closeSuggestions() {
    root.suggestionsOpen = false
    root.highlightedSuggestion = -1
    if (service) service.clearSuggestions()
  }

  function moveHighlight(step) {
    var n = root.suggestionList.length
    if (n === 0) return
    var next = root.highlightedSuggestion + step
    if (next < -1) next = n - 1
    if (next >= n) next = -1
    root.highlightedSuggestion = next
  }

  function submitSearch(event) {
    if (root.showSuggestions && root.highlightedSuggestion >= 0) {
      root.searchWord(root.suggestionList[root.highlightedSuggestion])
    } else if (searchInput.text.trim() !== "") {
      root.searchWord(searchInput.text.trim())
    } else if (service) {
      root.closeSuggestions()
      service.currentResult = null
      service.error = ""
    }
    if (event) event.accepted = true
  }

  readonly property bool hasContent: Boolean(
    (service && service.loading) ||
    (service && service.currentResult) ||
    (service && service.error && service.error !== "") ||
    (root.showWelcome && service && !service.loading && !service.currentResult && (!service.error || service.error === ""))
  )

  signal closeRequested()

  function searchWord(word) {
    var clean = Model.cleanWord(word)
    if (!clean) {
      if (service) {
        service.loading = false
        service.error = "Invalid search term (contains binary or unsupported characters)."
        service.currentResult = null
      }
      return
    }
    root.closeSuggestions()
    searchInput.text = clean
    if (service) service.lookup(clean)
  }

  function focusSearch() {
    searchInput.forceActiveFocus()
    searchInput.selectAll()
  }

  spacing: Style.space(12)

  // ------------------------------------------------------------- Search Row
  RowLayout {
    width: parent.width
    spacing: Style.space(8)

    TextField {
      id: searchInput
      Layout.fillWidth: true
      maximumLength: 80
      placeholderText: "Search Oxford dictionary..."
      font.pixelSize: Style.font.body
      font.family: root.fontFamily
      horizontalPadding: Style.space(12)
      verticalPadding: Style.space(8)

      onAccepted: root.submitSearch(null)

      // textEdited fires only for user typing, not when searchWord() sets the text.
      onTextEdited: {
        root.suggestionsOpen = true
        root.highlightedSuggestion = -1
        if (service) service.requestSuggestions(text)
      }

      Keys.onReturnPressed: function(event) { root.submitSearch(event) }
      Keys.onEnterPressed: function(event) { root.submitSearch(event) }

      Keys.onDownPressed: function(event) {
        if (root.showSuggestions) { root.moveHighlight(1); event.accepted = true }
      }
      Keys.onUpPressed: function(event) {
        if (root.showSuggestions) { root.moveHighlight(-1); event.accepted = true }
      }

      Keys.onEscapePressed: {
        if (root.showSuggestions) {
          root.closeSuggestions()
        } else {
          root.closeRequested()
        }
      }
    }

    Button {
      id: clearBtn
      visible: searchInput.text.length > 0
      iconText: Model.GLYPH_CLEAR
      tooltipText: "Clear"
      horizontalPadding: Style.space(8)
      verticalPadding: Style.space(8)
      onClicked: {
        root.closeSuggestions()
        searchInput.text = ""
        if (service) {
          service.currentResult = null
          service.error = ""
        }
        searchInput.forceActiveFocus()
      }
    }

    Button {
      id: searchBtn
      iconText: Model.GLYPH_SEARCH
      text: ""
      tooltipText: "Search"
      accent: root.accentColor
      horizontalPadding: Style.space(10)
      verticalPadding: Style.space(8)
      onClicked: {
        if (searchInput.text.trim() !== "") {
          root.searchWord(searchInput.text.trim())
        }
      }
    }
  }

  // ------------------------------------------------------------- Suggestions While Typing
  Column {
    id: suggestionsColumn
    width: parent.width
    spacing: Style.space(2)
    visible: root.showSuggestions

    Repeater {
      model: root.suggestionList

      Rectangle {
        id: suggestionRow
        readonly property bool highlighted: index === root.highlightedSuggestion
        width: parent.width
        height: suggestionText.implicitHeight + Style.space(12)
        radius: Style.cornerRadius
        color: highlighted
          ? Qt.rgba(root.accentColor.r, root.accentColor.g, root.accentColor.b, 0.15)
          : (suggestionMouse.containsMouse ? Qt.rgba(root.foreground.r, root.foreground.g, root.foreground.b, 0.06) : "transparent")

        Text {
          id: suggestionText
          textFormat: Text.PlainText
          anchors.verticalCenter: parent.verticalCenter
          anchors.left: parent.left
          anchors.right: parent.right
          anchors.leftMargin: Style.space(12)
          anchors.rightMargin: Style.space(12)
          text: modelData
          elide: Text.ElideRight
          color: suggestionRow.highlighted ? root.accentColor : root.foreground
          font.family: root.fontFamily
          font.pixelSize: Style.font.body
        }

        MouseArea {
          id: suggestionMouse
          anchors.fill: parent
          hoverEnabled: true
          cursorShape: Qt.PointingHandCursor
          onClicked: root.searchWord(modelData)
        }
      }
    }
  }

  // ------------------------------------------------------------- Recent Searches
  Flow {
    width: parent.width
    spacing: Style.space(6)
    visible: !root.showSuggestions && Boolean(service && service.recentWords && service.recentWords.length > 0 && (!service.currentResult || !service.currentResult.found))

    Row {
      spacing: Style.space(4)
      topPadding: Style.space(2)

      Text {
        textFormat: Text.PlainText
        text: "Recent:"
        color: Qt.darker(root.foreground, 1.4)
        font.family: root.fontFamily
        font.pixelSize: Style.font.caption
        anchors.verticalCenter: parent.verticalCenter
      }

      Button {
        iconText: Model.GLYPH_CLEAR
        tooltipText: "Clear recent searches"
        fontSize: Style.font.caption
        horizontalPadding: Style.space(5)
        verticalPadding: Style.space(2)
        bordered: true
        anchors.verticalCenter: parent.verticalCenter
        onClicked: {
          if (service) service.clearRecent()
        }
      }
    }

    Repeater {
      model: service ? service.recentWords : []

      Button {
        text: modelData.length > 20 ? modelData.substring(0, 19) + "…" : modelData
        tooltipText: modelData
        fontSize: Style.font.caption
        horizontalPadding: Style.space(8)
        verticalPadding: Style.space(3)
        bordered: true
        onClicked: root.searchWord(modelData)
      }
    }
  }

  PanelSeparator {
    width: parent.width
    visible: root.hasContent && !root.showSuggestions
  }

  // ------------------------------------------------------------- Scrollable Results
  Flickable {
    id: resultsFlick
    width: parent.width
    visible: root.hasContent && !root.showSuggestions
    height: visible ? Math.min(root.maxFlickHeight, contentHeight) : 0
    contentWidth: width
    contentHeight: resultsColumn.implicitHeight
    clip: true
    boundsBehavior: Flickable.StopAtBounds
    flickableDirection: Flickable.VerticalFlick
    interactive: contentHeight > height
    // Mouse drags select text instead of scrolling; the wheel, touchpad and
    // scrollbar still scroll.
    acceptedButtons: Qt.NoButton
    ScrollBar.vertical: ScrollBar { policy: ScrollBar.AsNeeded }

    Column {
      id: resultsColumn
      width: parent.width - Style.space(6)
      spacing: Style.space(10)

      // --------------------------------- State 1: Loading
      Item {
        width: parent.width
        height: Style.space(80)
        visible: service && service.loading

        Row {
          anchors.centerIn: parent
          spacing: Style.space(8)

          Text {
            textFormat: Text.PlainText
            text: Model.GLYPH_SEARCH
            color: root.accentColor
            font.family: root.fontFamily
            font.pixelSize: Style.font.title
            anchors.verticalCenter: parent.verticalCenter
          }

          Text {
            textFormat: Text.PlainText
            text: "Looking up definition..."
            color: root.foreground
            font.family: root.fontFamily
            font.pixelSize: Style.font.body
            anchors.verticalCenter: parent.verticalCenter
          }
        }
      }

      // --------------------------------- State 2: Not Found & Suggestions
      Column {
        width: parent.width
        spacing: Style.space(8)
        visible: service && !service.loading && service.currentResult && !service.currentResult.found

        Row {
          spacing: Style.space(6)
          Text {
            textFormat: Text.PlainText
            text: Model.GLYPH_LIGHTBULB
            color: Color.urgent
            font.family: root.fontFamily
            font.pixelSize: Style.font.title
          }
          Text {
            textFormat: Text.PlainText
            text: "No match for \"" + (service.currentResult ? service.currentResult.term : "") + "\""
            color: root.foreground
            font.family: root.fontFamily
            font.pixelSize: Style.font.body
            font.bold: true
          }
        }

        Text {
          textFormat: Text.PlainText
          visible: Boolean(service && service.currentResult && service.currentResult.suggestions && service.currentResult.suggestions.length > 0)
          text: "Did you mean:"
          color: Qt.darker(root.foreground, 1.3)
          font.family: root.fontFamily
          font.pixelSize: Style.font.caption
        }

        Flow {
          width: parent.width
          spacing: Style.space(6)
          visible: Boolean(service && service.currentResult && service.currentResult.suggestions && service.currentResult.suggestions.length > 0)

          Repeater {
            model: (service.currentResult && service.currentResult.suggestions) ? service.currentResult.suggestions : []

            Button {
              text: modelData
              bordered: true
              fontSize: Style.font.body
              horizontalPadding: Style.space(8)
              verticalPadding: Style.space(4)
              onClicked: root.searchWord(modelData)
            }
          }
        }
      }

      // --------------------------------- State 3: Word Found
      Column {
        width: parent.width
        spacing: Style.space(14)
        visible: Boolean(service && !service.loading && service.currentResult && service.currentResult.found)

        // Headword & Part of Speech
        Row {
          width: parent.width
          spacing: Style.space(12)

          Text {
            textFormat: Text.PlainText
            text: (service && service.currentResult && service.currentResult.term) || ""
            color: root.foreground
            font.family: root.fontFamily
            font.pixelSize: Math.round(Style.font.title * 1.25)
            font.bold: true
            anchors.verticalCenter: parent.verticalCenter
          }

          Repeater {
            model: root.entries

            Rectangle {
              id: posTab
              readonly property bool selected: index === Math.min(root.selectedEntry, root.entries.length - 1)
              readonly property bool clickable: root.entries.length > 1
              visible: Boolean(modelData && modelData.pos && modelData.pos !== "unknown")
              height: Style.space(22)
              width: posTabText.implicitWidth + Style.space(16)
              radius: Style.cornerRadius
              color: Qt.rgba(root.accentColor.r, root.accentColor.g, root.accentColor.b,
                             selected ? 0.15 : (posTabMouse.containsMouse ? 0.08 : 0))
              border.width: 1
              border.color: Qt.rgba(root.accentColor.r, root.accentColor.g, root.accentColor.b, selected ? 0.3 : 0.15)
              anchors.verticalCenter: parent.verticalCenter

              Text {
                id: posTabText
                textFormat: Text.PlainText
                anchors.centerIn: parent
                text: Model.formatPos(modelData ? modelData.pos : "")
                color: posTab.selected ? root.accentColor : Qt.darker(root.foreground, 1.3)
                font.family: root.fontFamily
                font.pixelSize: Style.font.caption
                font.bold: posTab.selected
              }

              MouseArea {
                id: posTabMouse
                anchors.fill: parent
                enabled: posTab.clickable
                hoverEnabled: posTab.clickable
                cursorShape: posTab.clickable ? Qt.PointingHandCursor : Qt.ArrowCursor
                onClicked: root.selectedEntry = index
              }
            }
          }
        }

        // Pronunciation Audio & Phonetics
        Row {
          spacing: Style.space(18)
          visible: Boolean(root.entry && root.entry.pronunciation)

          // UK Pronunciation
          Row {
            spacing: Style.space(8)
            visible: Boolean(root.entry && root.entry.pronunciation && root.entry.pronunciation.uk && (root.entry.pronunciation.uk.phonetic || root.entry.pronunciation.uk.audio))

            Button {
              iconText: Model.GLYPH_AUDIO
              text: "UK"
              fontSize: Style.font.caption
              horizontalPadding: Style.space(8)
              verticalPadding: Style.space(4)
              bordered: true
              enabled: Boolean(root.entry && root.entry.pronunciation && root.entry.pronunciation.uk && root.entry.pronunciation.uk.audio)
              onClicked: {
                if (root.entry && root.entry.pronunciation && root.entry.pronunciation.uk && root.entry.pronunciation.uk.audio) {
                  service.playAudio(root.entry.pronunciation.uk.audio)
                }
              }
            }

            Text {
              textFormat: Text.PlainText
              text: (root.entry && root.entry.pronunciation && root.entry.pronunciation.uk && root.entry.pronunciation.uk.phonetic) || ""
              color: Qt.darker(root.foreground, 1.25)
              font.family: root.fontFamily
              font.pixelSize: Style.font.body
              anchors.verticalCenter: parent.verticalCenter
            }
          }

          // US Pronunciation
          Row {
            spacing: Style.space(8)
            visible: Boolean(root.entry && root.entry.pronunciation && root.entry.pronunciation.us && (root.entry.pronunciation.us.phonetic || root.entry.pronunciation.us.audio))

            Button {
              iconText: Model.GLYPH_AUDIO
              text: "US"
              fontSize: Style.font.caption
              horizontalPadding: Style.space(8)
              verticalPadding: Style.space(4)
              bordered: true
              enabled: Boolean(root.entry && root.entry.pronunciation && root.entry.pronunciation.us && root.entry.pronunciation.us.audio)
              onClicked: {
                if (root.entry && root.entry.pronunciation && root.entry.pronunciation.us && root.entry.pronunciation.us.audio) {
                  service.playAudio(root.entry.pronunciation.us.audio)
                }
              }
            }

            Text {
              textFormat: Text.PlainText
              text: (root.entry && root.entry.pronunciation && root.entry.pronunciation.us && root.entry.pronunciation.us.phonetic) || ""
              color: Qt.darker(root.foreground, 1.25)
              font.family: root.fontFamily
              font.pixelSize: Style.font.body
              anchors.verticalCenter: parent.verticalCenter
            }
          }
        }

        PanelSeparator {
          width: parent.width
        }

        // Senses List
        Column {
          width: parent.width
          spacing: Style.space(16)

          Repeater {
            model: (root.entry && root.entry.senses) ? root.entry.senses : []

            Column {
              width: parent.width
              spacing: Style.space(8)

              // Definition Header & Grammar
              RowLayout {
                width: parent.width
                spacing: Style.space(8)

                Rectangle {
                  Layout.preferredWidth: Style.space(22)
                  Layout.preferredHeight: Style.space(22)
                  Layout.alignment: Qt.AlignTop
                  radius: Style.cornerRadius
                  color: Qt.rgba(root.accentColor.r, root.accentColor.g, root.accentColor.b, 0.12)

                  Text {
                    textFormat: Text.PlainText
                    anchors.centerIn: parent
                    text: String(index + 1)
                    color: root.accentColor
                    font.family: root.fontFamily
                    font.pixelSize: Style.font.caption
                    font.bold: true
                  }
                }

                Rectangle {
                  visible: Boolean(modelData.grammar)
                  Layout.preferredHeight: Style.space(20)
                  Layout.preferredWidth: gramText.implicitWidth + Style.space(12)
                  Layout.alignment: Qt.AlignTop
                  radius: Style.cornerRadius
                  color: Qt.rgba(root.foreground.r, root.foreground.g, root.foreground.b, 0.08)

                  Text {
                    id: gramText
                    textFormat: Text.PlainText
                    anchors.centerIn: parent
                    text: modelData.grammar || ""
                    color: Qt.darker(root.foreground, 1.25)
                    font.family: root.fontFamily
                    font.pixelSize: Style.font.caption
                  }
                }

                SelectableText {
                  Layout.fillWidth: true
                  Layout.alignment: Qt.AlignTop
                  text: modelData.definition || ""
                  color: root.foreground
                  accentColor: root.accentColor
                  font.family: root.fontFamily
                  font.pixelSize: Style.font.body
                  onEscapePressed: root.closeRequested()
                }
              }

              // Cross-reference for inflected forms ("got" -> get). `see` is
              // validated by Model.isValidWord, so it holds no markup.
              Row {
                leftPadding: Style.space(30)
                visible: Boolean(modelData.see)

                Button {
                  iconText: Model.GLYPH_ARROW_RIGHT
                  text: modelData.see || ""
                  tooltipText: "Look up " + (modelData.see || "")
                  bordered: true
                  fontSize: Style.font.caption
                  horizontalPadding: Style.space(8)
                  verticalPadding: Style.space(3)
                  onClicked: root.searchWord(modelData.see)
                }
              }

              // Examples
              Column {
                width: parent.width
                spacing: Style.space(6)
                leftPadding: Style.space(30)
                visible: Boolean(modelData.examples && modelData.examples.length > 0)

                Repeater {
                  model: modelData.examples || []

                  RowLayout {
                    width: parent.width
                    spacing: Style.space(8)

                    Rectangle {
                      Layout.preferredWidth: Style.space(2)
                      Layout.fillHeight: true
                      radius: 1
                      color: Qt.rgba(root.accentColor.r, root.accentColor.g, root.accentColor.b, 0.5)
                    }

                    SelectableText {
                      Layout.fillWidth: true
                      text: "“" + modelData + "”"
                      color: Qt.darker(root.foreground, 1.25)
                      accentColor: root.accentColor
                      font.family: root.fontFamily
                      font.pixelSize: Style.font.caption
                      font.italic: true
                      onEscapePressed: root.closeRequested()
                    }
                  }
                }
              }
            }
          }
        }

        // Word Origin Card
        Column {
          width: parent.width
          spacing: Style.space(8)
          visible: Boolean(root.entry && root.entry.word_origin)

          PanelSeparator {
            width: parent.width
          }

          Row {
            spacing: Style.space(8)
            Text {
              textFormat: Text.PlainText
              text: Model.GLYPH_ORIGIN
              color: root.accentColor
              font.family: root.fontFamily
              font.pixelSize: Style.font.body
              anchors.verticalCenter: parent.verticalCenter
            }
            Text {
              textFormat: Text.PlainText
              text: "Word Origin"
              color: root.foreground
              font.family: root.fontFamily
              font.pixelSize: Style.font.body
              font.bold: true
              anchors.verticalCenter: parent.verticalCenter
            }
          }

          BorderSurface {
            width: parent.width
            implicitHeight: originText.implicitHeight + Style.space(20)
            height: implicitHeight
            radius: Style.cornerRadius
            color: Qt.rgba(root.foreground.r, root.foreground.g, root.foreground.b, 0.05)
            borderSpec: Border.controlSpec("normal", root.foreground, root.accentColor)

            SelectableText {
              id: originText
              anchors.left: parent.left
              anchors.right: parent.right
              anchors.top: parent.top
              anchors.margins: Style.space(10)
              text: (root.entry && root.entry.word_origin) || ""
              color: Qt.darker(root.foreground, 1.2)
              accentColor: root.accentColor
              font.family: root.fontFamily
              font.pixelSize: Style.font.caption
              onEscapePressed: root.closeRequested()
            }
          }
        }

        Item {
          width: 1
          height: Style.space(20)
        }
      }

      // --------------------------------- State 4: Error State
      Column {
        width: parent.width
        spacing: Style.space(10)
        visible: service && !service.loading && !service.currentResult && service.error !== ""

        Item { height: Style.space(20); width: 1 }

        Text {
          textFormat: Text.PlainText
          anchors.horizontalCenter: parent.horizontalCenter
          text: Model.GLYPH_WARN
          font.family: root.fontFamily
          font.pixelSize: Style.space(36)
          color: Color.urgent
        }

        Text {
          textFormat: Text.PlainText
          anchors.horizontalCenter: parent.horizontalCenter
          text: service ? service.error : "Error"
          font.family: root.fontFamily
          font.pixelSize: Style.font.body
          font.bold: true
          color: Color.urgent
          wrapMode: Text.Wrap
        }
      }

      // --------------------------------- State 5: Welcome / Idle Empty State
      Column {
        width: parent.width
        spacing: Style.space(10)
        visible: root.showWelcome && service && !service.loading && !service.currentResult && (!service.error || service.error === "")

        Item { height: Style.space(20); width: 1 }

        Text {
          textFormat: Text.PlainText
          anchors.horizontalCenter: parent.horizontalCenter
          text: Model.GLYPH_BOOK
          font.family: root.fontFamily
          font.pixelSize: Style.space(36)
          color: Qt.rgba(root.accentColor.r, root.accentColor.g, root.accentColor.b, 0.7)
        }

        Text {
          textFormat: Text.PlainText
          anchors.horizontalCenter: parent.horizontalCenter
          text: "Oxford Learner's Dictionary"
          font.family: root.fontFamily
          font.pixelSize: Style.font.title
          font.bold: true
          color: root.foreground
        }

        Text {
          textFormat: Text.PlainText
          anchors.horizontalCenter: parent.horizontalCenter
          text: "Search definitions, British & American pronunciation, and examples."
          font.family: root.fontFamily
          font.pixelSize: Style.font.caption
          color: Qt.darker(root.foreground, 1.4)
        }

        Row {
          anchors.horizontalCenter: parent.horizontalCenter
          spacing: Style.space(12)

          Text {
            textFormat: Text.PlainText
            text: "↵ Enter to search"
            font.family: root.fontFamily
            font.pixelSize: Style.font.caption
            color: Qt.darker(root.foreground, 1.5)
          }

          Text {
            textFormat: Text.PlainText
            text: "Esc to close"
            font.family: root.fontFamily
            font.pixelSize: Style.font.caption
            color: Qt.darker(root.foreground, 1.5)
          }
        }
      }
    }
  }
}
