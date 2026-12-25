"""Run the native distribution and create release inputs without a Web build."""
from pathlib import Path
import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import tomllib
from zipfile import ZipFile

from native import default_target, toolchain_info

ROOT = Path(__file__).resolve().parents[1]


def run(*args, **kwargs):
    print("+", *args, flush=True)
    return subprocess.run(args, check=True, **kwargs)


def smoke_macos(binary, fixture, work):
    # Launch the actual Mach-O so failures and timeouts include the process output.
    # Exercise the packaged document renderer even on VMs without a Metal device.
    run(binary, "--preview", work / "preview", "--open", fixture, timeout=120)
    pages = json.loads((work / "preview.layout.json").read_text())["pages"]
    if pages < 1:
        raise RuntimeError("No pages in the macOS preview")
    for page in range(1, pages + 1):
        image = (work / f"preview-{page}.png").read_bytes()
        if not image.startswith(b"\x89PNG\r\n\x1a\n") or not image.endswith(b"IEND\xaeB`\x82"):
            raise RuntimeError(f"Invalid preview image for page {page}")

    # The native window surface requires Metal and an active display.
    probe = """import Metal
import CoreGraphics
let available = MTLCreateSystemDefaultDevice()?.makeCommandQueue() != nil
print(available && CGDisplayIsActive(CGMainDisplayID()) != 0 ? "metal" : "raster")"""
    mode = subprocess.check_output(["xcrun", "swift", "-e", probe], text=True, timeout=90).strip()
    if mode == "raster":
        print("No Metal command queue or active display. Packaged raster preview passed.", flush=True)
        return
    if mode != "metal":
        raise RuntimeError(f"Unexpected display probe result: {mode!r}")
    log = work / "smoke.log"
    with log.open("wb") as output:
        try:
            run(binary, "--smoke", stdout=output, stderr=subprocess.STDOUT, timeout=120)
        finally:
            messages = log.read_text(errors="replace")
            print(messages, flush=True)
    if "Scoop Office native smoke passed" not in messages:
        raise RuntimeError("Native window test exited before completing the workspace checks")


def main():
    options = argparse.ArgumentParser()
    options.add_argument("--offline", action="store_true")
    options.add_argument("--ui", type=Path, default=ROOT.parent / "scoop-ui")
    options.add_argument("--output", type=Path, default=ROOT / "artifacts")
    args = options.parse_args()
    os.chdir(ROOT)
    meta = tomllib.loads(Path("packaging/Bundle.toml").read_text())["bundle"]
    version = meta["version"]
    assert version == json.loads(Path("package.json").read_text())["version"]
    assert version == tomllib.loads(Path("app/native/Cone.toml").read_text())["cone"]["version"]
    host = default_target(toolchain_info()["Host"])
    run(sys.executable, "scripts/native.py", "--bundle", "--target", host, "--ui", args.ui,
        *(["--offline"] if args.offline else []))
    out = args.output
    out.mkdir(exist_ok=True, parents=True)
    base = ROOT / "dist/native" / host / "prebuilt" / meta["identifier"]
    binary = ROOT / "build" / ("native-" + host) / ("scoop-office.exe" if os.name == "nt" else "scoop-office")
    prefix = "Scoop-Office-" + version
    with tempfile.TemporaryDirectory() as d:
        work = Path(d)
        fixture = ROOT / "vendor/scoop-text/examples/word-lite/regression/fixtures/Apache-POI/sample.docx"
        odt = work / "converted.odt"
        run(binary, "--convert", fixture, odt, timeout=60)
        with ZipFile(odt) as archive:
            assert archive.testzip() is None and "content.xml" in archive.namelist()
        if sys.platform == "darwin":
            app = base / "app" / "Scoop Office.app"
            run("codesign", "--verify", "--deep", "--strict", app)
            run("lipo", app / "Contents/MacOS/scoop-office", "-verify_arch", "arm64")
            assert not any(f.suffix in (".wasm", ".asar") or "Electron" in f.name for f in app.rglob("*"))
            smoke_macos(app / "Contents/MacOS/scoop-office", fixture, work)
            run("ditto", "-c", "-k", "--keepParent", app, out / "macos-input.zip")
        elif sys.platform == "win32":
            installer, = (base / "nsis").glob("*.exe")
            run("7z", "x", "-y", installer, "-o" + str(work), stdout=subprocess.DEVNULL)
            installed, = work.rglob("scoop-office.exe")
            run(installed, "--smoke", timeout=120)
            shutil.copy2(installer, out / (prefix + "-win-x64.exe"))
        elif sys.platform.startswith("linux"):
            deb, = (base / "deb").glob("*.deb")
            image, = (base / "appimage").glob("*.AppImage")
            run("dpkg-deb", "-x", deb, work)
            run("xvfb-run", "-a", work / "usr/bin/scoop-office", "--smoke", timeout=120)
            run(image, "--appimage-extract", cwd=work, stdout=subprocess.DEVNULL)
            run("xvfb-run", "-a", work / "squashfs-root/AppRun", "--smoke", timeout=120)
            shutil.copy2(deb, out / (prefix + "-linux-x64.deb"))
            shutil.copy2(image, out / (prefix + "-linux-x64.AppImage"))
        else:
            raise RuntimeError("Unsupported host " + host)


if __name__ == "__main__":
    main()
