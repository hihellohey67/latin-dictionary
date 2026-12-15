"use strict";
/* Text size and fonts. Loaded in <head>, so the saved choice is applied before the page is drawn.
   Every font-size in style.css is multiplied by --fs; the fonts are the --serif (Latin text) and
   --sans (menus, definitions) variables. */
const Prefs = (() => {
  const get = (k, d) => { try { const v = localStorage.getItem("ll." + k); return v === null ? d : JSON.parse(v); } catch { return d; } };
  const set = (k, v) => { try { localStorage.setItem("ll." + k, JSON.stringify(v)); } catch { /* ignore */ } };

  const SERIF = 'Georgia, "Times New Roman", serif', SANS = 'system-ui, "Segoe UI", sans-serif';
  // g = Google Fonts axes; those fonts are fetched the first time they're picked (needs the internet).
  // All of them have the Latin Extended range, so macrons (ā ē ī ō ū ȳ) and breves show properly.
  const FONTS = [
    { id: "garamond", group: "serif", name: "EB Garamond", g: "ital,wght@0,400;0,600;1,400" },
    { id: "gentium", group: "serif", name: "Gentium Book Plus", g: "ital,wght@0,400;0,700;1,400" },
    { id: "literata", group: "serif", name: "Literata", g: "ital,wght@0,400;0,600;1,400" },
    { id: "alegreya", group: "serif", name: "Alegreya", g: "ital,wght@0,400;0,600;1,400" },
    { id: "cardo", group: "serif", name: "Cardo", g: "ital,wght@0,400;0,700;1,400" },
    { id: "sourceserif", group: "serif", name: "Source Serif 4", g: "ital,wght@0,400;0,600;1,400" },
    { id: "inter", group: "sans", name: "Inter", g: "wght@400;500;600" },
    { id: "atkinson", group: "sans", name: "Atkinson Hyperlegible", g: "ital,wght@0,400;0,700;1,400", note: "easyRead" },
    { id: "lexend", group: "sans", name: "Lexend", g: "wght@400;500;600", note: "easyRead" },
    { id: "notosans", group: "sans", name: "Noto Sans", g: "ital,wght@0,400;0,500;0,600;1,400" },
    { id: "georgia", group: "system", name: "Georgia", stack: SERIF },
    { id: "palatino", group: "system", name: "Palatino Linotype", stack: '"Palatino Linotype", Palatino, "Book Antiqua", ' + SERIF },
    { id: "times", group: "system", name: "Times New Roman", stack: '"Times New Roman", Times, serif' },
    { id: "segoe", group: "system", name: "Segoe UI", stack: '"Segoe UI", system-ui, sans-serif' },
    { id: "verdana", group: "system", name: "Verdana", stack: "Verdana, Geneva, sans-serif" },
  ];
  for (const f of FONTS) if (!f.stack) f.stack = `"${f.name}", ${f.group === "serif" ? SERIF : SANS}`;
  FONTS.find((f) => f.id === "garamond").stack = '"EB Garamond", Garamond, ' + SERIF;
  const GROUPS = [["serif", "grpSerif"], ["sans", "grpSans"], ["system", "grpSystem"]];
  const DEF = { latin: "garamond", ui: "inter", size: 1 };
  const MIN = 0.8, MAX = 2;
  const byId = (id, d) => FONTS.find((f) => f.id === id) || FONTS.find((f) => f.id === d);
  const clampSize = (x) => Math.min(MAX, Math.max(MIN, Math.round((Number(x) || 1) * 10) / 10));

  let size = clampSize(get("textSize", DEF.size));
  let latin = byId(get("fontLatin", DEF.latin), DEF.latin).id;
  let ui = byId(get("fontUi", DEF.ui), DEF.ui).id;

  const loaded = new Set(["garamond", "inter"]); // index.html already links these two
  function load(f) {
    if (!f.g || loaded.has(f.id)) return;
    loaded.add(f.id);
    const l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = `https://fonts.googleapis.com/css2?family=${f.name.replaceAll(" ", "+")}:${f.g}&display=swap`;
    document.head.appendChild(l);
  }

  function apply() {
    const s = document.documentElement.style, fl = byId(latin), fu = byId(ui);
    s.setProperty("--fs", String(size));
    s.setProperty("--serif", fl.stack);
    s.setProperty("--sans", fu.stack);
    load(fl); load(fu);
  }
  apply();

  /* ---------- the settings panel ---------- */
  const T = (k) => (typeof t === "function" ? t(k) : k);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  let btn, panel;

  function setSize(x) {
    size = clampSize(x); set("textSize", size); apply();
    if (panel && !panel.hidden) {
      panel.querySelector("input[type=range]").value = size;
      panel.querySelector("output").textContent = Math.round(size * 100) + "%";
      place();
    }
  }
  const step = (d) => setSize(size + d * 0.1);

  function options(slot, cur) {
    return GROUPS.map(([g, label]) => `<optgroup label="${esc(T(label))}">`
      + FONTS.filter((f) => f.group === g).map((f) => {
        const extra = f.id === DEF[slot] ? T("fontDefault") : f.note ? T(f.note) : "";
        return `<option value="${f.id}"${f.id === cur ? " selected" : ""}>${esc(f.name)}${extra ? " — " + esc(extra) : ""}</option>`;
      }).join("") + "</optgroup>").join("");
  }

  function render() {
    panel.innerHTML = `
      <div class="prefs-sec">
        <span class="prefs-h" id="prefs-size">${esc(T("textSize"))}</span>
        <div class="size-row">
          <button class="sz smaller" data-step="-1" title="${esc(T("smaller"))}" aria-label="${esc(T("smaller"))}">A</button>
          <input type="range" min="${MIN}" max="${MAX}" step="0.1" value="${size}" aria-labelledby="prefs-size">
          <button class="sz larger" data-step="1" title="${esc(T("larger"))}" aria-label="${esc(T("larger"))}">A</button>
          <output>${Math.round(size * 100)}%</output>
        </div>
      </div>
      <label class="prefs-sec"><span class="prefs-h">${esc(T("fontLatin"))}</span><select data-slot="latin">${options("latin", latin)}</select></label>
      <p class="sample" lang="la">Gallia est omnis dīvīsa in partēs trēs, quārum ūnam incolunt Belgae.</p>
      <label class="prefs-sec"><span class="prefs-h">${esc(T("fontUi"))}</span><select data-slot="ui">${options("ui", ui)}</select></label>
      <p class="note">${esc(T("fontsHint"))}</p>
      <p class="note">${esc(T("keysHint"))}</p>
      <div class="prefs-foot"><button class="btn" data-reset>${esc(T("resetPrefs"))}</button><button class="btn primary" data-close>${esc(T("done"))}</button></div>`;
  }

  // Under the Aa button, kept inside the window.
  function place() {
    const r = btn.getBoundingClientRect(), w = panel.offsetWidth;
    const left = Math.max(16, Math.min(r.right - w, document.documentElement.clientWidth - w - 16));
    panel.style.left = left + window.scrollX + "px";
    panel.style.top = r.bottom + window.scrollY + 8 + "px";
  }
  function open() {
    render(); panel.hidden = false; btn.setAttribute("aria-expanded", "true"); place();
    panel.querySelector("input[type=range]").focus();
  }
  function close(refocus) {
    if (panel.hidden) return;
    panel.hidden = true; btn.setAttribute("aria-expanded", "false");
    if (refocus) btn.focus();
  }

  document.addEventListener("DOMContentLoaded", () => {
    btn = document.getElementById("prefs-btn");
    panel = document.getElementById("prefs");
    btn.addEventListener("click", () => (panel.hidden ? open() : close()));
    panel.addEventListener("input", (e) => { if (e.target.type === "range") setSize(e.target.value); });
    panel.addEventListener("change", (e) => {
      const slot = e.target.dataset.slot; if (!slot) return;
      if (slot === "latin") { latin = e.target.value; set("fontLatin", latin); }
      else { ui = e.target.value; set("fontUi", ui); }
      apply(); place();
    });
    panel.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.step) step(Number(b.dataset.step));
      else if (b.dataset.close !== undefined) close(true);
      else if (b.dataset.reset !== undefined) {
        latin = DEF.latin; ui = DEF.ui; set("fontLatin", latin); set("fontUi", ui);
        setSize(DEF.size); render(); place();
      }
    });
    document.addEventListener("pointerdown", (e) => {
      if (!panel.hidden && !panel.contains(e.target) && !btn.contains(e.target)) close();
    });
    window.addEventListener("resize", () => { if (!panel.hidden) place(); });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !panel.hidden) { close(true); return; }
      // Ctrl + / Ctrl − / Ctrl 0, like browser zoom but for the text only
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      if (e.key === "=" || e.key === "+" || e.code === "NumpadAdd") { e.preventDefault(); step(1); }
      else if (e.key === "-" || e.key === "_" || e.code === "NumpadSubtract") { e.preventDefault(); step(-1); }
      else if (e.key === "0" || e.code === "Numpad0") { e.preventDefault(); setSize(1); }
    });
  });

  return { FONTS, get size() { return size; } };
})();
