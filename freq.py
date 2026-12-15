"""Rank headwords by how often they occur in a Latin text corpus.

Usage:  python freq.py path/to/folder-of-latin-txt-files [--out=file] [--pos=file] [--beta=x] [debug words…]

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
ROUNDS = 8
# A headword's uses are spread over all its forms, so a word with 150 forms (a verb) is far less likely
# to be behind any one spelling than its total count suggests. Each candidate is weighed by
# count / (number of forms ** BETA); without this, shared forms like "quam" or "modo" were credited
# almost entirely to big-paradigm words (quis, modus) and the small words got next to nothing.
BETA = 0.5
OUT_FILE = os.path.join(OUT, "freq.json")
POS_FILE = os.path.join(OUT, "pos.json")  # its "lex" table splits common ambiguous spellings between kinds of word
DEBUG = set()
for a in sys.argv[2:]:
    if a.startswith("--beta="):
        BETA = float(a[7:])
    elif a.startswith("--out="):
        OUT_FILE = a[6:]
    elif a.startswith("--pos="):  # for evaluation: a model whose word table leaves out the test texts
        POS_FILE = a[6:]
    else:
        DEBUG.add(a)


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

    # number of distinct spellings each headword can appear as
    nforms = [0] * len(words)
    for key in set(forms) | set(by_key):
        for i in candidates(key):
            nforms[i] += 1
    spread = [max(n, 1) ** BETA for n in nforms]

    # How often common ambiguous spellings are each kind of word in hand-tagged texts (data/pos.json, made by
    # tools/hmm.py). Without it, "quam" (than/how) loses almost all its uses to quis/quī.
    lex = json.load(open(POS_FILE, encoding="utf8"))["lex"] if os.path.exists(POS_FILE) else {}
    print(f"word table: {len(lex):,} spellings from {POS_FILE}", flush=True)
    pos_cat = {"v": "verb", "n": "noun", "name": "noun", "adj": "adj", "num": "adj", "adv": "adv", "pron": "pron", "det": "pron",
               "artic": "pron", "prep": "prep", "postp": "prep", "prep-phrase": "prep", "conj": "conj"}
    cats = ["noun", "verb", "adj", "adv", "pron", "prep", "conj", "other"]

    def cat_of(i):
        return pos_cat.get(words[i][2].split(" ")[0], "other")

    def lex_share(key, cands):
        if key not in lex:
            return None
        have = {cat_of(i) for i, _ in cands}
        n = {c: x for c, x in zip(cats, lex[key]) if x and c in have}
        tot = sum(n.values())
        return {c: x / tot for c, x in n.items()} if tot else None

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
        cands = [(i, p * size[i] / spread[i] * (0.02 if (proper[i] and not upper) else 1.0)) for i, p in ids.items()]
        share = lex_share(key, cands)
        if share:  # common ambiguous spelling: split its count between kinds of word as tagged texts do
            for cat, s in share.items():
                obs.append((c * s, [(i, p) for i, p in cands if cat_of(i) == cat]))
        else:
            obs.append((c, cands))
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
    with open(OUT_FILE, "w", encoding="utf8") as f:
        json.dump({"corpus": "The Latin Library (CLTK lat_text_latin_library)", "tokens": total,
                   "ranked": len(lemmas), "rank": rank, "beta": BETA,
                   # estimated corpus occurrences per headword id (used to guess parts of speech in the reader)
                   "count": [int(round(x)) for x in score],
                   # distinct spellings per headword: the reader divides count by nforms ** beta
                   "nforms": nforms}, f, separators=(",", ":"))
    print(f"ranked {len(order):,} of {len(words):,} headwords")
    print("top 60:", ", ".join(words[i][1] for i in order[:60]))
    for a in (1000, 1500, 3000, 6000, 12000):
        print(a, ", ".join(words[i][1] for i in order[a:a + 12]))


if __name__ == "__main__":
    main(sys.argv[1])
