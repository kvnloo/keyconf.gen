"""Directional radiance of the empty Droplet blank, 16 samples per quadrant."""
from PIL import Image
from pathlib import Path
import sys

sheet = Image.new('RGB', (3072, 2304))
for i in range(16):
    frame = Image.open(Path(sys.argv[1]) / f'field{i:02}.png')
    assert frame.size == (768, 576)
    sheet.paste(frame, (768 * (i % 4), 576 * (i // 4)))
sheet.save(sys.argv[2], quality=96, method=6)
