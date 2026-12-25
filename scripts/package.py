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

ROOT = Path(__file__).resolve().parents[1]


def run(*args, **kwargs):
    print("+", *args, flush=True)
    return subprocess.run(args, check=True, **kwargs)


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
    host = next(line[6:] for line in subprocess.check_output(
        ["scoopup", "show"], text=True).splitlines() if line.startswith("Host: "))
    run(sys.executable, "scripts/native.py", "--bundle", "--ui", args.ui,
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
            run("lipo", "-verify_arch", "arm64", app / "Contents/MacOS/scoop-office")
            assert not any(f.suffix in (".wasm", ".asar") or "Electron" in f.name for f in app.rglob("*"))
            log = work / "output.txt"
            run("open", "-n", "-W", "--stdout", log, "--stderr", work / "err.txt",
                app, "--args", "--smoke", timeout=120)
            if "Scoop Office native smoke passed" not in log.read_text():
                raise RuntimeError((work / "err.txt").read_text())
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
