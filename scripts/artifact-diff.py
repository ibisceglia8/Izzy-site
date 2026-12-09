#!/usr/bin/env python3
"""Compares a Claude artifact's index.html with the page this repo would publish to it.

    python3 scripts/artifact-diff.py main ARTIFACT_INDEX   # the "Future" artifact  <-> index.html
    python3 scripts/artifact-diff.py lite ARTIFACT_INDEX   # the lite artifact       <-> lite/index.html

Prints a unified diff (expected-from-repo -> artifact) and exits 1 when they differ, 0 when
they match. The artifact-only head lines (artifact title, thumbnail, claude:search) and the
wrapper the artifact server may add around a page are ignored, so a match means the two
carry the same site.

  --write-expected OUT   also write the page the repo would publish to that artifact,
                         ready to publish as its index.html.
"""
import difflib, pathlib, re, subprocess, sys, tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
MAIN_SEARCH = ("A personal trainer and yoga teacher's website with pages for her story, weekly classes, "
               "coaching, nutrition, team sessions, run club, retreats, a shop, a gallery, FAQ and contact "
               "form. It also carries her newsletter letters. Calm sage and cream design with large photos.")


def expected(which):
    if which == "main":
        s = (ROOT / "index.html").read_text()
        n = len(re.findall(r"<title>.*?</title>", s))
        if n != 1:
            sys.exit(f"artifact-diff: expected one <title> in index.html, found {n}")
        return re.sub(r"<title>.*?</title>",
                      '<title>Future</title>\n<link rel="artifact-thumbnail" href="img/share.jpg">\n'
                      f'<meta name="claude:search" content="{MAIN_SEARCH}">', s, count=1)
    with tempfile.TemporaryDirectory() as d:
        out = pathlib.Path(d) / "lite.html"
        subprocess.run([sys.executable, str(ROOT / "scripts/build-lite.py"), "--artifact", str(out)],
                       check=True, stdout=subprocess.DEVNULL)
        return out.read_text()


def unwrap(s):
    """Drops the minimal wrapper page the artifact server may put around a full document."""
    first, _, rest = s.partition("\n")
    if first.startswith("<!doctype html><html><head><meta charset=utf8>") and rest.lower().startswith("<!doctype"):
        s = re.sub(r"\n?</body></html>\s*$", "", rest)
        if not s.endswith("\n"):
            s += "\n"
    return s


def main():
    args = sys.argv[1:]
    out = None
    if "--write-expected" in args:
        i = args.index("--write-expected")
        out = args[i + 1]
        del args[i:i + 2]
    if len(args) != 2 or args[0] not in ("main", "lite"):
        sys.exit(__doc__)
    which, art = args
    exp = expected(which)
    if out:
        pathlib.Path(out).write_text(exp)
    got = unwrap(pathlib.Path(art).read_text())
    if got.rstrip("\n") == exp.rstrip("\n"):
        print(f"{which}: artifact matches the repo")
        return 0
    sys.stdout.writelines(difflib.unified_diff(exp.splitlines(True), got.splitlines(True),
                                               f"repo ({which})", "artifact", n=2))
    return 1


if __name__ == "__main__":
    sys.exit(main())
