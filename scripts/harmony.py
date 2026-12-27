"""Build the native ARM64 HarmonyOS desktop HAP and optionally run it with hdc."""
import argparse
from contextlib import contextmanager
import json
import os
from pathlib import Path
import shutil
import subprocess
import tomllib
import zipfile

from native import DRIVER, ROOT, prepare_sdk, run, stage, toolchain_info

TARGET = "aarch64-unknown-linux-ohos"
APP = ROOT / "app/hmos"
PROJECT = ROOT / "build/hmos-office"
HOST = PROJECT / "hmos"


def update(path, **values):
    data = json.loads(path.read_text("utf-8"))
    data.update(values)
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", "utf-8")


def stage_harmony():
    stage(PROJECT)
    # The host owns the event loop. Only the entry point and system services
    # differ from the main desktop Cone.
    manifest = PROJECT / "Cone.toml"
    content = manifest.read_text("utf-8").replace('kind = "executable"', 'kind = "native-app"')
    content = content.replace('[windows]\nsubsystem = "gui"\n', '')
    version = tomllib.loads(content)["cone"]["version"]
    manifest.write_text(content, "utf-8")
    (PROJECT / "src/main.scoop").unlink()
    shutil.copytree(APP / "src", PROJECT / "src/hmos")
    # Refresh staged host sources without evicting the native and Hvigor caches.
    for subtree in (HOST / "AppScope", HOST / "entry/src"):
        if subtree.exists():
            shutil.rmtree(subtree)
    shutil.copytree(APP / "project", HOST, dirs_exist_ok=True)
    resources = HOST / "AppScope/resources/base/media"
    resources.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(ROOT / "packaging/icon.png", resources / "app_icon.png")
    licenses = HOST / "entry/src/main/resources/rawfile/licenses"
    licenses.mkdir(parents=True, exist_ok=True)
    for name in ["NOTICE.md", "packaging/Lucide-LICENSE.txt"]:
        shutil.copy(ROOT / name, licenses)
    major, minor, patch = map(int, version.split("."))
    app = HOST / "AppScope/app.json5"
    values = json.loads(app.read_text("utf-8"))["app"]
    values.update(versionCode=major * 1_000_000 + minor * 1000 + patch, versionName=version)
    update(app, app=values)
    return version, values["bundleName"]


def check_hap(hap, version, bundle):
    with zipfile.ZipFile(hap) as archive:
        module = json.loads(archive.read("module.json"))
        if (module["app"]["bundleName"] != bundle or module["app"]["versionName"] != version or
                "2in1" not in module["module"]["deviceTypes"]):
            raise SystemExit("The HAP does not match the HarmonyOS desktop target.")
        for name in ["libscoop_app.so", "libscoop_bridge.so"]:
            if not archive.getinfo(f"libs/arm64-v8a/{name}").file_size:
                raise SystemExit(f"Empty HarmonyOS library: {name}")


@contextmanager
def local_toolchain():
    # Scoop includes the sysroot path in its native compilation cache keys.
    # Reuse the staging path and refresh the SDK and headers on every build.
    work = PROJECT / "toolchain"
    if work.exists():
        shutil.rmtree(work)
    work.mkdir()
    try:
        yield work
    finally:
        shutil.rmtree(work)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tools", type=Path, default=os.environ.get(
        "SCOOP_HMOS_HOME", Path.home() / "repos/command-line-tools"))
    parser.add_argument("--offline", action="store_true", help="Use the local Scoop package cache")
    action = parser.add_mutually_exclusive_group()
    action.add_argument("--check", action="store_true", help="Type-check without packaging")
    action.add_argument("--device", metavar="HDC_ID", help="Install and start on this emulator")
    args = parser.parse_args()
    tools = args.tools.expanduser().resolve()
    sdk = Path(os.environ.get("DEVECO_SDK_HOME", tools / "sdk"))
    native = sdk / "default/openharmony/native/sysroot"
    home = Path(os.environ.get("SCOOP_HOME", Path.home() / ".scoop"))
    cache = Path(os.environ.get("SCOOP_PACKAGE_CACHE_DIR", home / "packages")).resolve()
    executable = home / "commands" / ("scoop-hmos.exe" if os.name == "nt" else "scoop-hmos")
    if not executable.is_file() or not native.is_dir():
        parser.error("Install scoop:scoop-hmos and set --tools to the HarmonyOS Command Line Tools root")
    version, bundle = stage_harmony()
    for command in ("resolve", "fetch"):
        run(DRIVER, "pm", command, PROJECT, "--target", TARGET, "--package-cache-dir", cache,
            *(["--offline"] if args.offline else []))
    root = Path(toolchain_info()["Root"])
    with local_toolchain() as work:
        sysroot = prepare_sdk(root, TARGET, cache, work, ROOT.parent / "scoop-ui",
                              args.offline, PROJECT)
        if args.check:
            run(DRIVER, "check", PROJECT, "--release", "--target", TARGET, "--frozen",
                "--sysroot", sysroot, "--native-sysroot", native, "--package-cache", cache)
            return
        env = dict(os.environ, SCOOP_HMOS_HOME=str(tools), SCOOP_SYSROOT=str(sysroot),
                   SCOOP_EXECUTABLE=str(root / "bin" / ("scoop.exe" if os.name == "nt" else "scoop")),
                   DEVECO_SDK_HOME=str(sdk), OHOS_NDK_HOME=str(native.parent))
        if (tools / "tool/jre.app/Contents/Home").is_dir():
            env["JAVA_HOME"] = str(tools / "tool/jre.app/Contents/Home")
        run(executable, "build", PROJECT, "--profile", "release", "--no-sign", env=env)
    hap = HOST / "entry/build/default/outputs/default/entry-default-unsigned.hap"
    check_hap(hap, version, bundle)
    output = ROOT / f"dist/harmonyos/Scoop-Office-{version}-harmonyos-arm64-unsigned.hap"
    output.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(hap, output)
    print(output)
    if args.device:
        hdc = [sdk / "default/openharmony/toolchains/hdc", "-t", args.device]
        result = subprocess.check_output([*hdc, "install", "-r", output], text=True)
        print(result)
        if "install bundle successfully" not in result:
            raise SystemExit("HAP installation failed")
        start = subprocess.check_output(
            [*hdc, "shell", "aa", "start", "-a", "EntryAbility", "-b", bundle], text=True)
        print(start)
        if "start ability successfully" not in start:
            raise SystemExit("The Office ability failed to start")


if __name__ == "__main__":
    main()
