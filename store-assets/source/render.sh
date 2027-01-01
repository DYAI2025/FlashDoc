#!/bin/bash
# The whole film: four processes draw, ffmpeg joins them with music and effects.
set -e; cd "$(dirname "$0")/.."; rm -rf frames; N=1350; P=()
for i in 0 1 2 3; do node src/video.mjs frames $((i)) $N 4 & P+=($!); done; for p in "${P[@]}"; do wait $p; done
[ "$(ls frames | wc -l)" = $N ]
ffmpeg -y -v error -framerate 30 -i frames/%05d.jpg -i music/track.wav -i music/click.wav -i music/whoosh.wav -i music/chime.wav -filter_complex "[2]adelay=17230:all=1,volume=1.5[c];[3]asplit[w1][w2];[w1]adelay=2950:all=1,volume=.5[wa];[w2]adelay=17700:all=1,volume=.9[wb];[4]adelay=18300:all=1,volume=1.2[h];[1][c][wa][wb][h]amix=inputs=5:normalize=0:duration=first,volume=1.6dB,alimiter=limit=-1.2dB:level=0[a]" -map 0:v -map "[a]" -c:v libx264 -preset medium -crf 17 -pix_fmt yuv420p -color_primaries bt709 -color_trc bt709 -colorspace bt709 -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" -c:a aac -b:a 256k -ar 48000 -movflags +faststart -t 45 out/flashdoc-demo.mp4
