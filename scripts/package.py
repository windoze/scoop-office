"""Run the native distribution and create release inputs without a Web build."""
from pathlib import Path
import argparse
import json
import os
import plistlib
import shutil
import subprocess
import sys
import tempfile
import tomllib
from xml.etree import ElementTree
from zipfile import ZipFile

from native import default_target, toolchain_info

ROOT = Path(__file__).resolve().parents[1]


def run(*args, **kwargs):
    print("+", *args, flush=True)
    return subprocess.run(args, check=True, **kwargs)


def smoke_macos(binary, fixture, work, headless):
    # Launch the actual Mach-O so failures include the process output.
    # Exercise the packaged document renderer even on VMs without a Metal device.
    run(binary, "--preview", work / "preview", "--open", fixture)
    pages = json.loads((work / "preview.layout.json").read_text())["pages"]
    if pages < 1:
        raise RuntimeError("No pages in the macOS preview")
    for page in range(1, pages + 1):
        image = (work / f"preview-{page}.png").read_bytes()
        if not image.startswith(b"\x89PNG\r\n\x1a\n") or not image.endswith(b"IEND\xaeB`\x82"):
            raise RuntimeError(f"Invalid preview image for page {page}")

    # A hosted Mac can expose a Metal device without delivering a display
    # link. Select the renderer explicitly, never retry failed tests as raster.
    mode = "--smoke-raster" if headless else "--smoke"
    log = work / "smoke.log"
    with log.open("wb") as output:
        try:
            run(binary, mode, stdout=output, stderr=subprocess.STDOUT)
        finally:
            messages = log.read_text(errors="replace")
            print(messages, flush=True)
    if "Scoop Office native smoke passed" not in messages:
        raise RuntimeError("Native smoke test exited before completing the workspace checks")


def main():
    options = argparse.ArgumentParser()
    options.add_argument("--headless", action="store_true", help="Use raster surfaces for macOS CI")
    options.add_argument("--offline", action="store_true")
    options.add_argument("--ui", type=Path, default=ROOT.parent / "scoop-ui")
    options.add_argument("--local-window", action="store_true", help="Build scoop.window from the --ui checkout")
    options.add_argument("--output", type=Path, default=ROOT / "artifacts")
    args = options.parse_args()
    os.chdir(ROOT)
    meta = tomllib.loads(Path("packaging/Bundle.toml").read_text())["bundle"]
    version = meta["version"]
    assert version == json.loads(Path("package.json").read_text())["version"]
    assert version == tomllib.loads(Path("app/native/Cone.toml").read_text())["cone"]["version"]
    host = default_target(toolchain_info()["Host"])
    run(sys.executable, "scripts/native.py", "--bundle", "--target", host, "--ui", args.ui,
        *(["--local-window"] if args.local_window else []),
        *(["--offline"] if args.offline else []))
    out = args.output
    out.mkdir(exist_ok=True, parents=True)
    base = ROOT / "dist/native" / host / "prebuilt" / meta["identifier"]
    binary = ROOT / "build" / ("native-" + host) / ("scoop-office.exe" if os.name == "nt" else "scoop-office")
    prefix = "Scoop-Office-" + version
    with tempfile.TemporaryDirectory() as d:
        work = Path(d)
        sample = ROOT / "docs/examples/风起五丈原-设问.wordlite"
        run(binary, "--preview", work / "sample", "--open", sample)
        fixture = work / "sample.docx"
        with ZipFile(fixture) as archive:
            assert archive.testzip() is None
            document = ElementTree.fromstring(archive.read("word/document.xml"))
            assert "风起五丈原" in "".join(document.itertext())
        odt = work / "converted.odt"
        run(binary, "--convert", fixture, odt)
        with ZipFile(odt) as archive:
            assert archive.testzip() is None and "content.xml" in archive.namelist()
            assert "风起五丈原" in "".join(ElementTree.fromstring(archive.read("content.xml")).itertext())
        original = odt.read_bytes()
        refused = subprocess.run([binary, "--convert", fixture, odt], capture_output=True)
        if refused.returncode != 1 or odt.read_bytes() != original:
            raise RuntimeError("Conversion must reject an existing output and leave it unchanged")
        if sys.platform == "darwin":
            app = base / "app" / "Scoop Office.app"
            run("codesign", "--verify", "--deep", "--strict", app)
            app_info = plistlib.loads((app / "Contents/Info.plist").read_bytes())
            packaged = app / "Contents/MacOS" / app_info["CFBundleExecutable"]
            run("lipo", packaged, "-verify_arch", "arm64")
            assert not any(f.suffix in (".wasm", ".asar") or "Electron" in f.name for f in app.rglob("*"))
            smoke_macos(packaged, fixture, work, args.headless)
            run("ditto", "-c", "-k", "--keepParent", app, out / "macos-input.zip")
        elif sys.platform == "win32":
            installer, = (base / "nsis").glob("*.exe")
            run("7z", "x", "-y", installer, "-o" + str(work), stdout=subprocess.DEVNULL)
            installed, = work.rglob("scoop-office.exe")
            run(installed, "--smoke")
            shutil.copy2(installer, out / (prefix + "-win-x64.exe"))
        elif sys.platform.startswith("linux"):
            deb, = (base / "deb").glob("*.deb")
            image, = (base / "appimage").glob("*.AppImage")
            run("dpkg-deb", "-x", deb, work)
            run("xvfb-run", "-a", work / "usr/bin/scoop-office", "--smoke")
            run(image, "--appimage-extract", cwd=work, stdout=subprocess.DEVNULL)
            run("xvfb-run", "-a", work / "squashfs-root/AppRun", "--smoke")
            shutil.copy2(deb, out / (prefix + "-linux-x64.deb"))
            shutil.copy2(image, out / (prefix + "-linux-x64.AppImage"))
        else:
            raise RuntimeError("Unsupported host " + host)


if __name__ == "__main__":
    # Redirected Windows logs can use CP1252. Escape unsupported characters
    # only in diagnostics, leaving the Unicode paths passed to the app intact.
    sys.stdout.reconfigure(errors="backslashreplace")
    main()
