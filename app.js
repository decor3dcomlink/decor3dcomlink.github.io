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

// ---------- Minha lista: estado (salvo no aparelho, vale para todos os cômodos) ----------
const CHAVE_LISTA = "minhaLista";
// (27/12, pedido do dono) páginas de foto: sem "Minha lista"; ponto e produto abrem direto a loja
const DIRETO = A.tipo === "achado";
let minhaLista = [];
let dlgLista = null;   // janela "Minha lista" (criada no fim do arquivo)
if (!DIRETO) try { minhaLista = JSON.parse(localStorage.getItem(CHAVE_LISTA) || "[]"); if (!Array.isArray(minhaLista)) minhaLista = []; } catch { minhaLista = []; }

// link que abre a loja em outra aba e registra o clique
const ondeVer = (p) => lojaDe(p) === "Shopee" ? "na Shopee" : "no Mercado Livre";
function linkLoja(a, p, origem) {
  a.href = p.link; a.target = "_blank"; a.rel = "sponsored nofollow noopener";
  a.addEventListener("click", () => registrarClique(p, origem));
}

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
  $("total-lojas").textContent = `${A.produtos.length - nSh} no Mercado Livre · ${nSh} na Shopee · preços sem frete`;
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
  const celular = v.pontosCelular && innerWidth < 900;
  let lista = celular ? v.pontosCelular : v.pontos;
  // (20/12) foto ampla no celular: só as peças que a página escolheu (data-celular), para os pontos não se atropelarem
  const soEstas = pontos.dataset.celular?.split(",");
  if (celular && soEstas) lista = Object.fromEntries(Object.entries(lista).filter(([pid]) => soEstas.includes(pid)));
  // (20/12) peças com nome curto e preço já à vista (data-destaques="ID:nome,ID:nome")
  const fixos = Object.fromEntries((pontos.dataset.destaques || "").split(",").filter(Boolean).map((t) => t.split(":")));
  for (const [pid, [x, y]] of Object.entries(lista)) {
    const p = porId[pid];
    if (!p) continue;
    const b = document.createElement(DIRETO ? "a" : "button");
    if (DIRETO) linkLoja(b, p, "ponto");
    b.className = "ponto";
    // rótulo fixo: perto da borda alinha para dentro
    if (fixos[pid]) b.classList.add("fixo", ...(x < 0.2 ? ["rotulo-esq"] : x > 0.8 ? ["rotulo-dir"] : []));
    b.dataset.id = pid;
    b.style.left = x * 100 + "%";
    b.style.top = y * 100 + "%";
    b.setAttribute("aria-label", fixos[pid] ? `${fixos[pid]} · ${p.precoTexto} — ${p.nome}` : `${p.nome}, ${p.precoTexto}`);
    b.innerHTML = `<span class="rotulo">${fixos[pid] ? `${fixos[pid]} · ${p.precoTexto.replace(/,00$/, "")}` : p.nome}</span>`;
    if (DIRETO) b.setAttribute("aria-label", `${p.nome}, ${p.precoTexto}: ver ${ondeVer(p)} (abre a loja)`);
    else b.addEventListener("click", () => abrir(pid));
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
    const b = document.createElement(DIRETO ? "a" : "button");
    b.className = "item";
    b.innerHTML = `
      <img src="${p.foto}" alt="" loading="lazy" width="64" height="64">
      <span><span class="item-nome">${p.nome}</span><br><span class="item-info">${selo(p)}${p.nota ? ` ★ ${String(p.nota).replace(".", ",")}` : ""}</span>${p.escolha ? `<br><span class="item-escolha">${DIRETO ? "Na loja: " : ""}${p.escolha}</span>` : ""}${DIRETO ? `<span class="item-ir">Ver ${ondeVer(p)} &rarr;</span>` : ""}</span>
      <span class="item-preco">${qtd(p) > 1 ? `<small>${qtd(p)} × </small>` : ""}${brl(p.preco)}${p.precoOriginal ? `<small><s>${brl(p.precoOriginal)}</s></small>` : ""}${p.avista ? "<small>à vista</small>" : ""}</span>`;
    if (DIRETO) { linkLoja(b, p, "lista"); b.dataset.id = p.id; sec.appendChild(b); continue; }
    b.addEventListener("click", () => abrir(p.id, { origem: "lista" }));
    // linha = botão do item + botão "+" da Minha lista (botão não pode ficar dentro de botão)
    const linha = document.createElement("div");
    linha.className = "item-linha";
    const mais = document.createElement("button");
    mais.type = "button";
    mais.className = "item-add";
    mais.dataset.id = p.id;
    mais.addEventListener("click", () => alternarNaLista(p.id, "lista"));
    linha.append(b, mais);
    sec.appendChild(linha);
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
  if (DIRETO) {   // link antigo com #produto: mostra a linha do produto, sem janela
    destacar(id);
    document.querySelector(`.item[data-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "center" });
    return;
  }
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
  // botão "Adicionar à minha lista", logo abaixo do botão da loja
  let bl = $("ficha-lista");
  if (!bl) {
    bl = document.createElement("button");
    bl.type = "button";
    bl.id = "ficha-lista";
    bl.className = "botao-lista";
    bl.addEventListener("click", () => atual && alternarNaLista(atual.id, "ficha"));
    link.after(bl);
  }
  marcarBotoesLista();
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
// (16/12) sem await no nível de cima: o tour carrega em paralelo e o resto (Minha lista, eventos) já funciona
(async () => {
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
})();

// Botão "Ver todos os produtos" (páginas antigas): desce a página até a lista.
document.getElementById("ver-produtos")?.addEventListener("click", () => {
  document.getElementById("lista")?.scrollIntoView({ behavior: "smooth", block: "start" });
});

// ---------- tempo na página (20/12) ----------
// o GA4 perde o tempo de quem fecha o navegador do Instagram; estes eventos marcam quem ficou 10 s e 30 s com a página aberta
for (const s of [10, 30]) setTimeout(() => { if (document.visibilityState === "visible") ga(`ficou_${s}s`); }, s * 1000);

// ---------- lista à vista: some a barra fixa e conta "ver_lista" uma vez ----------
let listaVisivel = false;
// com itens na Minha lista a barra fica sempre à vista (é o caminho para o total)
function atualizarBarra() { barra?.classList.toggle("some", (listaVisivel && !minhaLista.length) || ficha.open || !!dlgLista?.open); }
if ($("lista") && "IntersectionObserver" in window) {
  // (20/12) ver_lista só conta depois que a pessoa rolar (com a foto mais alta, a lista já pode nascer à vista)
  let contou = false, rolou = false;
  const contarLista = () => { if (listaVisivel && rolou && !contou) { contou = true; ga("ver_lista"); } };
  addEventListener("scroll", () => { rolou = true; contarLista(); }, { passive: true });
  new IntersectionObserver((e) => {
    listaVisivel = e[0].isIntersecting;
    atualizarBarra();
    contarLista();
  }, { rootMargin: "0px 0px -40% 0px" }).observe($("lista"));
}
barra?.addEventListener("click", (e) => {
  if (minhaLista.length) { e.preventDefault(); abrirMinhaLista("barra"); return; }
  ga("clique_barra_lista");
});

// ---------- ir para outro cômodo ("Continue o passeio" e botão da ficha) ----------
document.addEventListener("click", (e) => {
  const a = e.target.closest?.(".proximo a, #ficha-outro, .topo-voltar");
  if (a) ga("ir_outro_comodo", { de: A.id, para: a.getAttribute("href"), local: a.id === "ficha-outro" ? "ficha" : a.closest(".proximo") ? "fim_da_pagina" : "topo" });
});

// ---------- canal de achadinhos no WhatsApp (fim da lista, antes do rodapé) ----------
const CANAL = "https://whatsapp.com/channel/0029VbDwyVhDZ4LhzBpaMZ3F";
(() => {
  const ref = document.querySelector("#lista footer.aviso, footer.aviso");
  if (!ref || document.querySelector(".canal")) return;
  const b = document.createElement("aside");
  b.className = "canal";
  b.setAttribute("aria-label", "Canal de achadinhos no WhatsApp");
  b.innerHTML = '<p><strong>Quer mais achadinhos assim?</strong> Siga nosso canal no WhatsApp: peças escolhidas com preço e link. Ninguém vê seu número.</p>'
    + '<a class="canal-botao" href="' + CANAL + '" target="_blank" rel="noopener" aria-label="Seguir no WhatsApp (abre o WhatsApp)">Seguir no WhatsApp</a>';
  ref.parentNode.insertBefore(b, ref);
  b.querySelector("a").addEventListener("click", () => { ga("clique_canal", { local: "fim_da_pagina" }); try { window.fbq?.("trackCustom", "SeguirCanal"); } catch {} });
})();

// ---------- canal de achadinhos no WhatsApp (pílula no topo) ----------
(() => {
  const topo = document.querySelector("header.topo");
  if (!topo || topo.querySelector(".topo-canal")) return;
  const a = document.createElement("a");
  a.className = "topo-canal"; a.href = CANAL; a.target = "_blank"; a.rel = "noopener";
  a.setAttribute("aria-label", "Achadinhos no WhatsApp (abre o WhatsApp)");
  a.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.8-1.2.2-.6.2-1.1.1-1.2l-.5-.2z"/></svg><span>Achadinhos</span><span class="topo-canal-extra"> no WhatsApp</span>';
  topo.appendChild(a);
  a.addEventListener("click", () => { ga("clique_canal", { local: "topo" }); try { window.fbq?.("trackCustom", "SeguirCanal"); } catch {} });
})();

// ---------- Analytics: clique no botão da loja (link de afiliado) ----------
$("ficha-link").addEventListener("click", () => { if (atual) registrarClique(atual, origemAtual); });
function registrarClique(atual, origemAtual) {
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
}

// ---------- Minha lista: a pessoa escolhe as peças e vê o total só do que escolheu ----------
// Vale para todos os cômodos (fica salva no aparelho). Cada peça da lista mantém o próprio botão da loja
// (link de afiliado), separado por loja; o total do ambiente inteiro saiu da página (assustava).
const chaveItem = (it) => `${it.amb}:${it.id}`;
function naLista(id) { return minhaLista.some((it) => it.amb === A.id && it.id === id); }   // function: abrir() usa antes desta linha (link direto)
const totalLista = () => minhaLista.reduce((s, it) => s + (it.preco || 0) * (it.qtd || 1), 0);
const nPecas = () => minhaLista.length;
const pecas = (n) => `${n} ${n === 1 ? "peça" : "peças"}`;
function salvarLista() { if (!DIRETO) try { localStorage.setItem(CHAVE_LISTA, JSON.stringify(minhaLista)); } catch {} }

// preço e link mais novos (vêm desta página) para os itens deste cômodo
for (const it of minhaLista) {
  const p = it.amb === A.id && porId[it.id];
  if (p) Object.assign(it, { nome: p.nome, preco: p.preco, qtd: qtd(p), foto: p.foto, link: p.link, loja: p.loja });
}
salvarLista();

function alternarNaLista(id, local) {
  const p = porId[id];
  if (!p) return;
  if (naLista(id)) {
    minhaLista = minhaLista.filter((it) => !(it.amb === A.id && it.id === id));
    ga("lista_remover", { produto_id: id, produto_nome: p.nome, local });
  } else {
    minhaLista.push({ amb: A.id, ambNome: A.titulo.split(" · ")[0], ambTitulo: A.titulo, pagina: location.pathname.split("/").pop() || "index.html",
      id, nome: p.nome, preco: p.preco, qtd: qtd(p), foto: p.foto, link: p.link, loja: p.loja });
    ga("lista_adicionar", { produto_id: id, produto_nome: p.nome, loja: lojaDe(p), local, value: (p.preco || 0) * qtd(p), currency: "BRL" });
    avisar(`Adicionado à sua lista · ${pecas(nPecas())}`);
  }
  salvarLista();
  atualizarLista();
}

function marcarBotoesLista() {
  for (const b of document.querySelectorAll(".item-add")) {
    const tem = naLista(b.dataset.id);
    b.classList.toggle("tem", tem);
    b.textContent = tem ? "✓" : "+";
    b.setAttribute("aria-label", (tem ? "Tirar da minha lista: " : "Adicionar à minha lista: ") + (porId[b.dataset.id]?.nome || ""));
    b.setAttribute("aria-pressed", tem);
  }
  const bl = $("ficha-lista");
  if (bl && atual) {
    const tem = naLista(atual.id);
    bl.classList.toggle("tem", tem);
    bl.textContent = tem ? "✓ Na sua lista · Tirar" : "+ Adicionar à minha lista";
  }
}

// caixa no lugar do antigo total do ambiente: explica a lista e mostra o total escolhido
const caixaTotal = document.querySelector(".lista .total");
if (caixaTotal) {
  caixaTotal.className = "minha-lista-resumo";
  caixaTotal.setAttribute("aria-live", "polite");
}
const textoBarra = barra?.innerHTML;

function atualizarLista() {
  if (DIRETO) {
    if (caixaTotal) caixaTotal.innerHTML = "<p>Toque no produto para abrir na loja. Links de afiliado: você paga o mesmo e nós recebemos uma comissão.</p>";
    atualizarBarra();
    return;
  }
  marcarBotoesLista();
  const n = nPecas(), tot = brl(totalLista());
  if (caixaTotal) {
    caixaTotal.innerHTML = n
      ? `<div><span class="total-rotulo">Sua lista</span><strong>${pecas(n)} · ${tot}</strong></div><button type="button" class="resumo-ver">Ver minha lista</button>`
      : `<p>Toque no <span class="resumo-mais" aria-hidden="true">+</span> para juntar as peças que você quer e ver o total só delas. Para comprar, toque na peça.</p>`;
    caixaTotal.querySelector(".resumo-ver")?.addEventListener("click", () => abrirMinhaLista("resumo"));
  }
  if (barra) {
    barra.innerHTML = n ? `<span><strong>Minha lista (${n})</strong> · ${tot}</span><span>Abrir</span>` : textoBarra;
    barra.classList.toggle("com-itens", n > 0);
  }
  if (dlgLista?.open) desenharMinhaLista();
  atualizarBarra();
}

// aviso curto no rodapé ("Adicionado à sua lista")
let avisoT = null;
function avisar(txt) {
  let el = $("aviso-lista");
  if (!el) { el = document.createElement("div"); el.id = "aviso-lista"; el.className = "aviso-lista"; el.setAttribute("role", "status"); document.body.appendChild(el); }
  el.textContent = txt;
  el.classList.add("ve");
  clearTimeout(avisoT);
  avisoT = setTimeout(() => el.classList.remove("ve"), 1800);
}

// janela "Minha lista"
dlgLista = document.createElement("dialog");
dlgLista.className = "ficha minha-lista";
dlgLista.id = "minha-lista";
dlgLista.setAttribute("aria-labelledby", "ml-titulo");
document.body.appendChild(dlgLista);
dlgLista.addEventListener("click", (e) => { if (e.target === dlgLista) dlgLista.close(); });
dlgLista.addEventListener("close", atualizarBarra);

function desenharMinhaLista() {
  const n = nPecas();
  const porLoja = { Shopee: [], "Mercado Livre": [] };
  for (const it of minhaLista) porLoja[lojaDe(it)].push(it);
  const linha = (it) => `
    <div class="ml-item">
      <img src="${it.foto}" alt="" width="56" height="56" loading="lazy">
      <div class="ml-info"><span class="item-nome">${it.nome}</span>
        <small>${it.amb !== A.id ? `${it.ambNome} · ` : ""}${(it.qtd || 1) > 1 ? `${it.qtd} × ${brl(it.preco)} = ` : ""}<strong>${brl((it.preco || 0) * (it.qtd || 1))}</strong></small>
        <a class="ml-comprar ${/shopee/i.test(it.loja) ? "shopee" : "ml"}" href="${it.link}" target="_blank" rel="sponsored nofollow noopener" data-chave="${chaveItem(it)}">Ver ${/shopee/i.test(it.loja) ? "na Shopee" : "no Mercado Livre"} &rarr;</a>
      </div>
      <button type="button" class="ml-tirar" data-chave="${chaveItem(it)}" aria-label="Tirar ${it.nome.replace(/"/g, "")} da lista">&times;</button>
    </div>`;
  const blocos = Object.entries(porLoja).filter(([, l]) => l.length)
    .map(([loja, l]) => `<h3>${pecas(l.length)} ${loja === "Shopee" ? "na Shopee" : "no Mercado Livre"}</h3>${l.map(linha).join("")}`).join("");
  dlgLista.innerHTML = `
    <form method="dialog"><button class="fechar" aria-label="Fechar">&times;</button></form>
    <div class="ficha-corpo">
      <h2 id="ml-titulo">Minha lista</h2>
      ${n ? `<p class="ml-total">${pecas(n)} · <strong>${brl(totalLista())}</strong></p>
      <p class="ml-dica">Cada peça abre na própria loja. Preços podem mudar: confira na loja.${porLoja.Shopee.length ? " Itens da Shopee têm frete à parte." : ""}</p>
      ${blocos}
      <div class="ml-acoes">
        <a class="ml-whats" href="https://wa.me/?text=${encodeURIComponent(textoWhats())}" target="_blank" rel="noopener">Enviar a lista pelo WhatsApp</a>
        <button type="button" class="ml-limpar">Limpar a lista</button>
      </div>
      <p class="ficha-afiliado">Links de afiliado: você paga o mesmo e o perfil ganha uma pequena comissão.</p>`
      : `<p class="ml-dica">Sua lista está vazia. Toque no + das peças que você quer.</p>`}
    </div>`;
}

function textoWhats() {
  const linhas = minhaLista.map((it) => `• ${it.nome}${(it.qtd || 1) > 1 ? ` (${it.qtd}×)` : ""} · ${brl((it.preco || 0) * (it.qtd || 1))}\n${it.link}`);
  return `Minha lista do Decor 3D com Link (${pecas(nPecas())} · ${brl(totalLista())}):\n\n${linhas.join("\n\n")}\n\nVer os ambientes: https://decor3dcomlink.github.io/`;
}

function abrirMinhaLista(local) {
  desenharMinhaLista();
  if (ficha.open) ficha.close();
  if (!dlgLista.open) dlgLista.showModal();
  atualizarBarra();
  ga("lista_abrir", { local, itens: nPecas(), value: totalLista(), currency: "BRL" });
}

dlgLista.addEventListener("click", (e) => {
  const tirar = e.target.closest?.(".ml-tirar");
  if (tirar) {
    const it = minhaLista.find((x) => chaveItem(x) === tirar.dataset.chave);
    minhaLista = minhaLista.filter((x) => chaveItem(x) !== tirar.dataset.chave);
    salvarLista(); atualizarLista(); desenharMinhaLista();
    if (it) ga("lista_remover", { produto_id: it.id, produto_nome: it.nome, local: "minha_lista" });
    return;
  }
  if (e.target.closest?.(".ml-limpar")) {
    if (!confirm("Tirar todas as peças da sua lista?")) return;
    minhaLista = []; salvarLista(); atualizarLista(); desenharMinhaLista();
    ga("lista_limpar");
    return;
  }
  if (e.target.closest?.(".ml-whats")) { ga("lista_whatsapp", { itens: nPecas(), value: totalLista(), currency: "BRL" }); return; }
  const comprar = e.target.closest?.(".ml-comprar");
  if (comprar) {
    const it = minhaLista.find((x) => chaveItem(x) === comprar.dataset.chave);
    if (!it) return;
    try { window.fbq?.("track", "Lead", { content_ids: [String(it.id)], content_name: it.nome, content_category: lojaDe(it), value: it.preco, currency: "BRL" }); } catch {}
    try {
      window.gtag?.("event", "clique_produto", { produto_id: it.id, produto_nome: it.nome, ambiente: it.ambTitulo || it.ambNome, loja: lojaDe(it),
        origem: "minha_lista", tipo: A.tipo || "ape", value: it.preco, currency: "BRL", transport_type: "beacon" });
    } catch {}
  }
});

atualizarLista();
