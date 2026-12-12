#!/bin/sh
# Greenlit — "Nothing ships without a record" build script
# Supports Lemo-Opuscar ($LIB) when installed, or standalone local Chrome + ffmpeg.
set -e
LIB="${LEMO_OPUSCAR_HOME:-$HOME/lemo-opuscar}"
PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"

echo "1/3 Generating audio track..."
python "$PROJECT_DIR/audio.py"

echo "2/3 Rendering keyframe stills..."
node "$PROJECT_DIR/render.mjs" --stills

echo "3/3 Encoding MP4..."
node "$PROJECT_DIR/render-fast.mjs" 30
