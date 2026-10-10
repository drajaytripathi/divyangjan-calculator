"""Rebuild the app and run both test suites.

Usage:  python tools/run_tests.py
"""
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NODE = ROOT / "tools" / "node-dist" / "node-v22.23.3-win-x64" / "node.exe"

SUITES = [
    ("engine", ROOT / "tests" / "engine.test.js"),
    ("ui", ROOT / "tests" / "ui.test.js"),
    ("golden", ROOT / "tests" / "golden.test.js"),
]


def run(label: str, args: list[str]) -> int:
    print("=" * 70)
    print(f"$ {' '.join(str(a) for a in args)}")
    print("=" * 70)
    proc = subprocess.run(args, cwd=ROOT)
    if proc.returncode != 0:
        print(f"\n{label} FAILED with exit code {proc.returncode}")
    return proc.returncode


def main() -> int:
    if not NODE.exists():
        print(f"portable node not found at {NODE}", file=sys.stderr)
        return 2

    python = sys.executable
    codes = [run("build", [python, str(ROOT / "tools" / "build_app.py")])]
    for label, path in SUITES:
        codes.append(run(label, [str(NODE), str(path)]))

    print("=" * 70)
    if any(codes):
        print("RESULT: FAILED")
        return 1
    print("RESULT: all suites passed")
    print("=" * 70)

    # Auto-push to GitHub after a fully green build. A push failure (offline,
    # auth) is reported but must NOT fail an otherwise passing build+test run.
    print()
    print("=" * 70)
    print("$ python tools/git_autopush.py")
    print("=" * 70)
    push = subprocess.run(
        [python, str(ROOT / "tools" / "git_autopush.py")], cwd=ROOT
    )
    if push.returncode != 0:
        print(
            "\nWARNING: git auto-push did not complete. Your local commit (if any) "
            "is safe; re-run  python tools/git_autopush.py  once back online."
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
