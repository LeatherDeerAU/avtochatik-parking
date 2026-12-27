#!/bin/sh
set -eu
exec sh "$(dirname "$0")/rebuild-4x4.sh" --all
