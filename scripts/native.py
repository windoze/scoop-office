"""Run upstream native tests or package the optional native editor and CLI."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
EDITOR = ROOT / "vendor/scoop-text/examples/word-lite"
if not (EDITOR / "run.py").is_file():
    sys.exit("Run git submodule update --init first")
if sys.argv[1:] != ["--bundle"]:
    sys.exit(subprocess.call([sys.executable, EDITOR / "run.py", *sys.argv[1:]]))

sys.path.insert(0, str(EDITOR))
from run import prepare_sdk

info = dict(line.split(": ", 1) for line in subprocess.check_output(
    ["scoopup", "show"], text=True).splitlines() if ": " in line)
host = info["Host"]
driver = "sco" if os.name == "nt" else "scoop"
cache = Path(os.environ.get("SCOOP_PACKAGE_CACHE_DIR", Path.home() / ".scoop/packages")).resolve()
subprocess.run(["node", "scripts/icons.mjs"], cwd=ROOT, check=True)
with tempfile.TemporaryDirectory() as tmp:
    for verb in ("resolve", "fetch"):
        subprocess.run([driver, "pm", verb, EDITOR, "--package-cache-dir", cache], check=True)
    sdk = prepare_sdk(Path(info["Root"]), host, cache, Path(tmp), ROOT, True)
    binary = Path(tmp) / ("scoop-office-native.exe" if os.name == "nt" else "scoop-office-native")
    subprocess.run([driver, "build", EDITOR, "--release", "--sysroot", sdk,
                    "--package-cache", cache, "--frozen", "-o", binary], check=True)
    subprocess.run([driver, "bundle", "--executable", binary, "--target", host,
                    "--config", ROOT / "packaging/Bundle.toml", "--output-dir", ROOT / "dist/native"], check=True)
