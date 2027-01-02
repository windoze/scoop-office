"""Build Scoop Office from the checked out Office formats and published dependencies."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import tomllib
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

from release_tree import release_id

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1] / "vendor/scoop-text"
sys.path.insert(0, str(HERE.parents[1] / "scripts"))
from editor_sources import stage_editor

TARGET = "wasm32-unknown-wasmgc"
FONT = "NotoSansCJKsc-Regular.otf"
FONT_SOURCE = (
    "https://raw.githubusercontent.com/scoop-lang/scoop-ui/"
    "a3ad4359d9dff2864c3b470931715d4c21eed695e4e082f5f734c600a9a5b2fb/"
    "src/scoop.ui.component/examples/shadcn/web/fonts/"
)
FONT_FILES = {
    "Gallery-"
    + FONT: "2c76254f6fc379fddfce0a7e84fb5385bb135d3e399294f6eeb6680d0365b74b",
    "Noto-LICENSE.txt": "6a73f9541c2de74158c0e7cf6b0a58ef774f5a780bf191f2d7ec9cc53efe2bf2",
}


def toolchain():
    if "SCOOP_SYSROOT" in os.environ:
        return Path(os.environ["SCOOP_SYSROOT"]).resolve()
    details = subprocess.check_output(["scoopup", "show"], text=True)
    return Path(next(s[6:] for s in details.splitlines() if s.startswith("Root: ")))


def fonts(work, local):
    for name, digest in FONT_FILES.items():
        path = work / name.removeprefix("Gallery-")
        if local:
            shutil.copyfile(local / name, path)
        else:
            subprocess.run(
                [
                    "curl",
                    "-fsSL",
                    "--retry",
                    "4",
                    "--retry-all-errors",
                    FONT_SOURCE + name,
                    "-o",
                    path,
                ],
                check=True,
            )
        if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise ValueError(f"Unexpected font or license: {name}")


def packages(project, cache):
    lock = tomllib.loads((project / "Cone.lock").read_text())
    (resolution,) = lock["resolutions"]
    if resolution["target"] != TARGET or resolution["purpose"] != "production":
        raise ValueError("Expected one production WebAssembly graph")
    result = {}
    for node in resolution["nodes"]:
        source = node["source"]
        coordinate = node["coordinate"]
        if coordinate == resolution["root-coordinate"] or source["kind"] == "sysroot":
            continue
        group, name, version = coordinate.split(":")
        if source["kind"] == "path" and group == "scoop" and (name in office_members() or name == "scoop.llm.compat"):
            path = (project / source["path"]).resolve()
            if path != project.parent.resolve() / name:
                raise ValueError(f"Unexpected Office dependency: {path}")
            result[name] = path
            continue
        if source.get("registry") != "https://registry.scoop-lang.org/":
            raise ValueError(f"Unpublished dependency: {coordinate}")
        # Use the registry package that matches the resolved version.
        (path,) = (cache / "registry-v6").glob(f"*/src/{group}/{name}/{version}")
        result[name] = path
    return result


def notices(work, bundle, sdk, dependencies):
    directory = bundle / "licenses"
    directory.mkdir()
    shutil.copyfile(work / "Noto-LICENSE.txt", directory / "Noto-LICENSE.txt")
    shutil.copyfile(HERE / "about.html", directory / "index.html")
    with ZipFile(directory / "notices.zip", "w") as archive:

        def add(name, path):
            # Stable timestamps keep identical assets at the same URL.
            archive.writestr(
                ZipInfo(name), path.read_bytes(), compress_type=ZIP_DEFLATED
            )

        add("Cone.lock", work / "project/Cone.lock")
        for module in ("assistant", "panels"):
            add(module + "/Cone.lock", work / module / "Cone.lock")
        add("Lucide-LICENSE.txt", HERE.parent.parent / "packaging/Lucide-LICENSE.txt")
        add("DejaVu-LICENSE.txt", HERE / "fonts/LICENSE")
        add("Noto-LICENSE.txt", work / "Noto-LICENSE.txt")
        add("scoop/VERSION", sdk / "VERSION")
        for license_file in sorted(ROOT.glob("LICENSE-*")):
            add(license_file.name, license_file)
            for member in office_members():
                add(member + "/" + license_file.name, license_file)
        for name, root in {"scoop": sdk / "share/licenses", **dependencies}.items():
            for path in sorted(root.rglob("*")):
                if not path.is_file():
                    continue
                rel = path.relative_to(root)
                if (
                    name == "scoop"
                    or rel.parts[0].lower() == "licenses"
                    or path.name.lower().startswith(
                        ("license", "licence", "notice", "copying", "copyright", "unicode-license")
                    )
                ):
                    add(f"{name}/{rel.as_posix()}", path)
        included = archive.namelist()
        for family in ("Liberation", "Carlito"):
            license_name = f"scoop.document.editor/src/fonts/LICENSE-{family}.txt"
            if license_name not in included:
                raise ValueError(f"Missing font license for {family}")
        for prefix in ("scoop.office.docx/", "scoop.office.xlsx/", "scoop.office.pptx/", "scoop.text.layout.skia/", "scoop/"):
            if not any(
                name.startswith(prefix) and name != "scoop/VERSION" for name in included
            ):
                raise ValueError(f"Missing notices for {prefix}")


def office_members():
    workspace = tomllib.loads((ROOT / "Cone.toml").read_text())["workspace"]
    return [
        Path(d).name for d in workspace["members"]
        if d in (
            "src/scoop.office", "src/scoop.document.editing", "src/scoop.document.view",
            "src/scoop.document.layout", "src/scoop.document.editor", "src/scoop.text.layout",
            "src/scoop.text.layout.skia",
        )
        or d.startswith("src/scoop.office.")
    ]


def prepare_project(project):
    # Keep the editor and paragraph layout engine at the same revision as the app.
    # No test fixtures, compiler outputs or parent workspace overrides are copied.
    members = office_members()
    for member in members:
        folder = project.parent / member
        source = ROOT / "src" / member
        shutil.copytree(source / "src", folder / "src", dirs_exist_ok=True)
        if member == "scoop.text.layout.skia":
            shutil.copytree(source / "native", folder / "native", dirs_exist_ok=True)
            shutil.copyfile(source / "UNICODE-LICENSE.txt", folder / "UNICODE-LICENSE.txt")
        for file in ("Cone.toml", "README.md"):
            shutil.copyfile(source / file, folder / file)
    # Use the editor history from this checkout with the same registry text
    # dependency as the Wasm layout engine. Stage only the manifest in the build tree.
    for name in members:
        manifest = project.parent / name / "Cone.toml"
        dependencies, _, tests = manifest.read_text().partition("[test-dependencies]")
        # The Skia adapter also declares its target-specific native bridge.
        source = dependencies
        if "[native]" in tests:
            source += "[native]" + tests.partition("[native]")[2]
        for dep in tomllib.loads(source)["dependencies"].values():
            if isinstance(dep, dict) and "path" in dep and Path(dep["path"]).name not in members:
                source = source.replace(
                    '{ path = "' + dep["path"] + '", version = "' + dep["version"] + '" }',
                    '"' + dep["version"] + '"')
        manifest.write_text(source)
    for subdir in ("src", "native"):
        shutil.copytree(HERE / subdir, project / subdir)
    shutil.copytree(HERE.parent / "workspace", project / "src/workspace")
    shutil.copytree(HERE.parent / "collaboration/src", project / "src/collaboration")
    shutil.copyfile(HERE.parent / "collaboration/web.scoop", project / "src/collaboration/clock.scoop")
    shutil.copytree(HERE.parent / "shared", project / "src/shared")
    shutil.copyfile(HERE.parent / "native/platform/slide_font.c", project / "native/slide_font.c")
    shutil.copyfile(HERE / "mount.c", project / "mount.c")
    shutil.copytree(HERE / "common", project / "src/common")
    manifest = (HERE / "Cone.toml").read_text().replace('"../../vendor/scoop-text/src/', '"../')
    shutil.copyfile(HERE.parent / "graphics/pictures.scoop", project / "src/word-pictures.scoop")
    (project / "Cone.toml").write_text(manifest)


def prepare_canvas(project):
    shutil.copytree(HERE / "canvas", project, dirs_exist_ok=True)
    stage_editor(project)
    shutil.copyfile(HERE / "common/lifetime.scoop", project / "src/lifetime.scoop")
    shutil.copyfile(HERE.parent / "native/platform/slide_font.c", project / "slide_font.c")


def stage_sdk(work, sdk, graphics):
    # Local Skia adapters use the same headers as the resolved graphics archive.
    includes = tomllib.loads((graphics / "Cone.toml").read_text())["native"]["include"]
    (headers,) = (
        entry["path"]
        for entry in includes
        if isinstance(entry, dict)
        and entry.get("when", {}).get("env") == "wasmgc"
        and Path(entry["path"]).parent == Path("native/headers/skia")
    )
    staged = work / "sdk"
    shutil.copytree(sdk, staged)
    shutil.copytree(graphics / headers, staged / "lib" / TARGET / "include/skia")
    return staged


def compile_office(work, bundle, offline):
    sdk = toolchain()
    project = work / "project"
    prepare_project(project)
    cache = Path(os.environ.get("SCOOP_PACKAGE_CACHE_DIR", work / "packages")).resolve()
    flags = ["--target", TARGET, "--sysroot", sdk]
    # Both source packages and target-specific static libraries must be cached.
    pm_flags = [*flags, "--package-cache-dir", cache]
    if offline:
        pm_flags.append("--offline")
    for command in ("resolve", "fetch"):
        subprocess.run(["scoop", "pm", command, project, *pm_flags], check=True)
    dependencies = packages(project, cache)
    sdk = stage_sdk(work, sdk, dependencies["scoop.graphics"])
    flags = ["--target", TARGET, "--sysroot", sdk]
    subprocess.run(
        [
            "scoop",
            "build",
            project,
            *flags,
            "--package-cache",
            cache,
            "--frozen",
            "--release",
            "--web-resource",
            work / FONT,
            "--web-resource", HERE / "fonts/DejaVuSans.ttf",
            "--web-resource", HERE / "fonts/DejaVuSerif.ttf",
            "--web-resource", HERE / "fonts/DejaVuSansMono.ttf",
            "-o",
            work / "engine.web",
        ],
        check=True,
    )
    # Scoop also writes lock files and build records next to the output.
    # Only the public Web application directory belongs in the release.
    shutil.copytree(work / "engine.web", bundle / "engine.web")
    # Keep synchronous edit ports on the UI thread. Only model commands and
    # their JSON codecs belong here. Fonts and file conversion stay in the worker.
    panels = work / "panels"
    shutil.copytree(HERE / "panels", panels, dirs_exist_ok=True)
    shutil.copyfile(HERE / "mount.c", panels / "mount.c")
    shutil.copytree(HERE / "common", panels / "src/common")
    for source in ("sheet/example.scoop", "sheet/annotations.scoop", "slides/design.scoop"):
        shutil.copyfile(HERE.parent / "shared" / source, panels / "src" / Path(source).name)
    for command in ("resolve", "fetch"):
        subprocess.run(["scoop", "pm", command, panels, *pm_flags], check=True)
    subprocess.run(["scoop", "build", panels, *flags, "--package-cache", cache,
                    "--frozen", "--release", "-o", work / "panels.web"], check=True)
    shutil.copytree(work / "panels.web", bundle / "panels.web")
    dependencies.update(packages(panels, cache))
    # The model runs in its own small, cancellable Wasm instance per turn.
    # No credentials, network clients or provider state enter the pagers.
    worker = work / "assistant"
    shared = HERE.parent / "assistant"
    compat = work / "scoop.llm.compat"
    shutil.copytree(shared / "scoop.llm.compat/src", compat / "src", dirs_exist_ok=True)
    for name in ("Cone.toml", "README.md"):
        shutil.copyfile(shared / "scoop.llm.compat" / name, compat / name)
    shutil.copytree(shared / "wasm", worker, dirs_exist_ok=True)
    for src in (shared / "client.scoop", HERE.parent / "collaboration/src/json.scoop"):
        shutil.copyfile(src, worker / "src" / src.name)
    for command in ("resolve", "fetch"):
        subprocess.run(["scoop", "pm", command, worker, *pm_flags], check=True)
    subprocess.run(["scoop", "build", worker, *flags, "--package-cache", cache,
                    "--frozen", "--release", "-o", work / "assistant.web"], check=True)
    shutil.copytree(work / "assistant.web", bundle / "assistant.web")
    dependencies.update(packages(worker, cache))
    # The interactive editor is a single Scoop UI application. The worker
    # modules above remain available to existing headless consumers.
    canvas = work / "office-ui"
    prepare_canvas(canvas)
    for command in ("resolve", "fetch"):
        subprocess.run(["scoop", "pm", command, canvas, *pm_flags], check=True)
    subprocess.run(
        [
            "scoop",
            "build",
            canvas,
            *flags,
            "--package-cache",
            cache,
            "--frozen",
            "--release",
            "--web-resource",
            work / FONT,
            "--web-resource", HERE / "fonts/DejaVuSans.ttf",
            "--web-resource", HERE / "fonts/DejaVuSerif.ttf",
            "--web-resource", HERE / "fonts/DejaVuSansMono.ttf",
            "-o",
            work / "office.web",
        ],
        check=True,
    )
    # Scoop also writes lock files and build records next to the output.
    # Only the public Web application directory belongs in the release.
    shutil.copytree(work / "office.web", bundle / "office.web")
    dependencies.update(packages(canvas, cache))
    notices(work, bundle, sdk, dependencies)


def connect_assets(entry):
    """Give the generated host a per-instance resource map. Keep the SDK fallback."""
    source = entry.read_text()
    if "function applicationBytes(url, assets)" in source:
        return
    for before, after in (
        ("function applicationBytes(url) {", "function applicationBytes(url, assets) {\n"
         "    if (assets?.has(url.href)) return assets.get(url.href).arrayBuffer();"),
        ("function loadResources()", "function loadResources(assets)"),
        ('"./resources.json", import.meta.url))', '"./resources.json", import.meta.url), assets)'),
        ("await applicationBytes(url)", "await applicationBytes(url, assets)"),
        ('"./app.wasm", import.meta.url))', '"./app.wasm", import.meta.url), options.assets)'),
        ("loadResources().then", "loadResources(options.assets).then"),
        ("createNative({ scoopResources,", "createNative({ locateFile: options.locateFile, scoopResources,"),
    ):
        if source.count(before) != 1:
            raise RuntimeError(f"Unexpected Wasm host loader in {entry}: {before}")
        source = source.replace(before, after)
    entry.write_text(source)


def stage(site, bundle):
    glyphs = json.loads((HERE.parent / "assets/lucide.json").read_text("utf-8"))
    shapes = json.dumps({**glyphs["paths"], **glyphs["extra"]}, ensure_ascii=False)
    (bundle / "glyphs.mjs").write_text("export default " + shapes + ";\n", "utf-8")
    for path in (HERE / "web").iterdir():
        if path.suffix in (".mjs", ".css", ".svg"):
            shutil.copyfile(path, bundle / path.name)
    shutil.copyfile(HERE / "web/compat.html", bundle / "compat.html")
    shared = ROOT / "examples/web-word-lite"
    shutil.copyfile(shared / "web/loading.css", bundle / "loading.css")
    connect_assets(bundle / "office.web/app.mjs")
    connect_assets(bundle / "panels.web/app.mjs")
    sizes = {}
    for folder in ("engine.web", "office.web", "panels.web"):
        directory = bundle / folder
        names = ["app.wasm", "native.wasm", "resources.json", *json.loads((directory / "resources.json").read_text())]
        sizes[folder] = {name: (directory / name).stat().st_size for name in names}
    loader = (shared / "web/loading.mjs").read_text()
    if "/*sizes*/{}" not in loader:
        raise RuntimeError("Missing loading manifest placeholder")
    (bundle / "loading.mjs").write_text(loader.replace("/*sizes*/{}", json.dumps(sizes)))
    release = "releases/" + release_id(bundle)
    html = (HERE / "web/index.html").read_text()
    (site / "releases").mkdir(parents=True)
    shutil.copytree(bundle, site / release)
    (site / "index.html").write_text(html.replace('="./', f'="./{release}/'))
    print(f"Built {site} ({release})")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site", type=Path, help="new, empty output directory")
    parser.add_argument(
        "--fonts-dir", type=Path, help="reuse the pinned Scoop UI Gallery fonts"
    )
    parser.add_argument(
        "--offline", action="store_true", help="use the local package and font caches"
    )
    args = parser.parse_args()
    if args.offline and not args.fonts_dir:
        parser.error("--offline requires --fonts-dir")
    if args.site.exists() and any(args.site.iterdir()):
        parser.error("output directory must be empty")
    with tempfile.TemporaryDirectory(prefix="scoop-office-") as tmp:
        work = Path(tmp)
        bundle = work / "bundle"
        bundle.mkdir()
        fonts(work, args.fonts_dir)
        compile_office(work, bundle, args.offline)
        stage(args.site, bundle)


if __name__ == "__main__":
    main()
