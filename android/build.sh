#!/usr/bin/env bash
# Builds an UNSIGNED apk with the Android SDK's own tools: no Gradle and nothing downloaded.
# usage: build.sh <source dir> <out.apk> [bank package, for the test build]
set -euo pipefail
src=$1; out=$2; bank=${3:-}
tools=$ANDROID_HOME/build-tools/35.0.0; jar=$ANDROID_HOME/platforms/android-35/android.jar
work=$(mktemp -d); cp -r "$src/." "$work/src"
if [ -n "$bank" ]; then sed -i "s/www\.ingdirect\.nativeframe/$bank/" "$work/src/res/values/strings.xml" "$work/src/AndroidManifest.xml"; fi
mkdir -p "$work/gen" "$work/classes" "$work/dex"
res=()
if [ -d "$work/src/res" ]; then "$tools/aapt2" compile --dir "$work/src/res" -o "$work/res.zip"; res=("$work/res.zip"); fi
"$tools/aapt2" link -I "$jar" --manifest "$work/src/AndroidManifest.xml" --java "$work/gen" \
  --min-sdk-version 26 --target-sdk-version 34 --version-code "${VERSION:-1}" --version-name "1.${VERSION:-1}" -o "$work/a.apk" "${res[@]}"
find "$work/src/java" "$work/gen" -name '*.java' > "$work/list"
javac -Xlint:all,-options,-serial,-this-escape -Werror --release 17 -classpath "$jar" -d "$work/classes" @"$work/list"
find "$work/classes" -name '*.class' > "$work/classlist"
"$tools/d8" --release --min-api 26 --lib "$jar" --output "$work/dex" @"$work/classlist"
(cd "$work/dex" && zip -q "$work/a.apk" classes.dex)
"$tools/zipalign" -f 4 "$work/a.apk" "$out"
