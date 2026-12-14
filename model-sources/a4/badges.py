import json
from pathlib import Path

from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

here = Path(__file__).resolve().parent
badges = {
    'TDI': ('Orbitron.ttf', {'wght': 600}),
    'quattro': ('Michroma.ttf', None),
}


class OutlinePen(BasePen):
    def __init__(self, glyph_set):
        super().__init__(glyph_set)
        self.contours = []

    def _moveTo(self, p):
        self.contours.append([['M', *p]])

    def _lineTo(self, p):
        self.contours[-1].append(['L', *p])

    def _qCurveToOne(self, p1, p2):
        self.contours[-1].append(['Q', *p1, *p2])

    def _curveToOne(self, p1, p2, p3):
        self.contours[-1].append(['C', *p1, *p2, *p3])

    def _closePath(self):
        pass


output = {}
for text, (file, axes) in badges.items():
    font = TTFont(here / file)
    if axes:
        font = instantiateVariableFont(font, axes)
    glyph_set, cmap = font.getGlyphSet(), font.getBestCmap()
    glyphs = []
    for char in text:
        name = cmap[ord(char)]
        pen = OutlinePen(glyph_set)
        glyph_set[name].draw(pen)
        glyphs.append({'char': char, 'advance': glyph_set[name].width, 'contours': pen.contours})
    output[text] = {'unitsPerEm': font['head'].unitsPerEm, 'capHeight': font['OS/2'].sCapHeight, 'xHeight': font['OS/2'].sxHeight, 'glyphs': glyphs}

(here / 'badges.json').write_text(json.dumps(output))
