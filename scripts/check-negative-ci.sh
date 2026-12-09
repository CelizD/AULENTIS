#!/usr/bin/env bash
set -euo pipefail
fixture="$(mktemp --suffix=.test.mjs)"
trap 'rm -f "$fixture"' EXIT
cat > "$fixture" <<'TEST'
import test from "node:test";
import assert from "node:assert/strict";
test("negative CI control", () => assert.fail("intentional failure"));
TEST
set +e
node --test "$fixture"
status=$?
set -e
if [ "$status" -ne 1 ]; then
  echo "Expected test runner exit 1; got $status" >&2
  exit 1
fi
echo "Negative control verified: failing tests return exit 1."
