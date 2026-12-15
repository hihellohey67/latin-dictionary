"""Measure and train the Reader's part-of-speech guesser against UD Latin treebanks.

python taglab.py <latin-dictionary dir> <treebanks dir> [experiment flags]
"""
import collections
import json
import math
import os
import re
import sys
import unicodedata

ROOT, TB = sys.argv[1], sys.argv[2]
DATA = os.path.join(ROOT, "data")


# ---------------------------------------------------------------- dictionary (port of app.js)
def norm(s):
    s = "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn").lower()
    return s.replace("æ", "ae").replace("œ", "oe").replace("j", "i").replace("v", "u").strip()


def strip_marks(s):
    return unicodedata.normalize("NFC", "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn"))


def nfc(s):
    return unicodedata.normalize("NFC", s)


def is_upper(s):
    return bool(s) and s[0] != s[0].lower()


words = json.load(open(os.path.join(DATA, "words.json"), encoding="utf8"))
ftags = json.load(open(os.path.join(DATA, "ftags.json"), encoding="utf8"))
meta = json.load(open(os.path.join(DATA, "meta.json"), encoding="utf8"))
COUNT = NF = None
BETA, DIRECT, PTCPL = 0.0, 4.0, 0.5  # current app.js behaviour


def set_freq(path):
    global COUNT, NF, _lk
    freq = json.load(open(path, encoding="utf8"))
    COUNT = freq["count"]
    NF = freq.get("nforms") or [1] * len(COUNT)
    _lk = {}


set_freq(os.path.join(DATA, "freq.json"))
FORMS = {}
for n in range(meta["formShards"]):
    FORMS.update(json.load(open(os.path.join(DATA, "f", f"{n}.json"), encoding="utf8")))
BYKEY = collections.defaultdict(list)
for i, w in enumerate(words):
    BYKEY[norm(w[0])].append(i)

POS_CAT = {"v": "verb", "n": "noun", "name": "noun", "adj": "adj", "num": "adj", "adv": "adv",
           "pron": "pron", "det": "pron", "artic": "pron", "prep": "prep", "postp": "prep", "prep-phrase": "prep", "conj": "conj"}


def cat_of(i):
    return POS_CAT.get(words[i][2].split(" ")[0], "other")


def lemma_ids(lemma):
    allids = BYKEY.get(norm(lemma), [])
    r = [i for i in allids if nfc(words[i][1]) == lemma]
    if r:
        return r
    bare = strip_marks(lemma)
    t = [i for i in allids if strip_marks(words[i][0]) == bare]
    return t or allids


_lk = {}


def lookup_key(key, upper):
    ck = (key, upper)
    if ck in _lk:
        return _lk[ck]
    direct = BYKEY.get(key, [])
    forms = []
    for reading, lemma, d in FORMS.get(key, []):
        desc = "; ".join(t for t in ftags[d].split("; ") if t not in ("alt-of", "form-of"))
        forms.append({"reading": reading, "lemma": lemma, "desc": desc, "ids": lemma_ids(lemma)})
    rank = lambda cased: 0 if is_upper(cased) == upper else 1
    forms.sort(key=lambda f: rank(f["reading"]))
    ids = []
    for i in sorted(direct, key=lambda a: rank(words[a][0])):
        if i not in ids:
            ids.append(i)
    for f in forms:
        for i in f["ids"]:
            if i not in ids:
                ids.append(i)
    _lk[ck] = r = {"ids": ids, "forms": forms}
    return r


ENC = [("que", "-que"), ("ne", "-ne"), ("ue", "-ve")]


def clean_query(s):
    return re.sub(r"\s+", " ", re.sub(r"[^\w\s'’-]|[\d_]", " ", s)).strip()


def lookup_latin(raw):
    clean = clean_query(raw)
    key = norm(clean)
    if not key:
        return None
    upper = is_upper(clean)
    r = lookup_key(key, upper)
    if not r["ids"]:
        for suf, label in ENC:
            if len(key) > len(suf) + 2 and key.endswith(suf):
                r2 = lookup_key(key[:-len(suf)], upper)
                if r2["ids"]:
                    return dict(r2, enclitic=label)
    return r


def form_weight(desc):
    best = 0
    for d in desc.split("; "):
        cases = re.findall(r"nominative|genitive|dative|accusative|ablative|vocative|locative", d)
        if re.search(r"alternative|misspelling|abbreviation|obsolete|archaic|form-of", d) and not cases and not re.search(r"person|singular|plural|infinitive|participle", d):
            w = 0.02
        elif "imperative" in d:
            w = 0.15
        elif "supine" in d:
            w = 0.3
        elif cases and all(c in ("vocative", "locative") for c in cases):
            w = 0.3
        else:
            w = 1
        best = max(best, w)
    return best


def headword_weights(tok, r):
    """{id: (weight, direct?, [matching forms])} exactly as guessPos in app.js weighs them."""
    upper = is_upper(tok)
    enc = len(r["enclitic"]) - 1 if r.get("enclitic") else 0
    surf = (tok[:-enc] if enc else tok).lower()
    marked = strip_marks(surf) != surf

    def fits(reading):
        x = nfc(reading).lower()
        return not marked or strip_marks(x) == x or x == surf

    direct = {i for i in BYKEY.get(norm(surf), []) if fits(words[i][1])}
    out = {}
    for i in r["ids"]:
        fs = [f for f in r["forms"] if i in f["ids"] and fits(f["reading"])]
        if i not in direct and not fs:
            out[i] = (0, False, fs)
            continue
        w = ((COUNT[i] or 0) + 1) / max(NF[i], 1) ** BETA
        if i in direct:
            w *= DIRECT
        else:
            w *= max(form_weight(f["desc"]) for f in fs)
        if is_upper(words[i][0]) and not upper:
            w *= 0.02
        if re.search(r"\bptcpl\b", words[i][2]):
            w *= PTCPL
        out[i] = (w + (words[i][4] or 0) * 1e-3, i in direct, fs)
    if not any(v[0] > 0 for v in out.values()):
        out = {i: (1, d, fs) for i, (w, d, fs) in out.items()}
    return out


def guess_baseline(tok):
    r = lookup_latin(tok)
    if not r or not r["ids"]:
        return None
    hw = headword_weights(tok, r)
    ids = r["ids"]
    ws = [hw[i][0] for i in ids]
    bi = ws.index(max(ws))
    return cat_of(ids[bi])


# ---------------------------------------------------------------- fine tags
CASES = {"nominative": "nom", "genitive": "gen", "dative": "dat", "accusative": "acc", "ablative": "abl", "vocative": "voc", "locative": "abl"}
CAT_OF_TAG = {"N": "noun", "A": "adj", "P": "pron", "V": "verb", "VP": "verb", "ADV": "adv", "PREP": "prep", "CONJ": "conj", "OTH": "other"}


def tcat(t):
    return CAT_OF_TAG[t.split(".")[0]]


NOMINAL = {"noun": "N", "adj": "A", "pron": "P"}


def fine_tags(h, direct, form_descs):
    """{fine tag: weight} for headword h read as this token."""
    cat, tags = cat_of(h), words[h][2].split(" ")
    out = {}

    def add(t, w=1.0):
        out[t] = max(out.get(t, 0), w)

    if cat in NOMINAL or (cat == "verb" and "ptcpl" in tags):
        pre = NOMINAL.get(cat, "VP")
        lemma_cases = ["x"] if "indecl" in tags else (["nom", "voc", "acc"] if "neut" in tags else ["nom", "voc"])
        if direct:
            for c in lemma_cases:
                add(f"{pre}.{c}", 0.3 if c == "voc" else 1)
        for d in form_descs:
            for part in d.split("; "):
                cs = re.findall(r"nominative|genitive|dative|accusative|ablative|vocative|locative", part)
                if cs:
                    for c in cs:
                        add(f"{pre}.{CASES[c]}", 0.3 if c == "vocative" else 1)
                elif "gerund" in part:
                    add("V.ger")
                else:  # spelling variant etc.
                    for c in lemma_cases:
                        add(f"{pre}.{c}", 0.3 if c == "voc" else 1)
    elif cat == "verb":
        if direct:
            add("V.fin")
        for d in form_descs:
            for part in d.split("; "):
                cs = re.findall(r"nominative|genitive|dative|accusative|ablative|vocative|locative", part)
                if "participle" in part:
                    if cs:
                        for c in cs:
                            add(f"VP.{CASES[c]}")
                    else:
                        add("VP.nom")
                elif "gerund" in part:
                    add("V.ger")
                elif "supine" in part:
                    add("V.sup")
                elif "infinitive" in part:
                    add("V.inf")
                elif "imperative" in part:
                    add("V.fin", 0.15)
                else:
                    add("V.fin")
    else:
        add({"adv": "ADV", "prep": "PREP", "conj": "CONJ"}.get(cat, "OTH"))
    return out


def candidates(tok):
    """[(headword weight, {fine tag: w})] or None if the word is unknown; plus enclitic flag."""
    r = lookup_latin(tok)
    if not r or not r["ids"]:
        return None, False
    hw = headword_weights(tok, r)
    out = []
    for h in r["ids"]:
        w, direct, fs = hw[h]
        if w <= 0:
            continue
        ft = fine_tags(h, direct, [f["desc"] for f in fs])
        if ft:
            out.append((w, ft))
    return out, bool(r.get("enclitic"))


# ---------------------------------------------------------------- treebanks
UPOS_CAT = {"NOUN": "noun", "PROPN": "noun", "VERB": "verb", "AUX": "verb", "ADJ": "adj", "NUM": "adj", "DET": "pron", "PRON": "pron",
            "ADV": "adv", "PART": "adv", "ADP": "prep", "CCONJ": "conj", "SCONJ": "conj"}
UCASE = {"Nom": "nom", "Gen": "gen", "Dat": "dat", "Acc": "acc", "Abl": "abl", "Voc": "voc", "Loc": "abl"}


def ud_fine(upos, feats):
    f = dict(kv.split("=", 1) for kv in feats.split("|")) if feats != "_" else {}
    case = UCASE.get(f.get("Case", "").split(",")[0], "x")
    if upos in ("NOUN", "PROPN"):
        return "N." + case
    if upos in ("ADJ", "NUM"):
        return "A." + case
    if upos in ("DET", "PRON"):
        return "P." + case
    if upos in ("VERB", "AUX"):
        vf = f.get("VerbForm", "Fin")
        if vf == "Part":
            return "VP." + (case if case != "x" else "nom")
        return {"Inf": "V.inf", "Ger": "V.ger", "Gdv": "V.ger", "Sup": "V.sup"}.get(vf, "V.fin")
    if upos in ("ADV", "PART"):
        return "ADV"
    if upos == "ADP":
        return "PREP"
    if upos in ("CCONJ", "SCONJ"):
        return "CONJ"
    if upos == "PUNCT":
        return None
    return "OTH"


def read_conllu(path):
    """Sentences as lists of surface tokens: {form, gold cat, fine tags of its syntactic words, punct-before}."""
    sents, cur, mwt = [], [], None
    for line in open(path, encoding="utf8"):
        line = line.rstrip("\n")
        if not line:
            if cur:
                sents.append(cur)
            cur, mwt = [], None
            continue
        if line.startswith("#"):
            continue
        c = line.split("\t")
        if "." in c[0]:
            continue
        if "-" in c[0]:
            a, b = map(int, c[0].split("-"))
            mwt = {"end": b, "form": c[1], "parts": []}
            continue
        idx, form, upos, feats = int(c[0]), c[1], c[3], c[5]
        fine = ud_fine(upos, feats)
        if mwt:
            mwt["parts"].append((form, upos, fine))
            if idx == mwt["end"]:
                host = mwt["parts"][0]
                cur.append({"form": mwt["form"], "cat": UPOS_CAT.get(host[1], "other") if host[2] else None,
                            "fine": [p[2] for p in mwt["parts"] if p[2]]})
                mwt = None
            continue
        # PROIEL writes -que as its own token without a multiword line: glue it back on
        if form == "que" and upos == "CCONJ" and cur and cur[-1]["cat"]:
            cur[-1]["form"] += "que"
            cur[-1]["fine"].append("CONJ")
            continue
        cur.append({"form": form, "cat": UPOS_CAT.get(upos, "other") if fine else None, "fine": [fine] if fine else []})
    if cur:
        sents.append(cur)
    return sents


def load(name):
    return read_conllu(os.path.join(TB, name))
