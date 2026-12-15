"""Convert a wty-la-en Yomitan dictionary zip into static, sharded JSON for the web app.

Usage:  python build.py path/to/wty-la-en.zip

Writes into ./data next to this script:
  meta.json            dictionary info + tag labels
  words.json           every headword: [term, reading, defTags, short gloss, log2(entry size)]
  e/<n>.json           entry bodies (pre-rendered HTML), ENTRY_SHARD entries per file
  f/<n>.json           inflected forms, hashed by normalized key into FORM_SHARDS files
  ftags.json           interned form-description strings ("genitive plural", ...)
"""
import html
import json
import math
import os
import re
import sys
import unicodedata
import zipfile
from collections import defaultdict

ENTRY_SHARD = 250
FORM_SHARDS = 256
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "data")


def norm(s):
    """Must match norm() in app.js."""
    s = unicodedata.normalize("NFD", s)
    s = "".join(c for c in s if unicodedata.category(c) != "Mn")
    s = s.lower().replace("æ", "ae").replace("œ", "oe").replace("j", "i").replace("v", "u")
    return s.strip()


def fnv(s):
    """FNV-1a over code points. Must match fnv() in app.js."""
    h = 0x811C9DC5
    for ch in s:
        h = ((h ^ ord(ch)) * 16777619) & 0xFFFFFFFF
    return h


VOID = {"br", "img"}
ALLOWED = {"div", "span", "a", "ol", "ul", "li", "details", "summary", "table", "thead",
           "tbody", "tfoot", "tr", "td", "th", "ruby", "rt", "rp", "br", "i", "b", "sub", "sup"}


def kebab(k):
    return re.sub(r"([A-Z])", lambda m: "-" + m.group(1).lower(), k)


def render(n):
    if n is None:
        return ""
    if isinstance(n, str):
        return html.escape(n, quote=False).replace("\n", "<br>")
    if isinstance(n, list):
        return "".join(render(x) for x in n)
    if isinstance(n, dict):
        if n.get("type") == "structured-content":
            return render(n.get("content"))
        if n.get("type") == "text":
            return render(n.get("text"))
        tag = n.get("tag")
        if tag not in ALLOWED:
            return render(n.get("content"))
        attrs = []
        for k, v in (n.get("data") or {}).items():
            attrs.append(f'data-sc-{kebab(k)}="{html.escape(str(v))}"')
        if n.get("title"):
            attrs.append(f'title="{html.escape(n["title"])}"')
        if tag == "a" and n.get("href"):
            href = n["href"]
            if href.startswith("http"):
                attrs.append(f'href="{html.escape(href)}" target="_blank" rel="noopener"')
            else:  # yomitan internal link "?query=x"
                m = re.search(r"query=([^&]*)", href)
                if m:
                    attrs.append(f'href="#q={m.group(1)}"')
        for k in ("colSpan", "rowSpan"):
            if n.get(k):
                attrs.append(f'{k.lower()}="{int(n[k])}"')
        if isinstance(n.get("style"), dict):
            css = ";".join(f"{kebab(k)}:{v}" for k, v in n["style"].items())
            attrs.append(f'style="{html.escape(css)}"')
        a = (" " + " ".join(attrs)) if attrs else ""
        if tag in VOID:
            return f"<{tag}{a}>"
        return f"<{tag}{a}>{render(n.get('content'))}</{tag}>"
    return ""


def find(n, content_name):
    """Yield nodes whose data.content == content_name."""
    if isinstance(n, list):
        for x in n:
            yield from find(x, content_name)
    elif isinstance(n, dict):
        if (n.get("data") or {}).get("content") == content_name:
            yield n
        yield from find(n.get("content"), content_name)


def plain_gloss(li):
    """Text of a gloss <li>, without tag chips or example sentences."""
    out = []
    c = li.get("content")
    items = c if isinstance(c, list) else [c]
    for it in items:
        if isinstance(it, dict) and it.get("tag") == "div":
            inner = it.get("content")
            inner = inner if isinstance(inner, list) else [inner]
            out.extend(x for x in inner if isinstance(x, str))
        elif isinstance(it, str):
            out.append(it)
    return " ".join(out).strip()


def short_gloss(glossary):
    gl = []
    for ol in find(glossary, "glosses"):
        lis = ol.get("content")
        lis = lis if isinstance(lis, list) else [lis]
        for li in lis:
            if isinstance(li, dict):
                t = plain_gloss(li)
                if t:
                    gl.append(t)
    s = "; ".join(gl)
    return s[:240] + ("…" if len(s) > 240 else "")


def main(zpath):
    z = zipfile.ZipFile(zpath)
    index = json.loads(z.read("index.json"))
    tagbank = []
    for name in z.namelist():
        if name.startswith("tag_bank_"):
            tagbank += json.loads(z.read(name))
    banks = sorted((n for n in z.namelist() if n.startswith("term_bank_")),
                   key=lambda s: int(re.findall(r"\d+", s)[0]))

    words = []          # [term, reading, defTags, gloss]
    bodies = []         # html
    forms = defaultdict(dict)   # key -> {(reading, lemma): set(desc)}
    for name in banks:
        print("reading", name, flush=True)
        for e in json.loads(z.read(name)):
            term, reading, deftags, rules, score, glossary, seq, termtags = e
            if deftags == "non-lemma":
                key = norm(term)
                per = forms[key]
                for g in glossary:
                    if isinstance(g, list) and len(g) == 2:
                        lemma, infl = g
                        # The lemma is sometimes macronized ("dīcō"), sometimes not ("dico").
                        # Merge both, keeping the macronized one: it tells dīcō from dicō.
                        lemma = unicodedata.normalize("NFC", lemma)
                        rd = unicodedata.normalize("NFC", reading or term)
                        rec = per.setdefault((rd, norm(lemma)), {"lemma": lemma, "descs": []})
                        if lemma.isascii() is False and rec["lemma"].isascii():
                            rec["lemma"] = lemma
                        for t in infl:
                            if t not in rec["descs"]:
                                rec["descs"].append(t)
                continue
            body = render(glossary)
            words.append([term, reading or term, deftags, short_gloss(glossary),
                          round(math.log2(max(len(body), 2)), 1)])
            bodies.append(body)

    os.makedirs(os.path.join(OUT, "e"), exist_ok=True)
    os.makedirs(os.path.join(OUT, "f"), exist_ok=True)

    def dump(path, obj):
        with open(os.path.join(OUT, path), "w", encoding="utf8") as f:
            json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))

    meta = {
        "title": index.get("title"), "revision": index.get("revision"),
        "attribution": index.get("attribution"), "url": index.get("url"),
        "entryShard": ENTRY_SHARD, "formShards": FORM_SHARDS, "count": len(words),
        "forms": len(forms),
        "tags": {t[0]: [t[1], t[3]] for t in tagbank},
    }
    dump("meta.json", meta)
    dump("words.json", words)
    for i in range(0, len(bodies), ENTRY_SHARD):
        dump(f"e/{i // ENTRY_SHARD}.json", bodies[i:i + ENTRY_SHARD])

    ftags, ftag_ids = [], {}
    shards = [dict() for _ in range(FORM_SHARDS)]
    for key, per in forms.items():
        recs = []
        for (reading, _), rec in per.items():
            lemma, descs = rec["lemma"], rec["descs"]
            # drop "genitive/dative/locative" when "genitive/dative/locative singular" is also there
            ws = [set(x.split()) for x in descs]
            descs = [x for i, x in enumerate(descs) if not any(i != j and ws[i] < ws[j] for j in range(len(ws)))]
            d = "; ".join(descs)
            if d not in ftag_ids:
                ftag_ids[d] = len(ftags)
                ftags.append(d)
            recs.append([reading, lemma, ftag_ids[d]])
        shards[fnv(key) % FORM_SHARDS][key] = recs
    for i, s in enumerate(shards):
        dump(f"f/{i}.json", s)
    dump("ftags.json", ftags)
    print(f"{len(words)} headwords, {len(forms)} form keys, {len(ftags)} form descriptions")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser("~/Documents/wty-la-en.zip"))
