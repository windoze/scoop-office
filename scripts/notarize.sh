#!/usr/bin/env bash
# Run only on a fresh macOS release runner. Never print credential values.
set -euo pipefail
required=(MACOS_CERTIFICATE_P12_BASE64 MACOS_CERTIFICATE_PASSWORD APPLE_API_KEY_ID APPLE_API_ISSUER_ID APPLE_API_KEY_P8_BASE64)
missing=()
for key in "${required[@]}"; do
  value=${!key:-}
  if [[ -z "$value" || "$value" == "REPLACE_ME" ]]; then missing+=("$key"); fi
done
unset value
if (( ${#missing[@]} )); then
  echo "::error::Configure these Actions secrets, then re-run failed jobs: ${missing[*]}"
  exit 1
fi
if [[ ${1:-} == --check ]]; then exit 0; fi
[[ "$APPLE_API_KEY_ID" =~ ^[A-Za-z0-9]+$ ]] || { echo "::error::Invalid key ID"; exit 1; }
umask 077
work=$(mktemp -d "${RUNNER_TEMP:?}/scoop-sign.XXXXXXXX")
chain="$work/office.keychain-db"
app="$work/Scoop Office.app"
key="$work/AuthKey_$APPLE_API_KEY_ID.p8"
password=$(openssl rand -hex 32)
# security prints one quoted path per line. Keep paths with spaces intact,
# including on the macOS system Bash (3.2, without mapfile).
previous=()
while IFS='"' read -r _ path _; do
  if [[ -n "$path" ]]; then previous+=("$path"); fi
done <<< "$(security list-keychains -d user)"
cleanup() {
  if (( ${#previous[@]} )); then
    security list-keychains -d user -s "${previous[@]}" || true
  fi
  security delete-keychain "$chain" >/dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT
ditto -x -k input/macos-input.zip "$work"
printf '%s' "$MACOS_CERTIFICATE_P12_BASE64" | base64 -D > "$work/developer.p12"
printf '%s' "$APPLE_API_KEY_P8_BASE64" | base64 -D > "$key"
unset MACOS_CERTIFICATE_P12_BASE64 APPLE_API_KEY_P8_BASE64
security create-keychain -p "$password" "$chain"
security set-keychain-settings -lut 3600 "$chain"
security unlock-keychain -p "$password" "$chain"
security import "$work/developer.p12" -k "$chain" -P "$MACOS_CERTIFICATE_PASSWORD" -T /usr/bin/codesign
unset MACOS_CERTIFICATE_PASSWORD
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$password" "$chain" >/dev/null
# A direct identity lookup in a file may succeed even when codesign cannot
# resolve that identity. Only expose the temporary keychain for this job.
security list-keychains -d user -s "$chain"
identity=$(security find-identity -v -p codesigning "$chain" | awk -F '"' '/"Developer ID Application:/ { print $2 }')
if [[ -z "$identity" || "$identity" == *$'\n'* || "$identity" != "${MACOS_SIGNING_IDENTITY:?}"* ]]; then
  echo "::error::Expected a single valid Developer ID Application certificate and its private key"
  exit 1
fi
codesign --force --sign "$identity" --keychain "$chain" --timestamp --options runtime "$app"
codesign --verify --deep --strict --verbose=2 "$app"
codesign -dv --verbose=4 "$app" 2>&1 | grep -F "Authority=Developer ID Application:"
ditto -c -k --keepParent "$app" "$work/submission.zip"
xcrun notarytool submit "$work/submission.zip" --key "$key" --key-id "$APPLE_API_KEY_ID" \
  --issuer "$APPLE_API_ISSUER_ID" --wait --timeout "${MACOS_NOTARY_TIMEOUT:?}" --output-format json > "$work/result.json"
status=$(plutil -extract status raw "$work/result.json")
if [[ "$status" != Accepted ]]; then
  id=$(plutil -extract id raw "$work/result.json")
  echo "::error::Notarization failed ($status), submission $id"
  exit 1
fi
xcrun stapler staple "$app"
xcrun stapler validate "$app"
spctl --assess --type execute --verbose "$app"
mkdir -p artifacts
version=$(node -p "require('./package.json').version")
ditto -c -k --keepParent "$app" "artifacts/Scoop-Office-$version-mac-arm64.zip"
