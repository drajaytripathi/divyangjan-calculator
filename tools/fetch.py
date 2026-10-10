"""Detached, resumable downloader used by the build pipeline.

Runs as its own process so long gazette downloads survive the 30s shell cap.

Usage:
    python tools/fetch.py <url> <out_path> [--log <log_path>] [--timeout 600]
"""
import argparse
import sys
import time
from pathlib import Path

import requests

CHUNK = 256 * 1024
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) divyangjan-rules-research/1.0"


def download(url: str, out: Path, log, timeout: int) -> int:
    out.parent.mkdir(parents=True, exist_ok=True)
    headers = {"User-Agent": UA, "Accept": "*/*"}

    partial = out.with_suffix(out.suffix + ".part")
    resume_from = partial.stat().st_size if partial.exists() else 0
    if resume_from:
        headers["Range"] = f"bytes={resume_from}-"
        print(f"resuming from {resume_from:,} bytes", file=log, flush=True)

    started = time.time()
    with requests.get(url, headers=headers, stream=True, timeout=(30, timeout)) as resp:
        resp.raise_for_status()
        total = resp.headers.get("Content-Length")
        total = int(total) + resume_from if total else None
        print(
            f"HTTP {resp.status_code} content-length={total} "
            f"type={resp.headers.get('Content-Type')}",
            file=log,
            flush=True,
        )
        mode = "ab" if resume_from and resp.status_code == 206 else "wb"
        if mode == "wb":
            resume_from = 0
        done = resume_from
        with open(partial, mode) as fh:
            for chunk in resp.iter_content(CHUNK):
                if not chunk:
                    continue
                fh.write(chunk)
                done += len(chunk)
                if done % (4 * 1024 * 1024) < CHUNK:
                    print(f"  {done:,} bytes ...", file=log, flush=True)

    partial.replace(out)
    print(
        f"DONE {out} {done:,} bytes in {time.time() - started:.1f}s", file=log, flush=True
    )
    return 0


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("url")
    ap.add_argument("out")
    ap.add_argument("--log")
    ap.add_argument("--timeout", type=int, default=600)
    args = ap.parse_args()

    out = Path(args.out)
    log_path = Path(args.log) if args.log else out.with_suffix(".download.log")
    log_path.parent.mkdir(parents=True, exist_ok=True)
    with open(log_path, "a", encoding="utf-8") as log:
        print(f"\n=== {time.strftime('%Y-%m-%d %H:%M:%S')} GET {args.url}", file=log)
        try:
            return download(args.url, out, log, args.timeout)
        except Exception as exc:  # noqa: BLE001 - background diagnostics
            print(f"ERROR {type(exc).__name__}: {exc}", file=log, flush=True)
            return 1


if __name__ == "__main__":
    raise SystemExit(main())
