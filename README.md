# 潮訊 Morse Type

A browser-based **Morse code input method** for typing English and Traditional Chinese (Cantonese). Tap or hold a single key to send dits and dahs; English words complete themselves, and Jyutping (粵拼) spellings surface Traditional Chinese characters and words. Everything runs locally: the dictionaries are bundled, so no network lookups happen while typing.

## Features

- **Single-key Morse** – short press is `·` (dit), long press is `−` (dah). Use the on-screen dit / pearl / dah keys, hold <kbd>Space</kbd>, or type `.` and `-` directly.
- **One stream, two languages** – letters you key spell English suggestions and Jyutping at the same time; candidates for both appear in one list.
- **Tone filtering** – press <kbd>1</kbd>–<kbd>9</kbd> to give a Cantonese tone (7–9 are the entering tones) and only Chinese candidates remain.
- **Candidate selection** – arrow keys to choose, <kbd>Tab</kbd> to confirm; ranked by word frequency.
- **Message slate** – confirmed text collects in an editable box, with Copy (<kbd>Ctrl</kbd>+<kbd>C</kbd>) and Clear.
- **Speech** – read the whole message aloud, or read each word as you confirm it, with separate English and Cantonese voice pickers (Web Speech API).
- **Morse chart** – built-in reference of supported codes (letters, digits and common punctuation).
- Animated reef-themed UI (`css/sea.css`) with an installable-style SVG icon.

## Run

It's a static site. Serve the folder and open it:

```bash
python3 -m http.server 8000
```

## Project layout

| Path | Purpose |
| --- | --- |
| `index.html` | Page markup |
| `css/sea.css` | Underwater theme and layout |
| `js/app.js` | UI, Morse timing (dit 200 ms, gap 700 ms), keyboard handling, speech, clipboard |
| `js/engine.js` | Suggestion engine: matches the typed letter buffer against English and Jyutping data |
| `js/lexicon.js` | **Generated** lexicon (syllables, characters, words, English list) |
| `tools/build_lexicon.py` | Builds `js/lexicon.js` from `dictionary/source/` |
| `dictionary/source/` | Rime Cantonese tables, `essay-cantonese.txt` frequencies and the English 50k frequency list, with their licences |
| `tests/suggest.test.js` | Node test for the suggestion engine |

## Rebuild the lexicon

```bash
python3 tools/build_lexicon.py
```

## Test

```bash
node tests/suggest.test.js
```

The script exits non-zero if an assertion fails.

## Credits and licences

- Jyutping data: [Rime Cantonese](https://github.com/rime/rime-cantonese) (CanCLID), CC BY 4.0, with word ranking from its `essay-cantonese` list.
- English suggestions: [FrequencyWords](https://github.com/hermitdave/FrequencyWords) by Hermit Dave, MIT.
- Project code: [CC0 1.0 Universal](LICENSE). Third-party licences are in `dictionary/source/`.
