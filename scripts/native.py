"""Build Scoop Office as machine code using the native Scoop UI and Skia."""
import argparse
from contextlib import contextmanager
import json
import os
from pathlib import Path
import shlex
import shutil
import subprocess
import sys
import tomllib

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "app/native"
TEXT = ROOT / "vendor/scoop-text"
DRIVER = "sco" if os.name == "nt" else "scoop"


def toolchain_info():
    return dict(line.split(": ", 1) for line in subprocess.check_output(
        ["scoopup", "show"], text=True).splitlines() if ": " in line)


def default_target(host):
    # Windows distributes the driver for a Rust host triple. Scoop packages
    # and the bundle output directory use the target ID from targets.toml.
    if host == "x86_64-pc-windows-gnullvm":
        return "x86_64-pc-windows-msvc-ucrt"
    return host


def run(*cmd, **kwargs):
    subprocess.run(cmd, check=True, **kwargs)


def write_glyphs(destination):
    # A native paint pass only needs numeric path commands. Embed the shared
    # paths as constants, so opening a toolbar never reads or parses a file.
    data = json.loads((ROOT / "app/assets/lucide.json").read_text("utf-8"))
    cases = "".join(f'    case "{key}" -> "{value}"\n' for key, value in data["paths"].items())
    destination.write_text(
        'package scoop.office.app\n\ninternal fun lucidePath(name: String): String = when (name) {\n'
        + cases + '    else -> ""\n}\n', "utf-8")


def stage(project, pane=None, local_window=None):
    """Stage Office host code. The editor is a regular library dependency."""
    project.mkdir(parents=True, exist_ok=True)
    for name in ("src", "tests"):
        dest = project / name
        if dest.exists():
            shutil.rmtree(dest)
        # The desktop host and the assistant use all three models even in
        # single-pane tests. Scope the tests, keeping their real dependencies.
        if pane and name == "src":
            shutil.copytree(APP / name, dest, ignore=shutil.ignore_patterns("main.scoop"))
        elif not pane:
            if (APP / name).is_dir():
                shutil.copytree(APP / name, dest)
        else:
            for part in ("core", pane):
                source = APP / name / part
                if source.is_dir():
                    shutil.copytree(source, dest / part)
    write_glyphs(project / "src/core/glyphs.scoop")
    if (project / "platform").exists():
        shutil.rmtree(project / "platform")
    shutil.copytree(APP / "platform", project / "platform")
    shutil.copyfile(ROOT / "packaging/icon.png", project / "platform/desktop/icon.png")
    (project / "headers/gtk").mkdir(parents=True, exist_ok=True)
    shutil.copytree(ROOT / "app/workspace", project / "src/workspace")
    shutil.copyfile(ROOT / "app/assistant/client.scoop", project / "src/assistant-client.scoop")
    shutil.copytree(ROOT / "app/collaboration/src", project / "src/collaboration")
    shutil.copyfile(ROOT / "app/collaboration/native.scoop", project / "src/collaboration/clock.scoop")
    for test in (ROOT / "app/collaboration/tests").glob("*.scoop"):
        if not pane or pane == ("slides" if test.name.startswith("slides-") else "word"):
            dest = project / "tests/collaboration"
            dest.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(test, dest / test.name)
    shutil.copytree(ROOT / "app/shared", project / "src/shared")
    if pane:
        (project / "src/probe.scoop").write_text("package scoop.office.app\nfun main() {}\n")
    shutil.copyfile(ROOT / "app/graphics/pictures.scoop", project / "src/word-pictures.scoop")
    manifest = (APP / "Cone.toml").read_text(encoding="utf-8")
    if local_window:
        window = local_window.resolve()
        if not (window / "Cone.toml").is_file():
            raise SystemExit(f"Missing local scoop.window at {window}. Check --ui.")
        path = Path(os.path.relpath(window, project)).as_posix()
        quoted = json.dumps(path, ensure_ascii=False)
        manifest = manifest.replace(
            "[overrides]\n", f'[overrides]\n"scoop:scoop.window" = {{ path = {quoted} }}\n', 1)
    (project / "Cone.toml").write_text(manifest, encoding="utf-8")


def resolved_version(project, host, name):
    resolutions = tomllib.loads((project / "Cone.lock").read_text("utf-8"))["resolutions"]
    version, = {node["coordinate"].split(":")[2]
                for item in resolutions if item["target"] == host and item["purpose"] == "production"
                for node in item["nodes"] if node["coordinate"].startswith(f"scoop:{name}:")}
    return version


def prepare_gtk(project, host, cache, local_window=False):
    """Build the print bridge against the exact GTK4 ABI used by scoop.window."""
    if not host.endswith("-linux-gnu"):
        return
    if local_window:
        # The source checkout uses sysroot headers instead of the registry package's copy.
        flags = subprocess.check_output(
            ["pkg-config", "--cflags-only-I", "gtk4", "libadwaita-1"], text=True)
        headers = project / "headers/gtk"
        for flag in shlex.split(flags):
            if flag.startswith("-I"):
                shutil.copytree(flag[2:], headers, dirs_exist_ok=True)
        return headers
    version = resolved_version(project, host, "scoop.window")
    pattern = f"registry-v6/*/src/scoop/scoop.window/{version}/native/headers/gtk/{host}"
    for headers in cache.glob(pattern):
        if (headers / "gtk/gtk.h").is_file() and (headers / "cairo.h").is_file():
            shutil.copytree(headers, project / "headers/gtk", dirs_exist_ok=True)
            return
    raise SystemExit(f"Missing GTK4 headers for scoop.window {version} on {host}.")


@contextmanager
def local_toolchain(project):
    # Scoop includes the sysroot path in its native compilation cache keys.
    # Reuse the staging path and refresh the SDK and headers on every build.
    work = project / "toolchain"
    if work.exists():
        shutil.rmtree(work)
    work.mkdir()
    try:
        yield work
    finally:
        shutil.rmtree(work)


def prepare_sdk(root, host, cache, work, ui, offline, project, gtk_headers=None):
    version = resolved_version(project, host, "scoop.graphics")
    relative = Path("lib", host, "include", "skia")
    has_skia = (root / relative / "include/core/SkCanvas.h").is_file()
    if has_skia and not gtk_headers:
        return root
    sdk = work / "sdk"
    shutil.copytree(root, sdk)
    if gtk_headers:
        shutil.copytree(gtk_headers, sdk / "lib" / host / "include/gtk", dirs_exist_ok=True)
    if has_skia:
        return sdk
    # scoop.graphics can share one set of Skia headers across several targets
    # (e.g. MSVC and MinGW). Resolve this from the selected package manifest.
    arch, _, os_name, *env = host.split("-", 3)
    if env == ["ohos"]:
        os_name = "hmos"
    facts = {"arch": arch, "os": os_name, "env": env[0] if env else "none"}
    for manifest in cache.glob(f"registry-v6/*/src/scoop/scoop.graphics/{version}/Cone.toml"):
        includes = tomllib.loads(manifest.read_text("utf-8"))["native"]["include"]
        for entry in includes:
            if entry.get("when") != facts:
                continue
            path = Path(entry.get("path", ""))
            if path.parent != Path("native/headers/skia"):
                continue
            headers = manifest.parent / path
            if (headers / "include/core/SkCanvas.h").is_file():
                shutil.copytree(headers, sdk / relative, dirs_exist_ok=True)
                return sdk
    if offline or not (ui / ".github/scripts/graphics_headers.py").is_file():
        raise SystemExit(f"Missing Skia headers for scoop.graphics {version} on {host}. Supply --ui.")
    sys.path.insert(0, str(TEXT / ".github/scripts"))
    from workspace import prepare_graphics
    prepare_graphics(ui, host, sdk, work, version)
    return sdk


def copy_font_licenses(output):
    fonts = TEXT / "src/scoop.document.editor/src/fonts"
    for family in ("Liberation", "Carlito"):
        shutil.copyfile(fonts / f"LICENSE-{family}.txt", output / f"LICENSE-{family}.txt")


def bundle_config(project, host):
    source = ROOT / "packaging/Bundle.toml"
    output = project / "packaging"
    shutil.copytree(source.parent, output, dirs_exist_ok=True)
    copy_font_licenses(output)
    dest = output / source.name
    if not host.endswith("-apple-darwin"):
        return dest
    # The macOS application menu uses CFBundleName, which scoop-bundle
    # derives from the executable name. Keep the CLI and other platforms intact.
    text = source.read_text(encoding="utf-8")
    meta = tomllib.loads(text)["bundle"]
    dest.write_text(text.replace(f'\nname = "{meta["name"]}"', f'\nname = "{meta["display-name"]}"', 1),
                    encoding="utf-8")
    return dest


def main():
    opts = argparse.ArgumentParser()
    opts.add_argument("--offline", action="store_true")
    opts.add_argument("--pane", choices=["sheet", "slides", "word"])
    opts.add_argument("--ui", type=Path, default=ROOT.parent / "scoop-ui")
    opts.add_argument("--local-window", action="store_true", help="Build scoop.window from the --ui checkout")
    opts.add_argument("--target")
    opts.add_argument("--stage", action="store_true")
    mode = opts.add_mutually_exclusive_group()
    for name in ("test", "check", "bundle", "build"):
        mode.add_argument("--" + name, action="store_true")
    args, launch = opts.parse_known_args()
    if not (TEXT / "src/scoop.document.editor/Cone.toml").is_file():
        opts.error("Run git submodule update --init first")

    info = toolchain_info()
    host = args.target or default_target(info["Host"])
    cache = Path(os.environ.get("SCOOP_PACKAGE_CACHE_DIR", Path.home() / ".scoop/packages")).resolve()
    project = ROOT / "build" / ("native-" + (args.pane or host))
    stage(project, args.pane, args.ui / "src/scoop.window" if args.local_window else None)
    if args.stage:
        return
    target = ["--target", host]
    for verb in ("resolve", "fetch"):
        run(DRIVER, "pm", verb, project, "--package-cache-dir", cache, *target,
            *(["--offline"] if args.offline else []))
    gtk_headers = prepare_gtk(project, host, cache, args.local_window)
    binary = project / ("scoop-office.exe" if "windows" in host else "scoop-office")
    with local_toolchain(project) as work:
        sdk = prepare_sdk(Path(info["Root"]), host, cache, work, args.ui, args.offline, project, gtk_headers)
        flags = ["--release", "--sysroot", sdk, "--package-cache", cache, *target]
        if not args.test:
            flags.append("--frozen")
        elif args.offline:
            flags.append("--offline")
        if args.check or args.test:
            run(DRIVER, "check" if args.check else "test", project, *flags)
            return
        run(DRIVER, "build", project, *flags, "-o", binary)
        if args.build:
            print(binary)
            return
        if args.bundle:
            tool = os.environ.get("SCOOP_BUNDLE")
            run(*([tool] if tool else [DRIVER, "bundle"]), "--executable", binary, "--target", host,
                "--config", bundle_config(project, host), "--output-dir", ROOT / "dist/native")
            return
    run(binary, *launch)


if __name__ == "__main__":
    main()
