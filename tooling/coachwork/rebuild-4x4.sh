#!/bin/sh
# Run only in a development copy. The assembly replaces its own GLBs and maps.
set -eu
cd "$(dirname "$0")/../.."
case "${1:-}" in
  ""|--all) ;;
  *) echo 'Usage: sh tooling/coachwork/rebuild-4x4.sh [--all]' >&2; exit 2 ;;
esac
export PYTHONDONTWRITEBYTECODE=1
export TMPDIR="$PWD/outputs/scratch"
export BLENDER_USER_RESOURCES="$TMPDIR/Blender"
export BLENDER_USER_CONFIG="$BLENDER_USER_RESOURCES/config"
export HOME="$TMPDIR" XDG_CACHE_HOME="$TMPDIR/cache"
if [ -d "$PWD/outputs/after-rain/toolchain" ]; then
  export PYTHONPATH="$PWD/outputs/after-rain/toolchain${PYTHONPATH:+:$PYTHONPATH}"
fi
mkdir -p "$TMPDIR/.thumbnails/large" "$XDG_CACHE_HOME" "$BLENDER_USER_CONFIG" outputs/coachwork
python3.13 -c 'import bpy; print("Blender", bpy.app.version_string)'
for key in pajero-h58a jimny-jb74; do
  python3.13 tooling/coachwork/"${key%-*}".py
  if [ "$key" = jimny-jb74 ]; then python3.13 tooling/coachwork/sierra_dimensions.py; fi
  python3.13 tooling/coachwork/clearance.py "$key"
  python3.13 tooling/coachwork/finish_v2.py "$key"
  node tooling/coachwork/pack.mjs "$key"
done
if [ "${1:-}" = --all ]; then
  node tooling/coachwork/prepare.mjs
  python3.13 tooling/coachwork/swift.py
  node tooling/coachwork/pack.mjs swift-zc33s
  for car in passat golf cayman univ; do
    python3.13 tooling/coachwork/fleet.py "$car"
    node tooling/coachwork/pack.mjs "$car-gt"
  done
  node tooling/coachwork/distance.mjs
  node tooling/coachwork/precision.mjs --apply
else
  node tooling/coachwork/distance.mjs pajero-h58a jimny-jb74
  node tooling/coachwork/precision.mjs --apply pajero-h58a jimny-jb74
fi
node tooling/v2/jimny-check.mjs
node tooling/v2/paint.mjs
python3.13 tooling/coachwork/showroom.py
node tooling/v2/assets.mjs
