import sys, glob
from PIL import Image
name, cols = sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 6
scale = float(sys.argv[3]) if len(sys.argv) > 3 else 0.5
fs = sorted(glob.glob(f'/tmp/film/{name}_*.png'))
ims = [Image.open(f).convert('RGB') for f in fs]
w, h = ims[0].size; tw, th = int(w * scale), int(h * scale)
rows = (len(ims) + cols - 1) // cols
out = Image.new('RGB', (tw * cols, th * rows), (0, 0, 0))
for i, im in enumerate(ims):
    out.paste(im.resize((tw, th)), ((i % cols) * tw, (i // cols) * th))
out.save(f'/tmp/film/{name}_sheet.png')
print(f'/tmp/film/{name}_sheet.png', len(ims))
