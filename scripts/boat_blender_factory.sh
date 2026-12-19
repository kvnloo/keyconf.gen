#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export BOAT_NO_UPDATE=1
boat limits --all | jq -e '.canStart and .planIncluded.vmHoursRemaining > 100' >/dev/null
mkdir -p .dream-loop/factory public/models/jellykeys
worker(){
 set -euo pipefail
 local index=$1 name=$2 dir=.dream-loop/factory/$2
 mkdir -p "$dir"
 box=$(boat new --no-env --from keyconf-blender --type xlarge --ttl 900 --json | jq -rs '[.[]|(.id // .sandboxId // .sandbox.id // empty)|select(startswith("bx_"))]|unique|if length==1 then first else error("ambiguous sandbox") end')
 [[ $box == bx_* ]]
 trap 'boat usage "$box" || true; boat stop "$box" | jq -c "{id,status}"' EXIT
 for file in render_round0_jellykeys.py workshop.py; do boat files put "$box" scripts/blender/"$file" /home/user/"$file"; done
 if [[ ${ORBIT:-0} == 1 ]]; then
   boat exec "$box" --timeout 620 -- blender -b --factory-startup --python-exit-code 1 --python /home/user/workshop.py -- --orbit "$index"
   for ((j=0;j<24;j++)); do printf -v i '%02d' "$j"; boat files get "$box" /home/user/view"$i".png "$dir/view$i.png"; done
   ffmpeg -v error -framerate 12 -i "$dir/view%02d.png" -c:v libx264 -pix_fmt yuv420p -crf 15 "$dir/orbit.mp4"
   return
 fi
 boat exec "$box" --timeout 640 -- blender -b --factory-startup --python-exit-code 1 --python /home/user/workshop.py -- "$index"
 for ext in glb png; do boat files get "$box" /home/user/key.$ext "$dir/key.$ext"; done
 for layer in Normal Depth DiffCol Emit GlossDir Rough; do boat files get "$box" /home/user/"${layer}0001.png" "$dir/$layer.png"; done
 uv run --with pillow python scripts/blender/plate.py "$dir/key.png" "public/models/jellykeys/$name.webp"
 cp "$dir/key.glb" "public/models/jellykeys/$name.glb"
}
export -f worker
jq -r '.families|to_entries[]|[.key,(.value.archetypeGlb|split("/")|last|split(".")|.[0:-1]|join("."))]|@tsv' data/jellykey-collections.json | while read -r i name; do
 if [[ $# == 0 || " $* " == *" $i "* ]]; then printf '%s %s\n' "$i" "$name"; fi
 done | xargs -P 5 -n 2 bash -c 'worker "$1" "$2" >".dream-loop/factory/$2.log" 2>&1' factory
