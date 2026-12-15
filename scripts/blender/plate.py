from PIL import Image, ImageStat
import sys

im = Image.open(sys.argv[1]).convert("RGB")
assert im.size == (960, 720) and max(ImageStat.Stat(im).stddev) > 10
im.save(sys.argv[2], quality=93)
from pathlib import Path

layers = Image.new("RGB", (1152, 576))
for i, key in enumerate(("Normal", "Depth", "DiffCol", "Emit", "GlossDir", "Rough")):
    channel = Image.open(Path(sys.argv[1]).with_name(key + ".png")).convert("RGB")
    assert channel.size == (384, 288)
    layers.paste(channel, (384 * (i % 3), 288 * (i // 3)))
layers.save(sys.argv[2].replace(".webp", "-passes.webp"), lossless=True)
