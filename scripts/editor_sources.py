"""Source boundary shared by Scoop UI editor hosts."""
import json
from pathlib import Path
import shutil

ROOT = Path(__file__).resolve().parents[1]


def write_glyphs(destination):
    # A paint pass only needs numeric path commands. Embed the shared
    # paths as constants, so opening a toolbar never reads or parses a file.
    data = json.loads((ROOT / "app/assets/lucide.json").read_text("utf-8"))
    cases = "".join(f'    case "{key}" -> "{value}"\n' for key, value in data["paths"].items())
    destination.write_text(
        'package scoop.office.app\n\ninternal fun lucidePath(name: String): String = when (name) {\n'
        + cases + '    else -> ""\n}\n', "utf-8")


def stage_editor(project):
    """Include the complete editor in a host Cone without desktop window code."""
    app = ROOT / "app"
    src = project / "src"
    for source in ("editor", "workspace", "shared"):
        shutil.copytree(app / source, src / source)
    shutil.copytree(app / "collaboration/src", src / "collaboration")
    shutil.copyfile(app / "collaboration/native.scoop", src / "collaboration/clock.scoop")
    shutil.copyfile(app / "assistant/client.scoop", src / "assistant-client.scoop")
    shutil.copyfile(app / "graphics/pictures.scoop", src / "word-pictures.scoop")
    write_glyphs(src / "glyphs.scoop")
