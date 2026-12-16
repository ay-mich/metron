#!/usr/bin/env bash
set -euo pipefail

bundle=false
build=true
if [[ "$EVENT" == pull_request ]]; then
  # GitHub checks out the test merge commit. Its first parent is the base.
  base=HEAD^1
else
  base="$BEFORE"
fi
if [[ "$EVENT" != workflow_dispatch ]] && git cat-file -e "$base^{commit}" 2>/dev/null; then
  git diff --name-only --no-renames -z "$base" HEAD > "$RUNNER_TEMP/apk-paths"
  build=false
  while IFS= read -r -d '' path; do
    case "$path" in
      *.java|*.kt|*.kts|*.gradle|*.cpp|*.c|*.h|*.so|*.aar|*.jar) ;;
      docs/licenses/*|LICENSE|THIRD_PARTY_NOTICES.md) ;;
      docs/*|src/__tests__/*.ts|src/__tests__/*.tsx|README.md|CHANGELOG.md|AGENTS.md|CONTRIBUTING.md|SECURITY.md|.github/CODEOWNERS|.github/dependabot.yml) continue ;;
      src/*.ts|src/*.tsx|index.ts)
        # App code is typechecked and tested on PRs; main packages the new bundle.
        if [[ "$EVENT" == pull_request ]]; then
          bundle=true
          continue
        fi ;;
    esac
    build=true
    break
  done < "$RUNNER_TEMP/apk-paths"
fi
echo "bundle=$bundle" >> "$GITHUB_OUTPUT"
echo "build=$build" >> "$GITHUB_OUTPUT"
echo "Android build required: $build" >> "$GITHUB_STEP_SUMMARY"
