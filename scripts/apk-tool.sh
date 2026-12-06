#!/usr/bin/env bash
# Decode, rebuild, align and sign an APK with the tools in $HOME/tools.
# Usage: scripts/apk-tool.sh <input.apk> <workdir> [keystore]
set -euo pipefail
IN=$(realpath "$1"); WORK=$2; KS=${3:-$HOME/agent-canvas-release.jks}
# APK_TOOL_REUSE=<dir> builds from an already decoded tree.
REUSE=${APK_TOOL_REUSE:-}
export JAVA_HOME=${JAVA_HOME:-$HOME/tools/jdk}
BT=$(echo "$HOME"/tools/android-*)
export PATH="$JAVA_HOME/bin:$BT:$PATH"
APKTOOL="$HOME/tools/apktool.jar"
mkdir -p "$WORK"
rm -rf "$WORK/unsigned.apk" "$WORK/aligned.apk" "$WORK/signed.apk"
if [ -n "$REUSE" ]; then
  echo "[1/5] reusing $REUSE"
  if [ "$(realpath "$REUSE")" != "$(realpath -m "$WORK/decoded")" ]; then
    rm -rf "$WORK/decoded"; cp -a "$REUSE" "$WORK/decoded"
  fi
else
  echo "[1/5] decoding"; java -jar "$APKTOOL" d -f -o "$WORK/decoded" "$IN" >/dev/null
fi
echo "[2/5] rebuilding"; java -jar "$APKTOOL" b -o "$WORK/unsigned.apk" "$WORK/decoded" >/dev/null
echo "[3/5] aligning"; zipalign -f 4 "$WORK/unsigned.apk" "$WORK/aligned.apk"
echo "[4/5] signing"; apksigner sign --ks "$KS" --ks-pass "pass:$APK_KS_PASS" \
  --key-pass "pass:$APK_KEY_PASS" --out "$WORK/signed.apk" "$WORK/aligned.apk"
echo "[5/5] verifying"; apksigner verify --print-certs "$WORK/signed.apk" | head -2
echo "OK $WORK/signed.apk"
