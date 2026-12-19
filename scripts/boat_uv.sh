#!/bin/bash
# Run in a dedicated keyconf-blender xlarge. Existing VM must have install5.sh applied.
set -euo pipefail
cd "$(dirname "$0")/.."
boat limits --all | jq -e '.canStart and .planIncluded.vmHoursRemaining > 100' >/dev/null
box=${BOX:?supply dedicated sandbox ID}
for file in render_round0_jellykeys.py workshop.py bake_interior.py; do
  boat files put "$box" scripts/blender/"$file" /home/user/"$file"
done
for i in "$@"; do
  [[ $i =~ ^([0-9]|1[0-3])$ ]]
  dir=.dream-loop/r11/$i
  mkdir -p "$dir"
  boat exec "$box" --timeout 350 -- env JELLY_SAMPLES=64 ./blender-5.0.1-linux-x64/blender -b --factory-startup --python-exit-code 1 --python workshop.py -- "$i" > "$dir/build.json"
  jq -e '.success and (.stdout | contains("BAKED HEIGHT"))' "$dir/build.json"
  boat exec "$box" -- tar czf kit.tgz key.glb key.png COMBINED.png NORMAL.png DIFFUSE.png ROUGHNESS.png HEIGHT.png EMIT.png | jq -e .success
  boat files get "$box" /home/user/kit.tgz "$dir/kit.tgz"
  tar xzf "$dir/kit.tgz" -C "$dir"
  dst=public/$(jq -r ".families[$i].archetypeGlb" data/jellykey-collections.json)
  uv run --with pillow python scripts/blender/pack_uv.py "$dir" "${dst%.glb}"
  cp "$dir/key.glb" "$dst"
  printf 'built %s\n' "$dst"
done
