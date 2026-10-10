"""Rebuild the app and run both test suites.

Usage:  python tools/run_tests.py
"""
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NODE = ROOT / "tools" / "node-dist" / "node-v22.23.3-win-x64" / "node.exe"

BUILT_HTML = ROOT / "app" / "divyangjan-calculator.html"
ANDROID_ASSETS = ROOT / "android" / "app" / "src" / "main" / "assets"

SUITES = [
    ("engine", ROOT / "tests" / "engine.test.js"),
    ("ui", ROOT / "tests" / "ui.test.js"),
    ("golden", ROOT / "tests" / "golden.test.js"),
]


def stage_app_into_android() -> int:
    """Copy the freshly built single-file HTML into the Android assets so the
    APK packages the CURRENT source, not a stale copy. The APK loads
    file:///android_asset/divyangjan-calculator.html, so if this copy is old
    the app ships old code even though src/ was updated.

    Non-fatal: skipped if the android/ project is absent (e.g. a fresh clone
    without the android folder) or if the built HTML is missing.
    """
    print("=" * 70)
    print("$ stage built app HTML -> android assets")
    print("=" * 70)
    if not ANDROID_ASSETS.exists():
        print("[skip] android assets dir not present; not staging the app HTML")
        return 0
    if not BUILT_HTML.exists():
        print(f"[warn] built HTML missing at {BUILT_HTML}; skipping stage",
              file=sys.stderr)
        return 0
    dest = ANDROID_ASSETS / "divyangjan-calculator.html"
    shutil.copyfile(BUILT_HTML, dest)
    print(f"[done] staged app HTML -> {dest} ({dest.stat().st_size:,} bytes)")
    return 0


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

    # Stage the freshly built HTML into the Android assets BEFORE committing, so
    # the APK packages the current source rather than a stale copy.
    stage_app_into_android()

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
