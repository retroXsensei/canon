"""Inlines slides.html, styles, fonts and images into one self-contained ../presentation.html."""
import base64, json, re, pathlib
b64 = lambda p: base64.b64encode(pathlib.Path(p).read_bytes()).decode()
src = open('slides.html', encoding='utf8').read()
css = re.sub(r"url\('(fonts/[^']+)'\)", lambda m: f"url('data:font/woff2;base64,{b64(m[1])}')", open('slides.css', encoding='utf8').read())
body = src[src.index('<svg id="defs"'):src.index('</body>')]
body = re.sub(r'<img class="bg"[^>]*>\n', '', body)
names = sorted(set(re.findall(r'src="img/([^"]+)"', body)))
body = re.sub(r'src="img/([^"]+)"', r'data-k="\1"', body)
imgs = {n: f"data:image/{'png' if n.endswith('png') else 'jpeg'};base64,{b64('img/' + n)}" for n in names}
t = open('deck_template.html', encoding='utf8').read()
t = t.replace('/*CSS*/', css).replace('<!--SLIDES-->', body).replace('/*IMAGES*/{}', json.dumps(imgs))
open('../presentation.html', 'w', encoding='utf8').write(t)
print('presentation.html', round(len(t) / 1e6, 2), 'MB,', len(names), 'images')
