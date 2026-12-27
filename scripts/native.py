"""Build Scoop Office as machine code using the native Scoop UI and Skia."""
import argparse
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import tomllib

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "app/native"
TEXT = ROOT / "vendor/scoop-text"
EDITOR = TEXT / "examples/word-lite"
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


def stage(project, pane=None):
    """Compile shared editor sources in this Cone, preserving internal visibility."""
    project.mkdir(parents=True, exist_ok=True)
    for name in ("src", "tests"):
        dest = project / name
        if dest.exists():
            shutil.rmtree(dest)
        if not pane:
            if (APP / name).is_dir():
                shutil.copytree(APP / name, dest)
        else:
            for part in ("core", pane):
                source = APP / name / part
                if source.is_dir():
                    shutil.copytree(source, dest / part)
    if (project / "platform").exists():
        shutil.rmtree(project / "platform")
    shutil.copytree(APP / "platform", project / "platform")
    (project / "headers/gtk").mkdir(parents=True, exist_ok=True)
    shared = project / "src/shared"
    shutil.copyfile(ROOT / "app/assistant/client.scoop", project / "src/assistant-client.scoop")
    shutil.copytree(ROOT / "app/collaboration/src", project / "src/collaboration")
    shutil.copyfile(ROOT / "app/collaboration/native.scoop", project / "src/collaboration/clock.scoop")
    if not pane or pane == "word":
        shutil.copytree(ROOT / "app/collaboration/tests", project / "tests/collaboration")
    shutil.copytree(EDITOR / "src", shared, ignore=shutil.ignore_patterns(
        "main.scoop", "benchmark.scoop", "desktop.scoop", "reader.scoop", "window.scoop"))
    run("git", "apply", "--no-index", ROOT / "app/stationery.patch", cwd=shared)
    run("git", "apply", "--no-index", ROOT / "app/collaboration/editor.patch",
        ROOT / "app/collaboration/coauthor.patch", ROOT / "app/collaboration/anchor.patch",
        ROOT / "app/collaboration/scroll.patch", cwd=shared)
    if pane:
        (project / "src/probe.scoop").write_text("package scoop.examples.wordlite\nfun main() {}\n")
    (project / "Cone.toml").write_text((APP / "Cone.toml").read_text(encoding="utf-8"), encoding="utf-8")


def resolved_version(project, host, name):
    resolutions = tomllib.loads((project / "Cone.lock").read_text("utf-8"))["resolutions"]
    version, = {node["coordinate"].split(":")[2]
                for item in resolutions if item["target"] == host and item["purpose"] == "production"
                for node in item["nodes"] if node["coordinate"].startswith(f"scoop:{name}:")}
    return version


def prepare_gtk(project, host, cache):
    """Build the print bridge against the exact GTK4 ABI used by scoop.window."""
    if not host.endswith("-linux-gnu"):
        return
    version = resolved_version(project, host, "scoop.window")
    pattern = f"registry-v6/*/src/scoop/scoop.window/{version}/native/headers/gtk/{host}"
    for headers in cache.glob(pattern):
        if (headers / "gtk/gtk.h").is_file() and (headers / "cairo.h").is_file():
            shutil.copytree(headers, project / "headers/gtk", dirs_exist_ok=True)
            return
    raise SystemExit(f"Missing GTK4 headers for scoop.window {version} on {host}.")


def prepare_sdk(root, host, cache, work, ui, offline, project):
    version = resolved_version(project, host, "scoop.graphics")
    relative = Path("lib", host, "include", "skia")
    if (root / relative / "include/core/SkCanvas.h").is_file():
        return root
    sdk = work / "sdk"
    shutil.copytree(root, sdk)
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


def main():
    opts = argparse.ArgumentParser()
    opts.add_argument("--offline", action="store_true")
    opts.add_argument("--pane", choices=["sheet", "slides", "word"])
    opts.add_argument("--ui", type=Path, default=ROOT.parent / "scoop-ui")
    opts.add_argument("--target")
    opts.add_argument("--stage", action="store_true")
    mode = opts.add_mutually_exclusive_group()
    for name in ("test", "check", "bundle", "build"):
        mode.add_argument("--" + name, action="store_true")
    args, launch = opts.parse_known_args()
    if not (EDITOR / "run.py").is_file():
        opts.error("Run git submodule update --init first")

    info = toolchain_info()
    host = args.target or default_target(info["Host"])
    cache = Path(os.environ.get("SCOOP_PACKAGE_CACHE_DIR", Path.home() / ".scoop/packages")).resolve()
    project = ROOT / "build" / ("native-" + (args.pane or host))
    stage(project, args.pane)
    if args.stage:
        return
    target = ["--target", host]
    for verb in ("resolve", "fetch"):
        run(DRIVER, "pm", verb, project, "--package-cache-dir", cache, *target,
            *(["--offline"] if args.offline else []))
    prepare_gtk(project, host, cache)
    binary = project / ("scoop-office.exe" if "windows" in host else "scoop-office")
    with tempfile.TemporaryDirectory() as tmp:
        sdk = prepare_sdk(Path(info["Root"]), host, cache, Path(tmp), args.ui, args.offline, project)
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
                "--config", ROOT / "packaging/Bundle.toml", "--output-dir", ROOT / "dist/native")
            return
    run(binary, *launch)


if __name__ == "__main__":
    main()
