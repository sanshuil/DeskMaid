#!/bin/bash
# 把 DeskMaid 打包成可双击运行的 macOS .app（基于本地已安装的 Electron）
# 用法: bash Scripts/build-app.sh [目标目录，默认 ~/Applications]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="${1:-$HOME/Applications}"
APP="$DEST/DeskMaid.app"
ELECTRON="$ROOT/app/node_modules/electron/dist/Electron.app"

if [ ! -d "$ELECTRON" ]; then
  echo "✗ 找不到 Electron：$ELECTRON"
  echo "  先执行：cd app && npm install && node node_modules/electron/install.js"
  exit 1
fi

echo "→ 复制 Electron 框架"
rm -rf "$APP"
mkdir -p "$DEST"
cp -R "$ELECTRON" "$APP"

echo "→ 替换应用内容"
mv "$APP/Contents/MacOS/Electron" "$APP/Contents/MacOS/DeskMaid"
rm -rf "$APP/Contents/Resources/default_app.asar"

mkdir -p "$APP/Contents/Resources/app"
cp "$ROOT/app/main.js" "$ROOT/app/preload.js" "$ROOT/app/package.json" "$APP/Contents/Resources/app/"
cp -R "$ROOT/app/assets" "$APP/Contents/Resources/app/assets"
cp -R "$ROOT/prototype" "$APP/Contents/Resources/prototype"

echo "→ 生成图标"
ICON_SRC="$ROOT/app/assets/AppIcon-1024.png"
if [ -f "$ICON_SRC" ]; then
  ICONSET="$(mktemp -d)/AppIcon.iconset"
  mkdir -p "$ICONSET"
  for s in 16 32 64 128 256 512; do
    sips -z $s $s "$ICON_SRC" --out "$ICONSET/icon_${s}x${s}.png" >/dev/null
    d=$((s * 2))
    sips -z $d $d "$ICON_SRC" --out "$ICONSET/icon_${s}x${s}@2x.png" >/dev/null
  done
  iconutil -c icns "$ICONSET" -o "$APP/Contents/Resources/AppIcon.icns"
fi

echo "→ 写 Info.plist"
PB=/usr/libexec/PlistBuddy
$PB -c "Set :CFBundleExecutable DeskMaid" "$APP/Contents/Info.plist"
$PB -c "Set :CFBundleName DeskMaid" "$APP/Contents/Info.plist"
$PB -c "Set :CFBundleDisplayName DeskMaid" "$APP/Contents/Info.plist"
$PB -c "Set :CFBundleIdentifier com.sanshuil.deskmaid" "$APP/Contents/Info.plist" 2>/dev/null \
  || $PB -c "Add :CFBundleIdentifier string com.sanshuil.deskmaid" "$APP/Contents/Info.plist"
$PB -c "Set :CFBundleShortVersionString 0.1.0" "$APP/Contents/Info.plist" 2>/dev/null \
  || $PB -c "Add :CFBundleShortVersionString string 0.1.0" "$APP/Contents/Info.plist"
$PB -c "Set :CFBundleIconFile AppIcon" "$APP/Contents/Info.plist" 2>/dev/null \
  || $PB -c "Add :CFBundleIconFile string AppIcon" "$APP/Contents/Info.plist"
$PB -c "Set :LSUIElement true" "$APP/Contents/Info.plist" 2>/dev/null \
  || $PB -c "Add :LSUIElement bool true" "$APP/Contents/Info.plist"

echo "→ 签名（ad-hoc）"
codesign --force --deep --sign - "$APP" >/dev/null 2>&1 || echo "  （签名失败，可忽略）"

echo "✓ 打包完成：$APP"
echo "  双击打开，或执行：open \"$APP\""
