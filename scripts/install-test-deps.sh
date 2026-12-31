#!/bin/bash
# Installs the pinned, dev-only readers used to verify produced artifacts
# (GFM parser, PDF reader, JSON Schema validator, axe accessibility rules). Never part of the ZIP.
# Usage: scripts/install-test-deps.sh <target-dir>
#        export FLASHDOC_TEST_DEPS=<target-dir>/node_modules
set -euo pipefail
TARGET="${1:?usage: install-test-deps.sh <target-dir>}"
mkdir -p "$TARGET"
npm install --prefix "$TARGET" --no-audit --no-fund --no-save \
  mdast-util-from-markdown@2.0.2 \
  mdast-util-gfm@3.1.0 \
  micromark-extension-gfm@3.0.0 \
  pdfjs-dist@4.10.38 \
  ajv@8.17.1 \
  axe-core@4.14.1
