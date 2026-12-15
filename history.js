"use strict";
/* Lookup history, kept in this browser/app's local storage. Loaded after app.js. */

const Hist = {
  list: store.get("hist", []),
  save() { store.set("hist", this.list); },
  add(id, q) {
    const w = D.words[id]; if (!w) return;
    const i = this.list.findIndex((h) => h.w === w[1]);
    const now = Date.now();
    if (i === 0 && now - this.list[0].t < 5 * 60 * 1000) { this.list[0].t = now; this.save(); return; } // same word again right away
    const h = i >= 0 ? this.list.splice(i, 1)[0] : { w: w[1], term: w[0], n: 0 };
    h.n++; h.t = now; h.q = stripMarks(cleanQuery(q));
    this.list.unshift(h);
    if (this.list.length > 3000) this.list.length = 3000;
    this.save();
  },
};

function when(ts) {
  const d = new Date(ts), day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(new Date()) - day(d)) / 86400000);
  const hm = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (diff === 0) return `${t("today")} ${hm}`;
  if (diff === 1) return `${t("yesterday")} ${hm}`;
  return d.toLocaleDateString();
}

function renderHistory() {
  const box = $("#history"), sort = store.get("histSort", "recent");
  const items = [...Hist.list];
  if (sort === "most") items.sort((a, b) => b.n - a.n || b.t - a.t);
  let html = `<div class="hist-head"><h2>${t("histTitle")} <span class="muted">${items.length ? t("histCount", items.length.toLocaleString()) : ""}</span></h2>
    <div class="hist-actions"><button class="mode-btn ${sort === "recent" ? "active" : ""}" data-sort="recent">${t("histRecent")}</button>
    <button class="mode-btn ${sort === "most" ? "active" : ""}" data-sort="most">${t("histMost")}</button>
    ${items.length ? `<button class="btn" data-clear>${t("histClear")}</button>` : ""}</div></div>`;
  if (!items.length) html += `<div class="card empty">${t("histEmpty")}</div>`;
  else {
    html += `<div class="card hist-list">` + items.map((h) => {
      const id = (D.map.get(norm(h.term)) || []).find((i) => D.words[i][1] === h.w);
      const w = id === undefined ? null : D.words[id];
      return `<div class="hrow"><a class="hmain" href="#q=${encodeURIComponent(h.term)}">
        <span class="hw2">${id === undefined ? "" : levelDot(id)}${esc(h.w)}</span>${w ? `<span class="p">${esc(posLabel(w[2]))}</span>` : ""}
        ${h.q && norm(h.q) !== norm(h.term) ? `<span class="hq">← ${esc(h.q)}</span>` : ""}
        <span class="g">${w ? esc(w[3]) : ""}</span></a>
        <span class="hmeta">${h.n > 1 ? esc(t("histTimes", h.n)) + " · " : ""}${esc(when(h.t))}</span>
        <button class="hdel" data-del="${esc(h.w)}" title="${esc(t("histRemove"))}" aria-label="${esc(t("histRemove"))}">×</button></div>`;
    }).join("") + `</div>`;
  }
  box.innerHTML = html;
}

$("#history").addEventListener("click", (e) => {
  const s = e.target.closest("[data-sort]"), d = e.target.closest("[data-del]");
  if (s) { store.set("histSort", s.dataset.sort); renderHistory(); }
  else if (d) { Hist.list = Hist.list.filter((h) => h.w !== d.dataset.del); Hist.save(); renderHistory(); }
  else if (e.target.closest("[data-clear]") && confirm(t("histClearAsk"))) { Hist.list = []; Hist.save(); renderHistory(); }
});
