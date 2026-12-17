// Tour 360° da sala: cubo de 6 fotos por ponto de vista (renderizadas no Blender).
// Coordenadas iguais às do Blender: Z para cima. Ver scripts/tour_360.py.
import * as THREE from "three";

const FACES = {
  px: [[1, 0, 0], [0, 0, 1]],
  nx: [[-1, 0, 0], [0, 0, 1]],
  py: [[0, 1, 0], [0, 0, 1]],
  ny: [[0, -1, 0], [0, 0, 1]],
  pz: [[0, 0, 1], [0, -1, 0]],
  nz: [[0, 0, -1], [0, 1, 0]],
};
const FOV_MIN = 30, FOV_MAX = 100;   // a página pode pedir outro mínimo em tour.fovMin (zoom maior)
const v3 = (a) => new THREE.Vector3(...a);

export function criarTour({ canvas, camadaPontos, camadaSetas, tour, produtos, aoTocarProduto, aoMudarPonto, aoAndar }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const cena = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(75, 1, 0.01, 10);
  camera.up.set(0, 0, 1);
  const carregador = new THREE.TextureLoader();
  const anis = renderer.capabilities.getMaxAnisotropy();

  const fovMin = tour.fovMin || FOV_MIN;
  let yaw = 0, pitch = tour.pitch ?? -0.18, fovBase = 75, fovAjustado = false;
  let atual = null;           // ponto de vista atual
  let cubo = null;            // grupo de planos do ponto atual
  let precisaDesenhar = true;
  let animacao = null;
  let periodo = "";         // "" = dia, "_noite" = noite (faces <ponto>_<face>_noite)

  // ---------- cubo ----------
  function textura(url) {
    return new Promise((ok, erro) => carregador.load(url, (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = anis;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      ok(t);
    }, undefined, erro));
  }

  function montarCubo(ponto, sufixo) {
    const g = new THREE.Group();
    const geo = new THREE.PlaneGeometry(2, 2);
    const espera = [];
    for (const [face, [f, u]] of Object.entries(FACES)) {
      const F = v3(f), U = v3(u), R = F.clone().cross(U);
      const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 1, depthWrite: false, depthTest: false });
      const m = new THREE.Mesh(geo, mat);
      m.matrixAutoUpdate = false;
      m.matrix.makeBasis(R, U, F.clone().negate()).setPosition(F);
      g.add(m);
      espera.push(textura(ponto.faces[face] + periodo + sufixo).then((t) => { mat.map = t; mat.needsUpdate = true; }));
    }
    return { g, pronto: Promise.all(espera) };
  }

  async function irPara(id, { olhar = null, instantaneo = false } = {}) {
    const ponto = tour.pontos.find((p) => p.id === id);
    if (!ponto || ponto === atual) return;
    const anterior = atual;
    const velho = cubo;
    // direção de chegada: continua olhando para onde estava andando
    let chegada = anterior ? Math.atan2(ponto.pos[1] - anterior.pos[1], ponto.pos[0] - anterior.pos[0]) : null;
    // voltando "de costas" (mais de 90° da vista principal do ponto) a câmera ficaria olhando para a parede
    // logo atrás do ponto (tela toda de uma cor): nesse caso chega olhando para a vista principal
    if (chegada != null && ponto.olhar != null && Math.cos(chegada - ponto.olhar) < 0) chegada = null;
    atual = ponto;
    aoMudarPonto?.(ponto.id);
    montarSetas();
    montarPontos();

    // primeiro a versão pequena (aparece na hora), depois troca pela nítida
    const previa = montarCubo(ponto, "_p.webp");
    await previa.pronto;
    if (atual !== ponto) return;
    cena.add(previa.g);
    cubo = previa.g;
    // ponto.fixarOlhar: chega sempre olhando para ponto.olhar (e ponto.pitch), venha de onde vier
    const yawAlvo = olhar ?? (ponto.fixarOlhar ? ponto.olhar : chegada) ?? ponto.olhar;
    const pitchAlvo = olhar == null && ponto.fixarOlhar && ponto.pitch != null ? ponto.pitch : pitch;

    if (velho && !instantaneo) {
      // transição: "anda" para frente (zoom) enquanto a nova foto aparece
      previa.g.children.forEach((m) => (m.material.opacity = 0));
      previa.g.renderOrder = 1;
      const y0 = yaw, p0 = pitch, f0 = fovBase, t0 = performance.now(), dur = 650;
      const dy = Math.atan2(Math.sin(yawAlvo - y0), Math.cos(yawAlvo - y0));
      animacao = (t) => {
        const k = Math.min(1, (t - t0) / dur), e = k * k * (3 - 2 * k);
        yaw = y0 + dy * e;
        pitch = p0 + (pitchAlvo - p0) * e;
        camera.fov = f0 - 22 * Math.sin(Math.PI * k);
        previa.g.children.forEach((m) => (m.material.opacity = e));
        if (k >= 1) { cena.remove(velho); descartar(velho); camera.fov = fovBase; animacao = null; }
      };
    } else {
      if (velho) { cena.remove(velho); descartar(velho); }
      yaw = yawAlvo;
      pitch = pitchAlvo;
    }
    precisaDesenhar = true;

    const nitida = montarCubo(ponto, ".webp");
    await nitida.pronto;
    if (atual !== ponto) { descartar(nitida.g); return; }
    // troca as texturas da prévia pelas nítidas (sem piscar)
    previa.g.children.forEach((m, i) => {
      const antiga = m.material.map;
      m.material.map = nitida.g.children[i].material.map;
      m.material.needsUpdate = true;
      antiga?.dispose();
    });
    precisaDesenhar = true;
    // pré-carrega os vizinhos
    for (const p of tour.pontos) if (p !== ponto) Object.values(p.faces).forEach((u) => (new Image().src = u + periodo + ".webp"));
  }

  function descartar(g) {
    g.children.forEach((m) => { m.material.map?.dispose(); m.material.dispose(); });
  }

  // ---------- pontos dos produtos e setas no chão ----------
  let elPontos = [], elSetas = [];

  function montarPontos() {
    camadaPontos.innerHTML = "";
    elPontos = [];
    for (const [id, dir] of Object.entries(atual.produtos)) {
      const p = produtos[id];
      if (!p) continue;
      const b = document.createElement("button");
      b.className = "ponto";
      b.dataset.id = id;
      b.setAttribute("aria-label", `${p.nome}, ${p.precoTexto}`);
      b.innerHTML = `<span class="rotulo">${p.nome}</span>`;
      b.addEventListener("click", () => aoTocarProduto(id));
      camadaPontos.appendChild(b);
      elPontos.push({ el: b, dir: v3(dir) });
    }
  }

  function montarSetas() {
    camadaSetas.innerHTML = "";
    elSetas = [];
    for (const p of tour.pontos) {
      if (p === atual) continue;
      const d = new THREE.Vector3(p.pos[0] - atual.pos[0], p.pos[1] - atual.pos[1], 0);
      const dist = d.length();
      // seta no chão na direção do outro ponto, longe o bastante para caber no quadro
      // posição calculada no Blender (chão visível, sem móvel na frente); senão, estimativa
      let alvo;
      if (atual.setas?.[p.id]) alvo = v3(atual.setas[p.id]);
      else { alvo = d.clone().setLength(Math.max(1.5, Math.min(dist, 2.6))); alvo.z = -tour.olho + 0.02; }
      const b = document.createElement("button");
      b.className = "seta";
      b.innerHTML = `<span class="seta-icone" aria-hidden="true"></span><span class="seta-rotulo">${p.nome}</span>`;
      b.setAttribute("aria-label", `Ir para: ${p.nome}`);
      b.addEventListener("click", () => { aoAndar?.(p.id); irPara(p.id); });
      camadaSetas.appendChild(b);
      elSetas.push({ el: b, pos: alvo, ang: Math.atan2(d.y, d.x) });
    }
  }

  const tmp = new THREE.Vector3();
  function posicionar(el, pontoMundo) {
    tmp.copy(pontoMundo).project(camera);
    const visivel = tmp.z < 1 && Math.abs(tmp.x) < 1.05 && Math.abs(tmp.y) < 1.05;
    if (!visivel) { el.style.display = "none"; return false; }
    el.style.display = "";
    el.style.transform = `translate(${(tmp.x + 1) / 2 * largura}px, ${(1 - tmp.y) / 2 * altura}px)`;
    return true;
  }

  // pontos que caem a menos de 36 px um do outro na tela são afastados (senão o dedo acerta o produto errado)
  const DIST_MIN = 36;
  function afastarPontos() {
    const vis = [];
    for (const p of elPontos) {
      tmp.copy(p.dir).project(camera);
      if (!(tmp.z < 1 && Math.abs(tmp.x) < 1.05 && Math.abs(tmp.y) < 1.05)) { p.el.style.display = "none"; continue; }
      vis.push({ el: p.el, x: (tmp.x + 1) / 2 * largura, y: (1 - tmp.y) / 2 * altura });
    }
    for (let it = 0; it < 3; it++) {
      for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) {
        const a = vis[i], b = vis[j];
        let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
        if (d >= DIST_MIN) continue;
        if (d < 0.01) { dx = 1; dy = 0; d = 1; }
        const k = (DIST_MIN - d) / 2 / d;
        a.x -= dx * k; a.y -= dy * k; b.x += dx * k; b.y += dy * k;
      }
    }
    for (const v of vis) { v.el.style.display = ""; v.el.style.transform = `translate(${v.x}px, ${v.y}px)`; }
  }

  // ---------- desenho ----------
  let largura = 1, altura = 1;
  function redimensionar() {
    const r = canvas.parentElement.getBoundingClientRect();
    largura = r.width; altura = r.height;
    renderer.setSize(largura, altura, false);
    camera.aspect = largura / altura;
    // celular em pé: ângulo vertical maior, senão a vista fica estreita demais
    // (tour.fovInicio = [em pé, deitado] muda o ângulo de abertura só daquela página)
    if (!fovAjustado && largura > 0) { fovBase = (tour.fovInicio || [92, 72])[camera.aspect < 1 ? 0 : 1]; fovAjustado = true; }
    camera.updateProjectionMatrix();
    precisaDesenhar = true;
  }
  new ResizeObserver(redimensionar).observe(canvas.parentElement);
  redimensionar();

  function quadro(t) {
    requestAnimationFrame(quadro);
    if (animacao) { animacao(t); precisaDesenhar = true; }
    if (inercia && !arrastando) {
      yaw += inercia.vy; pitch += inercia.vp;
      inercia.vy *= 0.92; inercia.vp *= 0.92;
      limitar();
      if (Math.abs(inercia.vy) + Math.abs(inercia.vp) < 1e-4) inercia = null;
      precisaDesenhar = true;
    }
    if (!precisaDesenhar) return;
    precisaDesenhar = false;
    if (!animacao) camera.fov = fovBase;
    camera.updateProjectionMatrix();
    const cp = Math.cos(pitch);
    camera.lookAt(cp * Math.cos(yaw), cp * Math.sin(yaw), Math.sin(pitch));
    camera.updateMatrixWorld();
    renderer.render(cena, camera);
    afastarPontos();
    for (const s of elSetas) {
      if (posicionar(s.el, s.pos)) {
        // gira a seta para apontar para onde se anda, vista da câmera
        const rel = s.ang - yaw;
        s.el.style.setProperty("--giro", `${-rel * 180 / Math.PI}deg`);
      }
    }
  }
  requestAnimationFrame(quadro);

  // ---------- controles: arrastar, pinça, roda ----------
  const toques = new Map();
  let arrastando = false, inercia = null, ultimo = null, pinca = null, moveu = 0;
  const limitar = () => { pitch = Math.max(-1.45, Math.min(1.45, pitch)); };
  const zoom = (f) => { fovBase = Math.max(fovMin, Math.min(FOV_MAX, f)); precisaDesenhar = true; };

  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    toques.set(e.pointerId, { x: e.clientX, y: e.clientY });
    arrastando = true; inercia = null; moveu = 0;
    ultimo = { x: e.clientX, y: e.clientY, t: performance.now() };
    if (toques.size === 2) {
      const [a, b] = [...toques.values()];
      pinca = { d: Math.hypot(a.x - b.x, a.y - b.y), f: fovBase };
    }
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!toques.has(e.pointerId)) return;
    toques.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (toques.size === 2 && pinca) {
      const [a, b] = [...toques.values()];
      zoom(pinca.f * pinca.d / Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)));
      return;
    }
    const dx = e.clientX - ultimo.x, dy = e.clientY - ultimo.y;
    moveu += Math.abs(dx) + Math.abs(dy);
    const k = (fovBase * Math.PI / 180) / altura;
    yaw += dx * k; pitch += dy * k; limitar();
    const agora = performance.now(), dt = Math.max(1, agora - ultimo.t);
    inercia = { vy: dx * k * 16 / dt, vp: dy * k * 16 / dt };
    ultimo = { x: e.clientX, y: e.clientY, t: agora };
    precisaDesenhar = true;
    if (moveu > 8) aoArrastar?.();
  });
  const soltar = (e) => {
    if (!toques.has(e.pointerId)) return;   // soltou aqui sem ter apertado no canvas
    toques.delete(e.pointerId);
    if (toques.size < 2) pinca = null;
    if (toques.size === 0) {
      arrastando = false;
      if (performance.now() - ultimo.t > 80) inercia = null;
    } else {
      const r = [...toques.values()][0];
      ultimo = { x: r.x, y: r.y, t: performance.now() };
    }
  };
  canvas.addEventListener("pointerup", soltar);
  canvas.addEventListener("pointercancel", soltar);
  canvas.addEventListener("wheel", (e) => { e.preventDefault(); zoom(fovBase * Math.exp(e.deltaY * 0.001)); }, { passive: false });
  let aoArrastar = null;

  // vira suavemente a câmera para um produto
  function olharPara(id) {
    const d = atual?.produtos[id];
    if (!d) return false;
    const yAlvo = Math.atan2(d[1], d[0]);
    const pAlvo = Math.asin(Math.max(-1, Math.min(1, d[2]))) * 0.85;
    const y0 = yaw, p0 = pitch, t0 = performance.now(), dur = 600;
    const dy = Math.atan2(Math.sin(yAlvo - y0), Math.cos(yAlvo - y0));
    inercia = null;
    animacao = (t) => {
      const k = Math.min(1, (t - t0) / dur), e = k * k * (3 - 2 * k);
      yaw = y0 + dy * e; pitch = p0 + (pAlvo - p0) * e;
      if (k >= 1) animacao = null;
    };
    return true;
  }

  // dia/noite: troca as fotos do ponto atual com um esmaecer suave
  let trocaPeriodo = 0;
  async function definirNoite(noite) {
    const novo = noite ? "_noite" : "";
    if (novo === periodo) return;
    periodo = novo;
    if (!atual || !cubo) return;
    const minha = ++trocaPeriodo, ponto = atual, velho = cubo;
    const n = montarCubo(ponto, ".webp");
    await n.pronto;
    if (minha !== trocaPeriodo || atual !== ponto || cubo !== velho) { descartar(n.g); return; }
    n.g.children.forEach((m) => (m.material.opacity = 0));
    n.g.renderOrder = 1;
    cena.add(n.g);
    cubo = n.g;
    const t0 = performance.now(), dur = 700, anterior = animacao;
    animacao = (t) => {
      anterior?.(t);
      const k = Math.min(1, (t - t0) / dur);
      n.g.children.forEach((m) => (m.material.opacity = k));
      if (k >= 1) { cena.remove(velho); descartar(velho); n.g.renderOrder = 0; animacao = null; }
    };
    precisaDesenhar = true;
    for (const p of tour.pontos) if (p !== ponto) Object.values(p.faces).forEach((u) => (new Image().src = u + periodo + ".webp"));
  }

  return {
    irPara,
    definirNoite,
    olharPara,
    temProduto: (id) => !!atual?.produtos[id],
    pontoComProduto: (id) => tour.pontos.find((p) => p.produtos[id])?.id,
    // a página escondeu o tour e mostrou fotos na mesma camada de pontos: põe os pontos e as setas de volta
    remontar: () => { if (atual) { montarSetas(); montarPontos(); } precisaDesenhar = true; },
    zoomMais: () => zoom(fovBase / 1.25),
    zoomMenos: () => zoom(fovBase * 1.25),
    set aoArrastar(f) { aoArrastar = f; },
  };
}
