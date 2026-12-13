#!/bin/zsh
set -eu
cd "${0:A:h}"
target="$HOME/.config/raycast/extensions/claude-codex-usage"
if [[ ! -f "$target/package.json" ]]; then
  echo "Run Import Extension in Raycast and choose this folder first."
  exit 1
fi
if [[ ! -f dist/usage.js || ! -f dist/widgets/limits.js ]]; then
  echo "Build the extension first with npm install && npm run build."
  exit 1
fi
mkdir -p "$target/widgets"
for item in usage.js widgets/limits.js; do
  if [[ -e "$target/$item" ]] && ! cmp -s "dist/$item" "$target/$item"; then
    echo "Another build is already installed. Run npm run dev to update it."
    exit 1
  fi
done
for item in usage.js widgets/limits.js; do
  if [[ ! -e "$target/$item" ]]; then
    cp -n "dist/$item" "$target/$item"
  fi
done
echo "Installed. Open Manage Widgets in Raycast and add Claude & Codex Usage."
