#!/usr/bin/env bash
# Builds and signs the Android package, attaches it, the .deb built here and the Fathers packs to a published release, and signs SHA256SUMS.
# The signing keys never leave this machine, so the release workflow cannot do it.
#
#   ./scripts/release-android.sh v0.2.0 [package.deb]
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
TAG="${1:?usage: release-android.sh <tag> [package.deb]}"
cd "$HERE"

VERSION="$(node -p "require('./src-tauri/tauri.conf.json').version")"
[[ "$TAG" == "v$VERSION" ]] || { echo "Tag $TAG does not match version $VERSION." >&2; exit 1; }
[[ -f src-tauri/gen/android/keystore.properties ]] || { echo "No src-tauri/gen/android/keystore.properties: a phone will not install an unsigned APK." >&2; exit 2; }
# The .deb is the one the GRT OS images were tested with, so it is not built again here.
DEB="${2:-target/release/bundle/deb/GRT Bible_${VERSION}_amd64.deb}"
[[ "$(dpkg-deb -f "$DEB" Package Version | tr '\n' ' ')" == "Package: grt-bible Version: $VERSION " ]] || { echo "$DEB is not grt-bible $VERSION." >&2; exit 2; }
gh release view "$TAG" >/dev/null || { echo "Release $TAG is not published yet; wait for the release workflow." >&2; exit 1; }

./scripts/build-android.sh
./scripts/check-apk.sh

NAME="grt-bible-$VERSION-android-arm64.apk"
OUT="$(mktemp -d)"
trap 'rm -rf "$OUT"' EXIT
cp src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk "$OUT/$NAME"
gh release upload "$TAG" "$OUT/$NAME" --clobber
DEB_NAME="grt-bible-$VERSION-linux-x86_64.deb"
cp "$DEB" "$OUT/$DEB_NAME"
gh release upload "$TAG" "$OUT/$DEB_NAME" --clobber

# The Fathers complete are too big for the repository, so they go up from here.
FATHERS=(packs/ANF.grtb packs/NPNF1.grtb packs/NPNF2.grtb)
for pack in "${FATHERS[@]}"; do
  [[ -f "$pack" ]] || { echo "Missing $pack: build it with scripts/build-books.py first." >&2; exit 2; }
  python3 -I -c 'import sqlite3, sys; v = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True).execute("SELECT value FROM meta WHERE key = ?", ("signature",)).fetchone(); sys.exit(0 if v and v[0].startswith("ed25519 4f4d552e5af3eacd") else 1)' "$pack" \
    || { echo "$pack is not signed with the pack key." >&2; exit 2; }
done
gh release upload "$TAG" "${FATHERS[@]}" --clobber

# The release notes promise SHA256SUMS covers every file, the APK included.
gh release download "$TAG" --pattern SHA256SUMS --dir "$OUT"
grep -v -E "  ($NAME|$DEB_NAME|ANF.grtb|NPNF1.grtb|NPNF2.grtb)\$" "$OUT/SHA256SUMS" > "$OUT/sums" || true
(cd packs && sha256sum ANF.grtb NPNF1.grtb NPNF2.grtb) >> "$OUT/sums"
(cd "$OUT" && sha256sum "$NAME" "$DEB_NAME" >> sums && mv sums SHA256SUMS && sha256sum -c SHA256SUMS --ignore-missing)

# The sums are signed with the pack key, which also stays on this machine; release-key.pem checks them.
KEY="${GRT_PACK_KEY:-$HOME/.config/grt/pack-signing.key}"
[[ -f "$KEY" ]] || { echo "No pack key at $KEY: SHA256SUMS would go out unsigned." >&2; exit 2; }
cargo run -q --release -p grtb-convert -- sign-file "$OUT/SHA256SUMS" --key "$KEY"
openssl pkeyutl -verify -pubin -inkey release-key.pem -rawin -in "$OUT/SHA256SUMS" -sigfile "$OUT/SHA256SUMS.sig"
gh release upload "$TAG" "$OUT/SHA256SUMS" "$OUT/SHA256SUMS.sig" --clobber
echo "Attached $NAME and $DEB_NAME to $TAG."
