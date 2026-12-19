from pathlib import Path
from PIL import Image, ImageStat
import sys

folder, dst = map(Path, sys.argv[1:])
for layer, suffix in [('key', ''), ('COMBINED', '-light'), ('NORMAL', '-normal'), ('DIFFUSE', '-albedo')]:
    im = Image.open(folder / (layer + '.png')).convert('RGB')
    assert im.size == ((960, 720) if layer == 'key' else (1024, 1024))
    assert max(ImageStat.Stat(im).stddev) > 1
    im.save(str(dst) + suffix + '.webp', quality=94, lossless=layer != 'key')
channels = [Image.open(folder / (kind + '.png')).convert('L') for kind in ('ROUGHNESS', 'HEIGHT', 'EMIT')]
Image.merge('RGB', channels).save(str(dst) + '-surface.webp', lossless=True)
