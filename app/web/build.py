"""Build Scoop Office from the checked out Office formats and published dependencies."""

import argparse
import hashlib
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import tomllib
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED

from release_tree import release_id

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1] / "vendor/scoop-text"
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
        if source["kind"] == "path" and group == "scoop" and name in office_members():
            path = (project / source["path"]).resolve()
            if path != project.parent.resolve() / name:
                raise ValueError(f"Unexpected Office dependency: {path}")
            result[name] = path
            continue
        if source.get("registry") != "https://registry.scoop-lang.org/":
            raise ValueError(f"Unpublished dependency: {coordinate}")
        # Scoop 0.1.10 uses registry-v6/<registry-id>/src/<group>/<name>/<version>.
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
                        ("license", "licence", "notice", "copying", "copyright")
                    )
                ):
                    add(f"{name}/{rel.as_posix()}", path)
        included = archive.namelist()
        for prefix in ("scoop.office.docx/", "scoop.office.xlsx/", "scoop.office.pptx/", "scoop.text.layout.skia/", "scoop/"):
            if not any(
                name.startswith(prefix) and name != "scoop/VERSION" for name in included
            ):
                raise ValueError(f"Missing notices for {prefix}")


def office_members():
    workspace = tomllib.loads((ROOT / "Cone.toml").read_text())["workspace"]
    return [
        Path(d).name for d in workspace["members"]
        if d in ("src/scoop.office", "src/scoop.document.editing", "src/scoop.document.view")
        or d.startswith("src/scoop.office.")
    ]


def prepare_project(project):
    # Stage only first-party Office sources at the same revision as the app.
    # No test fixtures, compiler outputs or parent workspace overrides are copied.
    members = office_members()
    for member in members:
        folder = project.parent / member
        source = ROOT / "src" / member
        shutil.copytree(source / "src", folder / "src", dirs_exist_ok=True)
        for file in ("Cone.toml", "README.md"):
            shutil.copyfile(source / file, folder / file)
    # Use the editor history from this checkout with the same registry text
    # dependency as the Wasm layout engine. Stage only the manifest in the build tree.
    for name in ("scoop.document.editing", "scoop.office.editing", "scoop.document.view"):
        manifest = project.parent / name / "Cone.toml"
        source = manifest.read_text().partition("[test-dependencies]")[0]
        for dep in tomllib.loads(source)["dependencies"].values():
            if isinstance(dep, dict) and "path" in dep and Path(dep["path"]).name not in members:
                source = source.replace(
                    '{ path = "' + dep["path"] + '", version = "' + dep["version"] + '" }',
                    '"' + dep["version"] + '"')
        manifest.write_text(source)
    for subdir in ("src", "native"):
        shutil.copytree(HERE / subdir, project / subdir)
    shutil.copytree(HERE.parent / "collaboration/src", project / "src/collaboration")
    shutil.copyfile(HERE.parent / "collaboration/web.scoop", project / "src/collaboration/clock.scoop")
    for source in ("slides/print", "sheet/print", "sheet/grid", "sheet/charts"):
        path = Path(source + ".scoop")
        (project / "src" / path.parent).mkdir(exist_ok=True)
        shutil.copyfile(HERE.parent / "native/src" / path, project / "src" / path)
    # Reuse the desktop application's model, commands and renderer verbatim.
    # Filesystem, window, IME and background-task drivers are host-specific.
    desktop = ROOT / "examples/word-lite/src"
    shared = project / "src/shared"
    for name in (
        "actions", "commands", "document", "drawing", "editor", "coauthor", "layout-report", "objects",
        "office-export", "office", "office-files", "passive", "pages", "pictures", "sample", "search",
        "storage", "styles", "visible", "reading-anchor", "formula/controller", "formula/layout",
        "formula/source", "proofing/inspectors", "proofing/session",
        "review/changes", "review/commands",
    ):
        path = Path(name + ".scoop")
        (shared / path.parent).mkdir(parents=True, exist_ok=True)
        shutil.copyfile(desktop / path, shared / path)
    # Keep the upstream editor's sample branding off users' own documents.
    subprocess.run(["git", "apply", HERE.parent / "stationery.patch"], cwd=shared, check=True)
    subprocess.run(["git", "apply", "--no-index", HERE.parent / "collaboration/editor.patch",
                    HERE.parent / "collaboration/coauthor.patch", HERE.parent / "collaboration/anchor.patch"],
                   cwd=shared, check=True)
    manifest = (HERE / "Cone.toml").read_text().replace('"../../vendor/scoop-text/src/', '"../')
    (project / "Cone.toml").write_text(manifest)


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
    # The model runs in its own small, cancellable Wasm instance per turn.
    # No credentials, network clients or provider state enter the pagers.
    worker = work / "assistant"
    shared = HERE.parent / "assistant"
    shutil.copytree(shared / "wasm", worker)
    for src in (shared / "client.scoop", HERE.parent / "collaboration/src/json.scoop"):
        shutil.copyfile(src, worker / "src" / src.name)
    for command in ("resolve", "fetch"):
        subprocess.run(["scoop", "pm", command, worker, *pm_flags], check=True)
    subprocess.run(["scoop", "build", worker, *flags, "--package-cache", cache,
                    "--frozen", "--release", "-o", work / "assistant.web"], check=True)
    shutil.copytree(work / "assistant.web", bundle / "assistant.web")
    dependencies.update(packages(worker, cache))
    notices(work, bundle, sdk, dependencies)


def stage(site, bundle):
    for path in (HERE / "web").iterdir():
        if path.suffix in (".mjs", ".css", ".svg"):
            shutil.copyfile(path, bundle / path.name)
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
