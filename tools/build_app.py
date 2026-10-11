"""Build the single-file offline app.

Inlines the rules pack and the engine into src/ui.html so the result is one
self-contained HTML file with no network fetches, no CDN and no build step for
the user. Opening the file from the filesystem is enough; it works offline.

Usage:  python tools/build_app.py
"""
import base64
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENGINE = ROOT / "src" / "engine.js"
RULES = ROOT / "src" / "rules" / "SO-1338E-2024.json"
TEMPLATE = ROOT / "src" / "ui.html"
OUT_DIR = ROOT / "app"
OUT = OUT_DIR / "divyangjan-calculator.html"

RULES_TOKEN = "/*__RULES_JSON__*/"
ENGINE_TOKEN = "/*__ENGINE_JS__*/"
IMG_TOKENS = {
    "/*__IMG_LUMBAR__*/": "src/assets/lumbar-plexus.jpg",
    "/*__IMG_BRACHIAL__*/": "src/assets/brachial-plexus.jpg",
}


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    digest.update(path.read_bytes())
    return digest.hexdigest()


def main() -> int:
    for path in (ENGINE, RULES, TEMPLATE):
        if not path.exists():
            print(f"missing input: {path}", file=sys.stderr)
            return 2

    engine_js = ENGINE.read_text(encoding="utf-8")
    rules_text = RULES.read_text(encoding="utf-8")

    # Fail the build on malformed rules rather than shipping a broken app.
    rules_obj = json.loads(rules_text)
    if not rules_obj.get("notification", {}).get("so_number"):
        print("rules file has no notification.so_number", file=sys.stderr)
        return 2

    # Embed the rules with a provenance stamp so a saved case can be traced back
    # to the exact pack that produced it.
    rules_obj["_build"] = {
        "rules_sha256": sha256(RULES),
        "engine_sha256": sha256(ENGINE),
        "source": "tools/build_app.py",
    }
    rules_js = "window.DIVYANGJAN_RULES = " + json.dumps(
        rules_obj, ensure_ascii=False, separators=(",", ":")
    ) + ";"

    template = TEMPLATE.read_text(encoding="utf-8")
    for token in (RULES_TOKEN, ENGINE_TOKEN):
        if template.count(token) != 1:
            print(f"expected exactly one {token} in the template", file=sys.stderr)
            return 2

    # Guard against a literal "</script>" inside the JS terminating the block early.
    if "</script" in engine_js.lower():
        print("engine.js contains '</script' which would break inlining", file=sys.stderr)
        return 2

    html = template.replace(RULES_TOKEN, rules_js).replace(ENGINE_TOKEN, engine_js)

    # Inline the Additional Info reference images as base64 data URIs so the
    # single-file app stays fully offline (no network, no asset path to resolve).
    img_total = 0
    for token, rel in IMG_TOKENS.items():
        img_path = ROOT / rel
        if not img_path.exists():
            print(f"missing image asset: {img_path}", file=sys.stderr)
            return 2
        if html.count(token) != 1:
            print(f"expected exactly one {token} in the template", file=sys.stderr)
            return 2
        b64 = base64.b64encode(img_path.read_bytes()).decode("ascii")
        img_total += len(b64)
        html = html.replace(token, "data:image/jpeg;base64," + b64)

    # Every template token must have been consumed, so nothing ships as a blank.
    for leftover in (RULES_TOKEN, ENGINE_TOKEN, *IMG_TOKENS.keys()):
        if leftover in html:
            print(f"unreplaced token left in output: {leftover}", file=sys.stderr)
            return 2

    OUT_DIR.mkdir(exist_ok=True)
    OUT.write_text(html, encoding="utf-8")

    print(f"built  {OUT}")
    print(f"  size   {OUT.stat().st_size:,} bytes")
    print(f"  images inlined {img_total:,} b64 chars ({len(IMG_TOKENS)} files)")
    print(f"  engine sha256 {sha256(ENGINE)[:16]}...")
    print(f"  rules  sha256 {sha256(RULES)[:16]}...")
    print(f"  modules: {', '.join(m['id'] for m in rules_obj.get('modules', []))}")
    print("  external refs:", "none" if "http" not in html.split("<script>")[0] else "CHECK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
