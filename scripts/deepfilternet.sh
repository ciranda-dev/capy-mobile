#!/bin/sh
# Builds libDF (DeepFilterNet3, MIT OR Apache-2.0) for the noise suppression in calls, from source:
# modules/capy-media/ios/DeepFilterNet.xcframework and modules/capy-media/android/src/main/libdf/.
# The same engine as the desktop's: DeepFilterNet at d375b2d with @workadventure/noise-suppression's
# tract 0.23 patch (tract-0.23.patch), and capi.patch: both stages on every frame, the model built in.
# Needs cargo, rustup's aarch64-apple-ios, aarch64-apple-ios-sim, x86_64-apple-ios and
# aarch64-linux-android targets, Xcode and ANDROID_NDK_HOME. Without its output the app builds and
# Settings says this build can't run it.
set -e
COMMIT=d375b2d8309e0935d165700c91da9de862a99c31
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PATCHES="$ROOT/scripts/deepfilternet"
MODULE="$ROOT/modules/capy-media"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
: "${ANDROID_NDK_HOME:?set ANDROID_NDK_HOME to an Android NDK (r27)}"

git clone --quiet https://github.com/Rikorose/DeepFilterNet.git "$WORK/DeepFilterNet"
cd "$WORK/DeepFilterNet"
git checkout --quiet "$COMMIT"
git apply "$PATCHES/tract-0.23.patch" "$PATCHES/capi.patch"
# the crates Capy ships and lists in its licences (scripts/notices/native/deepfilternet)
cp "$PATCHES/Cargo.lock" Cargo.lock

build() {
  cargo build --locked --profile release-lto -p deep_filter --no-default-features --features capi \
    --lib --target "$1"
}

export IPHONEOS_DEPLOYMENT_TARGET=16.4
for target in aarch64-apple-ios aarch64-apple-ios-sim x86_64-apple-ios; do build "$target"; done
TOOLS="$ANDROID_NDK_HOME/toolchains/llvm/prebuilt/$(uname -s | tr A-Z a-z)-x86_64/bin"
CARGO_TARGET_AARCH64_LINUX_ANDROID_LINKER="$TOOLS/aarch64-linux-android29-clang" \
  CARGO_TARGET_AARCH64_LINUX_ANDROID_RUSTFLAGS="-C link-arg=-Wl,-soname,libdf.so -C link-arg=-Wl,-z,max-page-size=16384" \
  CC_aarch64_linux_android="$TOOLS/aarch64-linux-android29-clang" \
  AR_aarch64_linux_android="$TOOLS/llvm-ar" build aarch64-linux-android

OUT=release-lto/libdf.a
mkdir -p "$WORK/simulator"
lipo -create "target/aarch64-apple-ios-sim/$OUT" "target/x86_64-apple-ios/$OUT" \
  -output "$WORK/simulator/libdf.a"
rm -rf "$MODULE/ios/DeepFilterNet.xcframework"
xcodebuild -create-xcframework -library "target/aarch64-apple-ios/$OUT" \
  -library "$WORK/simulator/libdf.a" -output "$MODULE/ios/DeepFilterNet.xcframework"
mkdir -p "$MODULE/android/src/main/libdf/arm64-v8a"
"$TOOLS/llvm-strip" -o "$MODULE/android/src/main/libdf/arm64-v8a/libdf.so" \
  target/aarch64-linux-android/release-lto/libdf.so
echo "built libDF into $MODULE"
