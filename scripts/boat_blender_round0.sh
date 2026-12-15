#!/usr/bin/env bash
set -euo pipefail

WT="/Users/kvn/workspace/wt/keyconf-jellykeys"
OUT_PNG_DIR="$WT/.dream-loop/round0"
OUT_GLB_DIR="$WT/public/models/jellykeys"
mkdir -p "$OUT_PNG_DIR" "$OUT_GLB_DIR"

echo "=== 1. Booting xlarge (16 vCPU / 32 GB) from snapshot keyconf-blender ==="
SANDBOX_JSON="$(boat new --from keyconf-blender --type xlarge --ttl 3600 --no-update --json)"
SANDBOX_ID="$(printf '%s\n' "$SANDBOX_JSON" | python3 -c 'import sys,json
sid=""
for line in sys.stdin:
    line=line.strip()
    if not line.startswith("{"): continue
    d=json.loads(line)
    sid = d.get("id") or d.get("sandboxId") or d.get("sandbox",{}).get("id") or sid
print(sid)')"
echo "SANDBOX_ID=$SANDBOX_ID"
test -n "$SANDBOX_ID"

cleanup() {
  echo "=== Cleaning up sandbox $SANDBOX_ID ==="
  boat delete "$SANDBOX_ID" --no-update >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "=== 2. Verifying pre-installed Blender 4.3.2 in snapshot keyconf-blender ==="
boat exec "$SANDBOX_ID" --no-update --timeout 60 -- /usr/local/bin/blender --version

echo "=== 3. Uploading Blender optical-resin Round-0 script ==="
boat files put "$SANDBOX_ID" "$WT/scripts/blender/render_round0_jellykeys.py" /home/user/render_round0_jellykeys.py --no-update

echo "=== 4. Rendering 3 Round-0 Cycles AgX+OIDN macro themes + Draco sculpted GLBs ==="
boat exec "$SANDBOX_ID" --no-update --timeout 420 --stream -- bash -lc '
  mkdir -p /home/user/out
  JELLY_OUT_DIR=/home/user/out JELLY_SAMPLES=64 JELLY_RES_X=1280 JELLY_RES_Y=720 \
    /usr/local/bin/blender -b --factory-startup --python /home/user/render_round0_jellykeys.py
  ls -lh /home/user/out /home/user/out/glb
'

echo "=== 5. Downloading photorealistic Cycles renders & sculpted Draco GLBs ==="
for f in theme_a_museum_glass.png theme_b_midnight_biolum.png theme_c_japanese_workshop.png; do
  boat files get "$SANDBOX_ID" "/home/user/out/$f" "$OUT_PNG_DIR/$f" --no-update
done
for g in jelly-zen-pond-2.25u.glb jelly-dragons-of-eden-1u.glb jelly-retro-tv-1u.glb; do
  boat files get "$SANDBOX_ID" "/home/user/out/glb/$g" "$OUT_GLB_DIR/$g" --no-update
done

ls -lh "$OUT_PNG_DIR" "$OUT_GLB_DIR"
echo "DONE_BOAT_ROUND0=1"
