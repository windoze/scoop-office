"""Select locally developed scoop.graphics codecs until they are published."""
import json
import os
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[1]


def word_graphics(project, manifest, ui=ROOT.parent / "scoop-ui", *, stage=False):
    packages = [ui.resolve() / "src" / f"scoop.graphics.{ext}" for ext in ("emf", "tiff")]
    # A sparse UI checkout used only for Skia headers has no image codecs.
    available = all((p / "Cone.toml").is_file() for p in packages)
    source = "pictures.scoop" if available else "standard.scoop"
    shutil.copyfile(ROOT / "app/graphics" / source, project / "src/word-pictures.scoop")
    if not available:
        print("Building without TIFF and EMF. Supply a scoop-ui checkout with both codecs.")
        return manifest
    lines = []
    for package in packages:
        if stage:
            target = project.parent / package.name
            shutil.copytree(package / "src", target / "src")
            for source in [package / "Cone.toml", package / "README.md", *ui.glob("LICENSE-*")]:
                shutil.copyfile(source, target / source.name)
            package = target
        path = json.dumps(Path(os.path.relpath(package, project.resolve())).as_posix(), ensure_ascii=False)
        lines.append(f'"scoop:{package.name}" = {{ path = {path}, version = "0.1.0" }}')
    return manifest.replace("[dependencies]\n", "[dependencies]\n" + "\n".join(lines) + "\n", 1)
