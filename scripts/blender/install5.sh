#!/bin/bash
set -euo pipefail
cd /home/user
archive=blender-5.0.1-linux-x64.tar.xz
curl --retry 2 -fsSL "https://download.blender.org/release/Blender5.0/$archive" -o "$archive"
printf '8019580ee1b7262e505f4196a00237ccf743c88d205b38d34201510676e60b09  %s\n' "$archive" | sha256sum -c -
tar xf "$archive"
./blender-5.0.1-linux-x64/blender --version
