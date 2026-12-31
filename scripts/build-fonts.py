#!/usr/bin/env python3
"""Builds lib/fonts/*.ttf for the PDF export from pinned npm packages.

Usage:
  npm install --prefix <dir> --ignore-scripts \\
    @expo-google-fonts/noto-sans@0.4.2 @expo-google-fonts/noto-sans-mono@0.4.2 \\
    @expo-google-fonts/m-plus-1p@0.4.2 @expo-google-fonts/noto-emoji@0.4.8 dejavu-fonts-ttf@2.37.3
  pip install fonttools==4.69.1
  python3 scripts/build-fonts.py <dir>/node_modules

Only characters that no earlier font of the chain covers are kept, and hinting
and layout tables (which jsPDF ignores) are dropped. jsPDF reads one character
table format without code points above U+FFFF, so the emoji font maps U+1F000 to
U+1FBFF onto U+E000 to U+EBFF. export/render-pdf.js writes the real code points
back into the text layer.
"""
import os
import sys

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables._c_m_a_p import CmapSubtable

SOURCE = sys.argv[1]
TARGET = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'lib', 'fonts')
NOTO = '@expo-google-fonts/'
# Scripts that need shaping. Without it the text would be wrong, not just plain.
SHAPED = [(0x0600, 0x08FF), (0x0900, 0x109F), (0x1780, 0x18AF), (0xFB50, 0xFDFF), (0xFE70, 0xFEFC)]


def build(source, name, keep, alias=None):
    font = TTFont(os.path.join(SOURCE, source))
    wanted = {c for c in font.getBestCmap() if keep(c) and not any(a <= c <= b for a, b in SHAPED)}
    options = subset.Options()
    options.hinting = False
    options.layout_features = []
    options.drop_tables += ['GSUB', 'GPOS', 'GDEF', 'STAT', 'DSIG', 'FFTM', 'gasp', 'MATH', 'kern', 'BASE', 'VORG', 'vhea', 'vmtx', 'meta']
    options.glyph_names = False
    options.notdef_outline = True
    options.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14]
    options.recalc_timestamp = False
    tool = subset.Subsetter(options)
    tool.populate(unicodes=wanted)
    tool.subset(font)
    mapping = {(alias(c) if alias else c): glyph for c, glyph in font.getBestCmap().items() if c in wanted}
    assert max(mapping) < 0xFFFF, name
    table = CmapSubtable.newSubtable(4)
    table.platformID, table.platEncID, table.language, table.cmap = 3, 1, 0, mapping
    font['cmap'].tables = [table]
    path = os.path.join(TARGET, name)
    font.save(path)
    print(f'{name:28} {len(mapping):5} characters {os.path.getsize(path):8} bytes')
    return wanted


bmp = lambda c: 0x20 <= c < 0xE000 or 0xF900 <= c < 0xFFFE
sans = build(NOTO + 'noto-sans/400Regular/NotoSans_400Regular.ttf', 'NotoSans-Regular.ttf', bmp)
build(NOTO + 'noto-sans/700Bold/NotoSans_700Bold.ttf', 'NotoSans-Bold.ttf', bmp)
build(NOTO + 'noto-sans/400Regular_Italic/NotoSans_400Regular_Italic.ttf', 'NotoSans-Italic.ttf', bmp)
build(NOTO + 'noto-sans/700Bold_Italic/NotoSans_700Bold_Italic.ttf', 'NotoSans-BoldItalic.ttf', bmp)
build(NOTO + 'noto-sans-mono/400Regular/NotoSansMono_400Regular.ttf', 'NotoSansMono-Regular.ttf', bmp)
build(NOTO + 'noto-sans-mono/700Bold/NotoSansMono_700Bold.ttf', 'NotoSansMono-Bold.ttf', bmp)
symbols = build('dejavu-fonts-ttf/ttf/DejaVuSans.ttf', 'DejaVuSans-Symbols.ttf', lambda c: bmp(c) and c not in sans)
build(NOTO + 'm-plus-1p/400Regular/MPLUS1p_400Regular.ttf', 'MPLUS1p-Japanese.ttf', lambda c: bmp(c) and c not in sans and c not in symbols)
emoji = lambda c: 0x1F000 <= c < 0x1FC00
build(NOTO + 'noto-emoji/400Regular/NotoEmoji_400Regular.ttf', 'NotoEmoji-Remapped.ttf', lambda c: (bmp(c) and c > 0x2000) or emoji(c),
      lambda c: c - 0x1F000 + 0xE000 if emoji(c) else c)
