/* Browser check: does tagger.js tag exactly like tools/hmm.py?

   1. python tools/bench.py --ship     writes data/pos.json and data/freq.json, plus tools/work/check.json:
                                       hmm.py's guess for every word of 240 test sentences, from that same model
   2. serve the repo folder            python -m http.server 8770
      and open                         http://localhost:8770/#reader
   3. paste this whole file into the browser console. It should end with  same: 2928 of 2928.
      Headless (Playwright):           page.goto(url); await page.evaluate(<this file's text>)

   If tools/work isn't where the check file is, change CHECK below (it is fetched from the served folder). */
(async () => {
  const CHECK = "tools/work/check.json";
  for (let i = 0; i < 100 && typeof D === "undefined"; i++) await new Promise((r) => setTimeout(r, 100)); // app still loading
  const ref = await fetch(CHECK, { cache: "no-cache" }).then((r) => r.json());
  const t0 = performance.now();
  const res = await Tagger.tag(ref.map((x) => x[0]));
  const ms = Math.round(performance.now() - t0);
  let same = 0, total = 0;
  const diff = [];
  ref.forEach(([words, py], i) => words.forEach((w, j) => {
    const js = res[i][j] ? res[i][j].cat : null;
    total++;
    if (js === py[j]) same++;
    else diff.push(`${w} (sentence ${i}): python ${py[j]}, browser ${js}`);
  }));
  const report = `same: ${same} of ${total} (${ms} ms)` + (diff.length ? "\n" + diff.slice(0, 30).join("\n") : "");
  console.log(report);
  return report;
})();
