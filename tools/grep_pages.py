"""Search the extracted gazette text and report which PDF page each hit is on.

Usage:
    python tools/grep_pages.py "SECTION [A-F]" "combining" ...
    python tools/grep_pages.py --context 2 "percentage of disability"
"""
import argparse
import re
import sys
from pathlib import Path

TEXT = Path("src/rules/gazette_fulltext.txt")
PAGE_RE = re.compile(r"^=== PAGE (\d+) ===$")


def load_pages() -> list[tuple[int, str]]:
    pages: list[tuple[int, str]] = []
    current = 0
    buf: list[str] = []
    with open(TEXT, encoding="utf-8") as fh:
        for line in fh:
            m = PAGE_RE.match(line.rstrip("\n"))
            if m:
                if current:
                    pages.append((current, "".join(buf)))
                current = int(m.group(1))
                buf = []
            else:
                buf.append(line)
    if current:
        pages.append((current, "".join(buf)))
    return pages


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("patterns", nargs="+")
    ap.add_argument("--context", type=int, default=0)
    ap.add_argument("--max", type=int, default=12, help="max hits printed per pattern")
    ap.add_argument("--count-only", action="store_true")
    args = ap.parse_args()

    if not TEXT.exists():
        print(f"missing {TEXT}; run tools/extract_text.py first", file=sys.stderr)
        return 2

    pages = load_pages()
    for pattern in args.patterns:
        rx = re.compile(pattern, re.IGNORECASE)
        hits = 0
        print(f"\n################ {pattern!r} ################")
        for page_no, text in pages:
            lines = text.splitlines()
            for i, line in enumerate(lines):
                if not rx.search(line):
                    continue
                hits += 1
                if args.count_only:
                    continue
                if hits > args.max:
                    continue
                print(f"  p{page_no}: {line.strip()[:160]}")
                for j in range(1, args.context + 1):
                    for k in (i + j, i - j):
                        if 0 <= k < len(lines) and lines[k].strip():
                            tag = "  >" if k > i else "  ^"
                            print(f"  p{page_no}{tag} {lines[k].strip()[:160]}")
        if args.count_only:
            print(f"  total hits: {hits}")
        elif hits > args.max:
            print(f"  ... {hits - args.max} more hits suppressed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
