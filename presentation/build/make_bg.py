"""Paints the three medium lights behind each slide (img/bgNN.jpg) from data-lights in slides.html. Dithered, so a projector shows no bands."""
import re, numpy as np
from PIL import Image
C = {'g': (181, 224, 79), 'm': (255, 138, 92), 't': (76, 200, 244)}
y, x = np.mgrid[0:720, 0:1280].astype(np.float32); rng = np.random.default_rng(7)
for n, spec in enumerate(re.findall(r'data-lights="([^"]+)"', open('slides.html', encoding='utf8').read()), 1):
    im = np.zeros((720, 1280, 3), np.float32) + (14, 16, 20)
    for l in spec.split(';'):
        k, v = l.split(':'); cx, cy, r, a = map(float, v.split(','))
        f = np.clip(1 - np.hypot(x - cx, y - cy) / r, 0, 1) ** 2 * a * .62
        im += (np.array(C[k], np.float32) - im) * f[..., None]
    im += rng.uniform(-1.1, 1.1, (720, 1280, 1))
    Image.fromarray(np.clip(im, 0, 255).astype(np.uint8)).save(f'img/bg{n:02d}.jpg', quality=90)
print('backgrounds', n)
