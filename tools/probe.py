"""Identify downloaded gazette PDFs: page count, notification S.O. numbers, dates.

Usage: python tools/probe.py <pdf> [<pdf> ...]
"""
import re
import sys
from pathlib import Path

from pypdf import PdfReader


def probe(path: Path) -> None:
    print("=" * 78)
    print(f"FILE: {path.name}  ({path.stat().st_size:,} bytes)")
    try:
        reader = PdfReader(str(path))
    except Exception as exc:  # noqa: BLE001 - diagnostic tool
        print(f"  UNREADABLE: {exc}")
        return

    pages = len(reader.pages)
    print(f"  pages: {pages}")

    head = ""
    for page in reader.pages[:3]:
        try:
            head += page.extract_text() or ""
        except Exception as exc:  # noqa: BLE001
            print(f"  page extract error: {exc}")

    found = re.findall(r"S\.?\s?O\.?\s*\d+\s*\(?E\)?", head)
    print(f"  S.O. numbers in first 3 pages: {sorted(set(found))}")

    dates = re.findall(
        r"\b(\d{1,2})\s*(?:st|nd|rd|th)?\s+"
        r"(January|February|March|April|May|June|July|August|September|October|"
        r"November|December),?\s+(\d{4})",
        head,
    )
    print(f"  dates in first 3 pages: {sorted({' '.join(d) for d in dates})}")

    for kw in ("supersession", "superseding", "Corrigendum", "corrigendum", "Amendment"):
        if kw in head:
            print(f"  contains keyword: {kw!r}")

    snippet = re.sub(r"\s+", " ", head)[:600]
    print(f"  head snippet: {snippet}")


def main() -> int:
    args = sys.argv[1:]
    if not args:
        print(__doc__)
        return 2
    for raw in args:
        probe(Path(raw))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
