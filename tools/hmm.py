"""Context model (second-order HMM over fine tags) + evaluation.

python hmm.py <latin-dictionary dir> <treebanks dir> [key=value ...]
Usually run through tools/bench.py, which holds the shipped settings and the fixed benchmark.

Options: tests=  exclude=  all=1 (train on every split, for the shipped model)  freq=  basefreq=  beta=  direct=
ptcpl=  alpha=  order=  llct=  lexk=  lexmin=  lexfiles=  trimin=  tau=  conf=N (print top confusions)
context=0 (score the no-context guess)  dump=pos.json  stats=out.json (counts per test file)
check=out.json [checkfiles=a,b checkn=120] (reference tags for the browser check, see tools/jscheck.js)
"""
import collections
import itertools
import json
import sys
import time

import taglab as L

OPT = dict(a.split("=", 1) for a in sys.argv[3:])
ALPHA = float(OPT.get("alpha", 1))
ORDER = int(OPT.get("order", 3))
LLCT_W = float(OPT.get("llct", 0.3))
TAU = float(OPT.get("tau", 0.15))
DUMP = OPT.get("dump")

TRAIN = [("la_proiel-ud-train.conllu", 1.0), ("la_perseus-ud-train.conllu", 1.0), ("la_circse-ud-train.conllu", 1.0),
         ("la_llct-ud-train.conllu", LLCT_W)]
ALLFILES = ["la_proiel-ud-train.conllu", "la_proiel-ud-dev.conllu", "la_proiel-ud-test.conllu",
            "la_perseus-ud-train.conllu", "la_perseus-ud-test.conllu",
            "la_circse-ud-train.conllu", "la_circse-ud-dev.conllu", "la_circse-ud-test.conllu"]
if OPT.get("all") == "1":  # for the shipped model: every classical split
    TRAIN = [(n, 1.0) for n in ALLFILES]
    OPT["lexfiles"] = ",".join(ALLFILES)
    OPT["tests"] = ""
EXCL = [x for x in OPT.get("exclude", "").split(",") if x]
TRAIN = [(n, w) for n, w in TRAIN if not any(x in n for x in EXCL)]
TESTS = [x for x in OPT.get("tests", "la_proiel-ud-dev.conllu,la_circse-ud-dev.conllu").split(",") if x]

BOS, EOS = "<s>", "</s>"

# "before" = the app as it is now; computed first, with the shipped freq.json and weights
BASE = {}
if "basefreq" in OPT:
    L.set_freq(OPT["basefreq"])
for name in TESTS:
    for s in L.load(name):
        for t in s:
            if t["form"] not in BASE:
                BASE[t["form"]] = L.guess_baseline(t["form"])
if "freq" in OPT:
    L.set_freq(OPT["freq"])
L.BETA = float(OPT.get("beta", L.BETA))
L.DIRECT = float(OPT.get("direct", L.DIRECT))
L.PTCPL = float(OPT.get("ptcpl", L.PTCPL))
CONTEXT = OPT.get("context", "1") == "1"


def train():
    uni, bi, tri = collections.Counter(), collections.Counter(), collections.Counter()
    ctx1, ctx2 = collections.Counter(), collections.Counter()
    seqs = []
    for name, w in TRAIN:
        if w <= 0:
            continue
        for s in L.load(name):
            seq = [BOS, BOS] + [f for tok in s for f in tok["fine"]] + [EOS]
            seqs.append((seq, w))
            for i in range(2, len(seq)):
                a, b, c = seq[i - 2], seq[i - 1], seq[i]
                uni[c] += w; bi[(b, c)] += w; tri[(a, b, c)] += w
                ctx1[b] += w; ctx2[(a, b)] += w
    N = sum(uni.values())
    trimin = float(OPT.get("trimin", 0))
    if trimin:
        tri = collections.Counter({k: v for k, v in tri.items() if v >= trimin})
    # TnT deleted interpolation
    l1 = l2 = l3 = 0.0
    for (a, b, c), n in tri.items():
        c3 = (n - 1) / (ctx2[(a, b)] - 1) if ctx2[(a, b)] > 1 else 0
        c2 = (bi[(b, c)] - 1) / (ctx1[b] - 1) if ctx1[b] > 1 else 0
        c1 = (uni[c] - 1) / (N - 1)
        m = max(c1, c2, c3)
        if m == c3:
            l3 += n
        elif m == c2:
            l2 += n
        else:
            l1 += n
    s = l1 + l2 + l3
    lam = (l1 / s, l2 / s, l3 / s)
    states = sorted(t for t in uni if t != EOS)
    return {"uni": uni, "bi": bi, "tri": tri, "ctx1": ctx1, "ctx2": ctx2, "N": N, "lam": lam, "states": states}


LEXK = float(OPT.get("lexk", 0))       # 0 = no treebank word table
LEXMIN = int(OPT.get("lexmin", 5))
LEXFILES = OPT.get("lexfiles", "la_proiel-ud-train.conllu,la_perseus-ud-train.conllu,la_circse-ud-train.conllu,la_llct-ud-train.conllu").split(",")
LEXFILES = [n for n in LEXFILES if not any(x in n for x in EXCL)]


def build_lex():
    """norm(form) -> {cat: count} for common forms the dictionary allows more than one category for."""
    raw = collections.defaultdict(collections.Counter)
    for name in LEXFILES:
        w = LLCT_W if "llct" in name else 1.0
        for s in L.load(name):
            for t in s:
                if t["cat"]:
                    raw[L.norm(t["form"])][t["cat"]] += w
    lex = {}
    for key, c in raw.items():
        if sum(c.values()) < LEXMIN:
            continue
        cands, _ = L.candidates(key)
        if not cands:
            continue
        cats = {L.tcat(x) for _, ft in cands for x in ft}
        if len(cats) < 2:
            continue
        lex[key] = {k: v for k, v in c.items() if k in cats}
    return lex


LEX = build_lex() if LEXK > 0 else {}
print("lexicon entries:", len(LEX))

M = train()
STATES = M["states"]
PRIOR = {t: M["uni"][t] / M["N"] for t in STATES}
_tp = {}


def trans(a, b, c):
    k = (a, b, c)
    if k in _tp:
        return _tp[k]
    l1, l2, l3 = M["lam"]
    p1 = (M["uni"][c] + 0.1) / (M["N"] + 0.1 * (len(STATES) + 1))
    p2 = M["bi"][(b, c)] / M["ctx1"][b] if M["ctx1"][b] else p1
    if ORDER == 2:
        p = 0.1 * p1 + 0.9 * p2
    else:
        p3 = M["tri"][(a, b, c)] / M["ctx2"][(a, b)] if M["ctx2"][(a, b)] else p2
        p = l1 * p1 + l2 * p2 + l3 * p3
    _tp[k] = p
    return p


def emission(cands, key=None):
    """e(t) = P(t | word) / P(t)."""
    Z = sum(W ** ALPHA for W, _ in cands)
    p = collections.defaultdict(float)  # P(t | word) from the dictionary and corpus counts
    for W, ft in cands:
        ph = W ** ALPHA / Z
        s = sum(v * PRIOR.get(t, 1e-6) for t, v in ft.items())
        for t, v in ft.items():
            if t in PRIOR:
                p[t] += ph * v * PRIOR[t] / s
    lx = LEX.get(key) if key else None
    if lx:
        pc = collections.defaultdict(float)
        for t, x in p.items():
            pc[L.tcat(t)] += x
        n = sum(lx.values())
        for t in p:
            c = L.tcat(t)
            if pc[c] > 0:
                p[t] *= (lx.get(c, 0) + LEXK * pc[c]) / (n + LEXK) / pc[c]
    return {t: x / PRIOR[t] for t, x in p.items() if x > 0}


UNK = None


def tag_sentence(tokens):
    """tokens: surface strings. Returns per token {cat: posterior} or None for unknown words."""
    global UNK
    if UNK is None:
        UNK = {t: 1.0 for t in STATES}
    pos, owner = [], []  # emissions per position; which token each position belongs to (None = enclitic)
    found = []
    for k, tok in enumerate(tokens):
        cands, enc = L.candidates(tok)
        if cands:
            e = emission(cands, L.norm(tok))
            found.append(True)
        else:
            e = UNK
            found.append(False)
        pos.append(e or UNK); owner.append(k)
        if enc:
            pos.append({"CONJ": 1.0}); owner.append(None)
    n = len(pos)
    # forward over pair states (prev, cur)
    alphas = []
    prev = {(BOS, BOS): 1.0}
    for i in range(n):
        cur = collections.defaultdict(float)
        for (w, u), a in prev.items():
            for v, ev in pos[i].items():
                cur[(u, v)] += a * trans(w, u, v) * ev
        z = sum(cur.values()) or 1.0
        cur = {k: x / z for k, x in cur.items()}
        alphas.append(cur)
        prev = cur
    # backward
    betas = [None] * n
    b = {k: trans(k[0], k[1], EOS) for k in alphas[-1]} if n else {}
    for i in range(n - 1, -1, -1):
        z = sum(b.values()) or 1.0
        b = {k: x / z for k, x in b.items()}
        betas[i] = b
        if i == 0:
            break
        nb = collections.defaultdict(float)
        for (w, u) in alphas[i - 1]:
            s = 0.0
            for v, ev in pos[i].items():
                s += trans(w, u, v) * ev * b.get((u, v), 0.0)
            nb[(w, u)] = s
        b = nb
    out = [None] * len(tokens)
    for i in range(n):
        k = owner[i]
        if k is None or not found[k]:
            continue
        post = collections.defaultdict(float)
        for (u, v), a in alphas[i].items():
            post[L.tcat(v)] += a * betas[i].get((u, v), 0.0)
        z = sum(post.values()) or 1.0
        out[k] = {c: p / z for c, p in post.items()}
    return out


def evaluate(name):
    sents = L.load(name)
    st = collections.Counter()
    conf = collections.Counter()
    for s in sents:
        s = [t for t in s if t["fine"]]  # the Reader doesn't see punctuation as words
        toks = [t["form"] for t in s]
        res = tag_sentence(toks)
        for t, post in zip(s, res):
            if not t["cat"]:
                continue
            cands, _ = L.candidates(t["form"])
            if not cands:
                st["unknown"] += 1
                continue
            cats = {L.tcat(x) for _, ft in cands for x in ft}
            base = BASE[t["form"]]
            new = max(post, key=post.get) if CONTEXT else L.guess_baseline(t["form"])
            st["found"] += 1
            ok = t["cat"] in cats
            st["achievable"] += ok
            st["base_ok"] += base == t["cat"]
            st["new_ok"] += new == t["cat"]
            if len(cats) > 1:
                st["amb"] += 1
                st["amb_base_ok"] += base == t["cat"]
                st["amb_new_ok"] += new == t["cat"]
                if new != t["cat"] and ok:
                    conf[(t["form"].lower(), t["cat"], new)] += 1
            # "could also be" marker: flagged when the runner-up is likely enough
            second = sorted(post.values())[-2] if len(post) > 1 else 0
            flagged = second >= TAU
            st["flagged"] += flagged
            st["wrong_unflagged"] += (new != t["cat"]) and ok and not flagged
    f = st["found"]
    print(f"{name}: {f} words found, {st['unknown']} unknown; gold category possible for {st['achievable'] / f:.1%}")
    print(f"  all words      : before {st['base_ok'] / f:.1%}   after {st['new_ok'] / f:.1%}")
    print(f"  ambiguous ({st['amb']:5d}): before {st['amb_base_ok'] / st['amb']:.1%}   after {st['amb_new_ok'] / st['amb']:.1%}")
    print(f"  dashed-underline on {st['flagged'] / f:.1%} of words; wrong and not underlined {st['wrong_unflagged'] / f:.1%}")
    if "conf" in OPT:
        print("  top remaining confusions:", conf.most_common(int(OPT["conf"])))
    return st


t0 = time.time()
print("lambdas", [round(x, 3) for x in M["lam"]], "states", len(STATES))
STATS = {name: dict(evaluate(name)) for name in TESTS}
print(f"{time.time() - t0:.0f}s")
if "stats" in OPT:
    with open(OPT["stats"], "w", encoding="utf8") as f:
        json.dump(STATS, f)
if "check" in OPT:  # what the browser version must reproduce word for word (tools/jscheck.js)
    out = []
    for name in OPT.get("checkfiles", "la_perseus-ud-test.conllu,la_circse-ud-test.conllu").split(","):
        for s in L.load(name)[:int(OPT.get("checkn", 120))]:
            toks = [t["form"] for t in s if t["fine"]]
            out.append([toks, [max(p, key=p.get) if p else None for p in tag_sentence(toks)]])
    with open(OPT["check"], "w", encoding="utf8") as f:
        json.dump(out, f, ensure_ascii=False)
    print("wrote", OPT["check"], sum(len(x[0]) for x in out), "words")
if DUMP:
    CATS = ["noun", "verb", "adj", "adv", "pron", "prep", "conj", "other"]
    S = STATES + [BOS, EOS]
    ix = {s: i for i, s in enumerate(S)}
    model = {
        "about": "Part-of-speech context model for the Reader, made by taglab/hmm.py from tag and word counts in the "
                 "UD Latin PROIEL, Perseus and CIRCSE treebanks (universaldependencies.org). Only counts are stored.",
        "states": S,
        "lam": [round(x, 4) for x in M["lam"]],
        "uni": [round(M["uni"][s]) for s in S],
        "bi": {f"{ix[a]},{ix[b]}": round(n) for (a, b), n in M["bi"].items()},
        "tri": {f"{ix[a]},{ix[b]},{ix[c]}": round(n) for (a, b, c), n in M["tri"].items()},
        "lex": {k: [round(v.get(c, 0)) for c in CATS] for k, v in sorted(LEX.items())},
        "p": {"beta": L.BETA, "direct": L.DIRECT, "ptcpl": L.PTCPL, "alpha": ALPHA, "lexk": LEXK, "tau": TAU},
    }
    with open(DUMP, "w", encoding="utf8") as f:
        json.dump(model, f, ensure_ascii=False, separators=(",", ":"))
    print("wrote", DUMP, len(model["bi"]), "bigrams", len(model["tri"]), "trigrams", len(model["lex"]), "words")
