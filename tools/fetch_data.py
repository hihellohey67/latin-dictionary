"""Download the data the tagging tools need into tools/work/ (ignored by git; don't commit it).

python tools/fetch_data.py              UD Latin treebanks PROIEL, Perseus, CIRCSE (26 MB)
python tools/fetch_data.py --llct       also LLCT, medieval charters (24 MB; tested and left out of the shipped model)
python tools/fetch_data.py --corpus     also the Latin Library corpus (38 MB zip), needed only to rerun freq.py
python tools/fetch_data.py --dest=DIR   somewhere other than tools/work

Everything is pinned to the commits the shipped model was built from, and the treebank files are checked
against their git hashes. Licences: PROIEL CC BY-NC-SA 4.0, Perseus CC BY-NC-SA 2.5, CIRCSE and LLCT CC BY-SA 4.0.
"""
import hashlib
import os
import sys
import urllib.request
import zipfile

TREEBANKS = {
    # repo: (commit, {file: git blob sha1})
    "UD_Latin-PROIEL": ("56e6e8c8f6b1c6388dba17c807a9da19f6141b23", {
        "la_proiel-ud-train.conllu": "e5fb15cbf5b5ceffb52ea95dae1ab49610b2ae80",
        "la_proiel-ud-dev.conllu": "e55ca92d0fda87cd61a82aecc1d922e26e45924e",
        "la_proiel-ud-test.conllu": "8ea7220e8f2fe2a5dfdb17268a4d9c01a0066edc"}),
    "UD_Latin-Perseus": ("63aba6ffd132ea5c0f453cad901bbd4547e1e70a", {
        "la_perseus-ud-train.conllu": "a68e546dc62054d75b1c88b5a08d9838204f8f4d",
        "la_perseus-ud-test.conllu": "1d39422956aa5959d4a78c9959b6992e9f5ad24b"}),
    "UD_Latin-CIRCSE": ("751d21140362d503de8d6108058d7bb70cd7ef8e", {
        "la_circse-ud-train.conllu": "af5a798db6d8c9d70b8e053bc8d3d91121ba36e2",
        "la_circse-ud-dev.conllu": "d242ce060bb9f53ac81995454642e7dfc32a4098",
        "la_circse-ud-test.conllu": "a6f8813f217ca20deadd9316e7c0467829ee96c0"}),
}
LLCT = {
    "UD_Latin-LLCT": ("9c3ae5a1f9cae9cd4380cff7d98a34409f2a07d7", {
        "la_llct-ud-train.conllu": "18648690fe98f6780ef4892919914e9ec19fc810",
        "la_llct-ud-dev.conllu": "190c534ec6d9fc0d3d0d09457c228be5c06c8942",
        "la_llct-ud-test.conllu": "a709e215181608d0a6e41d25190e0640c8ec5298"}),
}
CORPUS = ("cltk/lat_text_latin_library", "76229acaf02efd1964ac32009408a90b6f279758")


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "latin-dictionary-tools"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def git_sha1(data):
    return hashlib.sha1(b"blob %d\0" % len(data) + data).hexdigest()


def fetch_treebanks(banks, dest):
    os.makedirs(dest, exist_ok=True)
    for repo, (commit, files) in banks.items():
        for name, sha in files.items():
            path = os.path.join(dest, name)
            if os.path.exists(path) and git_sha1(open(path, "rb").read()) == sha:
                print("have", name)
                continue
            data = get(f"https://raw.githubusercontent.com/UniversalDependencies/{repo}/{commit}/{name}")
            if git_sha1(data) != sha:
                sys.exit(f"{name}: downloaded file doesn't match the pinned version")
            open(path, "wb").write(data)
            print("got ", name, f"{len(data) / 1e6:.1f} MB")


def fetch_corpus(dest):
    repo, commit = CORPUS
    folder = os.path.join(dest, f"lat_text_latin_library-{commit}")
    if os.path.isdir(folder):
        print("have corpus", folder)
        return
    os.makedirs(dest, exist_ok=True)
    zpath = os.path.join(dest, "latin_library.zip")
    data = get(f"https://codeload.github.com/{repo}/zip/{commit}")
    open(zpath, "wb").write(data)
    with zipfile.ZipFile(zpath) as z:
        z.extractall(dest)
    os.remove(zpath)
    print("got  corpus", folder, f"({len(data) / 1e6:.0f} MB zip)")


def main():
    here = os.path.dirname(os.path.abspath(__file__))
    dest = os.path.join(here, "work")
    for a in sys.argv[1:]:
        if a.startswith("--dest="):
            dest = a[7:]
    banks = dict(TREEBANKS, **(LLCT if "--llct" in sys.argv else {}))
    fetch_treebanks(banks, os.path.join(dest, "treebanks"))
    if "--corpus" in sys.argv:
        fetch_corpus(os.path.join(dest, "corpus"))


if __name__ == "__main__":
    main()
