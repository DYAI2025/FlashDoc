#!/bin/bash
# Makes all store images and the demo video from the real extension.
# usage: make.sh <unpacked-zip-dir> <new-work-dir>     result: <new-work-dir>/out
# Needs playwright, xvfb, xdotool, ImageMagick, poppler, ffmpeg, numpy and the
# fonts Inter and JetBrains Mono. Port 80 on this machine must be free.
set -e
HERE="$(cd "$(dirname "$0")" && pwd)"; export FLASHDOC_REPO="$(cd "$HERE/../.." && pwd)"
EXT="$(cd "$1" && pwd)"; mkdir "$2"; cd "$2"; mkdir src shots art music out
cp "$HERE"/* src/; cp src/make_music.py music/; cp "$EXT/icon128.png" art/
python3 src/space.py art & A=$!; python3 music/make_music.py & M=$!
node src/capture.mjs "$EXT" shots
xvfb-run -a -s "-screen 0 2560x1800x24" node src/menu.mjs "$EXT" shots
( cd shots; pdftoppm -r 220 -png out.pdf pdf
  convert native-4.png -crop 548x1490+1146+310 +repage menu-more.png
  convert native-4.png -crop 510x240+1694+956 +repage menu-main.png
  convert ai-note.png -crop 760x682+1760+878 +repage ai-box.png )
wait $A; wait $M
node src/stills.mjs out; rm -f out/*@2.png
src/render.sh
