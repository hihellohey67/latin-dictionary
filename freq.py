"""Rank headwords by how often they occur in a Latin text corpus.

Usage:  python freq.py path/to/folder-of-latin-txt-files

Counts every word in the corpus, maps inflected forms to headwords with the dictionary's own
form tables (data/f), and writes data/freq.json: one rank per headword id (1 = commonest,
0 = never seen). Run build.py first; ids must match data/words.json.

Ambiguous forms ("est" = sum or edo) are shared out in proportion to how common each
candidate headword is otherwise (a few rounds of expectation-maximisation).
"""
import glob
import json
import os
import re
import sys
from collections import Counter, defaultdict

from build import norm, OUT, FORM_SHARDS

ENCLITICS = ("que", "ne", "ue")
ROUNDS = 6
DEBUG = set(sys.argv[2:])


def strip_marks(s):
    import unicodedata
    return unicodedata.normalize("NFC", "".join(
        c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn"))


def main(corpus):
    words = json.load(open(os.path.join(OUT, "words.json"), encoding="utf8"))
    by_key = defaultdict(list)
    for i, w in enumerate(words):
        by_key[norm(w[0])].append(i)
    proper = [w[0][:1] != w[0][:1].lower() for w in words]
    # Prior for ambiguous tokens: words with longer Wiktionary entries tend to be the commoner ones
    # ("se" is far more often the pronoun suī than the obsolete preposition sē).
    size = [2 ** (w[4] / 2) if len(w) > 4 else 1.0 for w in words]

    def lemma_ids(lemma):
        allids = by_key.get(norm(lemma), [])
        r = [i for i in allids if words[i][1] == lemma]
        if r:
            return r
        bare = strip_marks(lemma)
        t = [i for i in allids if strip_marks(words[i][0]) == bare]
        return t or allids

    print("loading form tables…", flush=True)
    forms = {}
    for n in range(FORM_SHARDS):
        forms.update(json.load(open(os.path.join(OUT, "f", f"{n}.json"), encoding="utf8")))

    ftags = json.load(open(os.path.join(OUT, "ftags.json"), encoding="utf8"))
    weak = [bool(re.search(r"alt-of|alternative|form-of|misspelling|abbreviation|obsolete|archaic", t)) for t in ftags]

    def candidates(key):
        """{headword id: prior}. Spelling-variant links ("sum, old form of esum") count for little."""
        ids = {i: 1.0 for i in by_key.get(key, [])}
        for _reading, lemma, d in forms.get(key, []):
            p = 0.02 if weak[d] else 1.0
            for i in lemma_ids(lemma):
                ids[i] = max(ids.get(i, 0), p)
        return ids

    print("counting corpus…", flush=True)
    raw = Counter()
    tok = re.compile(r"[^\W\d_]+")
    files = glob.glob(os.path.join(corpus, "**", "*.txt"), recursive=True)
    for f in files:
        with open(f, encoding="utf8", errors="ignore") as fh:
            raw.update(tok.findall(fh.read()))
    total = sum(raw.values())
    print(f"{len(files)} files, {total:,} tokens, {len(raw):,} distinct", flush=True)

    # (key, capitalised?) -> count
    counts = Counter()
    for t, c in raw.items():
        counts[(norm(t), t[:1] != t[:1].lower())] += c

    obs = []  # (count, [(id, prior)])
    dbg = []
    matched = 0
    for (key, upper), c in counts.items():
        ids = candidates(key)
        if not ids:
            for suf in ENCLITICS:
                if len(key) > len(suf) + 2 and key.endswith(suf):
                    ids = candidates(key[:-len(suf)])
                    if ids:
                        break
        if not ids:
            continue
        matched += c
        # a lowercase token is very unlikely to be a proper noun
        obs.append((c, [(i, p * size[i] * (0.02 if (proper[i] and not upper) else 1.0)) for i, p in ids.items()]))
        if key in DEBUG:
            dbg.append((key, upper, c, list(ids.items())))
    print(f"matched {matched / total:.1%} of tokens", flush=True)

    score = [1.0] * len(words)
    for _ in range(ROUNDS):
        new = [0.0] * len(words)
        for c, cands in obs:
            z = sum(score[i] * p for i, p in cands)
            if z <= 0:
                continue
            for i, p in cands:
                new[i] += c * score[i] * p / z
        score = [s + 1e-6 for s in new]

    for key, upper, c, cands in dbg:
        print(key, upper, c, [(words[i][1], words[i][2].split(" ")[0], p, round(score[i])) for i, p in cands])

    # Homographs with the same macronised spelling share one rank (et conj. / et adv.).
    group = defaultdict(float)
    for i, w in enumerate(words):
        group[w[1]] += score[i]
    lemmas = sorted((g for g, s in group.items() if s >= 0.5), key=lambda g: -group[g])
    grank = {g: r for r, g in enumerate(lemmas, 1)}
    rank = [grank.get(w[1], 0) for w in words]
    order = sorted((i for i in range(len(words)) if rank[i]), key=lambda i: rank[i])
    seen = set()
    order = [i for i in order if not (words[i][1] in seen or seen.add(words[i][1]))]
    with open(os.path.join(OUT, "freq.json"), "w", encoding="utf8") as f:
        json.dump({"corpus": "The Latin Library (CLTK lat_text_latin_library)", "tokens": total,
                   "ranked": len(lemmas), "rank": rank,
                   # estimated corpus occurrences per headword id (used to guess parts of speech in the reader)
                   "count": [int(round(x)) for x in score]}, f, separators=(",", ":"))
    print(f"ranked {len(order):,} of {len(words):,} headwords")
    print("top 60:", ", ".join(words[i][1] for i in order[:60]))
    for a in (1000, 1500, 3000, 6000, 12000):
        print(a, ", ".join(words[i][1] for i in order[a:a + 12]))


if __name__ == "__main__":
    main(sys.argv[1])
