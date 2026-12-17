#!/bin/zsh
# Remove the weekly backup job. Existing backup files are kept.
set -euo pipefail
LABEL="com.moneymanager.backup"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
rm -f "$PLIST"
echo "Removed the weekly backup job. Backup files were not touched."
