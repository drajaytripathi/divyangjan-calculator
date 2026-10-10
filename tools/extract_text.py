"""Extract the full text layer of the gazette PDF and map Hindi vs English pages.

The notification prints the whole guidelines twice: Devanagari first, then English.
We need the English half, and we need to know exactly which physical page each
Section / Annexure starts on so rule tables can be cited by page.

Outputs:
    src/rules/gazette_fulltext.txt   page-delimited text, "=== PAGE n ===" markers.
                                     Committed alongside the rules pack: it is the
                                     authoritative English text layer the rules were
                                     derived from, so provenance stays in one place.
    build/page_stats.csv             page, n_chars, n_latin, n_devanagari, is_english
                                     (analysis scratch only).

Usage:
    python tools/extract_text.py [pdf] [--start N] [--end N]
"""
import argparse
import csv
import time
from pathlib import Path

from pypdf import PdfReader

PDF_DEFAULT = Path("source-pdfs/SO-1338E-2024-assessment-guidelines.pdf")
BUILD = Path("build")
RULES_DIR = Path("src") / "rules"


def is_devanagari(ch: str) -> bool:
    return "\u0900" <= ch <= "\u097f"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("pdf", nargs="?", default=str(PDF_DEFAULT))
    ap.add_argument("--start", type=int, default=0)
    ap.add_argument("--end", type=int, default=0)
    args = ap.parse_args()

    pdf = Path(args.pdf)
    BUILD.mkdir(exist_ok=True)
    text_out = RULES_DIR / "gazette_fulltext.txt"
    stats_out = BUILD / "page_stats.csv"

    reader = PdfReader(str(pdf))
    total = len(reader.pages)
    end = args.end or total
    started = time.time()

    RULES_DIR.mkdir(parents=True, exist_ok=True)
    rows = []
    with open(text_out, "w", encoding="utf-8") as fh:
        for idx in range(args.start, min(end, total)):
            try:
                page_text = reader.pages[idx].extract_text() or ""
            except Exception as exc:  # noqa: BLE001
                page_text = ""
                print(f"page {idx + 1}: extract error {exc}", flush=True)

            fh.write(f"\n=== PAGE {idx + 1} ===\n")
            fh.write(page_text)
            fh.write("\n")

            latin = sum(1 for c in page_text if "a" <= c.lower() <= "z")
            deva = sum(1 for c in page_text if is_devanagari(c))
            rows.append(
                {
                    "page": idx + 1,
                    "n_chars": len(page_text),
                    "n_latin": latin,
                    "n_devanagari": deva,
                    "is_english": int(latin > deva),
                }
            )
            if (idx + 1) % 50 == 0:
                print(
                    f"  {idx + 1}/{total} pages  ({time.time() - started:.0f}s)",
                    flush=True,
                )

    with open(stats_out, "w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=["page", "n_chars", "n_latin", "n_devanagari", "is_english"])
        writer.writeheader()
        writer.writerows(rows)

    english = [r["page"] for r in rows if r["is_english"]]
    print(f"\ntotal pages      : {len(rows)}")
    print(f"english-ish pages: {len(english)}")
    if english:
        print(f"first english-ish: {english[0]}")
        print(f"last  english-ish: {english[-1]}")
    empty = [r["page"] for r in rows if r["n_chars"] < 20]
    print(f"near-empty pages : {len(empty)} (first 20: {empty[:20]})")
    print(f"wrote {text_out} and {stats_out} in {time.time() - started:.0f}s")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
