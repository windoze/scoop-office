"""Package the React adapter and a self-hosted copy of its matching browser runtime."""
import argparse
from pathlib import Path
import shutil
import subprocess
from zipfile import ZipFile, ZIP_DEFLATED

ROOT = Path(__file__).resolve().parents[1]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site", type=Path, nargs="?", default=ROOT / "build/web")
    parser.add_argument("--out", type=Path, default=ROOT / "dist/editor")
    options = parser.parse_args()
    options.out.mkdir(parents=True, exist_ok=True)
    site = options.site.resolve()
    (release,) = (site / "releases").iterdir()
    entries = []
    for name in ("office-editor.mjs", "office-host.mjs", "file-access.mjs", "word-forms.mjs"):
        entries.append(release / name)
    for folder in ("office.web", "licenses"):
        entries.extend(p for p in sorted((release / folder).rglob("*")) if p.is_file())
    for entry in (*entries, release / "office.web/app.wasm", release / "licenses/notices.zip"):
        if not entry.is_file():
            parser.error(f"Missing {entry}. Build the browser site before packaging.")
    with ZipFile(options.out / "scoop-office-runtime.zip", "w", ZIP_DEFLATED) as archive:
        # The registry site has a single mutable entry (index.html). Only
        # self-hosted component bundles need a stable JavaScript entry too.
        archive.writestr("scoop-office/office-editor.mjs",
                         f'export {{ mountOffice }} from "./releases/{release.name}/office-editor.mjs";\n')
        for path in entries:
            archive.write(path, "scoop-office/" + path.relative_to(site).as_posix())
    npm = shutil.which("npm")
    if not npm:
        parser.error("npm is required for the React package")
    subprocess.run([npm, "pack", "--ignore-scripts", "--pack-destination", options.out.resolve()],
                   cwd=ROOT / "app/react", check=True)


if __name__ == "__main__":
    main()
