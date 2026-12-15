"use strict";
/* Interface language (English / Latin). Loaded before app.js. */

const I18N = {
  en: {
    tabDict: "Dictionary", tabReader: "Reader", tabHistory: "History", langBtn: "Latine", langTip: "Switch the interface to Latin",
    modeLa: "Latin → English", modeEn: "English → Latin",
    phLa: "Type a Latin word or any inflected form: amāvērunt, rēgibus, puellae…", phEn: "Type an English word: love, war, river…",
    matches: "Matches", startsWith: "Headwords starting “{0}”", latinFor: "Latin words for “{0}”", noGloss: "No glosses contain “{0}”.",
    formOfHead: "Form of", formOf: "{0} of", enclitic: "Read as <b>{0}</b> + enclitic <b>{1}</b>.",
    emptyBig: "Quaere verbum", emptyText: "{0} headwords and {1} inflected forms from Wiktionary, with the live Wiktionary page alongside.", tryIt: "Try",
    nothingBig: "Nihil inventum", nothingText: "“{0}” isn't in the offline dictionary. Checking Wiktionary below.",
    wiktLive: "Wiktionary · live", open: "open ↗", loading: "Loading…", wiktMissing: "Wiktionary has no page “{0}”.",
    wiktNoLatin: "Wiktionary's “{0}” page has no Latin section.", wiktOffline: "Couldn't reach Wiktionary (are you offline?). Offline entries above still work.",
    readerHint: "Paste Latin text, then click any word to look it up.", readerEdit: "Edit text", readerRead: "Read",
    notInDict: "Not in the offline dictionary.", fullEntry: "Full entry and Wiktionary →",
    lv1: "Elementary", lv2: "Intermediate", lv3: "Advanced",
    pos_noun: "Noun", pos_verb: "Verb", pos_adj: "Adjective", pos_adv: "Adverb", pos_pron: "Pronoun",
    pos_prep: "Preposition", pos_conj: "Conjunction", pos_other: "Other",
    legendHint: "Click a colour to show only that kind of word. Dashed underline: could also be another kind.",
    alsoCould: "could also be: {0}", colorsOn: "Show colours", colorsOff: "Hide colours", colorsTip: "Colour words by part of speech",
    prefsTip: "Text size and font", textSize: "Text size", smaller: "Smaller text", larger: "Larger text",
    fontLatin: "Font for Latin text", fontUi: "Font for menus and definitions",
    grpSerif: "Book style (serif)", grpSans: "Plain style (sans-serif)", grpSystem: "Already on this computer (work offline)",
    fontDefault: "default", easyRead: "easy to read",
    fontsHint: "Fonts that aren't on your computer are fetched from Google Fonts the first time you pick them, so they need the internet. Without it, a similar built-in font is shown.",
    keysHint: "Shortcuts: Ctrl + bigger, Ctrl − smaller, Ctrl 0 back to 100%.", resetPrefs: "Reset", done: "Done",
    rankTip: "Number {0} of {1} words ranked by how often they occur in the Latin Library corpus", rankNone: "Not found in the Latin Library corpus",
    histTitle: "Lookup history", histRecent: "Most recent", histMost: "Most looked up", histClear: "Clear history", histClearAsk: "Delete your whole lookup history?",
    histEmpty: "No lookups yet. Words you look up in the dictionary or the reader appear here.", histTimes: "looked up {0}×", histRemove: "Remove from history",
    today: "today", yesterday: "yesterday", histCount: "{0} words",
    loadingDict: "Loading dictionary…", loadFailBig: "Couldn't load the data", loadFail: "Open this through <code>Lexicon Latinum.exe</code> or <code>start.bat</code>, not by double-clicking index.html.",
    grammar: "Grammar", etymology: "Etymology", example: "{0} example", examples: "{0} examples", synonyms: "Synonyms", antonyms: "Antonyms",
    footer: 'Offline entries: <a href="https://github.com/yomidevs/wiktionary-to-yomitan" target="_blank" rel="noopener">wty-la-en</a> (Wiktionary via <a href="https://kaikki.org/" target="_blank" rel="noopener">Kaikki</a>) · Live entries: <a href="https://en.wiktionary.org/" target="_blank" rel="noopener">en.wiktionary.org</a> · Word ranks: <a href="https://github.com/cltk/lat_text_latin_library" target="_blank" rel="noopener">The Latin Library</a> · Text CC BY-SA 4.0',
  },
  la: {
    tabDict: "Lexicon", tabReader: "Lector", tabHistory: "Historia", langBtn: "English", langTip: "Interfaciem Anglice exhibe",
    modeLa: "Latine → Anglice", modeEn: "Anglice → Latine",
    phLa: "Scribe verbum Latinum vel formam quamlibet: amāvērunt, rēgibus, puellae…", phEn: "Scribe verbum Anglicum: love, war, river…",
    matches: "Inventa", startsWith: "Lemmata a “{0}” incipientia", latinFor: "Verba Latina pro “{0}”", noGloss: "Nulla interpretatio “{0}” continet.",
    formOfHead: "Forma", formOf: "{0} vocabuli", enclitic: "Legitur <b>{0}</b> + encliticum <b>{1}</b>.",
    emptyBig: "Quaere verbum", emptyText: "{0} lemmata et {1} formae flexae e Victionario, cum pagina Victionarii viva.", tryIt: "Tempta",
    nothingBig: "Nihil inventum", nothingText: "“{0}” in lexico non est. Victionarium infra consulitur.",
    wiktLive: "Victionarium · vivum", open: "aperi ↗", loading: "Oneratur…", wiktMissing: "Victionarium paginam “{0}” non habet.",
    wiktNoLatin: "Pagina “{0}” Victionarii partem Latinam non habet.", wiktOffline: "Victionarium adiri non potuit (num sine rete es?). Lemmata superiora tamen valent.",
    readerHint: "Insere textum Latinum, deinde verbum quodlibet preme ut inspicias.", readerEdit: "Textum muta", readerRead: "Lege",
    notInDict: "In lexico non est.", fullEntry: "Lemma plenum et Victionarium →",
    lv1: "Elementarium", lv2: "Medium", lv3: "Provectum",
    pos_noun: "Nomen", pos_verb: "Verbum", pos_adj: "Adiectivum", pos_adv: "Adverbium", pos_pron: "Pronomen",
    pos_prep: "Praepositio", pos_conj: "Coniunctio", pos_other: "Cetera",
    legendHint: "Preme colorem ut solum id genus verborum videas. Linea interrupta: fortasse aliud genus.",
    alsoCould: "fortasse etiam: {0}", colorsOn: "Colores ostende", colorsOff: "Colores cela", colorsTip: "Verba secundum partes orationis colora",
    prefsTip: "Magnitudo et forma litterarum", textSize: "Magnitudo litterarum", smaller: "Litterae minores", larger: "Litterae maiores",
    fontLatin: "Forma litterarum Latinarum", fontUi: "Forma litterarum ceterarum",
    grpSerif: "Typi librarii (serif)", grpSans: "Typi simplices (sans-serif)", grpSystem: "Iam in hoc computatro (sine interrete)",
    fontDefault: "praefinitum", easyRead: "facile lectu",
    fontsHint: "Typi qui in computatro non sunt primum e Google Fonts petuntur, itaque interrete opus est. Sine eo typus similis ostenditur.",
    keysHint: "Compendia: Ctrl + maiores, Ctrl − minores, Ctrl 0 ad 100% redit.", resetPrefs: "Restitue", done: "Factum",
    rankTip: "Locus {0} inter {1} verba secundum frequentiam in corpore Bibliothecae Latinae", rankNone: "In corpore Bibliothecae Latinae non invenitur",
    histTitle: "Verba quaesita", histRecent: "Recentissima", histMost: "Saepissime quaesita", histClear: "Dele historiam", histClearAsk: "Visne totam historiam delere?",
    histEmpty: "Nihil adhuc quaesitum. Verba quae in lexico vel lectore quaesiveris hic apparebunt.", histTimes: "{0}× quaesitum", histRemove: "Ex historia remove",
    today: "hodie", yesterday: "heri", histCount: "{0} verba",
    loadingDict: "Lexicon oneratur…", loadFailBig: "Data onerari non potuerunt", loadFail: "Aperi per <code>Lexicon Latinum.exe</code> vel <code>start.bat</code>, non ipsum index.html.",
    grammar: "Grammatica", etymology: "Etymologia", example: "{0} exemplum", examples: "{0} exempla", synonyms: "Synonyma", antonyms: "Antonyma",
    footer: 'Lemmata: <a href="https://github.com/yomidevs/wiktionary-to-yomitan" target="_blank" rel="noopener">wty-la-en</a> (Victionarium per <a href="https://kaikki.org/" target="_blank" rel="noopener">Kaikki</a>) · Paginae vivae: <a href="https://en.wiktionary.org/" target="_blank" rel="noopener">en.wiktionary.org</a> · Frequentia verborum: <a href="https://github.com/cltk/lat_text_latin_library" target="_blank" rel="noopener">Bibliotheca Latina</a> · Textus CC BY-SA 4.0',
  },
};

let LANG = "en";
try { if (JSON.parse(localStorage.getItem("ll.lang")) === "la") LANG = "la"; } catch { /* ignore */ }

function t(k, ...a) {
  let str = I18N[LANG][k] ?? I18N.en[k] ?? k;
  a.forEach((v, i) => { str = str.replaceAll(`{${i}}`, v); });
  return str;
}
function applyStatic() {
  document.documentElement.lang = LANG;
  for (const el of document.querySelectorAll("[data-i18n]")) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll("[data-i18n-title]")) el.title = t(el.dataset.i18nTitle);
  document.querySelector("#foot").innerHTML = t("footer");
}

/* Part-of-speech and grammar chips */
const LABELS_LA = {
  n: "nomen", v: "verbum", adj: "adiectivum", adv: "adverbium", name: "nomen proprium", suf: "suffixum", pref: "praefixum",
  phrase: "locutio", num: "numerale", pron: "pronomen", intj: "interiectio", conj: "coniunctio", prep: "praepositio",
  postp: "postpositio", det: "determinativum", ptcl: "particula", prov: "proverbium", char: "littera", artic: "articulus",
  "prep-phrase": "locutio praepositionalis", masc: "masculinum", fem: "femininum", neut: "neutrum", sg: "singulare",
  pl: "plurale", ptcpl: "participium", vt: "transitivum", vi: "intransitivum", reltnl: "relativum", "not-comp": "sine gradibus",
  "decl-1": "decl. I", "decl-2": "decl. II", "decl-3": "decl. III", "decl-4": "decl. IV", "decl-5": "decl. V",
};

/* Grammatical terms in form descriptions ("genitive plural" → "genetivus pluralis") */
const GRAM_LA = {
  nominative: "nominativus", genitive: "genetivus", dative: "dativus", accusative: "accusativus", ablative: "ablativus",
  vocative: "vocativus", locative: "locativus", singular: "singularis", plural: "pluralis", masculine: "masculini",
  feminine: "feminini", neuter: "neutrius", "first-person": "persona prima", "second-person": "persona secunda",
  "third-person": "persona tertia", present: "praesentis", imperfect: "imperfecti", future: "futuri", perfect: "perfecti",
  pluperfect: "plusquamperfecti", active: "activi", passive: "passivi", indicative: "indicativi", subjunctive: "coniunctivi",
  imperative: "imperativi", infinitive: "infinitivus", participle: "participium", gerund: "gerundium", gerundive: "gerundivum",
  supine: "supinum", comparative: "comparativus", superlative: "superlativus", positive: "positivus", degree: "gradus",
  alternative: "forma alia", archaic: "priscum", poetic: "poeticum", contracted: "contractum", form: "forma", of: "", and: "et",
};
function trDesc(d) {
  if (LANG !== "la") return d;
  return d.replace(/[A-Za-z]+(-[A-Za-z]+)*/g, (w) => GRAM_LA[w.toLowerCase()] ?? w).replace(/ {2,}/g, " ").trim();
}

/* Section names on the live Wiktionary page */
const WIKT_LA = {
  "Etymology": "Etymologia", "Pronunciation": "Appellatio", "Noun": "Nomen substantivum", "Verb": "Verbum", "Adjective": "Adiectivum",
  "Adverb": "Adverbium", "Participle": "Participium", "Pronoun": "Pronomen", "Preposition": "Praepositio", "Conjunction": "Coniunctio",
  "Interjection": "Interiectio", "Numeral": "Numerale", "Proper noun": "Nomen proprium", "Determiner": "Determinativum",
  "Particle": "Particula", "Suffix": "Suffixum", "Prefix": "Praefixum", "Phrase": "Locutio", "Proverb": "Proverbium", "Letter": "Littera",
  "Declension": "Declinatio", "Conjugation": "Coniugatio", "Inflection": "Flexio", "Derived terms": "Derivata", "Related terms": "Cognata",
  "Descendants": "Progenies", "References": "Fontes", "Further reading": "Plura legenda", "Usage notes": "Notae de usu",
  "Alternative forms": "Formae aliae", "See also": "Vide etiam", "Synonyms": "Synonyma", "Antonyms": "Antonyma", "Anagrams": "Anagrammata",
  "Quotations": "Loci", "Gerund": "Gerundium", "Coordinate terms": "Coordinata", "Hypernyms": "Hyperonyma", "Hyponyms": "Hyponyma",
};
function localizeWikt(root) {
  for (const h of root.querySelectorAll("h3,h4,h5,h6,details.fold>summary")) {
    const en = h.dataset.en || (h.dataset.en = h.textContent.trim());
    const m = en.match(/^(.*?)(\s+\d+)?$/);
    h.textContent = LANG === "la" && WIKT_LA[m[1]] ? WIKT_LA[m[1]] + (m[2] || "") : en;
  }
}
/* "Grammar", "3 examples", "Synonyms" inside offline entries */
function localizeBody(root) {
  if (LANG !== "la") return;
  for (const el of root.querySelectorAll('[data-sc-content="summary-entry"],[data-sc-content$="-label"]')) {
    const x = el.textContent.trim(), m = x.match(/^(\d+) examples?$/);
    if (m) el.textContent = t(m[1] === "1" ? "example" : "examples", m[1]);
    else if (I18N.la[x.toLowerCase()]) el.textContent = I18N.la[x.toLowerCase()];
  }
}
