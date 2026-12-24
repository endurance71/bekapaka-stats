"""Tnie SVG zapowiedzi ze Studio (render_v3, styl „sport”, story 1080×1920) na części do animacji.

Warstwy rozpoznaje po identyfikatorach grup (`00-tlo`, `10-material`, `20-wstega`, `30-druzyny`,
`40-panel`, `90-stopka`), a elementy po treści (aria-label), filtrze i położeniu - nie po kolejności,
żeby logo rywala albo brak „Wstęp wolny” nie przesuwały części.

Studio przesuwa treść relacji do pasa bezpiecznego atrybutem `transform` na całej warstwie, więc każda część
dostaje przesunięcie swojej warstwy. Do `boxes` trafiają ramki elementów [x0, y0, x1, y1] na planszy: z nich
`Poster.tsx` i `Rival` liczą maski i punkty skalowania, dlatego zmiana układu w Studio nie ucina elementów.
Użycie: python split.py <story.svg> <katalog_wyjściowy> <nazwa rywala>"""
import base64, json, re, sys
import xml.etree.ElementTree as ET

NS = 'http://www.w3.org/2000/svg'
ET.register_namespace('', NS)
src, out, opponent = sys.argv[1], sys.argv[2], sys.argv[3]
root = ET.parse(src).getroot()
layers = {g.get('id'): list(g) for g in root if g.tag.endswith('}g')}
# Przesunięcie warstwy, z której pochodzi element (np. translate(0,285) w relacji).
shift = {n: g.get('transform') for g in root if g.tag.endswith('}g') for n in g}


def s(nodes):
    body = ''.join(ET.tostring(n, encoding='unicode') for n in nodes).replace(f' xmlns="{NS}"', '')
    move = shift.get(next(iter(nodes), None))
    return f'<g transform="{move}">{body}</g>' if move else body


def tag(n):
    return n.tag.split('}')[1]


def need(cond, what):
    if not cond:
        raise SystemExit(f'split.py: nie znaleziono części „{what}” - czy szablon zapowiedzi w Studio się zmienił?')


def affine(transform):
    """Skala i przesunięcie z atrybutu transform: (sx, sy, dx, dy)."""
    sx, sy, dx, dy = 1.0, 1.0, 0.0, 0.0
    for name, args in re.findall(r'(\w+)\(([^)]*)\)', transform or ''):
        v = [float(x) for x in re.findall(r'-?[\d.]+(?:e-?\d+)?', args)]
        if name == 'translate':
            dx, dy = dx + sx * v[0], dy + sy * (v[1] if len(v) > 1 else 0)
        elif name == 'scale':
            sx, sy = sx * v[0], sy * v[-1]
        else:
            raise SystemExit(f'split.py: nieobsługiwane przekształcenie „{name}” w grafice Studio')
    return sx, sy, dx, dy


def points(n):
    """Punkty skrajne elementu w układzie jego rodzica (kontury ze Studio mają współrzędne bezwzględne)."""
    pts = []
    if tag(n) == 'path':
        d = n.get('d') or ''
        if re.search(r'[^MLCQSTZz\d\s.,e-]', d):
            raise SystemExit('split.py: nieobsługiwany zapis konturu w grafice Studio')
        v = [float(x) for x in re.findall(r'-?[\d.]+(?:e-?\d+)?', d)]
        pts = list(zip(v[::2], v[1::2]))
    elif tag(n) in ('rect', 'image', 'svg'):
        x, y, w, h = (float(n.get(k) or 0) for k in ('x', 'y', 'width', 'height'))
        pts = [(x, y), (x + w, y + h)]
    elif tag(n) == 'g':
        pts = [p for c in n for p in points(c)]
    sx, sy, dx, dy = affine(n.get('transform'))
    return [(sx * x + dx, sy * y + dy) for x, y in pts]


def box(nodes, what):
    """Ramka elementów na planszy [x0, y0, x1, y1], z przesunięciem warstwy."""
    pts = []
    for n in nodes:
        sx, sy, dx, dy = affine(shift.get(n))
        pts += [(sx * x + dx, sy * y + dy) for x, y in points(n)]
    need(pts, what)
    xs, ys = zip(*pts)
    return [round(v, 1) for v in (min(xs), min(ys), max(xs), max(ys))]


def cx(n):
    """Środek elementu w poziomie."""
    x0, _, x1, _ = box([n], 'element drużyn')
    return (x0 + x1) / 2


# Tło: obraz materiału zapisujemy jako plik, żeby kompozycja nie niosła kilku MB base64.
material = layers['10-material']
img = next(n for n in material if tag(n) == 'image')
mime, b64 = re.match(r'data:image/(\w+);base64,(.*)', img.get('href'), re.S).groups()
open(f'{out}/material.{mime}', 'wb').write(base64.b64decode(b64))

ribbon = layers['20-wstega']
teams = layers['30-druzyny']
panel = layers['40-panel']
foot = layers['90-stopka']

label = lambda n: n.get('aria-label') or ''
name_us = [n for n in teams if label(n) == 'BEKAPAKA']
name_them = [n for n in teams if label(n) and label(n) != 'BEKAPAKA']
shapes = [n for n in teams if not label(n)]
vs = [n for n in shapes if 'nadruk' in (n.get('filter') or '') and 470 < cx(n) < 610]
chevrons = [n for n in shapes if n not in vs and 470 < cx(n) < 610]
crest = [n for n in shapes if cx(n) <= 470]
rival = [n for n in shapes if cx(n) >= 610]
for part, what in ((name_us, 'nazwa BEKAPAKA'), (name_them, 'nazwa rywala'), (vs, 'VS'), (crest, 'herb'), (rival, 'znak rywala')):
    need(part, what)

venue_icon = [n for n in panel if tag(n) == 'svg']
texts = [n for n in panel if tag(n) == 'g']
time = [n for n in panel if tag(n) == 'path' and 'nadruk' in (n.get('filter') or '')]
fill = [n for n in panel if tag(n) == 'path' and n.get('fill') == '#0B0B0B']
line = [n for n in panel if tag(n) == 'path' and n.get('fill') == '#F4A816']
need(time and fill and line and texts, 'panel godziny')

ribbon_shape = [n for n in ribbon if not label(n)]
stripes = [n for n in foot if tag(n) == 'rect']

parts = {
    'defs': s([c for c in root if tag(c) == 'defs'][0]),
    'materialFile': f'material.{mime}',
    'materialTint': s([n for n in material if tag(n) == 'rect']),
    'seams': s([n for n in material if tag(n) == 'path']),
    'ribbon': s(ribbon_shape),
    'date': s([n for n in ribbon if label(n)]),
    'crest': s(crest), 'rival': s(rival), 'vs': s(vs), 'chevrons': [s([n]) for n in chevrons],
    'nameUs': s(name_us), 'nameThem': s(name_them),
    'panelFill': s(fill), 'panelLine': s(line), 'time': s(time),
    'venue': s(venue_icon + texts[:1]), 'entry': s(texts[1:]),
    'stripes': [s([n]) for n in stripes],
    'foot': s([n for n in foot if tag(n) != 'rect']),
    'boxes': {
        'ribbon': box(ribbon_shape, 'wstęga'), 'crest': box(crest, 'herb'), 'rival': box(rival, 'znak rywala'),
        'vs': box(vs, 'VS'), 'chevrons': box(chevrons, 'szewrony'), 'panel': box(fill, 'panel godziny'),
        'panelLine': box(line, 'ramka panelu godziny'), 'time': box(time, 'godzina'),
        'stripes': [box([n], 'paski') for n in stripes],
    },
}
json.dump(parts, open(f'{out}/parts.json', 'w'), ensure_ascii=False)
print(json.dumps({k: len(v) for k, v in parts.items()}))
