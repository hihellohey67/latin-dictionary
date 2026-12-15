"""The fixed benchmark for the Reader's part-of-speech guesser, and the recipe for the shipped model.

python tools/bench.py                  dev sets: use these while you work
python tools/bench.py --test           test sets: report these once, at the end
python tools/bench.py ... alpha=1      any key=value is passed on to tools/hmm.py (try a setting)
python tools/bench.py --verbose conf=40   also show hmm.py's own output, here with the 40 commonest mistakes
python tools/bench.py --clean-freq     recount tools/bench/freq_clean.json (needs fetch_data.py --corpus)
python tools/bench.py --ship           rebuild data/pos.json, data/freq.json (needs the corpus) and
                                       tools/work/check.json for the browser check (tools/jscheck.js)
--work=DIR                             where fetch_data.py put things (default tools/work)

Three test sets, each scored on words whose spelling the dictionary allows more than one kind of word for:
  unseen   Perseus treebank (Vergil, Ovid, Cicero, Sallust…), with all of Perseus left out of the model
  PROIEL   held-out PROIEL sentences (Caesar, Cicero, Vulgate…)
  CIRCSE   held-out CIRCSE sentences (Seneca)
The headline is the mean ambiguous-word accuracy over the three.

Nothing evaluated may have been seen in training. That includes the corpus counts: data/freq.json is built
with a word table from every treebank split, so it can't be used for scoring. tools/bench/freq_clean.json
was counted with a table from the PROIEL and CIRCSE train splits only.
"""
import glob
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
PY = sys.executable

# The shipped model's settings. data/pos.json records them in "p"; tagger.js reads them from there.
PARAMS = ["beta=0.5", "direct=2", "ptcpl=0.5", "alpha=0.75", "lexk=1", "lexmin=3", "llct=0", "tau=0.15", "trimin=3", "order=3"]
TRAIN = ["la_proiel-ud-train.conllu", "la_perseus-ud-train.conllu", "la_circse-ud-train.conllu"]
CLEAN_FREQ = os.path.join(HERE, "bench", "freq_clean.json")

SETS = {  # label: (run, dev file, test file)
    "unseen (Perseus)": ("unseen", "la_perseus-ud-train.conllu", "la_perseus-ud-test.conllu"),
    "PROIEL": ("indomain", "la_proiel-ud-dev.conllu", "la_proiel-ud-test.conllu"),
    "CIRCSE": ("indomain", "la_circse-ud-dev.conllu", "la_circse-ud-test.conllu"),
}


def hmm(tb, args):
    cmd = [PY, os.path.join(HERE, "hmm.py"), ROOT, tb] + args
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf8")
    if r.returncode:
        sys.exit(r.stdout + r.stderr)
    return r.stdout


def corpus(work):
    found = glob.glob(os.path.join(work, "corpus", "lat_text_latin_library-*"))
    if not found:
        sys.exit("no corpus: run python tools/fetch_data.py --corpus")
    return found[0]


def freq_py(work, pos, out):
    r = subprocess.run([PY, os.path.join(ROOT, "freq.py"), corpus(work), f"--pos={pos}", f"--out={out}"],
                       cwd=ROOT, capture_output=True, text=True, encoding="utf8")
    if r.returncode:
        sys.exit(r.stdout + r.stderr)


def bench(work, test, extra, verbose):
    col = 2 if test else 1
    stats = {}
    for run in ("unseen", "indomain"):
        files = [v[col] for v in SETS.values() if v[0] == run]
        out = os.path.join(work, f"stats_{run}.json")
        args = PARAMS + [f"freq={CLEAN_FREQ}", "lexfiles=" + ",".join(TRAIN), "tests=" + ",".join(files), f"stats={out}"]
        if run == "unseen":
            args.append("exclude=perseus")
        text = hmm(os.path.join(work, "treebanks"), args + extra)
        if verbose:
            print(text)
        stats.update(json.load(open(out, encoding="utf8")))
    print(f"{'test' if test else 'dev'} sets   " + " ".join(extra))
    print(f"{'set':18} {'words':>6} {'ambig':>6} {'ambig acc':>10} {'all acc':>8} {'underlined':>11} {'wrong, no line':>15}")
    heads = []
    for label, v in SETS.items():
        st = stats[v[col]]
        f, a = st["found"], st["amb"]
        heads.append(st["amb_new_ok"] / a)
        print(f"{label:18} {f:6d} {a:6d} {st['amb_new_ok'] / a:10.2%} {st['new_ok'] / f:8.2%} "
              f"{st['flagged'] / f:11.2%} {st['wrong_unflagged'] / f:15.2%}")
    print(f"headline (mean ambiguous-word accuracy): {sum(heads) / len(heads):.2%}")


def main():
    args = sys.argv[1:]
    work = next((a[7:] for a in args if a.startswith("--work=")), os.path.join(HERE, "work"))
    extra = [a for a in args if "=" in a and not a.startswith("--")]
    tb = os.path.join(work, "treebanks")
    if not os.path.isdir(tb):
        sys.exit("no treebanks: run python tools/fetch_data.py")
    if "--clean-freq" in args:
        pos = os.path.join(work, "pos_clean.json")
        hmm(tb, PARAMS + extra + ["exclude=perseus", "tests=", "lexfiles=la_proiel-ud-train.conllu,la_circse-ud-train.conllu", f"dump={pos}"])
        freq_py(work, pos, CLEAN_FREQ)
        print("wrote", CLEAN_FREQ)
    if "--ship" in args:
        pos, freq, check = (os.path.join(ROOT, "data", "pos.json"), os.path.join(ROOT, "data", "freq.json"),
                            os.path.join(work, "check.json"))
        hmm(tb, PARAMS + extra + ["all=1", f"freq={freq}", f"dump={pos}"])
        freq_py(work, pos, freq)  # its word table comes from the model just written
        hmm(tb, PARAMS + extra + ["all=1", f"freq={freq}", f"dump={pos}", f"check={check}"])
        print(f"wrote {pos} ({os.path.getsize(pos) / 1024:.0f} KB), {freq} and {check}")
        return
    bench(work, "--test" in args, extra, "--verbose" in args)


if __name__ == "__main__":
    main()
