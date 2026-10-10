"""Stage large/binary assets that are deliberately kept OUT of git.

The APK build expects two things that are machine-specific or too big to
commit, so git tracks neither of them:

  1. android/app/src/main/assets/gazette.pdf
        The 69.7 MB gazette, byte-identical to the source PDF in source-pdfs/.
        Run this after a fresh clone (and before an APK build) to copy it in.
        The self-contained calculator HTML does NOT need it; only the in-app
        "view the notification" feature does.

  2. android/local.properties
        Machine-specific; holds sdk.dir (the Android SDK path) and ndk.dir.
        Android Studio writes this automatically. This script creates a
        starter file only if it is missing, using ANDROID_HOME / ANDROID_SDK_ROOT
        when set.

Usage:
    python tools/stage_assets.py
"""
import os
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ANDROID = ROOT / "android"
ASSETS = ANDROID / "app" / "src" / "main" / "assets"
SRC_PDF_DIR = ROOT / "source-pdfs"
LOCAL_PROPS = ANDROID / "local.properties"


def stage_gazette() -> int:
    dest = ASSETS / "gazette.pdf"
    if dest.exists():
        size_mb = dest.stat().st_size / (1024 * 1024)
        print(f"[ok]   assets/gazette.pdf already present ({size_mb:.1f} MB)")
        return 0

    candidates = sorted(SRC_PDF_DIR.glob("*.pdf")) if SRC_PDF_DIR.exists() else []
    if not candidates:
        print(
            "[warn] no source PDF in source-pdfs/ to stage as assets/gazette.pdf.\n"
            "       Re-download it first, e.g.:\n"
            "         python tools/fetch.py <url> source-pdfs/SO-1338E-2024-assessment-guidelines.pdf",
            file=sys.stderr,
        )
        return 1

    src = candidates[0]
    ASSETS.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(src, dest)
    size_mb = dest.stat().st_size / (1024 * 1024)
    print(f"[done] staged {src.name} -> assets/gazette.pdf ({size_mb:.1f} MB)")
    return 0


def stage_local_properties() -> int:
    if LOCAL_PROPS.exists():
        print("[ok]   android/local.properties already present")
        return 0

    sdk = os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT")
    if not sdk:
        print(
            "[skip] android/local.properties not created.\n"
            "       Set ANDROID_HOME/ANDROID_SDK_ROOT and re-run, or open the\n"
            "       android/ folder once in Android Studio to have it written for you.",
            file=sys.stderr,
        )
        return 0

    sdk_escaped = str(Path(sdk)).replace("\\", "\\\\")
    LOCAL_PROPS.write_text(f"sdk.dir={sdk_escaped}\n", encoding="utf-8")
    print(f"[done] wrote android/local.properties (sdk.dir={sdk})")
    return 0


def main() -> int:
    rc = stage_gazette()
    rc |= stage_local_properties()
    return rc


if __name__ == "__main__":
    raise SystemExit(main())
