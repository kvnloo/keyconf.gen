"""Pack the full 360 degree secondary Cycles field from workshop --indirect 1."""
from pathlib import Path
import sys
from PIL import Image

atlas = Image.new('RGB', (3840, 2880))
for i in range(64):
    with Image.open(Path(sys.argv[1]) / f'return{i:02}.png') as frame:
        assert frame.size == (480, 360)
        atlas.paste(frame, (480 * (i % 8), 360 * (i // 8)))
atlas.save(sys.argv[2], quality=96, method=6)
