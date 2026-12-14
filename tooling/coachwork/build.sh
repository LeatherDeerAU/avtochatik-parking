#!/bin/sh
set -eu
cd "$(dirname "$0")/../.."
export PYTHONPATH="outputs/after-rain/toolchain${PYTHONPATH:+:$PYTHONPATH}"
export PYTHONDONTWRITEBYTECODE=1
node tooling/coachwork/prepare.mjs
python3.13 tooling/coachwork/swift.py
node tooling/coachwork/pack.mjs swift-zc33s
python3.13 tooling/coachwork/jimny.py
node tooling/coachwork/pack.mjs jimny-jb74
for car in passat golf cayman univ; do
  python3.13 tooling/coachwork/fleet.py "$car"
  node tooling/coachwork/pack.mjs "$car-gt"
done
node tooling/coachwork/distance.mjs
