const A = window.AMBIENTE;
const $ = (id) => document.getElementById(id);
const brl = (v) => v == null ? "" : v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
// vizinhos: produtos de outro cômodo que aparecem nesta cena (área aberta); clicáveis, fora da lista e do total
const porId = Object.fromEntries([...A.produtos, ...(A.vizinhos || []).map((p) => ({ ...p, outro: true }))]
  .map((p) => [p.id, { ...p, precoTexto: brl(p.preco) }]));
const cenaEl = $("cena");
const barra = $("barra-lista");
const pontos = $("pontos");
let tour = null;   // visualizador 360° (se o aparelho aguentar)
let vistaId = null; // ponto de vista (tour) ou foto atual, para os eventos
// Analytics: todo evento leva o ambiente; ?eu=1 desliga (o gtag nem carrega)
const ga = (nome, extra = {}) => { try { window.gtag?.("event", nome, { ambiente: A.titulo, tipo: A.tipo || "ape", ...extra }); } catch {} };
const lojaDe = (p) => /shopee/i.test(p.loja) ? "Shopee" : "Mercado Livre";
// selo colorido da loja (mesmas cores do botão da ficha)
const selo = (p) => `<span class="selo-loja ${/shopee/i.test(p.loja) ? "shopee" : "ml"}">${lojaDe(p)}</span>`;

// ---------- textos ----------
$("titulo").textContent = A.titulo;
$("descricao").textContent = A.descricao;
$("atualizado").textContent = A.atualizado;
const qtd = (p) => p?.qtd || 1;
const total = A.produtos.reduce((s, p) => s + (p.preco || 0) * qtd(p), 0);
const tv = porId[A.tv || "S09"];
$("total").textContent = brl(total);
$("total-sem-tv").textContent = brl(total - (tv ? tv.preco * qtd(tv) : 0));
if (A.rotuloTotal && $("rotulo-total")) $("rotulo-total").textContent = A.rotuloTotal;
if (A.rotuloSem && $("rotulo-sem")) $("rotulo-sem").textContent = A.rotuloSem;
// linha curta abaixo dos totais: quantos itens em cada loja (só nas páginas que têm o elemento)
if ($("total-lojas")) {
  const nSh = A.produtos.filter((p) => /shopee/i.test(p.loja)).length;
  $("total-lojas").textContent = `${A.produtos.length - nSh} no Mercado Livre · ${nSh} na Shopee · sem frete`;
}

// ---------- abas (pontos de vista do tour, ou fotos fixas) ----------
function montarAbas(itens, aoEscolher) {
  $("vistas").innerHTML = "";
  for (const it of itens) {
    const b = document.createElement("button");
    b.role = "tab";
    b.dataset.id = it.id;
    b.textContent = it.rotulo;
    b.addEventListener("click", () => { aoEscolher(it.id); ga("trocar_vista", { vista: it.id, como: "aba" }); });
    $("vistas").appendChild(b);
  }
}
function marcarAba(id) {
  vistaId = id;
  for (const b of $("vistas").children) b.setAttribute("aria-selected", b.dataset.id === id);
}

// ---------- modo foto fixa (reserva) ----------
const img = $("cena-img");
function encaixarPontos() {
  if (tour) return;
  const c = cenaEl.getBoundingClientRect();
  const r = img.getBoundingClientRect();
  Object.assign(pontos.style, {
    left: r.left - c.left + "px", top: r.top - c.top + "px",
    width: r.width + "px", height: r.height + "px", right: "auto", bottom: "auto",
  });
}
let vistaAtual = null;
function mostrarVista(id) {
  const v = A.vistas.find((x) => x.id === id) || A.vistas[0];
  vistaAtual = v;
  marcarAba(v.id);
  img.width = v.largura;
  img.height = v.altura;
  // vista deitada (horizontal): ocupa a largura da coluna sem cortar as laterais, e com versão nítida de 1920
  const deitada = v.largura > v.altura;
  img.classList.toggle("deitada", deitada);
  img.srcset = deitada ? `${v.imagem}-1080.webp 1080w, ${v.imagem}-1920.webp 1920w` : `${v.imagem}-720.webp 720w, ${v.imagem}-1080.webp 1080w`;
  img.sizes = deitada ? "(min-width: 900px) 60vw, 100vw" : "(min-width: 900px) 56vh, 100vw";
  img.src = `${v.imagem}-1080.webp`;
  img.alt = `${A.titulo} — ${v.rotulo.toLowerCase()}`;
  pontos.innerHTML = "";
  // vista com poucos pixels no celular (foto ampla): usa os pontos afastados para o dedo, se a página tiver
  const lista = v.pontosCelular && innerWidth < 900 ? v.pontosCelular : v.pontos;
  for (const [pid, [x, y]] of Object.entries(lista)) {
    const p = porId[pid];
    if (!p) continue;
    const b = document.createElement("button");
    b.className = "ponto";
    b.dataset.id = pid;
    b.style.left = x * 100 + "%";
    b.style.top = y * 100 + "%";
    b.setAttribute("aria-label", `${p.nome}, ${p.precoTexto}`);
    b.innerHTML = `<span class="rotulo">${p.nome}</span>`;
    b.addEventListener("click", () => abrir(pid));
    pontos.appendChild(b);
  }
  encaixarPontos();
}
img.addEventListener("load", encaixarPontos);
new ResizeObserver(encaixarPontos).observe(cenaEl);

// ---------- lista por categoria ----------
const ordem = ["Móveis", "Roupa de cama", "Eletrônicos", "Iluminação", "Parede", "Têxteis", "Plantas", "Decoração"];
const grupos = {};
for (const p of A.produtos) (grupos[p.categoria] ||= []).push(porId[p.id]);
const cats = Object.keys(grupos).sort((a, b) => (ordem.indexOf(a) + 99) % 99 - (ordem.indexOf(b) + 99) % 99);
for (const c of cats) {
  const sec = document.createElement("div");
  sec.className = "categoria";
  sec.innerHTML = `<h3>${c}</h3>`;
  for (const p of grupos[c]) {
    const b = document.createElement("button");
    b.className = "item";
    b.innerHTML = `
      <img src="${p.foto}" alt="" loading="lazy" width="64" height="64">
      <span><span class="item-nome">${p.nome}</span><br><span class="item-info">${selo(p)}${p.nota ? ` ★ ${String(p.nota).replace(".", ",")}` : ""}</span>${p.escolha ? `<br><span class="item-escolha">${p.escolha}</span>` : ""}</span>
      <span class="item-preco">${qtd(p) > 1 ? `<small>${qtd(p)} × </small>` : ""}${brl(p.preco)}${p.precoOriginal ? `<small><s>${brl(p.precoOriginal)}</s></small>` : ""}${p.avista ? "<small>à vista</small>" : ""}</span>`;
    b.addEventListener("click", () => abrir(p.id, { origem: "lista" }));
    sec.appendChild(b);
  }
  $("categorias").appendChild(sec);
}

// ---------- ficha do produto ----------
const ficha = $("ficha");
let atual = null;
const estrelas = (n) => "★★★★★".slice(0, Math.round(n)) + "☆☆☆☆☆".slice(0, 5 - Math.round(n));
const milhar = (n) => n >= 1000 ? (n / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " mil" : String(n);

let origemAtual = "ponto";
function abrir(id, { semHistorico = false, origem = "ponto" } = {}) {
  const p = porId[id];
  if (!p) return;
  atual = p;
  origemAtual = origem;
  $("ficha-midia").innerHTML = `<img src="${p.foto}" alt="${p.nome}">`;
  $("ficha-cat").textContent = p.outro ? `${p.de} · ${p.categoria}` : p.categoria;
  $("ficha-nome").textContent = p.nome;
  $("ficha-titulo").textContent = p.titulo || "";
  $("ficha-nota").innerHTML = p.nota
    ? `<span class="estrelas">${estrelas(p.nota)}</span> ${String(p.nota).replace(".", ",")}${p.avaliacoes ? ` · ${milhar(p.avaliacoes)} avaliações` : ""}`
    : "";
  $("ficha-original").textContent = p.precoOriginal ? brl(p.precoOriginal) : "";
  $("ficha-valor").innerHTML = brl(p.preco) + (p.avista ? " <small>à vista</small>" : "");
  if (qtd(p) > 1) $("ficha-nota").innerHTML += `${p.nota ? " · " : ""}<strong>${qtd(p)} unidades</strong> ${p.outro ? p.de.replace(/^Da /, "na ") : "no ambiente"} (preço de cada)`;
  const link = $("ficha-link");
  const shopee = /shopee/i.test(p.loja);
  link.href = p.link;
  link.className = "botao-loja " + (shopee ? "shopee" : "ml");
  link.textContent = shopee ? "Ver na Shopee" : "Ver no Mercado Livre";
  // aviso de cor/variação, num quadro logo acima do botão
  let esc = $("ficha-escolha");
  if (!esc) {
    esc = document.createElement("p");
    esc.id = "ficha-escolha";
    esc.className = "ficha-escolha";
    link.parentNode.before(esc);
  }
  esc.hidden = !p.escolha;
  esc.innerHTML = p.escolha ? "<strong>Na loja:</strong> " : "";
  if (p.escolha) esc.append(p.escolha);
  // data do preço (transparência) e aviso de afiliado logo abaixo do botão
  let data = $("ficha-data");
  if (!data) {
    data = document.createElement("p");
    data.id = "ficha-data";
    data.className = "ficha-data";
    $("ficha-valor").parentNode.after(data);
    const av = document.createElement("p");
    av.className = "ficha-afiliado";
    av.textContent = "Link de afiliado: você paga o mesmo e o perfil ganha uma pequena comissão.";
    link.parentNode.after(av);
  }
  data.textContent = `Preço de ${p.conferido || A.atualizado}. Pode ter mudado: confira na loja.`;   // conferido: data da última checagem automática
  let irOutro = $("ficha-outro");
  if (!irOutro) {
    irOutro = document.createElement("a");
    irOutro.id = "ficha-outro";
    irOutro.className = "botao-outro";
    link.parentNode.appendChild(irOutro);
  }
  irOutro.hidden = !p.outro;
  if (p.outro) { irOutro.href = `${p.pagina}#${p.id}`; irOutro.innerHTML = `${p.chamada} &rarr;`; }
  const b3d = $("ficha-3d");
  b3d.hidden = !p.modelo3d;
  b3d.textContent = "Girar em 3D";
  if (!ficha.open) ficha.showModal();
  tour?.olharPara(id);
  destacar(id);
  if (!semHistorico) history.replaceState(null, "", location.pathname + location.search + "#" + id);
  barra?.classList.add("some");
  ga("ver_produto", { produto_id: p.id, produto_nome: p.nome, loja: lojaDe(p), origem, vista: vistaId });
}

function destacar(id) {
  for (const el of pontos.children) el.classList.toggle("destaque", el.dataset.id === id);
}

ficha.addEventListener("close", () => {
  destacar(null);
  atualizarBarra();
  history.replaceState(null, "", location.pathname + location.search);
});
ficha.addEventListener("click", (e) => { if (e.target === ficha) ficha.close(); });

// visualizador 3D do produto: carrega o model-viewer só quando alguém pedir
let mvCarregado = null;
function carregarModelViewer() {
  mvCarregado ||= new Promise((ok, erro) => {
    const s = document.createElement("script");
    s.type = "module";
    s.src = "https://ajax.googleapis.com/ajax/libs/model-viewer/4.0.0/model-viewer.min.js";
    s.onload = ok;
    s.onerror = erro;
    document.head.appendChild(s);
  });
  return mvCarregado;
}
$("ficha-3d").addEventListener("click", async () => {
  const p = atual;
  const midia = $("ficha-midia");
  if (midia.querySelector("model-viewer")) {
    midia.innerHTML = `<img src="${p.foto}" alt="${p.nome}">`;
    $("ficha-3d").textContent = "Girar em 3D";
    return;
  }
  ga("girar_3d", { produto_id: p.id });
  $("ficha-3d").textContent = "Carregando 3D…";
  try { await carregarModelViewer(); } catch { $("ficha-3d").textContent = "Não deu para carregar o 3D"; return; }
  if (atual !== p) return;
  midia.innerHTML = `<model-viewer src="${p.modelo3d}" alt="Modelo 3D: ${p.nome}" camera-controls auto-rotate
    auto-rotate-delay="0" rotation-per-second="25deg" shadow-intensity="1" exposure="1.05"
    environment-image="neutral" interaction-prompt="none" touch-action="pan-y"></model-viewer>`;
  $("ficha-3d").textContent = "Ver foto";
});

// ---------- mostrar/ocultar pontos (lembra a escolha) ----------
const botaoPontos = $("alternar-pontos");
function definirPontos(visiveis) {
  cenaEl.classList.toggle("sem-pontos", !visiveis);
  botaoPontos.setAttribute("aria-pressed", visiveis);
  $("alternar-texto").textContent = visiveis ? "Ocultar pontos" : "Mostrar pontos";
  $("dica").style.visibility = visiveis ? "" : "hidden";
  try { localStorage.setItem("pontos", visiveis ? "1" : "0"); } catch {}
}
botaoPontos.addEventListener("click", () => {
  const ver = botaoPontos.getAttribute("aria-pressed") !== "true";
  definirPontos(ver);
  ga("ocultar_pontos", { visiveis: ver });
});
let pontosSalvos = "1";
try { pontosSalvos = localStorage.getItem("pontos") ?? "1"; } catch {}
definirPontos(pontosSalvos !== "0");

// ---------- início: tenta o tour 360°, senão fotos fixas ----------
const params = new URLSearchParams(location.search);
const inicial = location.hash.slice(1).toUpperCase();

let tourCriado = null;   // o tour fica guardado ao voltar para as fotos (A.inicio = "foto")
let pontoTour = null;
let setasEl = null;
// mostra a camada do tour (canvas, setas, zoom) e esconde a foto
function mostrarCamadaTour() {
  $("tour").hidden = false;
  img.hidden = true;
  cenaEl.classList.add("modo-tour");
  Object.assign(pontos.style, { left: "", top: "", width: "", height: "", right: "", bottom: "" });
  if (setasEl) setasEl.hidden = false;
  $("zoom").hidden = false;
  montarAbas(A.tour.pontos.map((p) => ({ id: p.id, rotulo: p.nome })), (id) => tour.irPara(id));
  if (pontoTour) marcarAba(pontoTour);
}
async function iniciarTour() {
  if (!A.tour?.pontos?.length) throw new Error("sem tour");
  const { criarTour } = await import(`./tour.js?v=${A.versao || ""}`);
  const canvas = $("tour");
  setasEl = document.createElement("div");
  setasEl.className = "setas";
  cenaEl.appendChild(setasEl);
  mostrarCamadaTour();
  tour = tourCriado = criarTour({
    canvas, camadaPontos: pontos, camadaSetas: setasEl, tour: A.tour, produtos: porId,
    aoTocarProduto: abrir,
    aoMudarPonto: (id) => { pontoTour = id; marcarAba(id); if (ficha.open && atual) destacar(atual.id); },
    aoAndar: (id) => ga("trocar_vista", { vista: id, como: "seta" }),
  });
  $("zoom-mais").addEventListener("click", () => tour?.zoomMais());
  $("zoom-menos").addEventListener("click", () => tour?.zoomMenos());
  const dica = $("dica-arraste");
  dica.hidden = false;
  tour.aoArrastar = () => dica.classList.add("some");
  setTimeout(() => dica.classList.add("some"), 6000);
  // dia / noite (só se as fotos da noite existirem)
  if (A.tour.noite) {
    const bn = $("alternar-noite");
    bn.hidden = false;
    const definir = (noite) => {
      bn.setAttribute("aria-pressed", noite);
      bn.querySelector(".noite-icone").innerHTML = noite ? "&#9728;" : "&#9790;";
      $("noite-texto").textContent = noite ? "Ver de dia" : "Ver à noite";
      cenaEl.classList.toggle("noite", noite);
      tour.definirNoite(noite);
      try { localStorage.setItem("noite", noite ? "1" : "0"); } catch {}
    };
    bn.addEventListener("click", () => { const n = bn.getAttribute("aria-pressed") !== "true"; definir(n); ga("ver_noite", { noite: n }); });
    let salva = null;
    try { salva = localStorage.getItem("noite"); } catch {}
    const q = params.get("noite");
    if ((q ?? salva) === "1") definir(true);
  }
  const comeco = (porId[inicial] && tour.pontoComProduto(inicial)) || params.get("p") || A.tour.pontos[0].id;
  await tour.irPara(comeco, { instantaneo: true });
}

function temWebGL() {
  try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; }
}

// fotos fixas: a 1ª vista é a "Foto ampla" quando a página tem os 2 modos; as outras ficam em "Mais vistas"
const doisModos = A.inicio === "foto" && !!$("modos");
function mostrarFotos(id) {
  sairTelaCheia();
  tour = null;
  if ($("tour")) $("tour").hidden = true;
  if (setasEl) setasEl.hidden = true;
  if ($("zoom")) $("zoom").hidden = true;
  if ($("dica-arraste")) $("dica-arraste").hidden = true;
  img.hidden = false;
  cenaEl.classList.remove("modo-tour");
  if (doisModos) {
    montarAbas(A.vistas.slice(1), (v) => { mostrarVista(v); marcarModo("foto", v); });
    mostrarVista(id || A.vistas[0].id);
    marcarModo("foto", vistaAtual.id);
  } else {
    montarAbas(A.vistas, mostrarVista);
    mostrarVista(id);
  }
}
// botões "Foto ampla" / "Entrar na sala" (aria-pressed) e o rótulo "Mais vistas" só no modo foto
function marcarModo(modo, vista) {
  if (!doisModos) return;
  $("modo-foto").setAttribute("aria-pressed", modo === "foto" && vista === A.vistas[0].id);
  $("modo-tour").setAttribute("aria-pressed", modo === "tour");
  $("mais-vistas").hidden = modo === "tour";
  cenaEl.classList.toggle("ampla", modo === "foto" && vista === A.vistas[0].id);
}
async function entrarNaSala() {
  if (tour) return;
  if (tourCriado) { tour = tourCriado; mostrarCamadaTour(); tour.remontar(); }
  else await iniciarTour();
  marcarModo("tour");
}

// ---------- 360° em tela cheia (só nas páginas de 2 modos) ----------
// ao entrar no 360° o palco cobre a tela; "Voltar" ou o voltar do celular sai e mostra a foto ampla
const palcoEl = cenaEl.closest(".palco");
let telaCheia = false;
let empurrouHistorico = false;
function entrarTelaCheia({ historico = true } = {}) {
  if (telaCheia || !palcoEl) return;
  telaCheia = true;
  palcoEl.classList.add("tela-cheia");
  document.body.classList.add("tela-cheia");
  if (historico) { history.pushState({ tela360: 1 }, "", location.href); empurrouHistorico = true; }
  tour?.remontar();
}
function sairTelaCheia() {
  if (!telaCheia) return;
  telaCheia = false;
  palcoEl.classList.remove("tela-cheia");
  document.body.classList.remove("tela-cheia");
}
function voltarDo360() {
  if (empurrouHistorico) { empurrouHistorico = false; history.back(); }   // o popstate mostra a foto ampla
  else mostrarFotos(A.vistas[0].id);
}
window.addEventListener("popstate", () => {
  if (!telaCheia) return;
  empurrouHistorico = false;
  if (ficha.open) ficha.close();
  mostrarFotos(A.vistas[0].id);
  ga("sair_360", { como: "voltar_celular" });
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && telaCheia && !ficha.open) { voltarDo360(); ga("sair_360", { como: "esc" }); } });

const podeTour = !!A.tour?.pontos?.length && params.get("modo") !== "foto" && temWebGL();
if (doisModos) {
  // Sala Oliva: abre na foto ampla; o tour 360° só carrega quando a pessoa pede ("Entrar na sala")
  $("modos").hidden = false;
  $("modo-tour").hidden = !podeTour;
  $("modo-foto").addEventListener("click", () => { mostrarFotos(A.vistas[0].id); ga("trocar_modo", { modo: "foto" }); });
  // botão "Voltar" que só aparece no 360° em tela cheia
  const sair = document.createElement("button");
  sair.type = "button";
  sair.className = "sair-360";
  sair.innerHTML = '<span aria-hidden="true">&larr;</span> Voltar';
  sair.setAttribute("aria-label", "Sair do 360° e voltar para a foto");
  sair.addEventListener("click", () => { voltarDo360(); ga("sair_360", { como: "botao" }); });
  palcoEl.querySelector(".controles").prepend(sair);
  $("modo-tour").addEventListener("click", async () => {
    ga("trocar_modo", { modo: "tour" });
    try { entrarTelaCheia(); await entrarNaSala(); }
    catch (e) { console.warn("Tour 360° indisponível:", e); ga("tour_indisponivel", { motivo: String(e.message || e).slice(0, 90) }); if (empurrouHistorico) { empurrouHistorico = false; history.back(); } mostrarFotos(); $("modo-tour").hidden = true; }
  });
  if (podeTour && params.get("modo") === "tour") { entrarTelaCheia({ historico: false }); await entrarNaSala().catch(() => mostrarFotos()); }
  else mostrarFotos(params.get("v") || undefined);
} else {
  try {
    if (!A.tour?.pontos?.length) throw new Error("sem_tour");
    if (params.get("modo") === "foto" || !temWebGL()) throw new Error("foto");
    await iniciarTour();
  } catch (e) {
    if (e.message === "sem_tour") { /* página só de fotos: nada a registrar */ }
    else if (e.message !== "foto") { console.warn("Tour 360° indisponível, usando fotos:", e); ga("tour_indisponivel", { motivo: String(e.message || e).slice(0, 90) }); }
    else ga("tour_indisponivel", { motivo: params.get("modo") === "foto" ? "modo_foto" : "sem_webgl" });
    mostrarFotos(params.get("v") || (porId[inicial] && A.vistas.find((v) => v.pontos[inicial])?.id));
  }
}
if (porId[inicial]) abrir(inicial, { semHistorico: true, origem: "link_direto" });

// Botão "Ver todos os produtos" (páginas antigas): desce a página até a lista.
document.getElementById("ver-produtos")?.addEventListener("click", () => {
  document.getElementById("lista")?.scrollIntoView({ behavior: "smooth", block: "start" });
});

// ---------- lista à vista: some a barra fixa e conta "ver_lista" uma vez ----------
let listaVisivel = false;
function atualizarBarra() { barra?.classList.toggle("some", listaVisivel || ficha.open); }
if ($("lista") && "IntersectionObserver" in window) {
  let contou = false;
  new IntersectionObserver((e) => {
    listaVisivel = e[0].isIntersecting;
    atualizarBarra();
    if (listaVisivel && !contou) { contou = true; ga("ver_lista"); }
  }, { rootMargin: "0px 0px -40% 0px" }).observe($("lista"));
}
barra?.addEventListener("click", () => ga("clique_barra_lista"));

// ---------- ir para outro cômodo ("Continue o passeio" e botão da ficha) ----------
document.addEventListener("click", (e) => {
  const a = e.target.closest?.(".proximo a, #ficha-outro, .topo-voltar");
  if (a) ga("ir_outro_comodo", { de: A.id, para: a.getAttribute("href"), local: a.id === "ficha-outro" ? "ficha" : a.closest(".proximo") ? "fim_da_pagina" : "topo" });
});

// ---------- Analytics: clique no botão da loja (link de afiliado) ----------
$("ficha-link").addEventListener("click", () => {
  if (!atual) return;
  // Meta Pixel: o clique na loja vira "Lead" (evento padrão, usado para otimizar anúncios)
  try {
    window.fbq?.("track", "Lead", {
      content_ids: [String(atual.id)],
      content_name: atual.nome,
      content_category: lojaDe(atual),
      value: atual.preco,
      currency: "BRL",
    });
  } catch {}
  if (typeof window.gtag !== "function") return;
  window.gtag("event", "clique_produto", {
    produto_id: atual.id,
    produto_nome: atual.nome,
    ambiente: A.titulo,
    loja: lojaDe(atual),
    origem: origemAtual,
    vista: vistaId,
    tipo: A.tipo || "ape",
    a_vista: !!atual.avista,
    com_escolha: !!atual.escolha,
    value: atual.preco,
    currency: "BRL",
    transport_type: "beacon",
  });
});
