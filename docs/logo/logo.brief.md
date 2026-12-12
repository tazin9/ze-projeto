# Logo do CestaGestão — brief e origem

Desenhado à mão em SVG (sem ferramenta generativa disponível na sessão), 12/12/2026.

- Conceito: "Cesta cheia" — cesta branca trançada com alça, com saco de grãos (âmbar), garrafa de óleo e folha verde aparecendo.
- Estilo: ícone vetorial plano, sem texto.
- Paleta: fundo em degradê #10B981 → #047857 (verde esmeralda do app, theme_color #059669); branco; #D1FAE5/#A7F3D0 (trama); #F59E0B/#FBBF24/#B45309 (saco); #6EE7B7/#34D399 (folha e rótulo).
- Alternativa não escolhida: "Cesta + lucro" (seta âmbar subindo dentro da cesta).

## Arquivos (apps/web/public)
- icon.svg — favicon e ícone base (cantos arredondados)
- favicon-32x32.png — favicon PNG de reserva
- pwa-192x192.png, pwa-512x512.png — ícones do PWA (Android/desktop)
- icon-maskable.svg, maskable-icon-512x512.png — versão sem cantos, desenho dentro da zona segura (Android corta em círculo/formatos)
- apple-touch-icon.png (180) — iPhone/iPad (o iOS arredonda sozinho)
- src/assets/logo.svg — cópia usada no cabeçalho/menu do app

## Regenerar
`python3 docs/logo/gerar_svg.py` (gera a.svg/a-mask.svg no diretório atual) e depois `node docs/logo/render_png.js` (ajuste os caminhos no topo do script).
