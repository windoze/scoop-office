"""Refresh the UI in a local build without recompiling the Scoop engine."""
from pathlib import Path
import sys
import shutil
import tempfile

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / "app/web"))
from build import stage

site = root / "build/web"
(old,) = (site / "releases").iterdir()
with tempfile.TemporaryDirectory(dir=site.parent) as tmp:
    temp = Path(tmp)
    bundle = temp / "bundle"
    for folder in ("office.web", "engine.web", "panels.web", "assistant.web", "licenses"):
        shutil.copytree(old / folder, bundle / folder)
    shutil.copyfile(root / "app/web/about.html", bundle / "licenses/index.html")
    stage(temp / "next", bundle)
    shutil.move(site, temp / "old")
    shutil.move(temp / "next", site)
