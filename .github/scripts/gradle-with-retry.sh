#!/usr/bin/env bash
# Run from the generated android directory. React Native resolves Foojay
# during settings evaluation, before Gradle executes any tasks.
set -euo pipefail
log=$(mktemp)
trap 'rm -f "$log"' EXIT
plugin=org.gradle.toolchains.foojay-resolver-convention

for attempt in 1 2 3; do
  if ./gradlew "$@" 2>&1 | tee "$log"; then
    exit 0
  else
    status=$?
  fi
  if (( attempt == 3 )) || ! grep -Fq "could not resolve plugin artifact '$plugin:$plugin.gradle.plugin:" "$log"; then
    exit "$status"
  fi
  echo "Foojay plugin resolution failed. Retrying in $((10 * attempt)) seconds." >&2
  sleep "$((10 * attempt))"
done
