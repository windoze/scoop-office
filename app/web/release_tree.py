"""Canonical contents and public identity of a Scoop Office release."""

import hashlib

ASSETS = {
    "engine.mjs",
    "editor.mjs",
    "text-sources.mjs",
    "workbook-sources.mjs",
    "icons.mjs",
    "type-controls.mjs",
    "worker.mjs",
    "session.mjs",
    "mark.svg",
    "art.svg",
    "home.mjs",
    "office.css",
    "editor.css",
    "workspace.css",
    "workspace.mjs",
    "sheet.mjs",
    "charts.mjs",
    "calculate.mjs",
    "slides.mjs",
    "presentation.mjs",
    "slides.css",
    "engine.web/app.mjs",
    "engine.web/app.wasm",
    "engine.web/native.mjs",
    "engine.web/native.wasm",
    "engine.web/resources.json",
    "engine.web/NotoSansCJKsc-Regular.otf",
    "engine.web/DejaVuSans.ttf",
    "engine.web/DejaVuSerif.ttf",
    "engine.web/DejaVuSansMono.ttf",
    "licenses/index.html",
    "licenses/notices.zip",
    "licenses/Noto-LICENSE.txt",
}


def release_id(bundle):
    contents = {p.relative_to(bundle).as_posix() for p in bundle.rglob("*") if p.is_file()}
    if contents != ASSETS:
        raise ValueError(f"Unexpected or missing release files: {sorted(contents ^ ASSETS)}")
    digest = hashlib.sha256()
    for name in sorted(ASSETS):
        digest.update(name.encode() + b"\0")
        digest.update(hashlib.sha256((bundle / name).read_bytes()).digest())
    return digest.hexdigest()[:24]
