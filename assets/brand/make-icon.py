from PIL import Image, ImageDraw, ImageFilter
S = 4096                      # supersample; final 1024
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
# macOS icon grid: body 824/1024 centred, corner radius ~ 185/1024
import sys
FULL = len(sys.argv) > 1
pad = 0 if FULL else int(S * 100 / 1024); body = S - 2 * pad; r = 0 if FULL else int(S * 185 / 1024)
# soft drop shadow
sh = Image.new("RGBA", (S, S), (0, 0, 0, 0))
ImageDraw.Draw(sh).rounded_rectangle([pad, pad + 40, pad + body, pad + body + 40], r, fill=(0, 0, 0, 150))
if not FULL: img = Image.alpha_composite(img, sh.filter(ImageFilter.GaussianBlur(60)))
# graphite vertical gradient body
grad = Image.new("RGBA", (S, S))
gd = ImageDraw.Draw(grad)
top, bot = (38, 43, 51), (11, 12, 14)
for y in range(S):
    t = min(max((y - pad) / body, 0), 1)
    gd.line([(0, y), (S, y)], fill=tuple(int(top[i] + (bot[i] - top[i]) * t) for i in range(3)) + (255,))
mask = Image.new("L", (S, S), 0)
ImageDraw.Draw(mask).rounded_rectangle([pad, pad, pad + body, pad + body], r, fill=255)
img.paste(grad, (0, 0), mask)
hl = Image.new("RGBA", (S, S), (0, 0, 0, 0))
if not FULL: ImageDraw.Draw(hl).rounded_rectangle([pad + 10, pad + 10, pad + body - 10, pad + body - 10], r - 10, outline=(255, 255, 255, 22), width=12)
if not FULL: img = Image.alpha_composite(img, hl)

# brass gradient helper
def brass(shape_mask):
    g = Image.new("RGBA", (S, S)); gd = ImageDraw.Draw(g)
    a, b = (232, 200, 120), (169, 134, 58)
    for y in range(S):
        t = y / S
        gd.line([(0, y), (S, y)], fill=tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3)) + (255,))
    img.paste(g, (0, 0), shape_mask)
    return

cx = S // 2
# the V mark: two tapered strokes meeting at the bottom
vm = Image.new("L", (S, S), 0); vd = ImageDraw.Draw(vm)
y0, y1 = int(S * 0.27), int(S * 0.64); half = int(S * 0.215); w = int(S * 0.085)
w2 = int(w * 0.38); f = int(w * 0.22)
vd.polygon([(cx - half, y0), (cx - half + w, y0), (cx + f, y1), (cx - f, y1)], fill=255)            # thick stroke
vd.polygon([(cx + half - w2, y0), (cx + half, y0), (cx + f, y1), (cx + f - w2, y1)], fill=255)      # hairline stroke
brass(vm)
# timeline bar with playhead
tm = Image.new("L", (S, S), 0); td = ImageDraw.Draw(tm)
by = int(S * 0.735); bh = int(S * 0.022); bx0, bx1 = int(S * 0.29), int(S * 0.71)
td.rounded_rectangle([bx0, by, bx1, by + bh], bh // 2, fill=90)          # dim track
td.rounded_rectangle([bx0, by, int(S * 0.56), by + bh], bh // 2, fill=255)  # played portion
td.ellipse([int(S * 0.56) - bh * 1.3, by + bh / 2 - bh * 1.3, int(S * 0.56) + bh * 1.3, by + bh / 2 + bh * 1.3], fill=255)
brass(tm)

out = img.resize((1024, 1024), Image.LANCZOS)
out.save("/tmp/icon/full-1024.png" if FULL else "/tmp/icon/icon-1024.png")
