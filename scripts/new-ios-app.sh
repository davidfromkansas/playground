#!/usr/bin/env bash
# Creates ios/<slug>/ from ios/_template/.
# Usage: scripts/new-ios-app.sh <slug> "<Display Name>"
set -euo pipefail
cd "$(dirname "$0")/.."

slug="${1:-}"
name="${2:-}"
if [[ ! "$slug" =~ ^[a-z0-9]+(-[a-z0-9]+)*$ ]] || [[ -z "$name" ]]; then
  echo 'Usage: scripts/new-ios-app.sh <kebab-case-slug> "<Display Name>"' >&2
  exit 1
fi
if [[ -e "ios/$slug" || -e "app/prototypes/$slug" ]]; then
  echo "A prototype named $slug already exists." >&2
  exit 1
fi

# fish-flock -> FishFlock (Swift type and Xcode target name)
target="$(printf '%s' "$slug" | perl -pe 's/(^|-)([a-z0-9])/\U$2/g')"
[[ "$target" =~ ^[0-9] ]] && target="App$target"
bundle="$(printf '%s' "$slug" | tr -d '-')"
today="$(date -u +%Y-%m-%d)"
now="$(date -u +%Y-%m-%dT%H:%M:%SZ)"

cp -R ios/_template "ios/$slug"
cd "ios/$slug"
mv Sources/PlaygroundTemplateApp.swift "Sources/${target}App.swift"
NAME="$name" SLUG="$slug" TARGET="$target" BUNDLE="$bundle" TODAY="$today" NOW="$now" \
  perl -pi -e '
    s/PlaygroundTemplate/$ENV{TARGET}/g;
    s/com\.davidfromkansas\.playground\.template/com.davidfromkansas.playground.$ENV{BUNDLE}/g;
    s/"template"/"$ENV{SLUG}"/g;
    s/Template Display Name/$ENV{NAME}/g;
    s/"createdAt": "[^"]*"/"createdAt": "$ENV{TODAY}"/;
    s/"updatedAt": "[^"]*"/"updatedAt": "$ENV{NOW}"/;
  ' project.yml Sources/*.swift metadata.json HOW_IT_WORKS.md

echo "Created ios/$slug (target $target, bundle id com.davidfromkansas.playground.$bundle)."
echo "Next: cd ios/$slug && xcodegen"
