# Lexicon Latinum

A Latin–English dictionary that runs in your browser.

- **Offline entries** come from `wty-la-en` (the Wiktionary/Kaikki Yomitan dictionary HanziHover uses): 59,656 headwords and about 1 million inflected forms, so `amāvērunt`, `rēgibus` or `virumque` take you straight to the lemma.
- **Live entries** come from en.wiktionary.org: the full Latin section of the page, including pronunciation, declension/conjugation tables and usage notes. This part needs internet.

## Run it

- **As a desktop app (Windows):** download `Lexicon-Latinum-windows.zip` from the Releases page, unzip it anywhere and
  double-click `Lexicon Latinum.exe`. It opens in its own window, with no browser
  tabs or address bar. Keep the exe in this folder: it needs `_internal\`, `index.html` and `data\` next to it.
  To launch it from the Start menu or taskbar, right-click the exe → *Pin to Start* / *Show more options → Pin to taskbar*.
- **In a browser:** double-click `start.bat` (serves on http://localhost:8770; port 8765 is AnkiConnect's).

To rebuild the exe after changing `desktop.py`, run `build_exe.bat`.

## Features

- **Latin → English**: type any form, with or without macrons; `v/u`, `j/i`, `æ/ae` are treated as the same letters. Enclitics `-que`, `-ne`, `-ve` are split off when needed.
- **English → Latin**: searches all glosses, ranked so common words come first.
- **Reader**: paste a passage and click any word for a pop-up gloss.
  Words are coloured by part of speech (noun, verb, adjective, adverb, pronoun, preposition, conjunction).
  The colour is a best guess from the dictionary and corpus counts, since a form like *amor* or *cum* can be
  more than one thing; a dashed underline marks words that could also be something else. Click a colour in
  the legend to show only that kind of word, or hide the colours.
- Links work as bookmarks: `#q=amo`, `#en=love`.
- **Levels**: every headword is marked Elementary (the 1,500 commonest words), Intermediate (up to 6,000) or Advanced,
  with its rank, from word counts over the Latin Library corpus (13.4 million words).
- **History**: the History tab lists the words you looked up, most recent or most looked-up first.
  It is stored per program: the desktop app and the browser version each keep their own.
- **Latine**: the button in the top right switches the interface between English and Latin. Definitions stay English.
- **Aa** (top right): text size from 80% to 200% (also `Ctrl +`, `Ctrl −`, `Ctrl 0`), and separate fonts for Latin
  text and for menus/definitions. Choices are set in `prefs.js`. Google fonts are fetched the first time they're picked
  (needs the internet); the "already on this computer" ones work offline. Every listed font has the Latin
  Extended range, so macrons and breves display properly.

## Updating the dictionary

```
python build.py path\to\wty-la-en.zip
```
regenerates `data/` (about 140 MB, takes ~20 s).

## Updating the word ranks

```
python freq.py path\to\folder-of-latin-txt-files
```
recounts word frequencies and rewrites `data/freq.json`. Run it after `build.py`. The corpus used is
https://github.com/cltk/lat_text_latin_library. The level cut-offs are `LV1_MAX` and `LV2_MAX` in `app.js`.

## Sources and licence

- Dictionary entries in `data/` come from English Wiktionary, via [Kaikki](https://kaikki.org/) and
  [wiktionary-to-yomitan](https://github.com/yomidevs/wiktionary-to-yomitan) (`wty-la-en`). Wiktionary text is
  licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), and so is the data in `data/` derived from it.
- Live entries are fetched from en.wiktionary.org when you look a word up.
- Word ranks (`data/freq.json`) were counted over [The Latin Library](https://github.com/cltk/lat_text_latin_library) corpus.
- Fonts are loaded from Google Fonts (SIL Open Font License).
