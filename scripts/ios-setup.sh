#!/usr/bin/env bash
# Prepares this Mac to build playground iOS apps. Safe to run every session.
#  - checks Xcode is installed
#  - installs XcodeGen with Homebrew if it's missing
#  - finds the Apple team ID and saves it once to ~/playground/Local.xcconfig,
#    which every playground clone shares (see ios/Shared/Base.xcconfig)
# Exit codes: 0 ready, 1 needs the owner (message says what to do), 2 several teams found.
set -uo pipefail

SHARED="$HOME/playground/Local.xcconfig"

if [[ "$(uname)" != "Darwin" ]]; then
  echo "iOS apps need a Mac with Xcode. This machine can write the code but can't build it." >&2
  exit 1
fi
if ! xcrun --find xcodebuild >/dev/null 2>&1; then
  echo "Xcode isn't installed or selected. Install Xcode from the App Store, open it once, then run: sudo xcode-select -s /Applications/Xcode.app" >&2
  exit 1
fi

if ! command -v xcodegen >/dev/null 2>&1; then
  if command -v brew >/dev/null 2>&1; then
    echo "Installing XcodeGen..."
    brew install xcodegen >/dev/null || { echo "Couldn't install XcodeGen with Homebrew." >&2; exit 1; }
  else
    echo "XcodeGen is missing and Homebrew isn't installed. Install Homebrew from https://brew.sh, then run: brew install xcodegen" >&2
    exit 1
  fi
fi

team_in() { [[ -f "$1" ]] && sed -n 's/^[[:space:]]*DEVELOPMENT_TEAM[[:space:]]*=[[:space:]]*\([A-Z0-9]\{10\}\).*/\1/p' "$1" | head -1; }

existing="$(team_in "$SHARED")"
if [[ -n "$existing" ]]; then
  echo "Ready: Xcode, XcodeGen and team $existing."
  exit 0
fi

# Team IDs from Apple Development signing certificates (the OU field).
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
for name in "Apple Development" "iPhone Developer"; do
  security find-certificate -a -c "$name" -p 2>/dev/null
done | awk -v dir="$tmp" '/BEGIN CERT/{n++} {print > (dir "/cert" n ".pem")}'
teams="$(
  for pem in "$tmp"/cert*.pem; do
    [[ -f "$pem" ]] || continue
    openssl x509 -noout -subject -in "$pem" 2>/dev/null |
      grep -oE 'OU ?= ?[A-Z0-9]{10}' | grep -oE '[A-Z0-9]{10}$'
  done | sort -u
)"
# Fall back to the teams Xcode knows about from signed-in accounts.
if [[ -z "$teams" ]]; then
  teams="$(defaults read com.apple.dt.Xcode IDEProvisioningTeamByIdentifier 2>/dev/null |
    grep -oE 'teamID = "?[A-Z0-9]{10}' | grep -oE '[A-Z0-9]{10}$' | sort -u)"
fi

count="$(printf '%s' "$teams" | grep -c . || true)"
if [[ "$count" -eq 1 ]]; then
  mkdir -p "$(dirname "$SHARED")"
  printf '// Apple team ID shared by every playground iOS app on this Mac.\nDEVELOPMENT_TEAM = %s\n' "$teams" > "$SHARED"
  echo "Ready: Xcode, XcodeGen and team $teams (saved to $SHARED)."
  exit 0
fi
if [[ "$count" -gt 1 ]]; then
  echo "Found several Apple teams: $(echo $teams). Ask the owner which one to use, then write it to $SHARED as: DEVELOPMENT_TEAM = <ID>" >&2
  exit 2
fi
echo "Couldn't find an Apple team. Simulator builds still work. For iPhone and TestFlight builds, sign in to Xcode (Settings > Accounts) with the Apple Developer account, then run this script again." >&2
exit 1
