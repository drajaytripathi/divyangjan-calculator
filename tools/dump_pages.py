"""Dump a page range of the extracted gazette text to stdout.

Usage:
    python tools/dump_pages.py 456 476
    python tools/dump_pages.py 456 476 --grep "formula"
"""
import argparse
import re
from pathlib import Path

TEXT = Path("src/rules/gazette_fulltext.txt")
PAGE_RE = re.compile(r"^=== PAGE (\d+) ===$")


def load_pages() -> dict[int, str]:
    pages: dict[int, str] = {}
    current = 0
    buf: list[str] = []
    with open(TEXT, encoding="utf-8") as fh:
        for line in fh:
            m = PAGE_RE.match(line.rstrip("\n"))
            if m:
                if current:
                    pages[current] = "".join(buf)
                current = int(m.group(1))
                buf = []
            else:
                buf.append(line)
    if current:
        pages[current] = "".join(buf)
    return pages


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("start", type=int)
    ap.add_argument("end", type=int)
    ap.add_argument("--grep")
    ap.add_argument("--context", type=int, default=3)
    args = ap.parse_args()

    pages = load_pages()
    rx = re.compile(args.grep, re.IGNORECASE) if args.grep else None

    for n in range(args.start, args.end + 1):
        text = pages.get(n)
        if text is None:
            continue
        if rx is None:
            print(f"\n########## PAGE {n} ##########")
            print(text.strip())
            continue
        lines = [ln for ln in text.splitlines()]
        shown = set()
        for i, line in enumerate(lines):
            if rx.search(line):
                for k in range(max(0, i - args.context), min(len(lines), i + args.context + 1)):
                    if k not in shown and lines[k].strip():
                        print(f"p{n}:{k}: {lines[k].strip()}")
                        shown.add(k)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
