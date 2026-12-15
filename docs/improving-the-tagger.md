# Improving the Reader's part-of-speech guesses

A brief for anyone (person or coding agent) taking a turn at making the guesses more accurate.

## The task

The Reader tab colours every word of a pasted Latin passage by kind of word: noun, verb, adjective, adverb,
pronoun, preposition, conjunction or other. Many Latin spellings can be more than one kind: *amor* (noun, or "I am
loved"), *cum* ("with" or "when"), *quam*, *quod*, *modo*, *factum*. The colour is a guess, and the goal is to
make more of those guesses right **in the app**, without making the Reader slow or the download much bigger.

"Right" is measured against Latin that scholars tagged by hand (Universal Dependencies treebanks), with a fixed
benchmark, `tools/bench.py`. Beat its headline number on the dev sets, then report the test sets once.

## Quick start

Python 3, standard library only (tested with 3.15). From the repo root:

```
python tools/fetch_data.py --corpus     # treebanks (26 MB) and Latin Library corpus (38 MB zip) into tools/work/
python tools/bench.py                   # dev sets, ~15 s
python tools/bench.py --verbose conf=40 # the same, plus the 40 commonest mistakes per set
python tools/bench.py alpha=1           # try a setting: any key=value goes on to tools/hmm.py
```

## The baseline to beat

Accuracy on words the dictionary allows more than one kind for ("ambig acc"), and on all words the dictionary
knows ("all acc"). "Underlined" is how often the Reader shows the dashed "could also be" line; "wrong, no line"
is how often it is wrong *and* doesn't warn.

Dev sets (`python tools/bench.py`); use these while working:

| set | words | ambig | ambig acc | all acc | underlined | wrong, no line |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| unseen (Perseus train split, Perseus left out of the model) | 15114 | 6472 | 86.42% | 90.71% | 7.13% | 1.65% |
| PROIEL dev | 13526 | 6345 | 92.88% | 92.33% | 6.00% | 0.73% |
| CIRCSE dev | 2832 | 1107 | 86.72% | 91.53% | 8.65% | 1.52% |
| **headline** (mean ambig acc) | | | **88.67%** | | | |

Test sets (`python tools/bench.py --test`); run once at the end:

| set | words | ambig | ambig acc | all acc | underlined | wrong, no line |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| unseen (Perseus test split, Perseus left out of the model) | 8684 | 3351 | 86.45% | 91.04% | 7.00% | 1.60% |
| PROIEL test | 13649 | 6400 | 91.69% | 91.93% | 6.33% | 0.75% |
| CIRCSE test | 10966 | 4425 | 86.01% | 90.94% | 8.89% | 1.53% |
| **headline** | | | **88.05%** | | | |

For reference: the app before this tagger (dictionary + corpus counts only, no context) scored 74.3% / 80.8% /
74.4% on the test sets. Taking each word's single heaviest headword with today's counts, with no context and
no `lex` table (`python tools/bench.py context=0`), gets 85.93% on dev, so those two together add about 2.7 points. About 5% of words can never be scored
right ("gold category possible for 95%" in `--verbose` output), because the treebank's label isn't among the
dictionary's readings; see *Where the mistakes are*.

The unseen-author set matters most: it is the closest to a user pasting Vergil or Ovid.

## Rules

1. **No test leakage.** Never use test files for training, word tables, corpus counting or choosing settings.
   Choose on the dev sets; run `--test` once at the end and report both. (The current settings were chosen
   partly by looking at Perseus test before this split existed, so that one number is a little optimistic.)
2. **Score with the clean counts.** `data/freq.json` is counted with a word table that includes every treebank
   split, so it must never be used for scoring. The benchmark uses `tools/bench/freq_clean.json`, counted with
   a table from the PROIEL and CIRCSE train splits only. If you change `freq.py` or anything that feeds the word
   table (`lexmin`, `build_lex`), rebuild it with `python tools/bench.py --clean-freq` (needs the corpus).
3. **Keep the metric fixed.** Don't change `evaluate()` in `tools/hmm.py`, or the treebank-to-category mapping
   (`UPOS_CAT`, `ud_fine`, `read_conllu` in `tools/taglab.py`). If you think a mapping is wrong, report it with
   numbers both ways, but keep the benchmark as is. If you change how words are looked up, the number of
   ambiguous words changes too; report it, and don't let "all acc" drop.
4. **The browser version is what ships.** Python is the lab; `tagger.js` is the product. Every change to how
   words are scored must be made in both, and the browser check below must say `same: N of N`. A gain that
   only exists in Python doesn't count.
5. **Stay small and quick.** `data/pos.json` is 188 KB (52 KB gzipped). Aim to stay under 500 KB, and ask
   before going over 1 MB. Tagging 240 sentences takes about 1 s in the browser, dictionary lookups included;
   don't make it noticeably slower. Plain JavaScript, no libraries or build step, works offline.
6. **Licences.** Never commit treebank or corpus text (keep them in `tools/work/`, which git ignores). Counts and
   other numbers derived from them are fine. PROIEL (CC BY-NC-SA 4.0) and Perseus (CC BY-NC-SA 2.5) are
   non-commercial; CIRCSE and LLCT are CC BY-SA 4.0. Ask the user before adding any other data source.
7. Don't change the dictionary data (`data/words.json`, `data/f/`, `data/ftags.json`; they come from
   `build.py`), the desktop exe, or anything unrelated to the Reader's guesses. Work on a branch; don't push to
   `main` or touch GitHub releases.

## How it works

For each sentence (the Reader splits at `. ; : ? !` and blank lines; the benchmark uses the treebank's own
sentences, with punctuation dropped):

1. **Readings.** Each word is looked up in the dictionary: headwords spelled that way, plus headwords whose form
   tables list it ("amōris: genitive singular of amor"). If nothing matches, `-que`, `-ne` or `-ve` is split off.
2. **Weights.** Each headword gets `w = (count + 1) / nforms ** beta`, where `count` is its estimated corpus
   frequency and `nforms` its number of distinct spellings (both in `data/freq.json`). Times `direct` (2) if the
   word *is* the headword's dictionary form, otherwise the best form weight (imperatives 0.15, supines and
   vocative/locative-only forms 0.3, bare spelling-variant links 0.02). Times 0.02 for a name written in lower
   case, times `ptcpl` (0.5) for participle entries.
3. **Fine tags.** Each headword reading becomes one or more of 35 tags: `N.`, `A.`, `P.` (noun, adjective,
   pronoun) or `VP.` (participle) plus a case (`nom gen dat acc abl voc`, or `x` for indeclinable);
   `V.fin`, `V.inf`, `V.ger`, `V.sup`; `ADV`, `PREP`, `CONJ`, `OTH`.
4. **Emissions.** `P(tag | word)` spreads each headword's share (`w ** alpha`, normalised) over its tags in
   proportion to the tags' overall frequency. For about 3,000 common ambiguous spellings, `data/pos.json`'s
   `lex` table also has how often the treebanks use that spelling as each kind of word. The per-kind totals are
   pulled toward those counts (`(lex_count + lexk * p) / (n + lexk)`, with the dictionary-based `p` as the
   prior). The emission is `P(tag | word) / P(tag)`.
5. **Context.** A second-order HMM: tag trigram counts from the treebanks with TnT deleted-interpolation weights
   (`lam`), trigrams seen fewer than 3 times dropped. After a word that lost an enclitic, an extra position
   that can only be `CONJ` is inserted. Unknown words get a flat emission and stay uncoloured.
6. **Decision.** Forward-backward gives each word's probability of each kind of word (summed over its fine
   tags). The colour is the most likely kind. Any other kind with probability ≥ `tau` (0.15) gets the dashed
   underline, and the pop-up lists the readings of the chosen kind first.

`freq.py` makes `data/freq.json`: it counts every word of the Latin Library corpus (13.35 M words) and shares
each spelling's count out between the headwords it could be. It runs 8 rounds of EM, with the same
`nforms ** 0.5` spread, and for spellings in the `lex` table it splits by the treebank proportions first.

## Code map

| step | Python (lab) | JavaScript (app) |
| --- | --- | --- |
| spelling key | `norm` in `tools/taglab.py` | `norm` in `app.js` |
| lookup, enclitics | `lookup_latin`, `lookup_key` | `lookupLatin`, `lookupKey` in `app.js` |
| headword weights | `headword_weights`, `form_weight` | `readings`, `formWeight` in `tagger.js` |
| fine tags | `fine_tags` | `fineTags` |
| emissions + `lex` | `emission` in `tools/hmm.py` | `wordInfo` |
| transitions | `trans` | `trans` inside `model()` |
| forward-backward | `tag_sentence` | `tagSentence` |
| colour, underline | `evaluate` (scoring) | `tag()`, then `colorReading()` in `app.js` |
| training, export | `train`, `build_lex`, `dump=` | reads `data/pos.json` |
| corpus counts | `freq.py` | reads `data/freq.json` (`count`, `nforms`) |

Settings live in `PARAMS` in `tools/bench.py`. `--ship` writes them into `data/pos.json` under `"p"`, which is
where `tagger.js` reads them. To add a setting, add it in all three places.

## What has been tried

Measured on the unseen-author set while building the current version (older numbers, so compare the
differences, not the absolute values):

| change | result |
| --- | --- |
| `beta` (spread over forms) 0 / 0.5 / 0.75 / 1, with `direct` 1 / 2 / 4 | 0.5 and 2 best; without the spread, *quam* and *quod* were almost always credited to *quis*/*quī* |
| no `lex` word table | 79.6% vs 85.8% with it |
| `lex` from the CC BY-SA treebanks only | 82.8% |
| adding LLCT (medieval charters) to training | worse on classical text: 85.2% vs 85.8% |
| bigram instead of trigram | 85.3% vs 85.8% |
| dropping trigrams seen fewer than 3 times | no loss, much smaller file |
| splitting corpus counts by the `lex` proportions in `freq.py` (measured cleanly, dev) | headline 88.38% → 88.67%, but unseen 86.50% → 86.42%; kept mainly because it fixed word levels (*quam* was ranked #27,659) |

## Where the mistakes are

Commonest dev-set mistakes, as (word, treebank says, we said): `python tools/bench.py --verbose conf=40`.

- **Unseen (Perseus):** nec adv→conj 28, quam conj→adv 21, quod conj→pron 20, quod pron→conj 16,
  quam pron→adv 15, ne conj→adv 11, quo adv→pron 9, quid adv→pron 8, cum conj→prep 8, omnia noun→adj 8,
  forte noun→adv 7, sicut conj→adv 7, millia adj→noun 5, cum prep→conj 5, ante adv→prep 5, modo noun→adv 5.
- **PROIEL:** et adv→conj 29, ut adv→conj 24, quod conj→pron 22, ne adv→conj 19, quod pron→conj 18,
  quam pron→adv 10, cum prep→conj 10, ne conj→adv 8, cum conj→prep 6, eo adv→pron 6.
- **CIRCSE:** small; et, hic, cum, and adjective/noun pairs (germanorum, plura, bona, malum).

Some of these are disagreements about labels, not real mistakes: the treebanks themselves differ on *nec*,
*neque*, *et* ("even") and comparative *ut*. Others are real and context should be able to fix them: *quod*
(relative pronoun after a neuter noun, conjunction "because/that" elsewhere), *quam* (after a comparative
it's "than"), *cum* (preposition when an ablative follows), and adjectives used as nouns (*omnia*, *bona*).

## Ideas nobody has tried yet

Untested, in no particular order:

- **Punctuation.** It is thrown away completely, but a comma before *cum* or *quod* says a lot. Both the
  benchmark and the Reader would need to pass it through, as a token or a state.
- **Agreement.** The tags carry case but not number or gender, so the model can't see that *omnia* agrees with
  nothing nearby. More detailed tags mean more states and a bigger trigram table.
- **Word-specific context** for the handful of words that cause most mistakes (*quod, quam, cum, ut, ne, et,
  nec, hic, quo, quid*): for example, trigrams keyed on the word itself, or a small discriminative re-scorer
  (logistic regression or averaged perceptron on neighbouring words and tags) applied to the HMM's output.
- **Treebank lemma counts** as a second opinion on headword frequencies, beside the corpus EM.
- **Unknown words** (about 2%) get a flat emission; endings (*-orum*, *-ibus*, *-avit*) could do better. They
  aren't scored now, so this helps the Reader more than the benchmark.
- Lowering `lexmin` to cover more words, if the file size allows.

## Shipping a change

1. `python tools/bench.py` (dev) until it's better; then `python tools/bench.py --test` once.
2. `python tools/bench.py --ship` rebuilds `data/pos.json` and `data/freq.json` from all splits, and writes
   `tools/work/check.json`: Python's answer for 2,928 words of test text, from the same model. With unchanged
   code and settings it reproduces the committed files byte for byte.
3. Browser check: from the repo root run `python -m http.server 8770`, open `http://localhost:8770/#reader`,
   and paste `tools/jscheck.js` into the console (or run it with Playwright's `page.evaluate`). It must print
   `same: 2928 of 2928`. If you can't run a browser, say so plainly in your report.
4. Update the figures in `README.md` (*Part-of-speech guessing*), the comment at the top of `tagger.js`, and the
   tables in this file.
5. Bump `?v=` on the changed scripts in `index.html` so browsers don't keep the old copy.
6. Report: dev and test tables before and after, the browser check result, the size of `data/pos.json`, and what
   you tried that didn't help.
