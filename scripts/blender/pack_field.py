"""Directional radiance of the empty Droplet blank, 16 samples per quadrant."""
from PIL import Image
from pathlib import Path
import sys

sheet = Image.new('RGB', (3840, 2880))
for i in range(16):
    frame = Image.open(Path(sys.argv[1]) / f'field{i:02}.png')
    assert frame.size == (960, 720)
    sheet.paste(frame, (960 * (i % 4), 720 * (i // 4)))
sheet.save(sys.argv[2], quality=99, method=6)
