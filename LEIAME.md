# Site — Decor 3D com Link

Site estático (HTML + CSS + JS, sem build). Funciona em qualquer hospedagem grátis (GitHub Pages, Netlify, Cloudflare Pages).

## Ver no computador

```
py -m http.server 8123 --directory site
```
e abrir http://localhost:8123

## Atualizar depois de mudar a sala ou os produtos

1. Planilha mudou (preço, link): `py scripts/gerar_site.py`
2. Render novo da sala: rode também
   `blender -b cenas/sala_v3.blend -P scripts/hotspots_site.py` (posição dos pontos)
   e depois `py scripts/gerar_site.py`
3. Modelo 3D mudou: `blender -b cenas/sala_v3.blend -P scripts/exportar_glb_site.py`

4. Tour 360°: `blender -b cenas/sala_v3.blend -P scripts/tour_360.py -- render pontos`
   (renderiza 6 faces por ponto de vista em renders/tour, ~20 s cada, e calcula a direção
   de cada produto) e depois `py scripts/gerar_site.py`. Os pontos de vista ficam em `PONTOS`
   no script.

Se o aparelho não rodar WebGL (ou com `?modo=foto`), o site mostra as fotos fixas.

Pontos encavalados (só nas fotos fixas) se ajustam à mão em `AJUSTES` dentro de `scripts/gerar_site.py`.

## Publicado

https://decor3dcomlink.github.io/ (GitHub Pages, repositório decor3dcomlink/decor3dcomlink.github.io,
que contém só esta pasta `site/`). Para publicar uma atualização, depois de rodar os scripts:

```
cd site
git add -A
git commit -m "Atualiza a sala"
git push
```
O GitHub leva ~1 minuto para atualizar.

## Links diretos (bom para bio e stories)

- `sala-boho.html#S09` abre direto a ficha da TV (qualquer ID da planilha)
- `sala-boho.html?p=janela` começa o tour no ponto da janela (sofa, centro, janela)

## Ambientes e prefixos de ID

- Ambientes prontos (avulsos, seção `#ambientes` da home): `sala-oliva.html` (O), `sala-boho.html` = Sala Sálvia (S).
  Reservado: R para a Sala Rubi. Não repetir S, Q, T, B, L, K, V nem O.
- Apê Freijó (`#ape-freijo`): quarto-casal (Q), quarto-solteiro (T), banheiro (B), sala (L), cozinha (K), varanda (V).
- Sala Oliva: `blender -b sala-oliva/cenas/sala_oliva.blend -P sala-oliva/scripts/hotspots_site_oliva.py`
  (pontos das vistas a, h, b, c) e depois `py sala-oliva/scripts/gerar_site_oliva.py`,
  `py scripts/atualizar_paginas.py` e `py scripts/gerar_inicio.py`. Página só de fotos (sem tour 360°).

## Arquivos

- `index.html` — página inicial com todos os projetos (gerada por `scripts/gerar_inicio.py`; links antigos `#Sxx`/`?p=` são redirecionados para a sala)
- `sala-boho.html`, `quarto-casal.html`, `estilo.css`, `app.js` — páginas dos ambientes
- `dados/quarto-casal.js` — gerado por `apto-210/scripts/gerar_site_quarto.py` (pontos: `apto-210/scripts/hotspots_site_quarto.py`)
- `dados/sala-boho.js` — gerado (não editar à mão)
- `img/`, `modelos/` — gerados
