BG = '''<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#10B981"/><stop offset="1" stop-color="#047857"/></linearGradient></defs>'''
BASKET = '''<path d="M150 240C150 80 362 80 362 240" stroke="#fff" stroke-width="26" stroke-linecap="round" fill="none"/>
{items}
<path d="M124 262h264l-26 122a28 28 0 0 1-27 22H177a28 28 0 0 1-27-22Z" fill="#fff"/>
<path d="M140 318h232M152 362h208" stroke="#A7F3D0" stroke-width="12" stroke-linecap="round"/>
<path d="M214 280v108M298 280v108" stroke="#A7F3D0" stroke-width="12" stroke-linecap="round"/>
<rect x="100" y="232" width="312" height="44" rx="22" fill="#fff"/>
<rect x="100" y="262" width="312" height="14" rx="7" fill="#D1FAE5"/>'''
ITEMS_A = '''<path d="M164 240l8-46q4-20 22-20h36q18 0 22 20l8 46Z" fill="#F59E0B"/>
<path d="M196 176l-12-26 28 12 26-14-8 28Z" fill="#FBBF24"/>
<rect x="190" y="168" width="48" height="14" rx="7" fill="#B45309"/>
<rect x="268" y="168" width="50" height="80" rx="14" fill="#ECFDF5"/>
<rect x="282" y="144" width="22" height="30" rx="5" fill="#ECFDF5"/>
<rect x="278" y="134" width="30" height="16" rx="5" fill="#F59E0B"/>
<rect x="276" y="196" width="34" height="26" rx="6" fill="#34D399"/>
<path d="M332 240c-8-46 18-74 56-80 4 42-18 70-56 80Z" fill="#6EE7B7"/>'''
ITEMS_B = '''<path d="M168 224l60-48 38 30 70-64" stroke="#FBBF24" stroke-width="28" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
<path d="M372 104l-8 76-68-68Z" fill="#FBBF24" stroke="#FBBF24" stroke-width="10" stroke-linejoin="round"/>'''
def icon(items, maskable=False):
    inner = BASKET.format(items=items)
    if maskable:
        return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">{BG}<rect width="512" height="512" fill="url(#g)"/><g transform="translate(256 256) scale(.86) translate(-256 -258)">{inner}</g></svg>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">{BG}<rect width="512" height="512" rx="112" fill="url(#g)"/><g transform="translate(256 256) scale(1.08) translate(-256 -258)">{inner}</g></svg>'
for n,it in (('a',ITEMS_A),('b',ITEMS_B)):
    open(f'{n}.svg','w').write(icon(it)); open(f'{n}-mask.svg','w').write(icon(it,True))
