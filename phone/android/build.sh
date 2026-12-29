#!/usr/bin/env bash
# Builds an UNSIGNED apk with the Android SDK's own tools. Run "npx vite build -c phone/vite.config.ts" first.
# usage: build.sh <out.apk>                          the app
#        build.sh <out.apk> <bank package> <out test.apk>  a debuggable build that reads another package, takes the test app for Google Wallet and this computer for Trading 212, and the widget pictures
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); out=$1; bank=${2:-}; test=${3:-}
tools=$ANDROID_HOME/build-tools/35.0.0; jar=$ANDROID_HOME/platforms/android-35/android.jar
work=$(mktemp -d); cp -r "$here/app" "$work/src"; mkdir -p "$work/assets"
cp -r "$here/../dist" "$work/assets/page"; node "$here/fonts.mjs" "$work/assets/fonts"
debug=()
if [ -n "$bank" ]; then sed -i "s/www\.ingdirect\.nativeframe/$bank/;s/com\.google\.android\.apps\.walletnfcrel/io.github.dawidofski.finas.test/" "$work/src/res/values/strings.xml" "$work/src/AndroidManifest.xml"
  sed -i "s#https://live.trading212.com#http://127.0.0.1:8212#" "$work/src/res/values/strings.xml"
  sed -i "s#</network-security-config>#<domain-config cleartextTrafficPermitted=\"true\"><domain includeSubdomains=\"false\">127.0.0.1</domain></domain-config>&#" "$work/src/res/xml/network.xml"; debug=(--debug-mode); fi
code() { # <source dir> <apk> <classpath>
  local d; d=$(mktemp -d); mkdir -p "$d/classes" "$d/dex"
  find "$1" "${4:-$1}" -name '*.java' | sort -u > "$d/list"
  javac -Xlint:all,-options,-serial,-classfile -Werror --release 17 -classpath "$3" -d "$d/classes" @"$d/list"
  find "$d/classes" -name '*.class' > "$d/names"
  "$tools/d8" --release --min-api 26 --lib "$jar" --classpath "$d/classes" --output "$d/dex" @"$d/names"
  (cd "$d/dex" && zip -q "$2" classes.dex); made=$d/classes
}
mkdir -p "$work/gen"
"$tools/aapt2" compile --dir "$work/src/res" -o "$work/res.zip"
"$tools/aapt2" link -I "$jar" --manifest "$work/src/AndroidManifest.xml" --java "$work/gen" -A "$work/assets" "${debug[@]}" \
  --min-sdk-version 26 --target-sdk-version 34 --version-code "${VERSION:-1}" --version-name "1.${VERSION:-1}" -o "$work/a.apk" "$work/res.zip"
code "$work/src/java" "$work/a.apk" "$jar" "$work/gen"
"$tools/zipalign" -f 4 "$work/a.apk" "$out"
if [ -n "$test" ]; then
  "$tools/aapt2" link -I "$jar" --manifest "$here/test/AndroidManifest.xml" "${debug[@]}" --min-sdk-version 26 --target-sdk-version 34 -o "$work/t.apk"
  code "$here/test/java" "$work/t.apk" "$jar:$made"
  "$tools/zipalign" -f 4 "$work/t.apk" "$test"
fi
