#!/bin/bash
set -e
pnpm install --frozen-lockfile
# Install the restored service without running migrations or writing shop data.
uv sync --frozen
