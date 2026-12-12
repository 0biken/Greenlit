#!/bin/sh
# Greenlit — Dark Tech Keynote Launch Film build script
set -e
LIB="/c/Users/HP/lemo-opuscar"
HERE="$(cd "$(dirname "$0")" && pwd)"
export LIB

mkdir -p "$HERE/out"
cd "$LIB"

echo "1/5 Exporting timeline events & subtitles..."
node core/render/events.mjs "$HERE" --out "$HERE/events.json"

echo "2/5 Rendering 24fps picture (4 workers)..."
node core/render/video.mjs "$HERE" --fps 24 --workers 4 --out "$HERE/out/video.mp4"

echo "3/6 Generating Kokoro voiceover lines..."
"$LIB/.venv/bin/python" core/tts/tts.py "$HERE/lines.json" "$HERE/voices"

echo "4/6 Mixing voiceover, soundtrack & foley..."
"$LIB/.venv/bin/python" "$HERE/mix.py" "$HERE/events.json" "$HERE/out/mix.wav"

echo "5/6 Generating subtitles.srt..."
"$LIB/.venv/bin/python" "$HERE/make_srt.py" "$HERE/subtitles.srt"

echo "6/6 Muxing & mastering to -14 LUFS (grain=0)..."
sh core/render/mux.sh "$HERE/out/video.mp4" "$HERE/out/mix.wav" "$HERE/greenlit-dark-keynote.mp4" 24 0

echo "✓ Done: $HERE/greenlit-dark-keynote.mp4"
