<p align="center">
  <img src="assets/omaxfordlearners.svg" alt="Oxford Dictionary Logo" width="128" height="128" />
</p>

# Oxford Learner's Dictionary (`omaxfordlearners`)

[![Omarchy Plugin](https://img.shields.io/badge/Omarchy-Quattro%20Plugin-blue)](https://github.com/ToghrolTP/omaxfordlearners)
[![Marketplace](https://img.shields.io/badge/Omarchy_Marketplace-ready-brightgreen)](https://plugins.omarchy.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![QML/JS + curl](https://img.shields.io/badge/Stack-QML%2FJS%20%2B%20curl-blue)](https://curl.se/)

An authentic, native Oxford Advanced Learner's Dictionary (OALD) desktop and bar plugin for the **Omarchy shell** (Quickshell / Hyprland).

Look up English words, grammatical forms, definitions, real-world examples, and word origins, and listen to authentic British (UK) and American (US) native pronunciations with a single click from your Omarchy bar or a global hotkey.

---

## Previews

<p align="center">
  <img src="preview.png" alt="Oxford Dictionary for Omarchy Preview" width="800" />
</p>

<table align="center">
  <tr>
    <td align="center"><b>Comprehensive Word Senses ("run")</b></td>
    <td align="center"><b>Etymology & Grammar ("superficiality")</b></td>
  </tr>
  <tr>
    <td align="center"><img src="assets/screenshots/preview_run.png" alt="Oxford Dictionary definition view for run" width="380" /></td>
    <td align="center"><img src="assets/screenshots/preview_superficiality.png" alt="Oxford Dictionary definition view for superficiality" width="380" /></td>
  </tr>
</table>

---

## Features

- **Authoritative Oxford Definitions**: Full definitions, grammatical classifications (e.g. `[uncountable]`, `[transitive]`, `[not usually before noun]`), and highlighted real-world usage examples.
- **Native Pronunciation Audio**: Direct, high-quality British (UK) and American (US) MP3 audio streams played seamlessly via `mpv`.
- **Phonetic IPA Transcriptions**: Clean International Phonetic Alphabet (IPA) transcriptions for both UK and US accents.
- **Word Origin & Etymology**: Historical origins and etymology cards.
- **Intelligent "Did You Mean" Suggestions**: When a word is misspelled or not found, provides interactive suggestion badges you can click to search instantly.
- **Ultra-Fast Two-Tier Caching**: Instant in-memory session cache (`<1 ms`) backed by persistent disk caching in `~/.cache/omaxfordlearners/` via Quickshell `FileView` — repeated lookups resolve immediately and remain available offline.
- **Input & Clipboard Sanitization**: Built-in protection against binary data, control characters, or oversized clipboard buffers.
- **60fps Fluid & Non-Blocking**: Compressed HTTPS lookups via `curl` and audio streaming via `mpv` run out-of-process through Quickshell's asynchronous `Process` APIs, keeping the shell UI perfectly smooth.
- **Native Omarchy Design**: Built using Omarchy Quattro tokens (`qs.Commons.Style`, `qs.Commons.Color`, `qs.Ui.KeyboardPanel`, `BorderSurface`) to automatically inherit any active Omarchy theme.
- **Desktop & CLI Friendly**: Includes full IPC support for global Hyprland keybindings, as well as a standalone CLI tool (`lookup_cli.mjs`).

---

## Installation & Setup

### 1. Via Omarchy Shell Plugin Manager (Marketplace Standard)

Install and enable the plugin directly into your Omarchy bar in one command:

```bash
omarchy plugin add https://github.com/ToghrolTP/omaxfordlearners.git --enable
```

To remove at any time:
```bash
omarchy plugin remove toghroltp.omaxfordlearners
```

---

### 2. Desktop Launcher & App Menu Integration (Optional)

To also integrate Oxford Dictionary into your system application launchers (**Rofi, Walker, Fuzzel**) and install the standalone `omaxfordlearners` command into `~/.local/bin`:

```bash
# Run the installer from your plugin directory:
cd ~/.config/omarchy/plugins/toghroltp.omaxfordlearners
./install.sh
```

To uninstall desktop entries, binaries, and icons:
```bash
./install.sh --uninstall
```

---

## System Requirements & Security

- **curl & jq**: Pre-installed on Arch Linux / Omarchy (the plugin runs natively in pure QML/JS + `curl` with zero Python or Node.js dependency required for the UI/overlay).
- **mpv** (`mpv`): Recommended for native audio pronunciation playback (available via system packages `mpv`).
- **Node.js** (`node`): Optional — required only for standalone terminal CLI mode (`omaxfordlearners --cli` or `./lookup_cli.mjs`).
- **Quickshell & Omarchy Shell**: Standard desktop environment.

> [!NOTE]
> **No Root Privileges Required**: No elevated administrative permissions are required to install, run, or remove this plugin. All network requests and cached data operate strictly within standard user space (`~/.cache/omaxfordlearners/`).

---

## Accessing the Dictionary

- **Omarchy Bar Widget**: Click the book icon (**`󰏪`**) on your status bar to open the lookup popup.
- **Application Launcher**: Search for **"Oxford Dictionary"** in your launcher (Rofi / Walker / Fuzzel).
- **Hyprland Keybindings**: Add to `~/.config/hypr/hyprland.conf`:
  ```ini
  # Super + D toggles dictionary overlay
  bind = $mainMod, D, exec, omaxfordlearners

  # Super + Shift + D looks up highlighted text (clipboard selection)
  bind = $mainMod SHIFT, D, exec, omaxfordlearners --clipboard
  ```
- **Terminal CLI**:
  ```bash
  # Launch overlay with a word query
  omaxfordlearners serendipity

  # Or print raw JSON directly in your terminal
  omaxfordlearners --cli serendipity
  ```

---

## Standalone CLI Usage

The backend engine can also be used directly from your terminal:

```bash
# Standard lookup (outputs structured JSON)
./lookup_cli.mjs serendipity

# Play British pronunciation audio
./lookup_cli.mjs serendipity --play-uk

# Play American pronunciation audio
./lookup_cli.mjs serendipity --play-us

# Bypass local cache
./lookup_cli.mjs serendipity --no-cache

# Clear cached entries
./lookup_cli.mjs --clear-cache
```

### JSON Structure

```json
{
  "found": true,
  "term": "serendipity",
  "pos": "noun",
  "pronunciation": {
    "uk": {
      "phonetic": "/ˌserənˈdɪpəti/",
      "audio": "https://www.oxfordlearnersdictionaries.com/media/english/uk_pron/s/ser/seren/serendipity__gb_1.mp3"
    },
    "us": {
      "phonetic": "/ˌserənˈdɪpəti/",
      "audio": "https://www.oxfordlearnersdictionaries.com/media/english/us_pron/s/ser/seren/serendipity__us_2.mp3"
    }
  },
  "senses": [
    {
      "definition": "the fact of something interesting or pleasant happening by chance",
      "examples": [
        "Meeting her like that, and there of all places, was true serendipity!"
      ],
      "grammar": "[uncountable]"
    }
  ],
  "word_origin": "1754: coined by Horace Walpole, suggested by The Three Princes of Serendip"
}
```

---

## Testing & Quality Assurance

Run the Node.js unit and CLI test suites:

```bash
node tests/test_model.mjs
node tests/test_lookup_cli.mjs
node tests/test_dynamic_resize.mjs
```

Validate QML syntax and imports:

```bash
qmllint -I /usr/share/omarchy/shell *.qml
```

Validate Omarchy plugin manifest:

```bash
omarchy plugin validate .
```

---

## License

MIT License. Designed and maintained by Toghrol.
