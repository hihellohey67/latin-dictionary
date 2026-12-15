"use strict";

/* ---------- helpers ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const store = {
  get(k, d) { try { const v = localStorage.getItem("ll." + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("ll." + k, JSON.stringify(v)); } catch { /* ignore */ } },
};

// Must match norm() in build.py
function norm(s) {
  return s.normalize("NFD").replace(/\p{Mn}/gu, "").toLowerCase()
    .replace(/æ/g, "ae").replace(/œ/g, "oe").replace(/j/g, "i").replace(/v/g, "u").trim();
}
// Must match fnv() in build.py
function fnv(s) {
  let h = 0x811c9dc5;
  for (const ch of s) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0;
  return h;
}
const stripMarks = (s) => s.normalize("NFD").replace(/\p{Mn}/gu, "").normalize("NFC");
const cleanQuery = (s) => s.replace(/[^\p{L}\p{M}\s'’-]/gu, " ").replace(/\s+/g, " ").trim();

/* ---------- data ---------- */
const D = { meta: null, words: null, glossLower: null, map: new Map(), keys: [], ftags: null, freq: null, rank: null };
const cache = new Map();
function getJSON(url) {
  if (!cache.has(url)) {
    cache.set(url, fetch(url, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error(url + " " + r.status); return r.json(); })
      .catch((e) => { cache.delete(url); throw e; }));
  }
  return cache.get(url);
}
const formShard = (key) => getJSON(`data/f/${fnv(key) % D.meta.formShards}.json`);
async function entryBody(id) {
  const shard = await getJSON(`data/e/${Math.floor(id / D.meta.entryShard)}.json`);
  return shard[id % D.meta.entryShard];
}

async function loadData() {
  const [meta, words, ftags] = await Promise.all([getJSON("data/meta.json"), getJSON("data/words.json"), getJSON("data/ftags.json")]);
  D.meta = meta; D.words = words; D.ftags = ftags;
  D.glossLower = words.map((w) => w[3].toLowerCase());
  words.forEach((w, i) => {
    const k = norm(w[0]);
    const a = D.map.get(k);
    a ? a.push(i) : D.map.set(k, [i]);
  });
  D.keys = [...D.map.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  // Word-frequency ranks (made by freq.py); optional.
  D.freq = await getJSON("data/freq.json").catch(() => null);
  D.rank = D.freq && D.freq.rank.length === words.length ? D.freq.rank : null;
  D.count = D.rank && D.freq.count && D.freq.count.length === words.length ? D.freq.count : null;
}

/* ---------- levels ---------- */
const LV1_MAX = 1500, LV2_MAX = 6000; // rank cut-offs: elementary, intermediate; the rest is advanced
function level(id) {
  if (!D.rank) return null;
  const r = D.rank[id];
  return { r, lv: r && r <= LV1_MAX ? 1 : r && r <= LV2_MAX ? 2 : 3 };
}
function levelTip(L) { return L.r ? t("rankTip", L.r.toLocaleString(), D.freq.ranked.toLocaleString()) : t("rankNone"); }
function levelChip(id) {
  const L = level(id); if (!L) return "";
  return `<span class="chip lv lv${L.lv}" title="${esc(levelTip(L))}">${esc(t("lv" + L.lv))}${L.r ? ` · #${L.r.toLocaleString()}` : ""}</span>`;
}
function levelDot(id) {
  const L = level(id); if (!L) return "";
  return `<i class="dot lv${L.lv}" title="${esc(t("lv" + L.lv))}"></i>`;
}

/* ---------- lookup ---------- */
const ENCLITICS = [["que", "-que"], ["ne", "-ne"], ["ue", "-ve"]];

const isUpper = (s) => s && s[0] !== s[0].toLowerCase();

// Headwords for a lemma named in a form record: prefer exact spelling/case ("Virus" the name vs "vīrus").
function lemmaIds(lemma) {
  const all = D.map.get(norm(lemma)) || [];
  const byReading = all.filter((i) => D.words[i][1].normalize("NFC") === lemma);
  if (byReading.length) return byReading;
  const bare = stripMarks(lemma);
  const byTerm = all.filter((i) => stripMarks(D.words[i][0]) === bare);
  return byTerm.length ? byTerm : all;
}

async function lookupKey(key, upper) {
  const direct = D.map.get(key) || [];
  const shard = await formShard(key);
  const forms = (shard[key] || []).map(([reading, lemma, d]) => ({ reading, lemma, desc: D.ftags[d].split("; ").filter((t) => t !== "alt-of" && t !== "form-of").join("; "), ids: lemmaIds(lemma) }));
  // Lowercase query → common nouns first; capitalized query → proper nouns first.
  const rank = (cased) => (isUpper(cased) === upper ? 0 : 1);
  forms.sort((a, b) => rank(a.reading) - rank(b.reading));
  const ids = new Set([...direct].sort((a, b) => rank(D.words[a][0]) - rank(D.words[b][0])));
  forms.forEach((f) => f.ids.forEach((i) => ids.add(i)));
  return { ids, forms };
}

async function lookupLatin(raw) {
  const clean = cleanQuery(raw);
  const key = norm(clean);
  if (!key) return null;
  const upper = isUpper(clean);
  let r = await lookupKey(key, upper);
  r.key = key;
  if (!r.ids.size) {
    for (const [suf, label] of ENCLITICS) {
      if (key.length > suf.length + 2 && key.endsWith(suf)) {
        const r2 = await lookupKey(key.slice(0, -suf.length), upper);
        if (r2.ids.size) { r = { ...r2, key, enclitic: label, stem: stripMarks(clean).slice(0, -suf.length) }; break; }
      }
    }
  }
  return r;
}

function prefixMatches(key, limit = 40) {
  let lo = 0, hi = D.keys.length;
  while (lo < hi) { const m = (lo + hi) >> 1; D.keys[m] < key ? (lo = m + 1) : (hi = m); }
  const out = [];
  for (let i = lo; i < D.keys.length && out.length < limit && D.keys[i].startsWith(key); i++) {
    for (const id of D.map.get(D.keys[i])) out.push(id);
  }
  return out.slice(0, limit);
}

function searchEnglish(q, limit = 80) {
  const t = q.toLowerCase().trim();
  if (!t) return [];
  const re = new RegExp("(^|[^\\p{L}])" + t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "($|[^\\p{L}])", "u");
  const scored = [];
  for (let i = 0; i < D.glossLower.length; i++) {
    const g = D.glossLower[i];
    const idx = g.indexOf(t);
    if (idx < 0 || !re.test(g)) continue;
    const segs = g.split(/[;,]/).map((s) => s.replace(/\(.*?\)/g, "").trim().replace(/^(to|a|an|the) /, ""));
    let score;
    if (segs[0] === t) score = 0;
    else if (segs.includes(t)) score = 1 + segs.indexOf(t) * 0.1;
    else score = 3 + idx / 40;
    const tags = D.words[i][2];
    if (tags.startsWith("name")) score += 4;
    if (tags.includes("ptcpl")) score += 2;
    if (tags.includes("reltnl")) score += 1.5;
    score -= (D.words[i][4] || 0) * 0.3; // bigger Wiktionary entries ≈ commoner words
    scored.push([score, i]);
  }
  scored.sort((a, b) => a[0] - b[0]);
  return scored.slice(0, limit).map((s) => s[1]);
}

/* ---------- labels ---------- */
const LABELS = {
  n: "noun", v: "verb", adj: "adjective", adv: "adverb", name: "proper noun", suf: "suffix", pref: "prefix",
  phrase: "phrase", num: "numeral", pron: "pronoun", intj: "interjection", conj: "conjunction", prep: "preposition",
  postp: "postposition", det: "determiner", ptcl: "particle", prov: "proverb", char: "letter", artic: "article",
  "prep-phrase": "prepositional phrase", masc: "masculine", fem: "feminine", neut: "neuter", sg: "singular",
  pl: "plural", ptcpl: "participle", vt: "transitive", vi: "intransitive", reltnl: "relational", "not-comp": "not comparable",
  "decl-1": "1st decl.", "decl-2": "2nd decl.", "decl-3": "3rd decl.", "decl-4": "4th decl.", "decl-5": "5th decl.",
};
const POS = new Set(["n", "v", "adj", "adv", "name", "suf", "pref", "phrase", "num", "pron", "intj", "conj", "prep", "postp", "det", "ptcl", "prov", "char", "artic", "prep-phrase"]);
function chip(tag) { const t = tag;
  const label = (LANG === "la" && LABELS_LA[t]) || LABELS[t] || (D.meta.tags[t] && D.meta.tags[t][1]) || t;
  const cls = POS.has(t) ? "pos" : ["masc", "fem", "neut"].includes(t) ? t : "";
  return `<span class="chip ${cls}" title="${esc(t)}">${esc(label)}</span>`;
}
const posLabel = (tags) => { const p = tags.split(" ")[0]; return (LANG === "la" && LABELS_LA[p]) || LABELS[p] || p; };

/* ---------- state & routing ---------- */
const S = { mode: store.get("mode", "la"), q: "", w: "", view: "dict" };
const input = $("#q"), side = $("#side"), detail = $("#detail"), status = $("#status");

function readHash() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (h.has("reader")) return { view: "reader" };
  if (h.has("history")) return { view: "history" };
  if (h.has("en")) return { view: "dict", mode: "en", q: h.get("en"), w: h.get("w") || "" };
  if (h.has("q")) return { view: "dict", mode: "la", q: h.get("q"), w: "" };
  return { view: "dict", mode: S.mode, q: "", w: "" };
}
function writeHash(push) {
  let h = "";
  if (S.view === "reader") h = "#reader";
  else if (S.view === "history") h = "#history";
  else if (S.mode === "en" && S.q) h = "#en=" + encodeURIComponent(S.q) + (S.w ? "&w=" + encodeURIComponent(S.w) : "");
  else if (S.q) h = "#q=" + encodeURIComponent(S.q);
  if (h === location.hash) return;
  if (push) history.pushState(null, "", h || location.pathname);
  else history.replaceState(null, "", h || location.pathname);
}
function go(word) {
  S.view = "dict"; S.mode = "la"; S.q = word; S.w = "";
  writeHash(true); sync();
}

function sync() {
  for (const b of document.querySelectorAll(".tab")) b.classList.toggle("active", b.dataset.view === S.view);
  $("#view-dict").hidden = S.view !== "dict";
  $("#view-reader").hidden = S.view !== "reader";
  $("#view-history").hidden = S.view !== "history";
  for (const b of document.querySelectorAll(".mode-btn")) b.classList.toggle("active", b.dataset.mode === S.mode);
  input.placeholder = t(S.mode === "la" ? "phLa" : "phEn");
  if (input.value !== S.q && document.activeElement !== input) input.value = S.q;
  hidePop();
  clearTimeout(histTimer);
  if (S.view === "dict") render();
  if (S.view === "history") renderHistory();
}

/* ---------- rendering ---------- */
let renderSeq = 0, histTimer = 0;

function sideItem(id, current) {
  const [term, reading, tags, gloss] = D.words[id];
  return `<button data-term="${esc(term)}" data-reading="${esc(reading)}" data-id="${id}" class="${current ? "cur" : ""}">${levelDot(id)}<span class="w">${esc(reading)}</span><span class="p">${esc(posLabel(tags))}</span><span class="g">${esc(gloss)}</span></button>`;
}

function emptyState() {
  const ex = ["amāvērunt", "rēgibus", "fēminārum", "virumque", "dīxisset", "potestās"];
  return `<div class="card empty"><div class="big">${t("emptyBig")}</div>
    <p>${t("emptyText", D.meta.count.toLocaleString(), D.meta.forms.toLocaleString())}</p>
    <p>${t("tryIt")} ${ex.map((w) => `<kbd data-go="${esc(stripMarks(w))}">${esc(w)}</kbd>`).join(" ")}</p></div>`;
}

async function render() {
  const seq = ++renderSeq;
  clearTimeout(histTimer);
  const q = S.q.trim();
  if (!q) { side.innerHTML = ""; detail.innerHTML = emptyState(); return; }

  let ids = [], forms = [], note = "", wikiTitle = stripMarks(cleanQuery(q));
  if (S.mode === "la") {
    const r = await lookupLatin(q);
    if (seq !== renderSeq) return;
    if (r) {
      ids = [...r.ids]; forms = r.forms;
      if (r.enclitic) note = t("enclitic", esc(r.stem), r.enclitic);
    }
    const pre = prefixMatches(r ? r.key : norm(q)).filter((i) => !ids.includes(i));
    side.innerHTML = (ids.length ? `<h3>${t("matches")}</h3>${ids.map((i) => sideItem(i, true)).join("")}` : "")
      + (pre.length ? `<h3>${t("startsWith", esc(q))}</h3>${pre.map((i) => sideItem(i)).join("")}` : "");
  } else {
    const res = searchEnglish(q);
    const pick = S.w || (res.length ? D.words[res[0]][1] : "");
    side.innerHTML = res.length ? `<h3>${t("latinFor", esc(q))}</h3>${res.map((i) => sideItem(i, D.words[i][1] === pick)).join("")}` : "";
    if (pick) ids = (D.map.get(norm(pick)) || []).filter((i) => D.words[i][1] === pick);
    if (!res.length) note = t("noGloss", esc(q));
  }

  const bodies = await Promise.all(ids.map(entryBody));
  if (seq !== renderSeq) return;

  let html = "";
  if (note) html += `<div class="card forms"><div class="muted">${note}</div></div>`;
  if (forms.length) {
    html += `<div class="card forms"><h4>${t("formOfHead")}</h4><ul>${forms.map((f) =>
      `<li><span class="fw">${esc(f.reading)}</span> <span class="fd">— ${esc(t("formOf", trDesc(f.desc)))}</span> <a href="#q=${encodeURIComponent(f.lemma)}">${esc(f.ids.length ? D.words[f.ids[0]][1] : f.lemma)}</a></li>`).join("")}</ul></div>`;
  }
  ids.forEach((id, n) => {
    const [, reading, tags] = D.words[id];
    html += `<article class="card entry"><div class="head"><span class="hw">${esc(reading)}</span>${tags.split(" ").filter(Boolean).map(chip).join("")}${levelChip(id)}</div><div class="body">${bodies[n]}</div></article>`;
  });
  if (!ids.length && S.mode === "la") {
    html += `<div class="card empty"><div class="big">${t("nothingBig")}</div><p>${t("nothingText", esc(q))}</p></div>`;
  }

  const titles = [...new Set(ids.map((i) => D.words[i][0]))];
  if (!titles.length && wikiTitle) titles.push(wikiTitle);
  if (titles.length) html += `<section class="card wikt" id="wikt"></section>`;
  detail.innerHTML = html;
  localizeBody(detail);
  if (titles.length) setupWikt(titles, seq);
  // Count it as a lookup once the query has stood still for a moment (not on every keystroke).
  if (ids.length) histTimer = setTimeout(() => { if (seq === renderSeq && S.view === "dict") Hist.add(ids[0], q); }, 1500);
}

/* ---------- live Wiktionary ---------- */
const wikiCache = new Map();
let wikiTimer = 0, wikiAbort = null;

function setupWikt(titles, seq) {
  const box = $("#wikt");
  let cur = titles[0];
  const open = () => store.get("wiktOpen", true);
  const draw = () => {
    box.innerHTML = `<div class="wikt-head"><h4>${open() ? "▾" : "▸"} ${t("wiktLive")}</h4>
      <div class="alts">${titles.length > 1 ? titles.map((t) => `<button data-t="${esc(t)}" class="${t === cur ? "on" : ""}">${esc(t)}</button>`).join("") : ""}
      <a href="https://en.wiktionary.org/wiki/${encodeURIComponent(cur)}#Latin" target="_blank" rel="noopener" class="muted">${t("open")}</a></div></div>
      <div class="wbody" ${open() ? "" : "hidden"}><div class="muted">${t("loading")}</div></div>`;
    if (open()) loadWikt(cur, box.querySelector(".wbody"), seq);
  };
  box.onclick = (e) => {
    const b = e.target.closest(".alts button");
    if (b) { cur = b.dataset.t; draw(); return; }
    if (e.target.closest(".wikt-head") && !e.target.closest("a")) { store.set("wiktOpen", !open()); draw(); }
  };
  draw();
}

function loadWikt(title, el, seq) {
  clearTimeout(wikiTimer);
  if (wikiAbort) wikiAbort.abort();
  const show = (node) => { if (seq === renderSeq && el.isConnected) { localizeWikt(node); el.replaceChildren(node); } };
  if (wikiCache.has(title)) { show(wikiCache.get(title).cloneNode(true)); return; }
  wikiTimer = setTimeout(async () => {
    wikiAbort = new AbortController();
    const url = "https://en.wiktionary.org/w/api.php?action=parse&format=json&formatversion=2&origin=*&prop=text&redirects=1&disableeditsection=1&disabletoc=1&page=" + encodeURIComponent(title);
    try {
      const r = await fetch(url, { signal: wikiAbort.signal });
      const j = await r.json();
      let node;
      let keep = true; // messages aren't cached: their wording depends on the interface language
      if (j.error) { node = msg(j.error.code === "missingtitle" ? t("wiktMissing", title) : j.error.info); keep = false; }
      else { node = extractLatin(j.parse.text); if (!node) { node = msg(t("wiktNoLatin", title)); keep = false; } }
      if (keep) wikiCache.set(title, node);
      show(node.cloneNode(true));
    } catch (e) {
      if (e.name !== "AbortError") show(msg(t("wiktOffline")));
    }
  }, 350);
}
function msg(t) { const d = document.createElement("div"); d.className = "muted"; d.textContent = t; return d; }

function extractLatin(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const root = doc.querySelector(".mw-parser-output") || doc.body;
  const h = root.querySelector("#Latin");
  if (!h) return null;
  let start = h;
  while (start.parentElement && start.parentElement !== root) start = start.parentElement;
  const out = document.createElement("div");
  for (let n = start.nextSibling; n; n = n.nextSibling) {
    if (n.nodeType === 1 && (n.tagName === "H2" || n.classList.contains("mw-heading2"))) break;
    out.appendChild(document.importNode(n, true));
  }
  sanitize(out);
  collapseSections(out);
  return out;
}


// Fold long, rarely needed sections (descendants, references…) into <details>.
const FOLD = /^(Descendants|Derived terms|Related terms|References|Further reading|Anagrams|Translations|See also|Usage notes)\b/;
function collapseSections(root) {
  const isHeading = (n) => n.nodeType === 1 && (/^H[2-6]$/.test(n.tagName) || n.classList.contains("mw-heading"));
  for (const h of [...root.children].filter(isHeading)) {
    const name = h.textContent.trim();
    if (!FOLD.test(name)) continue;
    const det = document.createElement("details");
    det.className = "fold";
    const sum = document.createElement("summary");
    sum.textContent = name;
    det.appendChild(sum);
    while (h.nextSibling && !isHeading(h.nextSibling)) det.appendChild(h.nextSibling);
    h.replaceWith(det);
  }
}

function sanitize(root) {
  root.querySelectorAll("script,style,link,iframe,object,embed,noscript,meta,.mw-editsection,form,input,button").forEach((n) => n.remove());
  for (const el of root.querySelectorAll("*")) {
    for (const a of [...el.attributes]) {
      if (a.name.startsWith("on") || a.name === "style") el.removeAttribute(a.name);
    }
  }
  for (const a of root.querySelectorAll("a[href]")) {
    const href = a.getAttribute("href");
    const m = href.match(/^\/wiki\/([^#?]+)(#(.*))?$/);
    if (m) {
      const title = decodeURIComponent(m[1]).replace(/_/g, " ");
      if (!title.includes(":") && (!m[3] || m[3] === "Latin")) { a.setAttribute("href", "#q=" + encodeURIComponent(title)); continue; }
    }
    if (href.startsWith("#")) { a.removeAttribute("href"); continue; }
    const abs = href.startsWith("//") ? "https:" + href : href.startsWith("/") ? "https://en.wiktionary.org" + href : href;
    if (!/^https?:/i.test(abs)) { a.removeAttribute("href"); continue; }
    a.setAttribute("href", abs); a.target = "_blank"; a.rel = "noopener";
  }
  for (const el of root.querySelectorAll("[src],[srcset],[resource]")) {
    for (const at of ["src", "srcset"]) {
      const v = el.getAttribute(at);
      if (v) el.setAttribute(at, v.replace(/(^|,\s*)\/\//g, "$1https://"));
    }
  }
  for (const au of root.querySelectorAll("audio")) { au.controls = true; au.preload = "none"; }
}

/* ---------- events: dictionary ---------- */
let typeTimer = 0;
input.addEventListener("input", () => {
  clearTimeout(typeTimer);
  typeTimer = setTimeout(() => { S.q = input.value; S.w = ""; writeHash(false); render(); }, 120);
});
input.addEventListener("keydown", (e) => {
  if (e.key === "Enter") { clearTimeout(typeTimer); S.q = input.value; S.w = ""; writeHash(true); render(); }
  if (e.key === "ArrowDown") { const b = side.querySelector("button"); if (b) { e.preventDefault(); b.focus(); } }
});
side.addEventListener("keydown", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (e.key === "ArrowDown") { e.preventDefault(); (b.nextElementSibling?.tagName === "BUTTON" ? b.nextElementSibling : b.nextElementSibling?.nextElementSibling)?.focus(); }
  if (e.key === "ArrowUp") { e.preventDefault(); const p = b.previousElementSibling; (p?.tagName === "BUTTON" ? p : p?.previousElementSibling?.tagName === "BUTTON" ? p.previousElementSibling : input).focus(); }
});
side.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-term]"); if (!b) return;
  if (S.mode === "en") { S.w = b.dataset.reading; writeHash(true); render(); }
  else go(b.dataset.term);
  window.scrollTo({ top: 0, behavior: "smooth" });
});
detail.addEventListener("click", (e) => {
  const syn = e.target.closest('[data-sc-content$="-item"]');
  if (syn) { go(syn.textContent.trim()); return; }
  const k = e.target.closest("[data-go]");
  if (k) { input.value = k.dataset.go; go(k.dataset.go); }
});
for (const b of document.querySelectorAll(".mode-btn")) {
  b.addEventListener("click", () => {
    if (S.mode === b.dataset.mode) return;
    S.mode = b.dataset.mode; store.set("mode", S.mode); S.q = input.value; S.w = "";
    writeHash(true); sync(); input.focus();
  });
}
for (const b of document.querySelectorAll(".tab")) {
  b.addEventListener("click", () => { S.view = b.dataset.view; writeHash(true); sync(); if (S.view === "reader") openReader(); });
}
$("#lang").addEventListener("click", () => {
  LANG = LANG === "la" ? "en" : "la"; store.set("lang", LANG);
  applyStatic(); sync();
  if (S.view === "reader") openReader(); // re-label the colour legend and word tooltips
});
window.addEventListener("hashchange", applyHash);
window.addEventListener("popstate", applyHash);
function applyHash() {
  const h = readHash();
  S.view = h.view;
  if (h.view === "dict") { S.mode = h.mode; S.q = h.q; S.w = h.w; input.value = S.q; }
  sync();
  if (S.view === "reader") openReader();
}

/* ---------- reader ---------- */
const rIn = $("#reader-input"), rText = $("#reader-text"), pop = $("#pop");
rIn.value = store.get("reader", "");
function openReader() { rIn.value.trim() ? showReading() : editReading(); }
function editReading() { colorSeq++; rLegend.hidden = true; rText.hidden = true; rIn.hidden = false; $("#reader-done").hidden = false; $("#reader-edit").hidden = true; hidePop(); rIn.focus(); }
function showReading() {
  store.set("reader", rIn.value);
  const parts = rIn.value.split(/([\p{L}\p{M}]+)/u);
  rText.innerHTML = parts.map((p, i) => (i % 2 ? `<span class="tok">${esc(p)}</span>` : esc(p))).join("");
  rIn.hidden = true; rText.hidden = false; $("#reader-done").hidden = true; $("#reader-edit").hidden = false;
  rLegend.hidden = false;
  renderLegend();
  colorReading();
}
$("#reader-done").addEventListener("click", showReading);

/* ---------- reader: part-of-speech colours ---------- */
const rLegend = $("#reader-legend");
const POS_CAT = {
  v: "verb", n: "noun", name: "noun", adj: "adj", num: "adj", adv: "adv",
  pron: "pron", det: "pron", artic: "pron", prep: "prep", postp: "prep", "prep-phrase": "prep", conj: "conj",
};
const CATS = ["noun", "verb", "adj", "adv", "pron", "prep", "conj", "other"];
const catOf = (id) => POS_CAT[D.words[id][2].split(" ")[0]] || "other";
const posCache = new Map();

// Best guess at what part of speech a word in running text is. Forms like "amor" could be a noun
// or a form of amō: the commoner headword (by corpus rank) wins, and the others are kept as "also".
async function guessPos(word) {
  const tok = word.normalize("NFC");
  const upper = isUpper(tok), ck = tok.toLowerCase() + (upper ? "^" : "");
  if (posCache.has(ck)) return posCache.get(ck);
  const r = await lookupLatin(tok);
  let res = null;
  if (r && r.ids.size) {
    // The text's own macrons, if it has any, rule out readings with different ones (fātō ≠ fatō).
    const enc = r.enclitic ? r.enclitic.length - 1 : 0;
    const surf = (enc ? tok.slice(0, -enc) : tok).toLowerCase();
    const marked = stripMarks(surf) !== surf;
    const fits = (reading) => { const x = reading.normalize("NFC").toLowerCase(); return !marked || stripMarks(x) === x || x === surf; };
    const direct = new Set((D.map.get(norm(surf)) || []).filter((i) => fits(D.words[i][1])));
    const formsOf = (id) => r.forms.filter((f) => f.ids.includes(id) && fits(f.reading));
    const weight = (id) => {
      const fs = formsOf(id);
      if (!direct.has(id) && !fs.length) return 0;
      let w = ((D.count && D.count[id]) || 0) + 1;
      if (direct.has(id)) w *= 4;                                 // the word is already in dictionary form
      else w *= Math.max(...fs.map((f) => formWeight(f.desc)));    // rare forms (imperatives…) are less likely
      if (isUpper(D.words[id][0]) && !upper) w *= 0.02;            // lowercase word: hardly ever a name
      if (/\bptcpl\b/.test(D.words[id][2])) w *= 0.5;            // participle entries' counts run high
      return w + (D.words[id][4] || 0) * 1e-3;                     // tie-break: the fuller Wiktionary entry
    };
    let ids = [...r.ids], ws = ids.map(weight);
    if (!ws.some((w) => w > 0)) ws = ids.map(() => 1);
    const bi = ws.indexOf(Math.max(...ws)), best = ids[bi], cat = catOf(best);
    const also = [...new Set(ids.filter((_, i) => ws[i] >= ws[bi] / 10).map(catOf))].filter((c) => c !== cat);
    res = { cat, also };
  }
  posCache.set(ck, res);
  return res;
}
// How likely a form is to turn up in running text, from its description.
function formWeight(desc) {
  return Math.max(...desc.split("; ").map((d) => {
    const cases = d.match(/nominative|genitive|dative|accusative|ablative|vocative|locative/g) || [];
    // bare spelling-variant links ("se" listed as an old spelling of sī) are rarely the right reading
    if (/alternative|misspelling|abbreviation|obsolete|archaic|form-of/.test(d) && !cases.length && !/person|singular|plural|infinitive|participle/.test(d)) return 0.02;
    if (/imperative/.test(d)) return 0.15;
    if (/supine/.test(d)) return 0.3;
    if (cases.length && cases.every((c) => c === "vocative" || c === "locative")) return 0.3;
    return 1;
  }));
}

let colorSeq = 0;
async function colorReading() {
  const seq = ++colorSeq;
  const groups = new Map();
  for (const el of rText.querySelectorAll(".tok")) {
    const w = el.textContent;
    if (!groups.has(w)) groups.set(w, []);
    groups.get(w).push(el);
  }
  const words = [...groups.keys()];
  let next = 0;
  const worker = async () => {
    while (next < words.length) {
      const w = words[next++];
      let g = null;
      try { g = await guessPos(w); } catch { /* leave uncoloured */ }
      if (seq !== colorSeq) return;
      for (const el of groups.get(w)) {
        if (!g) { el.classList.add("unk"); el.title = t("notInDict"); continue; }
        el.classList.add("c-" + g.cat);
        el.classList.toggle("amb", g.also.length > 0);
        el.title = t("pos_" + g.cat) + (g.also.length ? " · " + t("alsoCould", g.also.map((c) => t("pos_" + c)).join(", ")) : "");
      }
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
}

function renderLegend() {
  const on = store.get("readerColors", true), focus = rText.dataset.focus || "";
  rText.classList.toggle("colored", on);
  rLegend.innerHTML = (on ? CATS.map((c) =>
    `<button class="leg ${focus === c ? "on" : ""}" data-cat="${c}" style="--c: var(--pos-${c})" aria-pressed="${focus === c}"><i></i>${esc(t("pos_" + c))}</button>`).join("")
    + `<span class="leg-hint">${esc(t("legendHint"))}</span>` : "")
    + `<button class="leg leg-toggle ${on ? "" : "off"}" data-toggle title="${esc(t("colorsTip"))}" aria-pressed="${on}">${esc(t(on ? "colorsOff" : "colorsOn"))}</button>`;
}
rLegend.addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.toggle !== undefined) {
    store.set("readerColors", !store.get("readerColors", true));
    delete rText.dataset.focus;
  } else {
    // show only this kind of word; click again to show all
    if (rText.dataset.focus === b.dataset.cat) delete rText.dataset.focus;
    else rText.dataset.focus = b.dataset.cat;
  }
  renderLegend();
});
$("#reader-edit").addEventListener("click", editReading);
rIn.addEventListener("input", () => store.set("reader", rIn.value));

let popSeq = 0;
rText.addEventListener("click", async (e) => {
  const tok = e.target.closest(".tok"); if (!tok) return;
  rText.querySelectorAll(".tok.sel").forEach((x) => x.classList.remove("sel"));
  tok.classList.add("sel");
  const seq = ++popSeq;
  const word = tok.textContent;
  const r = await lookupLatin(word);
  if (seq !== popSeq) return;
  let html = "";
  if (!r || !r.ids.size) {
    tok.classList.add("unk");
    html = `<div class="pe"><div class="pw">${esc(word)}</div><div class="pg">${t("notInDict")}</div></div>`;
  } else {
    if (r.enclitic) html += `<div class="pf">${esc(r.stem)} + ${r.enclitic}</div>`;
    Hist.add([...r.ids][0], word);
    for (const id of [...r.ids].slice(0, 5)) {
      const [term, reading, tags, gloss] = D.words[id];
      const f = r.forms.filter((x) => x.ids.includes(id)).map((x) => `${esc(x.reading)}: ${esc(trDesc(x.desc))}`);
      html += `<div class="pe"><div class="pw">${esc(reading)} <span class="chip pos c-${catOf(id)}">${esc(posLabel(tags))}</span>${levelChip(id)}</div>${f.length ? `<div class="pf">${f.join("<br>")}</div>` : ""}<div class="pg">${esc(gloss)}</div></div>`;
    }
  }
  html += `<a class="open" href="#q=${encodeURIComponent(word)}">${t("fullEntry")}</a>`;
  pop.innerHTML = html;
  pop.hidden = false;
  const b = tok.getBoundingClientRect();
  const w = pop.offsetWidth;
  pop.style.left = Math.max(16, Math.min(window.scrollX + b.left, window.scrollX + document.documentElement.clientWidth - w - 16)) + "px";
  pop.style.top = window.scrollY + b.bottom + 6 + "px";
});
function hidePop() { pop.hidden = true; rText.querySelectorAll(".tok.sel").forEach((x) => x.classList.remove("sel")); }
document.addEventListener("click", (e) => { if (!pop.hidden && !e.target.closest(".pop,.tok")) hidePop(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") hidePop(); });
pop.addEventListener("click", (e) => { if (e.target.closest("a.open")) hidePop(); });

/* ---------- boot ---------- */
(async () => {
  applyStatic();
  status.textContent = t("loadingDict");
  detail.innerHTML = `<div class="card empty">${t("loadingDict")}</div>`;
  try {
    await loadData();
    status.textContent = "";
    applyHash();
  } catch (e) {
    detail.innerHTML = `<div class="card empty"><div class="big">${t("loadFailBig")}</div><p>${t("loadFail")}</p><p class="muted">${esc(e.message)}</p></div>`;
    status.textContent = "";
  }
})();
