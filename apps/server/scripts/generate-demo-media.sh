#!/usr/bin/env bash
# Generates a small set of SYNTHETIC placeholder "karaoke" videos so the
# system has something real to search, request, and play end-to-end out of
# the box. These are NOT licensed karaoke content - they are generated test
# patterns with an on-screen label, meant purely as a stand-in so a venue
# can see the whole request -> queue -> playback -> TV pipeline working
# before they load their own licensed karaoke library.
#
# Usage: ./scripts/generate-demo-media.sh
set -euo pipefail

cd "$(dirname "$0")/.."
OUT_DIR="media/demo"
FONT="/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
DURATION=25

mkdir -p "$OUT_DIR"

# slug|title|artist|hue-color
songs=(
  "sunset-groove|Sunset Groove|Demo Artist|orange"
  "lagos-nights|Lagos Nights|Demo Artist|gold"
  "golden-hour|Golden Hour|Demo Artist|deeppink"
  "ocean-drive|Ocean Drive|Demo Artist|dodgerblue"
  "midnight-fuji|Midnight Fuji|Demo Artist|mediumpurple"
  "neon-skyline|Neon Skyline|Demo Artist|seagreen"
)

for entry in "${songs[@]}"; do
  IFS='|' read -r slug title artist color <<< "$entry"
  dir="$OUT_DIR/$slug"
  mkdir -p "$dir"
  out="$dir/video.mp4"
  if [ -f "$out" ]; then
    echo "skip (exists): $out"
    continue
  fi
  echo "generating: $out"
  ffmpeg -y -loglevel error \
    -f lavfi -i "color=c=${color}:s=1280x720:d=${DURATION}:r=30" \
    -f lavfi -i "sine=frequency=220:duration=${DURATION}" \
    -vf "drawtext=fontfile=${FONT}:text='DEMO KARAOKE':fontcolor=white:fontsize=54:x=(w-text_w)/2:y=h/2-140,\
drawtext=fontfile=${FONT}:text='${title}':fontcolor=white:fontsize=72:x=(w-text_w)/2:y=(h-text_h)/2,\
drawtext=fontfile=${FONT}:text='${artist}':fontcolor=white@0.8:fontsize=40:x=(w-text_w)/2:y=h/2+90,\
drawtext=fontfile=${FONT}:text='replace with licensed karaoke content':fontcolor=white@0.5:fontsize=22:x=(w-text_w)/2:y=h-60" \
    -c:v libx264 -pix_fmt yuv420p -preset veryfast -c:a aac -b:a 128k -shortest "$out"
done

echo "Done. Demo media is in $OUT_DIR (checked into git so 'npm run db:seed' always has something to link to)."
