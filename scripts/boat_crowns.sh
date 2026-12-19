#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export BOAT_NO_UPDATE=1
boat limits --all | jq -e '.canStart and .planIncluded.vmHoursRemaining > 100 and .nextStartDollars == 0 and .starts.minute.remaining > 0 and .starts.hour.remaining > 0 and .starts.day.remaining > 0' >/dev/null
box=$(boat new --no-env --from keyconf-blender --type xlarge --ttl 900 --json | jq -rs '[.[]|(.id // .sandboxId // .sandbox.id // empty)|select(startswith("bx_"))]|unique|if length==1 then first else error("ambiguous sandbox") end')
trap 'boat stop "$box" | jq -c "{id,status}"' EXIT
for file in render_round0_jellykeys.py profiles.py install5.sh; do
  boat files put "$box" scripts/blender/"$file" /home/user/"$file"
done
run(){ boat exec "$box" --timeout 240 -- "$@" | jq -er 'if .exitCode == 0 then .stdout else error(.stderr+.stdout) end'; }
run bash /home/user/install5.sh
run /home/user/blender-5.0.1-linux-x64/blender -b --factory-startup --python-exit-code 1 --python /home/user/profiles.py
boat files get "$box" /home/user/crowns.glb public/models/jellykeys/crowns.glb
node --test tests/jelly-crowns.test.mjs
