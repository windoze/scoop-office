import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Run the actual shell orchestration with fake tools, without keychain access,
// signing secrets, or a notarization request. Stop at the signing boundary.
test("the signing keychain is searchable and restored on failure", {
  skip: process.platform === "win32"
}, async () => {
  const dir = await mkdtemp(join(tmpdir(), "release fixture "));
  try {
    const p = spawnSync("/bin/bash", ["-c", `
      security() {
        case "$1" in
          list-keychains)
            if [[ $# == 3 ]]; then
              printf '    "%s"\\n' '/test/Original Keychain' /test/second
            elif [[ $# == 5 && $5 == "$chain" ]]; then
              registered=yes
              echo registered
            elif [[ $# == 6 && $5 == '/test/Original Keychain' && $6 == /test/second ]]; then
              echo restored
            else
              return 1
            fi ;;
          find-identity) echo '1) TEST "Developer ID Application: Fixture"' ;;
          delete-keychain) echo deleted >&3 ;;
        esac
      }
      ditto() { :; }
      base64() { cat >/dev/null; }
      codesign() {
        [[ "$*" == "--force --sign Developer ID Application: Fixture --keychain $chain --timestamp --options runtime $app" && $registered == yes ]] || return 1
        echo signing
        return 42
      }
      exec 3>&1
      source scripts/notarize.sh
    `], { encoding: "utf8", env: {
      PATH:"/usr/bin:/bin", RUNNER_TEMP:dir, MACOS_SIGNING_IDENTITY:"Developer ID Application:",
      MACOS_CERTIFICATE_P12_BASE64:"fixture", MACOS_CERTIFICATE_PASSWORD:"fixture",
      APPLE_API_KEY_ID:"fixture", APPLE_API_ISSUER_ID:"fixture", APPLE_API_KEY_P8_BASE64:"fixture"
    }});
    assert.equal(p.status, 42, p.stderr);
    assert.deepEqual(p.stdout.trim().split("\n"), ["registered","signing","restored","deleted"]);
    assert.deepEqual(await readdir(dir), []);
  } finally {
    await rm(dir, {recursive:true, force:true});
  }
});
