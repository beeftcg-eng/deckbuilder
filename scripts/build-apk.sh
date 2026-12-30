#!/usr/bin/env bash
# Builds and signs the Android app (android/) as release/Deckbuilder.apk, at package.json's version.
#
#   scripts/build-apk.sh [output.apk]
#
# Needs a JDK, the Android SDK and Gradle (by default the private copies in
# ~/.local/share/android-toolchain) and the signing key in ~/.config/brewhouse-signing.
# KEEP THAT KEY BACKED UP AND PRIVATE: without it no new APK installs over the old one.
set -euo pipefail
cd "$(dirname "$0")/.."

OUT="$(realpath -m "${1:-release/Deckbuilder.apk}")"
TOOLS="${ANDROID_TOOLCHAIN:-$HOME/.local/share/android-toolchain}"
SIGNING="${BREWHOUSE_SIGNING:-$HOME/.config/brewhouse-signing}"
export JAVA_HOME="${JAVA_HOME:-$TOOLS/jdk}" ANDROID_HOME="${ANDROID_HOME:-$TOOLS/sdk}"
export PATH="$JAVA_HOME/bin:$PATH"
GRADLE="$(ls -d "$TOOLS"/gradle-*/bin/gradle | sort -V | tail -1)"

[ -f "$SIGNING/brewhouse.jks" ] && [ -f "$SIGNING/password" ] || { echo "No signing key in $SIGNING." >&2; exit 1; }
export BREWHOUSE_KEYSTORE="$SIGNING/brewhouse.jks"
BREWHOUSE_KEYSTORE_PASSWORD="$(cat "$SIGNING/password")"
export BREWHOUSE_KEYSTORE_PASSWORD

"$GRADLE" -p android --no-daemon --console=plain -q :app:assembleRelease
APK=android/app/build/outputs/apk/release/app-release.apk

# The phone app only opens without an address bar when the site's assetlinks.json names this key.
APKSIGNER="$(ls -d "$ANDROID_HOME"/build-tools/*/apksigner | sort -V | tail -1)"
FINGERPRINT="$("$APKSIGNER" verify --print-certs "$APK" | sed -n 's/.*certificate SHA-256 digest: //p' | head -1 | tr a-f A-F | sed 's/../&:/g; s/:$//')"
[ -n "$FINGERPRINT" ] || { echo "The APK isn't signed." >&2; exit 1; }
if ! curl -sfL -m 20 https://beeftcg-eng.github.io/.well-known/assetlinks.json | grep -q "$FINGERPRINT"; then
  echo "Warning: assetlinks.json on beeftcg-eng.github.io doesn't list this key ($FINGERPRINT); the app will show an address bar." >&2
fi

mkdir -p "$(dirname "$OUT")"
cp "$APK" "$OUT"
echo "Built $OUT ($(du -h "$OUT" | cut -f1))"
