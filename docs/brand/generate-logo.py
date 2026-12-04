import sys, re

from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
INDIGO="#3E35A8"; EMERALD="#10B981"
f=TTFont('Outfit-600.ttf'); gs=f.getGlyphSet(); cmap=f.getBestCmap(); s=40/f['head'].unitsPerEm
def r(c): return re.sub(r'(\d+\.\d{2})\d+', r'\1', c)
x=62.0; base=45.0; parts=[]; track=-0.4
for ch in "iDerra":
    pen=SVGPathPen(gs); gs[cmap[ord(ch)]].draw(TransformPen(pen,(s,0,0,-s,x,base)))
    parts.append((ch,r(pen.getCommands()))); x+=gs[cmap[ord(ch)]].width*s+track
W=round(x-track+4)
i_cmd=parts[0][1]; subs=['M'+p for p in i_cmd.split('M') if p]
stem, dot = subs[0], subs[1]
rest=" ".join(stem.split()+[p[1] for p in parts[1:]])
# monogram: dot = i tittle, stem of i doubles as stem of D
D='M18 25.5H31A13.25 13.25 0 0 1 31 52H18ZM25 32V45.5H31A6.75 6.75 0 0 0 31 32Z'
DOT=(21.5,15,5.25)
def mark(fill, dotfill):
    return f'<g transform="translate(1.75 1)"><path fill="{fill}" fill-rule="evenodd" d="{D}"/><circle cx="{DOT[0]}" cy="{DOT[1]}" r="{DOT[2]}" fill="{dotfill}"/></g>'
hdr=lambda w,h,extra='': f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}"{extra} role="img" aria-label="iDerra">\n  <title>iDerra</title>\n'
open('iderra-mark.svg','w').write(hdr(64,64)+'  '+mark(INDIGO,EMERALD)+'\n</svg>\n')
open('iderra-favicon.svg','w').write(hdr(64,64)+f'  <rect width="64" height="64" rx="15" fill="{INDIGO}"/>\n  '+mark("#FFFFFF",EMERALD)+'\n</svg>\n')
open('iderra-mono.svg','w').write(hdr(64,64,' fill="currentColor"')+'  '+mark('currentColor','currentColor')+'\n</svg>\n')
word=lambda c,dc: f'  <path fill="{c}" d="{rest}"/>\n  <path fill="{dc}" d="{dot}"/>\n'
open('iderra-horizontal.svg','w').write(hdr(W,64)+'  <g transform="translate(0 8) scale(0.75)"><rect width="64" height="64" rx="15" fill="'+INDIGO+'"/>'+mark("#FFFFFF",EMERALD)+'</g>\n'+word(INDIGO,EMERALD)+'</svg>\n')
open('iderra-horizontal-light.svg','w').write(hdr(W,64)+'  <g transform="translate(0 8) scale(0.75)"><rect width="64" height="64" rx="15" fill="'+INDIGO+'"/>'+mark("#FFFFFF",EMERALD)+'</g>\n'+word("#FFFFFF",EMERALD)+'</svg>\n')
print(W)

open('iderra-app-icon.svg','w').write(hdr(64,64)+f'  <rect width="64" height="64" fill="{INDIGO}"/>\n  '+mark("#FFFFFF",EMERALD)+'\n</svg>\n')
