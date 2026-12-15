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
  Many spellings can be more than one kind of word (*amor*, *cum*, *quam*, *modo*), so the colour is a guess from
  the word itself and the words around it: *cum* before an ablative is "with", elsewhere "when". A dashed
  underline marks words that could well be something else, and the pop-up lists the guessed reading first.
  Click a colour in the legend to show only that kind of word, or hide the colours. See *Part-of-speech guessing* below.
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
A spelling shared by several headwords is shared out by how common each is, after dividing each headword's
count by (number of forms) ^ 0.5, so that a verb with 150 forms doesn't swallow a one-form adverb; for the
~3,000 common ambiguous spellings in `data/pos.json`, the split between kinds of word follows the tagged texts.

## Part-of-speech guessing

`tagger.js` gives each word in the Reader its possible readings from the dictionary, weighted by corpus counts,
and then lets the words around it decide with a second-order hidden Markov model over 35 tags (kind of word plus
case, or verb form). The model, `data/pos.json`, holds only counts: how often each tag follows the two before it,
and how often ~3,000 common ambiguous spellings are each kind of word. Both were counted from the
[Universal Dependencies](https://universaldependencies.org/) Latin treebanks PROIEL (Caesar, Cicero, Vulgate),
Perseus (Vergil, Ovid, Cicero, Sallust…) and CIRCSE (Seneca).

Measured against those hand-tagged texts, on words whose spelling allows more than one kind of word:

| test text | before | now |
| --- | --- | --- |
| Perseus, with Perseus left out of the model (authors it never saw) | 74.3% | 86.5% |
| PROIEL test sentences | 80.8% | 91.7% |
| CIRCSE test sentences | 74.4% | 86.0% |

Over all words, the unseen-author test went from 86.4% to 91.0%. About 5% of words can't be scored, because the
treebanks and Wiktionary label some words differently (*neque* as adverb, participles as verbs). The dashed
underline now appears on about 7% of words (was 19%), and only about 1.5% of words are wrong without one (was 7%).
None of the test sentences, nor counts made from them, went into the model that was measured; the settings
were chosen by looking at Perseus, though, so its figure may be a little optimistic.

To re-measure or rebuild the model (`tools/taglab.py` ports the dictionary lookup to Python, `tools/hmm.py` is the model):

```
python tools/fetch_data.py --corpus      treebanks and corpus, into tools/work (not committed)
python tools/bench.py                    score on the dev sets (--test for the test sets)
python tools/bench.py --ship             rebuild data/pos.json and data/freq.json
```
then paste `tools/jscheck.js` into the browser console to check that `tagger.js` gives the same answers as the Python.
[docs/improving-the-tagger.md](docs/improving-the-tagger.md) explains the whole set-up.

## Sources and licence

- Dictionary entries in `data/` come from English Wiktionary, via [Kaikki](https://kaikki.org/) and
  [wiktionary-to-yomitan](https://github.com/yomidevs/wiktionary-to-yomitan) (`wty-la-en`). Wiktionary text is
  licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/), and so is the data in `data/` derived from it.
- Live entries are fetched from en.wiktionary.org when you look a word up.
- Word ranks (`data/freq.json`) were counted over [The Latin Library](https://github.com/cltk/lat_text_latin_library) corpus,
  using the treebank word counts below to split common ambiguous spellings.
- `data/pos.json` holds tag and word counts from the UD Latin treebanks
  [PROIEL](https://github.com/UniversalDependencies/UD_Latin-PROIEL) (CC BY-NC-SA 4.0),
  [Perseus](https://github.com/UniversalDependencies/UD_Latin-Perseus) (CC BY-NC-SA 2.5) and
  [CIRCSE](https://github.com/UniversalDependencies/UD_Latin-CIRCSE) (CC BY-SA 4.0). No treebank text is included;
  because two of these are non-commercial licences, treat `data/pos.json` as non-commercial too.
- Fonts are loaded from Google Fonts (SIL Open Font License).
