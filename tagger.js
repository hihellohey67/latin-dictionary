"use strict";
/* Part-of-speech guessing for the Reader. Loaded after app.js (uses D, lookupLatin, catOf, norm…).

   Many Latin spellings belong to more than one kind of word: amor (noun "love", or "I am loved"), cum
   ("with" or "when"), quam, modo, factum… Each word's possible readings come from the dictionary, weighted by
   how often each headword occurs in the Latin Library corpus. The words around it then decide, using a
   second-order hidden Markov model over 35 fine tags (kind of word + case, or verb form) whose counts come from
   the UD Latin treebanks; for about 3,000 common ambiguous spellings it also knows how often each reading
   occurs. Model: data/pos.json, made by the tagging lab (see README). Measured on Latin it never saw
   (Perseus treebank: Vergil, Ovid, Cicero…), words with more than one possible kind went from 74% to 86% right. */
const Tagger = (() => {
  const CASE_RE = /nominative|genitive|dative|accusative|ablative|vocative|locative/g;
  const CASE_OF = { nominative: "nom", genitive: "gen", dative: "dat", accusative: "acc", ablative: "abl", vocative: "voc", locative: "abl" };
  const TAG_CAT = { N: "noun", A: "adj", P: "pron", V: "verb", VP: "verb", ADV: "adv", PREP: "prep", CONJ: "conj", OTH: "other" };
  const NOMINAL = { noun: "N", adj: "A", pron: "P" };
  const tagCat = (t) => TAG_CAT[t.split(".")[0]];

  // How likely a form is to turn up in running text, from its description.
  function formWeight(desc) {
    return Math.max(...desc.split("; ").map((d) => {
      const cases = d.match(CASE_RE) || [];
      // bare spelling-variant links ("se" listed as an old spelling of sī) are rarely the right reading
      if (/alternative|misspelling|abbreviation|obsolete|archaic|form-of/.test(d) && !cases.length && !/person|singular|plural|infinitive|participle/.test(d)) return 0.02;
      if (/imperative/.test(d)) return 0.15;
      if (/supine/.test(d)) return 0.3;
      if (cases.length && cases.every((c) => c === "vocative" || c === "locative")) return 0.3;
      return 1;
    }));
  }

  // The fine tags (kind of word + case / verb form) one headword allows for this spelling.
  function fineTags(id, direct, descs) {
    const cat = catOf(id), tags = D.words[id][2].split(" "), out = new Map();
    const add = (t, w = 1) => out.set(t, Math.max(out.get(t) || 0, w));
    if (NOMINAL[cat] || (cat === "verb" && tags.includes("ptcpl"))) {
      const pre = NOMINAL[cat] || "VP";
      const lemmaCases = tags.includes("indecl") ? ["x"] : tags.includes("neut") ? ["nom", "voc", "acc"] : ["nom", "voc"];
      const addLemma = () => lemmaCases.forEach((c) => add(`${pre}.${c}`, c === "voc" ? 0.3 : 1));
      if (direct) addLemma();
      for (const d of descs) for (const part of d.split("; ")) {
        const cs = part.match(CASE_RE);
        if (cs) cs.forEach((c) => add(`${pre}.${CASE_OF[c]}`, c === "vocative" ? 0.3 : 1));
        else if (part.includes("gerund")) add("V.ger");
        else addLemma(); // spelling variant of the dictionary form
      }
    } else if (cat === "verb") {
      if (direct) add("V.fin");
      for (const d of descs) for (const part of d.split("; ")) {
        const cs = part.match(CASE_RE);
        if (part.includes("participle")) { if (cs) cs.forEach((c) => add("VP." + CASE_OF[c])); else add("VP.nom"); }
        else if (part.includes("gerund")) add("V.ger");
        else if (part.includes("supine")) add("V.sup");
        else if (part.includes("infinitive")) add("V.inf");
        else if (part.includes("imperative")) add("V.fin", 0.15);
        else add("V.fin");
      }
    } else add({ adv: "ADV", prep: "PREP", conj: "CONJ" }[cat] || "OTH");
    return out;
  }

  // Every headword this spelling could be, weighted by corpus frequency.
  function readings(tok, r, P) {
    const upper = isUpper(tok);
    const enc = r.enclitic ? r.enclitic.length - 1 : 0;
    const surf = (enc ? tok.slice(0, -enc) : tok).toLowerCase();
    // The text's own macrons, if it has any, rule out readings with different ones (fātō ≠ fatō).
    const marked = stripMarks(surf) !== surf;
    const fits = (reading) => { const x = reading.normalize("NFC").toLowerCase(); return !marked || stripMarks(x) === x || x === surf; };
    const direct = new Set((D.map.get(norm(surf)) || []).filter((i) => fits(D.words[i][1])));
    const all = [...r.ids].map((id) => ({ id, direct: direct.has(id), descs: r.forms.filter((f) => f.ids.includes(id) && fits(f.reading)).map((f) => f.desc) }));
    const out = [];
    for (const x of all) {
      if (!x.direct && !x.descs.length) continue;
      // a headword's uses are spread over all its forms: divide by (number of forms) ** beta
      let w = (((D.count && D.count[x.id]) || 0) + 1) / Math.max((D.nforms && D.nforms[x.id]) || 1, 1) ** P.beta;
      w *= x.direct ? P.direct : Math.max(...x.descs.map(formWeight));
      if (isUpper(D.words[x.id][0]) && !upper) w *= 0.02; // lowercase word: hardly ever a name
      if (/\bptcpl\b/.test(D.words[x.id][2])) w *= P.ptcpl;
      out.push({ ...x, w: w + (D.words[x.id][4] || 0) * 1e-3 });
    }
    return out.length ? out : all.map((x) => ({ ...x, w: 1 }));
  }

  /* ---------- the model ---------- */
  let M = null;
  async function model() {
    if (M) return M;
    const raw = await getJSON("data/pos.json");
    const S = raw.states, n = S.length, K = n - 2, BOS = n - 2, EOS = n - 1;
    const uni = raw.uni, N = uni.reduce((a, b) => a + b, 0);
    const bi = new Float64Array(n * n), ctx1 = new Float64Array(n);
    for (const [k, c] of Object.entries(raw.bi)) { const [a, b] = k.split(",").map(Number); bi[a * n + b] = c; ctx1[a] += c; }
    const tri = new Map();
    for (const [k, c] of Object.entries(raw.tri)) { const [a, b, d] = k.split(",").map(Number); tri.set((a * n + b) * n + d, c); }
    const cache = new Float64Array(n * n * n).fill(-1);
    const [l1, l2, l3] = raw.lam;
    const trans = (a, b, c) => {
      const k = (a * n + b) * n + c;
      if (cache[k] >= 0) return cache[k];
      const p1 = (uni[c] + 0.1) / (N + 0.1 * (K + 1));
      const p2 = ctx1[b] ? bi[b * n + c] / ctx1[b] : p1;
      const c2 = a === BOS && b === BOS ? ctx1[BOS] : bi[a * n + b];
      const p3 = c2 ? (tri.get(k) || 0) / c2 : p2;
      return (cache[k] = l1 * p1 + l2 * p2 + l3 * p3);
    };
    const prior = new Map(S.slice(0, K).map((s, i) => [s, uni[i] / N]));
    const ix = new Map(S.map((s, i) => [s, i]));
    const catIx = S.map((s, i) => (i < K ? tagCat(s) : null));
    M = { S, n, K, BOS, EOS, trans, prior, ix, catIx, lex: raw.lex, p: raw.p };
    return M;
  }

  // e(t) = P(tag | word) / P(tag), by state index; null if the word isn't in the dictionary.
  const infoCache = new Map();
  async function wordInfo(tok) {
    tok = tok.normalize("NFC");
    if (infoCache.has(tok)) return infoCache.get(tok);
    const [m, r] = await Promise.all([model(), lookupLatin(tok)]);
    let info = null;
    if (r && r.ids.size) {
      const P = m.p, cands = readings(tok, r, P).map((x) => ({ w: x.w, ft: fineTags(x.id, x.direct, x.descs) }));
      const Z = cands.reduce((a, c) => a + c.w ** P.alpha, 0);
      const p = new Map();
      for (const c of cands) {
        const ph = c.w ** P.alpha / Z;
        let s = 0;
        for (const [t, v] of c.ft) s += v * (m.prior.get(t) || 1e-6);
        for (const [t, v] of c.ft) if (m.prior.has(t)) p.set(t, (p.get(t) || 0) + ph * v * m.prior.get(t) / s);
      }
      // common ambiguous spellings: how often each kind of word they are in tagged Latin texts
      const lx = m.lex[norm(tok)];
      if (lx) {
        const pc = {};
        for (const [t, x] of p) pc[tagCat(t)] = (pc[tagCat(t)] || 0) + x;
        const tot = lx.reduce((a, b) => a + b, 0);
        for (const [t, x] of p) {
          const c = tagCat(t);
          if (pc[c] > 0) p.set(t, x * ((lx[CATS.indexOf(c)] || 0) + P.lexk * pc[c]) / (tot + P.lexk) / pc[c]);
        }
      }
      const e = new Map();
      for (const [t, x] of p) if (x > 0) e.set(m.ix.get(t), x / m.prior.get(t));
      info = { e, enclitic: !!r.enclitic };
    }
    infoCache.set(tok, info);
    return info;
  }

  // Forward-backward over one sentence. infos: wordInfo() results. Returns per word {cat: probability} or null.
  function tagSentence(m, infos) {
    const { n, K, BOS, EOS, trans } = m;
    const unk = new Map(Array.from({ length: K }, (_, i) => [i, 1]));
    const pos = [], owner = [];
    infos.forEach((info, k) => {
      pos.push(info && info.e.size ? info.e : unk); owner.push(k);
      if (info && info.enclitic) { pos.push(new Map([[m.ix.get("CONJ"), 1]])); owner.push(-1); } // -que, -ve, -ne
    });
    const L = pos.length, alphas = [];
    let prev = new Map([[BOS * n + BOS, 1]]);
    for (let i = 0; i < L; i++) {
      const cur = new Map();
      for (const [k, a] of prev) {
        const w = Math.floor(k / n), u = k % n;
        for (const [v, ev] of pos[i]) {
          const key = u * n + v;
          cur.set(key, (cur.get(key) || 0) + a * trans(w, u, v) * ev);
        }
      }
      let z = 0; for (const x of cur.values()) z += x;
      for (const [k, x] of cur) cur.set(k, x / (z || 1));
      alphas.push(cur); prev = cur;
    }
    const betas = new Array(L);
    let b = new Map();
    if (L) for (const k of alphas[L - 1].keys()) b.set(k, trans(Math.floor(k / n), k % n, EOS));
    for (let i = L - 1; i >= 0; i--) {
      let z = 0; for (const x of b.values()) z += x;
      for (const [k, x] of b) b.set(k, x / (z || 1));
      betas[i] = b;
      if (i === 0) break;
      const nb = new Map();
      for (const k of alphas[i - 1].keys()) {
        const w = Math.floor(k / n), u = k % n;
        let s = 0;
        for (const [v, ev] of pos[i]) s += trans(w, u, v) * ev * (b.get(u * n + v) || 0);
        nb.set(k, s);
      }
      b = nb;
    }
    const out = new Array(infos.length).fill(null);
    for (let i = 0; i < L; i++) {
      const k = owner[i];
      if (k < 0 || !infos[k]) continue;
      const post = {};
      let z = 0;
      for (const [key, a] of alphas[i]) {
        const x = a * (betas[i].get(key) || 0), c = m.catIx[key % n];
        post[c] = (post[c] || 0) + x; z += x;
      }
      for (const c in post) post[c] /= z || 1;
      out[k] = post;
    }
    return out;
  }

  // sentences: arrays of words. Returns, per sentence and word, {cat, also} or null (not in the dictionary).
  async function tag(sentences, isCurrent = () => true) {
    const m = await model();
    const words = [...new Set(sentences.flat())];
    let next = 0;
    const worker = async () => { while (next < words.length) { const w = words[next++]; try { await wordInfo(w); } catch { /* unknown */ } if (!isCurrent()) return; } };
    await Promise.all(Array.from({ length: 6 }, worker));
    if (!isCurrent()) return null;
    return sentences.map((s) => {
      const infos = s.map((w) => infoCache.get(w.normalize("NFC")) || null);
      return tagSentence(m, infos).map((post) => {
        const ranked = post ? Object.entries(post).sort((a, b) => b[1] - a[1]) : [];
        if (!ranked.length) return null;
        return { cat: ranked[0][0], also: ranked.slice(1).filter(([, p]) => p >= m.p.tau).map(([c]) => c) };
      });
    });
  }

  return { tag, model };
})();
