"use strict";
{
// ╔══════════════════════════════════════════════════════════════════════════════════════╗
// ║ CONFIGURAÇÃO DO FIREBASE                                                             ║
// ║ Cole aqui o objeto firebaseConfig (console do Firebase → Configurações do projeto →  ║
// ║ Seus apps → app da Web), no lugar de null. Com null, o site abre em modo local.       ║
// ║ Estes dados são públicos por natureza (vão para o navegador); quem protege os dados   ║
// ║ do casal são o login e as regras do Firestore, não o sigilo desta configuração.       ║
// ╚══════════════════════════════════════════════════════════════════════════════════════╝
const FIREBASE_CONFIG = {
  apiKey: "AIzaSyA-DjGWjKiJZrIQm-_BpNI1eiY5cV2dYvA",
  authDomain: "sobra-casal.firebaseapp.com",
  projectId: "sobra-casal",
  storageBucket: "sobra-casal.firebasestorage.app",
  messagingSenderId: "997499069194",
  appId: "1:997499069194:web:3ad9a7bfe900b4e66fd0f3",
};
// ═════════════════════════════════════ fim da configuração ═════════════════════════════
// v2.3: IA que lê a fatura em PDF (Firebase AI Logic + Gemini Developer API, plano gratuito). Troque os modelos aqui:
// se o principal responder "modelo não encontrado/não suportado" ou "cota esgotada", o app tenta 1 vez o reserva.
// Testados no projeto real em 30/11/2026 (plano gratuito): gemini-3.5-flash, gemini-3.5-flash-lite e
// gemini-flash-lite-latest respondem; gemini-3.7-flash e gemini-flash-latest dão 429 (fora da cota grátis).
const IA_MODELO = "gemini-3.5-flash";
const IA_MODELO_RESERVA = "gemini-flash-lite-latest";
// App Check da IA: chave PÚBLICA do site no reCAPTCHA Enterprise (Fraud Defense), registrada no console do Firebase →
// App Check. null desliga. Vale só para a IA (app Firebase separado, ver prepararIA): login e Firestore não dependem dele.
const APPCHECK_SITE_KEY = "6Lf3kDouAAAAAIZWKAzI3S1OrxVsI08SWTRJPCvb";
// v2.4: versão do site. Tem de bater com o ?v= dos arquivos no index.html e com o VERSAO do sw.js (o teste confere).
const VERSAO = "2.4";

const C = globalThis.Core;
const PRAZO_CONEXAO = 10000, PRAZO_SALVAR = 4000, DESFAZER_MS = 8000, TOAST_MS = 4000;
const TELAS = ["inicio", "relatorio", "extrato", "fixas", "ajustes"];
const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ESC[c]);
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const COR_OK = /^#[0-9a-f]{6}$/i;
// v2.4 (auditoria): valor dentro de [atributo="..."] num seletor; os ids já passam pelo RE_SEG do sanear, isto é defesa extra
const valorSel = v => String(v ?? "").replace(/[\\"]/g, "\\$&").replace(/[\n\r\f]/g, " ");
const clonar = v => (v == null ? v : JSON.parse(JSON.stringify(v)));
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const agoraISO = () => new Date().toISOString();
const MSG_ERRO = {
  permissao: "Sem permissão para editar. Peça para ser convidada(o) como Editor(a).",
  limite: "Limite de uso do Claude atingido. Tente mais tarde.",
  revogado: "O acesso aos dados foi encerrado. Abra o app de novo pelo Claude.",
  rede: "Sem conexão. Não foi possível salvar. Tente de novo.",
  sumiu: "Este item foi excluído por outra pessoa.",
  outro: "Algo deu errado ao salvar. Tente de novo.",
};
// No site (Firebase) as causas mudam: regras não publicadas e cota do plano gratuito
const MSG_ERRO_FB = {
  permissao: "Sem permissão no banco. Confira se as regras do Firebase foram publicadas (passo do guia).",
  limite: "Limite de uso do banco atingido. Tente mais tarde.",
};
const MSG_LOGIN = {
  "invalid-credential": "E-mail ou senha incorretos.", "invalid-login-credentials": "E-mail ou senha incorretos.",
  "wrong-password": "E-mail ou senha incorretos.", "user-not-found": "E-mail ou senha incorretos.",
  "too-many-requests": "Muitas tentativas. Espere alguns minutos e tente de novo.",
  "network-request-failed": "Sem conexão. Confira a internet e tente de novo.",
  "invalid-email": "E-mail inválido.",
};
const TXT_DOIS = {
  claude: "Para lançarem juntos, abra o menu Compartilhar do Claude e convide a outra pessoa como Editor(a). Cada lançamento mostra quem lançou.",
  site: "Os dois entram com o mesmo e-mail e senha do casal. Em cada celular, escolham quem está usando. Para abrir como app: no navegador, 'Adicionar à tela inicial'.",
};

// Armazenamento do aparelho (pode faltar ou lançar exceção)
const armazem = (() => {
  let ls = null;
  try { ls = window.localStorage; ls.setItem("sobra.teste", "1"); ls.removeItem("sobra.teste"); } catch (e) { ls = null; }
  const mem = new Map();
  return {
    ok: !!ls,
    getItem(k) { try { if (ls) return ls.getItem(k); } catch (e) { /* cai para a memória */ } return mem.has(k) ? mem.get(k) : null; },
    setItem(k, v) { mem.set(k, String(v)); if (ls) ls.setItem(k, String(v)); },
    removeItem(k) { mem.delete(k); try { if (ls) ls.removeItem(k); } catch (e) { /* sem storage */ } },
    // v2.4: "Sair e apagar" e "Esqueci o PIN" apagam todas as chaves do app (sobra.*) deste aparelho
    limparApp() {
      for (const k of [...mem.keys()]) if (k.startsWith("sobra.")) mem.delete(k);
      try {
        if (!ls) return;
        const ks = [];
        for (let i = 0; i < ls.length; i++) { const k = ls.key(i); if (k && k.startsWith("sobra.")) ks.push(k); }
        for (const k of ks) ls.removeItem(k);
      } catch (e) { /* sem storage */ }
    },
  };
})();
const pref = {
  ler(k, padrao) { try { const v = armazem.getItem(k); return v == null ? padrao : JSON.parse(v); } catch (e) { return padrao; } },
  gravar(k, v) { try { armazem.setItem(k, JSON.stringify(v)); } catch (e) { /* conveniência apenas */ } },
};

const S = {
  modo: null, db: null, user: null, dl: null,
  meuId: null, nomes: Object.create(null), podeEscrever: null, leituraMotivo: null, revogado: false, limite: false,
  bootLento: false, pronto: false, erroTela: false,
  hoje: "", mesAtual: "", mesExibido: "", tela: "inicio",
  config: C.sanear("config", "geral", {}), configExiste: false, configPedido: false,
  catsDocs: [], cats: C.categoriasEfetivas([]), recorrentes: [], parcelamentos: [], cartoes: [], contasAba: "fixas", meses: new Map(), anterior: null,
  filtros: { texto: "", tipo: "todos", cat: "", quem: "" }, filtroAnalise: "mes",
  forma: "pix", onb: {}, catTipo: "despesa", backup: null, tratados: new Set(), pendentes: new Set(), indexando: new Set(),
  fb: null, saindo: false, bootFalhou: false,
};

// Identidade (quem lançou). Artifact: user.id() e profiles do Claude. Site: um login só para o casal e, em cada
// aparelho, a pessoa escolhida (p1/p2, em localStorage["sobra.pessoa"]); os nomes ficam em config/geral.pessoas.
const CHAVE_PESSOA = "sobra.pessoa";
const identidade = {
  casal: false,
  meuId: () => S.meuId,
  pessoas: () => S.config.pessoas || C.PESSOAS_PADRAO,
  nomePessoa(id) { return id === "p1" || id === "p2" ? identidade.pessoas()[id] : ""; },
  nomeDe(id) {
    if (!id) return "";
    if (identidade.casal) return id === S.meuId ? "Você" : identidade.nomePessoa(id);
    if (!S.user || !S.meuId) return "";
    if (id === S.meuId) return "Você";
    return id in S.nomes ? S.nomes[id] || "Outra pessoa" : "";
  },
  nomeCSV(id) {
    if (!id) return "";
    if (identidade.casal) return identidade.nomePessoa(id);
    return S.nomes[id] || (id === S.meuId ? "Você" : "Outra pessoa");
  },
  lerPessoa() { const v = armazem.getItem(CHAVE_PESSOA); return v === "p1" || v === "p2" ? v : null; },
  gravarPessoa(id) { try { armazem.setItem(CHAVE_PESSOA, id); } catch (e) { /* fica só nesta sessão */ } S.meuId = id; },
};
const cru = new WeakMap();
const brutos = { config: null, categorias: [], recorrentes: [], parcelamentos: [], cartoes: [] };

function hojeAgora() {
  const f = globalThis.__SOBRA_HOJE__;
  return typeof f === "string" && C.dataValida(f) ? f : C.hojeISO(new Date());
}
function novoId() {
  const c = globalThis.crypto;
  try { if (c && typeof c.randomUUID === "function") return c.randomUUID(); } catch (e) { /* segue para o fallback */ }
  try {
    if (c && typeof c.getRandomValues === "function") {
      const b = c.getRandomValues(new Uint8Array(16));
      b[6] = (b[6] & 15) | 64;
      b[8] = (b[8] & 63) | 128;
      const h = Array.from(b, x => x.toString(16).padStart(2, "0")).join("");
      return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
    }
  } catch (e) { /* segue para o fallback */ }
  return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
}

// Erros e modos
function classe(e) {
  const c = e && e.code;
  if (c === "permission_denied") return "permissao";
  if (c === "invalid_argument") return S.podeEscrever === true ? "outro" : "permissao";
  if (c === "resource_exhausted" || c === "quota_exceeded") return "limite";
  if (c === "revoked" || c === "not_granted" || c === "capability_disabled") return "revogado";
  if (c === "unavailable") return "rede";
  if (c === "not_found") return "sumiu";
  return "outro";
}
const emLeitura = () => S.revogado || (S.modo === "nuvem" && (S.podeEscrever === false || !!S.leituraMotivo));
function tratarErroEscrita(e) {
  const k = classe(e);
  if (k === "permissao") S.leituraMotivo = "permissao";
  if (k === "revogado") S.revogado = true;
  if (k === "limite") S.limite = true;
  if (k !== "sumiu" && k !== "outro" && k !== "rede") console.warn("Sobra: escrita recusada", e && e.code);
  agendarRender();
  return k;
}
function erroFundo(e, msg) { const k = tratarErroEscrita(e); toast(msg || MSG_ERRO[k]); }

// Assinaturas (uma por consulta; o callback só aplica dados e agenda o render)
let dbPronto;
const dbP = new Promise(r => { dbPronto = r; });
const subs = Object.create(null);
const CHAVES = ["config", "categorias", "recorrentes", "parcelamentos", "cartoes", "mes"];

function lerDocs(snap, tipo, M) {
  const itens = [], lista = [];
  for (const d of (snap && snap.docs) || []) {
    let raw = null;
    try { raw = d.data(); } catch (e) { raw = null; }
    const s = C.sanear(tipo, d.id, raw, M);
    if (!s) { console.warn("Sobra: documento ignorado", tipo, d.id); continue; }
    cru.set(s, raw);
    itens.push(s);
    lista.push({ id: d.id, ...clonar(raw) });
  }
  return { itens, lista };
}
function conectar(db, modo) {
  S.db = db;
  S.modo = modo;
  dbPronto(db);
  assinar("config", "config", snap => {
    const d = ((snap && snap.docs) || []).find(x => x.id === "geral");
    const raw = d ? d.data() : null;
    S.configExiste = !!d;
    S.config = C.sanear("config", "geral", raw || {}) || C.sanear("config", "geral", {});
    brutos.config = raw ? clonar(raw) : null;
  });
  assinar("categorias", "categorias", snap => {
    const r = lerDocs(snap, "categoria");
    S.catsDocs = r.itens;
    S.cats = C.categoriasEfetivas(r.itens);
    brutos.categorias = r.lista;
  });
  assinar("recorrentes", "recorrentes", snap => {
    const r = lerDocs(snap, "recorrente");
    S.recorrentes = r.itens;
    brutos.recorrentes = r.lista;
    verificarFolhaSumida();
  });
  assinar("parcelamentos", "parcelamentos", snap => {
    const r = lerDocs(snap, "parcelamento");
    S.parcelamentos = r.itens;
    brutos.parcelamentos = r.lista;
    verificarFolhaSumida();
  });
  // v2.2: coleção pequena, assinada uma vez (como recorrentes)
  assinar("cartoes", "cartoes", snap => {
    const r = lerDocs(snap, "cartao");
    S.cartoes = r.itens.sort((a, b) => cmp(a.criadoEm, b.criadoEm) || cmp(C.normalizar(a.nome), C.normalizar(b.nome)) || cmp(a.id, b.id));
    brutos.cartoes = r.lista;
    verificarFolhaSumida();
  });
  assinarMes(S.mesExibido);
  agendarRender();
}
function assinarMes(M) {
  assinar("mes", `meses/${M}/lancamentos`, snap => {
    S.meses.set(M, lerDocs(snap, "lancamento", M).itens);
    verificarFolhaSumida();
  });
}
function assinar(chave, path, aplicar) {
  const ant = subs[chave];
  if (ant) {
    ant.morta = true;
    clearTimeout(ant.timer);
    try { if (ant.unsub) ant.unsub(); } catch (e) { /* já encerrada */ }
  }
  const sub = { path, aplicar, recebeu: false, definitivo: false, atrasada: false, erro: null, unsub: null, timer: 0, morta: false };
  subs[chave] = sub;
  sub.timer = setTimeout(() => {
    if (!sub.morta && !sub.definitivo) { sub.atrasada = true; agendarRender(); }
  }, PRAZO_CONEXAO);
  try {
    const u = S.db.collection(path).onSnapshot(snap => {
      if (sub.morta) return;
      try { aplicar(snap); } catch (e) { console.error("Sobra: snapshot inválido", e); }
      sub.pend = !!(snap && snap.metadata && snap.metadata.hasPendingWrites); // v2.4: escrita ainda não confirmada pelo servidor
      sub.recebeu = true;
      sub.erro = null;
      if (!(snap && snap.metadata && snap.metadata.fromCache)) {
        sub.definitivo = true;
        sub.atrasada = false;
        clearTimeout(sub.timer);
      }
      checarPronto();
      agendarRender();
    }, err => {
      if (sub.morta) return;
      sub.erro = err || { code: "unknown" };
      const k = classe(sub.erro);
      if (k === "revogado") S.revogado = true;
      if (k === "limite") S.limite = true;
      if (k === "permissao") { S.leituraMotivo = "permissao"; console.warn("Sobra: leitura recusada", path, sub.erro.code); }
      checarPronto();
      agendarRender();
    });
    sub.unsub = typeof u === "function" ? u : null;
  } catch (e) {
    sub.erro = e;
    checarPronto();
    agendarRender();
  }
}
function checarPronto() {
  if (S.pronto || !CHAVES.every(k => subs[k] && subs[k].recebeu)) return;
  S.pronto = true;
  setTimeout(carregarMesAnterior, 0);
  // Site, 1º acesso neste aparelho: pergunta quem está usando (com os nomes já lidos do banco)
  if (identidade.casal && !S.meuId) setTimeout(() => { if (!S.meuId && !DIALOGO && !FOLHA) perguntarPessoa(); }, 0);
}
function conexao() {
  const l = CHAVES.map(k => subs[k]).filter(Boolean);
  if (l.some(s => s.erro && !["limite", "revogado", "permissao"].includes(classe(s.erro)))) return "erro";
  if (S.bootLento || l.some(s => s.atrasada && !s.definitivo)) return "lenta";
  if (l.some(s => !s.definitivo)) return "cache";
  return "ok";
}
function religar() {
  if (!S.db || S.revogado) return;
  // Site: depois de publicar as regras, "Tentar de novo" sai do modo leitura; se ainda faltar permissão, volta a ele
  if (S.fb && S.leituraMotivo === "permissao") S.leituraMotivo = null;
  for (const k of CHAVES) { const s = subs[k]; if (s && s.erro) assinar(k, s.path, s.aplicar); }
  agendarRender();
}
const erroLeitura = () => CHAVES.some(k => subs[k] && subs[k].erro && classe(subs[k].erro) === "permissao");
function trocarMes(M) {
  if (!C.mesValido(M) || M === S.mesExibido) return;
  S.mesExibido = M;
  if (S.db) assinarMes(M);
  render();
}
function carregarMesAnterior() {
  const Mp = C.addMonths(S.mesAtual, -1), alvo = S.mesAtual;
  S.anterior = null;
  if (!S.db || !S.config.meses[Mp]) return;
  lerMesPontual(Mp).p.then(lancs => {
    if (!lancs || S.mesAtual !== alvo) return; // falhou: sem card
    S.anterior = { M: Mp, lancs };
    agendarRender();
  });
}
// get() pontual de um mês não assinado, uma vez por mês, em cache de memória (card de fechamento, comparação e evolução do Relatório)
const pontuais = new Map();
function lerMesPontual(M) {
  let e = pontuais.get(M);
  if (e) return e;
  e = { lancs: null, p: null };
  pontuais.set(M, e);
  e.p = Promise.resolve().then(() => S.db.collection(`meses/${M}/lancamentos`).get()).then(snap => {
    e.lancs = lerDocs(snap, "lancamento", M).itens;
    agendarRender();
    return e.lancs;
  }, () => {
    e.falhou = true; // o relatório mostra "Sem dados" neste mês
    agendarRender();
    setTimeout(() => { if (pontuais.get(M) === e) pontuais.delete(M); }, 60000); // tenta de novo mais tarde, sem martelar
    return null;
  });
  return e;
}
// Lançamentos de um mês já em memória (assinado antes, card de fechamento ou leitura pontual); nunca lê do banco
function lancsCarregados(M) {
  const e = pontuais.get(M);
  return S.meses.get(M) || (S.anterior && S.anterior.M === M ? S.anterior.lancs : null) || (e ? e.lancs : null);
}
// v2.2: escrita num mês que não está assinado (lido pelo get() pontual): aplica também na cópia em memória, para as
// faturas e o relatório não esperarem um novo get(). raw: doc inteiro, {patch} só os campos, null apaga.
function aplicarNoCache(M, id, raw) {
  if (!C.mesValido(M) || M === S.mesExibido) return; // assinado: o snapshot traz
  const e = pontuais.get(M), listas = new Set([S.meses.get(M), S.anterior && S.anterior.M === M ? S.anterior.lancs : null, e ? e.lancs : null].filter(Array.isArray));
  for (const a of listas) {
    const i = a.findIndex(x => x.id === id);
    if (raw === null) { if (i >= 0) a.splice(i, 1); continue; }
    const doc = raw.patch ? (i >= 0 ? C.deepMerge(clonar(cru.get(a[i]) || a[i]), raw.patch) : null) : clonar(raw);
    const s = doc && C.sanear("lancamento", id, doc, M);
    if (!s) continue;
    cru.set(s, doc);
    if (i >= 0) a[i] = s; else a.push(s);
  }
  if (listas.size) agendarRender();
}

// Fila de escrita por documento (db do artifact e shim): uma op em voo; a próxima coalesce.
// Firebase (db.escritaDireta): o SDK aplica cada escrita no cache local na hora, guarda na fila dele (IndexedDB) e
// envia ao servidor na ordem das chamadas. Então despacha já, sem esperar a confirmação da anterior: segurar a 2ª
// edição em memória até o servidor responder perdia essa edição se o app fosse fechado sem internet. A promessa
// continua sendo a confirmação do servidor e serve só à UI ("Salvando… conexão lenta" / "Salvo").
const filas = new Map();
const okEscrita = v => { if (S.limite) { S.limite = false; agendarRender(); } return v; };
function despachar(db, path, op) {
  try {
    const ref = db.doc(path);
    return op.tipo === "delete" ? ref.delete() : ref[op.tipo](op.carimbo ? { ...op.dados, atualizadoEm: agoraISO() } : op.dados);
  } catch (e) { return Promise.reject(e); }
}
function escrever(path, tipo, dados, carimbo = true) {
  const op = { tipo, dados, carimbo };
  // Sem retentativa aqui (o SDK já retenta): repetir uma escrita depois de outra mais nova inverteria a ordem.
  // Se ainda houver fila deste doc (escrita feita antes do db ficar pronto), entra atrás dela para não passar à frente.
  if (S.db && S.db.escritaDireta && !filas.has(path)) return despachar(S.db, path, op).then(okEscrita);
  let f = filas.get(path);
  if (!f) { f = { voo: false, pend: null }; filas.set(path, f); }
  if (f.pend) { f.pend.op = coalescer(f.pend.op, op); return f.pend.promise; }
  const pend = { op };
  pend.promise = new Promise((res, rej) => { pend.res = res; pend.rej = rej; });
  f.pend = pend;
  if (!f.voo) proximaEscrita(path, f);
  return pend.promise;
}
function coalescer(a, b) {
  if (b.tipo !== "update") return b;
  if (a.tipo === "delete") return a;
  return { tipo: a.tipo, dados: C.deepMerge(a.dados, b.dados), carimbo: a.carimbo || b.carimbo };
}
function proximaEscrita(path, f) {
  const p = f.pend;
  if (!p) { f.voo = false; if (filas.get(path) === f) filas.delete(path); return; }
  f.pend = null;
  f.voo = true;
  executar(path, p.op).then(v => p.res(okEscrita(v)), p.rej)
    .then(() => proximaEscrita(path, f));
}
function executar(path, op) {
  return dbP.then(db => {
    const dados = op.tipo === "delete" ? null : op.carimbo ? { ...op.dados, atualizadoEm: agoraISO() } : op.dados;
    const tentar = () => { const ref = db.doc(path); return op.tipo === "delete" ? ref.delete() : ref[op.tipo](dados); };
    return Promise.resolve().then(tentar).catch(e => {
      if (!e || e.code !== "unavailable" || db.escritaDireta) throw e;
      return new Promise(r => setTimeout(r, 500 + Math.random() * 1000)).then(tentar);
    }).catch(e => {
      // O db real responde invalid_argument quando update() não acha o doc (apagado por outra pessoa):
      // confere antes, para não confundir com falta de permissão e travar o app em modo leitura.
      if (!e || e.code !== "invalid_argument" || op.tipo !== "update") throw e;
      return db.doc(path).get().then(s => !!(s && s.exists), () => true).then(existe => {
        throw existe ? e : { code: "not_found", message: "Documento não existe." };
      });
    });
  });
}
function patchConfig(patch, tentativa = 0) {
  const path = "config/geral";
  if (S.configExiste || S.configPedido) {
    return escrever(path, "update", patch).catch(e => {
      if (!e || e.code !== "not_found" || tentativa) throw e;
      S.configExiste = false;
      S.configPedido = false;
      return patchConfig(patch, 1);
    });
  }
  S.configPedido = true;
  // set() substitui o doc inteiro: só cria depois de conferir no servidor que ele não existe (senão apagaria meta e histórico).
  return dbP.then(db => db.doc(path).get()).then(s => {
    if (s && s.exists) { S.configExiste = true; return escrever(path, "update", patch); }
    return escrever(path, "set", { schema: 1, metaEconomia: 0, metaHistorico: [], fechamentos: {}, meses: {}, ...patch });
  }).catch(e => { S.configPedido = false; throw e; });
}
function indexarMes(M) {
  if (S.config.meses[M] || S.indexando.has(M)) return;
  S.indexando.add(M);
  patchConfig({ meses: { [M]: true } }).catch(() => S.indexando.delete(M));
}

// Salvar de folha: espera até 4 s; depois fecha e segue em segundo plano sem perder o que foi digitado
function enviar(o) {
  S.pendentes.add(o.chave);
  atualizarSalvar();
  let fechou = false, solto = false;
  const aberta = () => !!FOLHA && FOLHA.chave === o.chave;
  const t = setTimeout(() => {
    fechou = true;
    if (aberta()) fecharFolha();
    toast("Salvando… conexão lenta", { dur: DESFAZER_MS });
    // Firebase: a escrita já está no cache e na fila do SDK; libera o item para outra edição sem esperar o servidor
    if (S.db && S.db.escritaDireta) { solto = true; S.pendentes.delete(o.chave); atualizarSalvar(); }
  }, PRAZO_SALVAR);
  const soltar = () => { clearTimeout(t); if (!solto) S.pendentes.delete(o.chave); };
  let p;
  try { p = Promise.resolve(o.exec()); } catch (e) { p = Promise.reject(e); }
  p.then(() => {
    soltar();
    if (!fechou && aberta()) fecharFolha();
    o.ok();
    atualizarSalvar();
  }, e => {
    soltar();
    const k = tratarErroEscrita(e);
    if (!fechou && aberta()) { o.naFolha(MSG_ERRO[k]); atualizarSalvar(); return; }
    if (k === "permissao" || k === "revogado") { toast(MSG_ERRO[k]); return; }
    falhaPersistente("Não foi possível salvar", () => enviar(o));
    atualizarSalvar();
  });
}

// Toasts: um slot; falhas de salvamento ficam guardadas até "Tentar de novo"
const T = { atual: null, timer: 0, falhas: [], acao: null, atualizacao: null };
function toast(msg, o = {}) {
  clearTimeout(T.timer);
  T.atual = { msg, rotulo: o.rotulo || "", acao: o.acao || null };
  T.timer = setTimeout(() => { T.atual = null; pintarToast(); }, o.dur || (o.acao ? DESFAZER_MS : TOAST_MS));
  pintarToast();
}
function falhaPersistente(msg, tentar) {
  T.falhas.push({ msg, tentar });
  clearTimeout(T.timer);
  T.atual = null;
  pintarToast();
}
function pintarToast() {
  const el = $("#toast"), f = T.falhas[0];
  const t = T.atual || (f && { msg: f.msg, rotulo: "Tentar de novo", acao: () => { T.falhas.splice(T.falhas.indexOf(f), 1); f.tentar(); } })
    || (T.atualizacao && { msg: "Nova versão disponível", rotulo: "Atualizar", acao: T.atualizacao }); // v2.4: service worker novo esperando
  T.acao = t ? t.acao : null;
  if (!t) { el.hidden = true; return; }
  $("#toast-msg").textContent = t.msg;
  $("#aviso-sr").textContent = t.msg;
  const b = $("#toast-acao");
  b.hidden = !t.rotulo;
  b.textContent = t.rotulo;
  el.hidden = false;
}
function acaoToast() {
  const a = T.acao;
  if (T.atual) { clearTimeout(T.timer); T.atual = null; }
  pintarToast();
  if (a) a();
}
function desfazivel(msg, desfazer) {
  toast(msg, {
    rotulo: "Desfazer",
    acao: () => Promise.resolve().then(desfazer).then(() => toast("Desfeito"), e => { tratarErroEscrita(e); toast("Não foi possível desfazer."); }),
  });
}

// Folhas e diálogos próprios (nascem ao abrir; o snapshot não os redesenha)
let FOLHA = null, DIALOGO = null, ultimoGatilho = null;
const FUNDO = () => [$("#topo"), $("#banner"), $("#main"), $("#nav"), $("#btn-add")];
function gatilhoAtual() {
  const g = ultimoGatilho && ultimoGatilho.isConnected ? ultimoGatilho : document.activeElement;
  return g && g !== document.body ? { el: g, id: g.id, item: g.dataset ? g.dataset.item : null } : null;
}
function focarGatilho(g) {
  if (!g) return;
  const el = g.el.isConnected ? g.el : g.id ? document.getElementById(g.id) : g.item ? document.querySelector(`[data-item="${valorSel(g.item)}"]`) : null;
  if (el && typeof el.focus === "function") el.focus();
}
function inerte(els, on) {
  for (const el of els) if (el) {
    // v2.4 (supervisor): com o app bloqueado pelo PIN, fechar uma folha/diálogo por baixo não devolve o fundo ao teclado
    if (!on && PIN.ativo && PIN.inertes.includes(el)) continue;
    el.inert = on; if (on) el.setAttribute("inert", ""); else el.removeAttribute("inert");
  }
}
function ajustarViewport() {
  const vv = window.visualViewport;
  for (const el of [FOLHA && FOLHA.el, DIALOGO && DIALOGO.el]) {
    if (!el) continue;
    el.style.top = vv ? vv.offsetTop + "px" : "";
    el.style.height = vv ? vv.height + "px" : "";
  }
}
function abrirFolha({ chave, item = null, lanc = null, titulo, corpo, rodape, aoSalvar, rotuloSalvar = "Salvar" }) {
  fecharDialogo(false);
  fecharFolha(false);
  const gatilho = gatilhoAtual();
  const el = document.createElement("div");
  el.id = "folha";
  el.className = "folha-fundo";
  el.innerHTML = `<form class="folha" role="dialog" aria-modal="true" aria-labelledby="folha-titulo" novalidate>
    <div class="folha-topo"><h2 id="folha-titulo">${esc(titulo)}</h2><button type="button" class="btn-icone" data-fechar aria-label="Fechar">${ICO.fechar}</button></div>
    <div class="folha-corpo">${corpo}</div><div class="folha-rodape">${rodape}</div></form>`;
  document.body.appendChild(el);
  FOLHA = { chave, item, lanc, el, gatilho, rotuloSalvar };
  $("form", el).addEventListener("submit", e => {
    e.preventDefault();
    if (S.pendentes.has(chave) || emLeitura()) return;
    aoSalvar();
  });
  $("[data-fechar]", el).addEventListener("click", () => fecharFolha());
  inerte(FUNDO(), true);
  ajustarViewport();
  pintarEstilos(el);
  atualizarSalvar();
  return el;
}
function fecharFolha(focar = true) {
  if (!FOLHA) return;
  const { el, gatilho, aoFechar } = FOLHA;
  FOLHA = null;
  fecharDialogo(false);
  el.remove();
  inerte(FUNDO(), false);
  if (focar) focarGatilho(gatilho);
  // v2.3: a importação cancela a leitura da IA e avisa o que já entrou quando a folha fecha
  if (aoFechar) { try { aoFechar(); } catch (e) { console.error("Sobra: ao fechar a folha", e); } }
}
function atualizarSalvar() {
  if (!FOLHA) return;
  const b = $("#btn-salvar", FOLHA.el);
  if (!b) return;
  const pend = S.pendentes.has(FOLHA.chave);
  b.disabled = pend || emLeitura();
  b.textContent = pend ? "Salvando…" : FOLHA.rotuloSalvar;
}
function verificarFolhaSumida() {
  if (!FOLHA || !FOLHA.item || S.pendentes.has(FOLHA.chave)) return;
  const { tipo, id, M } = FOLHA.item;
  const lista = tipo === "fixa" ? S.recorrentes : tipo === "parc" ? S.parcelamentos : tipo === "cartao" ? S.cartoes : M === S.mesExibido ? S.meses.get(M) : null;
  if (!lista || lista.some(x => x.id === id)) return;
  fecharFolha();
  toast(MSG_ERRO.sumiu);
}
// fixo: Esc não fecha (escolha obrigatória, como "Quem está usando" no 1º acesso)
function abrirDialogo({ titulo, texto = "", corpo = "", botoes, aoMontar, fixo = false }) {
  fecharDialogo(false);
  const gatilho = gatilhoAtual();
  const el = document.createElement("div");
  el.id = "dialogo";
  el.className = "dialogo-fundo";
  el.innerHTML = `<div class="dialogo" role="dialog" aria-modal="true" aria-labelledby="dlg-t"${texto ? ' aria-describedby="dlg-x"' : ""}>
    <h2 id="dlg-t">${esc(titulo)}</h2>${texto ? `<p id="dlg-x">${esc(texto)}</p>` : ""}${corpo}
    <div class="dialogo-acoes">${botoes.map((b, i) => `<button type="button" class="${b.classe || "btn-sec"}" data-i="${i}">${esc(b.rotulo)}</button>`).join("")}</div></div>`;
  document.body.appendChild(el);
  DIALOGO = { el, gatilho, fixo };
  inerte(FUNDO().concat(FOLHA ? [FOLHA.el] : []), true);
  el.addEventListener("click", e => {
    const b = e.target.closest("[data-i]");
    if (!b) return;
    const def = botoes[+b.dataset.i];
    if (def.acao && def.acao(el) === false) return;
    fecharDialogo(!def.acao);
  });
  pintarEstilos(el);
  ajustarViewport();
  if (aoMontar) aoMontar(el);
  if (!el.contains(document.activeElement)) $$("[data-i]", el).pop().focus();
  return el;
}
function fecharDialogo(focar = true) {
  if (!DIALOGO) return;
  const { el, gatilho } = DIALOGO;
  DIALOGO = null;
  el.remove();
  if (FOLHA) inerte([FOLHA.el], false); else inerte(FUNDO(), false);
  if (focar) focarGatilho(gatilho);
}
function pintarEstilos(raiz) {
  const lim = v => Math.max(0, Math.min(100, +v || 0)) + "%";
  for (const el of $$("[data-cor]", raiz)) {
    const c = el.dataset.cor;
    if (!COR_OK.test(c)) continue;
    const t = tons(c);
    el.style.setProperty("--c", c);
    el.style.setProperty("--cb", t.cb);
    el.style.setProperty("--cl", t.cl);
    el.style.setProperty("--cd", t.cd);
  }
  for (const el of $$("[data-w]", raiz)) el.style.setProperty("--w", lim(el.dataset.w));
  for (const el of $$("[data-x]", raiz)) el.style.setProperty("--x", lim(el.dataset.x));
  for (const el of $$("[data-h]", raiz)) el.style.setProperty("--h", lim(el.dataset.h));
  for (const el of $$("[data-y]", raiz)) el.style.setProperty("--y", lim(el.dataset.y));
  for (const el of $$("[data-p]", raiz)) el.style.setProperty("--p", String(Math.max(0, +el.dataset.p || 0)));
}

// Ícones: um sprite SVG (<symbol>) no topo do body, reaproveitado com <use>
const ic = (nome, cls = "ic") => `<svg class="${cls}" aria-hidden="true" focusable="false"><use href="#${nome}"/></svg>`;
const ICO = { esq: ic("i-esq"), dir: ic("i-dir"), fechar: ic("i-fechar") };
// v2.1: paleta viva. As cores gravadas no banco continuam as da v2.0 (não há escolha de cor no app); aqui viram as novas.
const COR_VIVA = Object.freeze({
  "#62af7a": "#22C55E", "#f96f14": "#F97316", "#0a9cff": "#2563EB", "#a782c2": "#8B5CF6", "#c0970b": "#EAB308", "#09a199": "#EF4444",
  "#81af1d": "#06B6D4", "#ca71e0": "#EC4899", "#cd8256": "#A855F7", "#f562a2": "#D946EF", "#22add0": "#6366F1", "#8784f9": "#14B8A6",
  "#bf8618": "#F59E0B", "#f64acb": "#F43F5E", "#d18190": "#B45309", "#41a1e2": "#0EA5E9", "#fd5813": "#F97316", "#b976fb": "#84CC16",
  "#a69eab": "#64748B", "#0bb980": "#16A34A", "#b59a0b": "#14B8A6", "#a580fe": "#8B5CF6", "#119fb5": "#06B6D4", "#aea6b3": "#64748B",
});
const ICONE_CAT = Object.freeze({
  mercado: "carrinho", alimentacao: "talheres", transporte: "carro", moradia: "casa", contas_casa: "raio", saude: "coracao", educacao: "livro",
  lazer: "ingresso", compras: "sacola", cuidados: "brilho", assinaturas: "play", doacoes: "presente", outros: "pontos", padaria: "pao",
  lanches: "hamburguer", doces: "doce", cafe: "xicara", bebidas: "copo", mercadinho: "loja", salario: "maleta", renda_extra: "mais",
  aulas_musica: "nota", reembolso: "volta", outros_receita: "pontos",
});
const corCat = c => { const x = String((c && c.cor) || "").toLowerCase(); return COR_VIVA[x] || (COR_OK.test(x) ? x : "#64748b"); };
// Círculo da categoria: ícone das padrão; inicial do nome nas criadas pelo usuário
function icoCat(c, peq = false) {
  const nome = ICONE_CAT[c && c.id];
  const dentro = nome ? ic("c-" + nome) : `<b>${esc((Array.from(String((c && c.nome) || "").trim())[0] || "?").toUpperCase())}</b>`;
  return `<span class="cat-ico${peq ? " p" : ""}" data-cor="${esc(corCat(c))}" aria-hidden="true">${dentro}</span>`;
}
// Tons de uma cor de categoria: fundo a 16% e a tinta (ícone/inicial) com contraste ≥ 4,5 sobre esse fundo, em cada tema
const TONS = new Map();
function tons(hex) {
  let t = TONS.get(hex);
  if (t) return t;
  const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const lum = c => { const v = c.map(x => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const contraste = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const misturar = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
  // superfície mais exigente de cada tema (surface-2), com o círculo a 16% por cima
  const tinta = (sup, alvo) => { const fundo = misturar(sup, rgb, 0.16); for (let k = 0; k < 1; k += 0.05) { const c = misturar(rgb, alvo, k); if (contraste(c, fundo) >= 4.5) return c; } return alvo; };
  const css = c => `rgb(${c.join(",")})`;
  t = { cb: `rgba(${rgb.join(",")},.16)`, cl: css(tinta([240, 239, 248], [0, 0, 0])), cd: css(tinta([36, 37, 77], [255, 255, 255])) };
  TONS.set(hex, t);
  return t;
}

// Render: coalescido por frame; lê o estado e nunca escreve no banco
let agendado = false;
function agendarRender() {
  memoCC = null;
  if (agendado) return;
  agendado = true;
  const f = () => { agendado = false; render(); };
  if (typeof window.requestAnimationFrame === "function") window.requestAnimationFrame(f); else setTimeout(f, 16);
}
function render() {
  if (S.erroTela) return;
  memoCC = null;
  try {
    const foco = document.activeElement, main = $("#main");
    const refFoco = foco && foco !== document.body && main.contains(foco) ? { id: foco.id, item: foco.dataset ? foco.dataset.item : null } : null;
    const b = document.body;
    b.dataset.estado = S.pronto ? "pronto" : "carregando";
    if (S.modo) b.dataset.modo = S.modo;
    if (emLeitura()) b.dataset.leitura = ""; else delete b.dataset.leitura;
    renderTopo();
    renderBanner();
    $("#main").dataset.ativa = S.tela;
    const painel = S.tela === "inicio" || S.tela === "extrato";
    if (painel) renderInicio(); else { $("#inicio-corpo").innerHTML = ""; $("#hero-corpo").innerHTML = ""; }
    if (S.tela === "relatorio") renderRelatorio(); else $("#relatorio-corpo").innerHTML = "";
    if (painel) renderExtrato(); else $("#extrato-corpo").innerHTML = ""; // no desktop, o extrato fica ao lado do Início
    if (S.tela === "fixas") renderFixas(); else $("#fixas-corpo").innerHTML = "";
    if (S.tela === "ajustes") renderAjustes();
    if (FOLHA && FOLHA.lanc) { const p = $(".lancado", FOLHA.el); if (p) p.textContent = lancadoPor(FOLHA.lanc); }
    // v2.2: folhas com cartões (chips do crédito, detalhe do cartão) repintam só o que mudou
    if (FOLHA && FOLHA.repintar) FOLHA.repintar();
    renderNav();
    // O elemento focado foi redesenhado (ex.: atalho do Dia a dia depois de salvar): devolve o foco ao equivalente
    if (refFoco && !foco.isConnected && !FOLHA && !DIALOGO && (refFoco.id || refFoco.item)) {
      const el = refFoco.id ? document.getElementById(refFoco.id) : document.querySelector(`[data-item="${valorSel(refFoco.item)}"]`);
      if (el && main.contains(el)) el.focus({ preventScroll: true });
    }
    agendarNomes();
  } catch (e) {
    console.error("Sobra: erro ao desenhar a tela", e);
    S.erroTela = true;
    document.body.dataset.estado = "erro";
    $("#erro-tela").hidden = false;
  }
}
function renderTopo() {
  const M = S.mesExibido;
  $("#mes-rotulo").textContent = C.rotuloMes(M);
  $("#mes-ant").disabled = M <= "2000-01";
  $("#mes-prox").disabled = M >= "2099-12";
  const v = $("#mes-voltar");
  v.hidden = M === S.mesAtual;
  v.textContent = "Voltar para " + C.nomeMes(S.mesAtual);
  const leitura = emLeitura();
  $("#btn-add").hidden = leitura;
  $("#btn-lancar").hidden = leitura;
}
function bannerAtual() {
  if (S.revogado) return { txt: MSG_ERRO.revogado };
  if (S.limite) return { txt: MSG_ERRO.limite };
  const c = conexao();
  if (c === "erro") return { txt: "Sem conexão com os dados.", acao: "Tentar de novo" };
  if (c === "lenta") return { txt: "Não foi possível conectar. Os dados podem estar desatualizados." };
  if (emLeitura()) return { txt: MSG_ERRO.permissao, acao: erroLeitura() ? "Tentar de novo" : "" };
  if (S.modo === "local") {
    const noClaude = !!globalThis.claude && typeof globalThis.claude.use === "function";
    return { txt: S.db && S.db.persistente === false ? "Modo local sem armazenamento: os dados somem ao fechar a página."
      : noClaude ? "Modo local: dados só neste aparelho. Entre no Claude para sincronizar." : "Configuração pendente: dados só neste aparelho." };
  }
  return null;
}
function renderBanner() {
  const b = bannerAtual();
  $("#banner").hidden = !b;
  if (!b) return;
  $("#banner-txt").textContent = b.txt;
  const a = $("#banner-acao");
  a.hidden = !b.acao;
  a.textContent = b.acao || "";
}
function renderNav() {
  for (const b of $$("[data-tela]", $("#nav"))) b.dataset.tela === S.tela ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current");
  for (const b of $$("[data-tela]", $(".abas-topo"))) {
    const on = b.dataset.tela === S.tela || (b.dataset.tela === "inicio" && S.tela === "extrato");
    on ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current");
  }
}
function irPara(t) {
  if (!TELAS.includes(t)) return;
  if (S.tela === "ajustes" && t !== "ajustes") metaSujo = false;
  S.tela = t;
  const se = document.scrollingElement;
  if (se) se.scrollTop = 0;
  render();
}

// Derivados
const dadosMes = lancs => ({ recorrentes: S.recorrentes, parcelamentos: S.parcelamentos, lancamentos: lancs || [], config: S.config });
const resumo = (M, lancs) => C.resumoMes(M, dadosMes(lancs), S.hoje);
const catsAtivas = tipo => S.cats.filter(c => c.tipo === tipo && !c.arquivada);
const catDe = (id, tipo) => S.cats.find(c => c.id === id) || S.cats.find(c => c.id === (tipo === "receita" ? "outros_receita" : "outros"));
const catValida = (id, tipo) => S.cats.some(c => c.id === id && c.tipo === tipo);
const todosLancs = () => [].concat(...S.meses.values());
const nomeForma = f => C.FORMAS[f] || "";
const maiuscula = s => s.charAt(0).toUpperCase() + s.slice(1);
const foraDoMes = M => (M !== S.mesExibido ? ` em ${C.mesCurto(M)}` : "");
const fmtSinal = v => (v < 0 ? "−" + C.fmt(-v) : C.fmt(v)); // na tela, sinal de menos de verdade (o CSV mantém o hífen)
const pctTxt = (p, v) => (p === 0 && v > 0 ? "<1%" : `${p}%`);
// acao: HTML de um botão que fica à direita do título (ex.: "Ver todas")
const secao = (titulo, corpo, attrs = "", acao = "") => `<section class="secao"${attrs}>${acao ? `<div class="secao-topo"><h3>${titulo}</h3>${acao}</div>` : `<h3>${titulo}</h3>`}${corpo}</section>`;
const nomeDe = id => identidade.nomeDe(id);
const nomeCSV = id => identidade.nomeCSV(id);

// Cartões (v2.2). Faturas ancoradas em hoje: a que vence em M usa compras de até 2 meses antes, então entram os
// lançamentos do mês atual e dos 2 anteriores, lidos pelo mesmo cache de get() do relatório (nenhuma assinatura nova).
let memoCC = null;
const cartoesAtivos = () => S.cartoes.filter(k => !k.arquivado);
const cartaoDe = id => (id ? S.cartoes.find(k => k.id === id) || null : null);
const ddmm = d => (C.dataValida(d) ? `${d.slice(8)}/${d.slice(5, 7)}` : "");
const fmtLimite = v => C.fmt(v).replace(/,00$/, "");
const ST_FAT = Object.freeze({ paga: "Paga", fechada: "Fechada", vencida: "Vencida", aberta: "Aberta", futura: "Futura", antiga: "Venceu" });
const donoTxt = k => (k.dono ? identidade.pessoas()[k.dono] : "Do casal");
// Lançamentos dos meses pedidos já em memória (ou pedidos ao cache de get()); carregando/falhou para avisar na tela
function lancsDosMeses(meses) {
  const lancs = [];
  let carregando = false, falhou = false;
  for (const M of meses) {
    const r = mesLido(M);
    if (r.lancs) lancs.push(...r.lancs); else if (r.falhou) falhou = true; else carregando = true;
  }
  return { dados: { lancamentos: lancs, parcelamentos: S.parcelamentos, recorrentes: S.recorrentes }, carregando, falhou };
}
const mesesFatura = M => [-2, -1, 0].map(n => C.addMonths(M, n)).filter(C.mesValido);
function infoCartoes() {
  if (memoCC) return memoCC;
  const r = lancsDosMeses(mesesFatura(S.mesAtual));
  r.porId = new Map(S.cartoes.map(k => [k.id, C.resumoCartao(k, r.dados, S.hoje)]));
  memoCC = r;
  return r;
}
// Item no crédito: o cartão gravado só vale se existir; senão o padrão do aparelho (último usado, ou o único ativo)
const CHAVE_CARTAO = "sobra.cartao";
function cartaoPadrao() {
  const ativos = cartoesAtivos(), u = pref.ler(CHAVE_CARTAO, null);
  return ativos.some(k => k.id === u) ? u : ativos.length === 1 ? ativos[0].id : null;
}
const lembrarCartao = id => { if (id) pref.gravar(CHAVE_CARTAO, id); };
const cartaoValido = id => (cartaoDe(id) ? id : null);
const statusHtml = s => `<span class="st st-${s}">${ST_FAT[s]}</span>`;

let nomesAgendado = false, pedindoNomes = false;
function agendarNomes() {
  if (nomesAgendado || pedindoNomes || !S.user) return;
  nomesAgendado = true;
  setTimeout(() => { nomesAgendado = false; pedirNomes(); }, 0);
}
function pedirNomes() {
  if (!S.user || typeof S.user.profiles !== "function" || pedindoNomes) return;
  const ids = new Set(S.meuId ? [S.meuId] : []);
  for (const x of [].concat(S.recorrentes, S.parcelamentos, todosLancs())) if (x.criadoPor) ids.add(x.criadoPor);
  const faltam = [...ids].filter(id => !(id in S.nomes)).slice(0, 50);
  if (!faltam.length) return;
  pedindoNomes = true;
  Promise.resolve().then(() => S.user.profiles(faltam)).then(r => {
    for (const id of faltam) { const p = r && r[id]; S.nomes[id] = C.primeiroNome(p && p.name); }
  }, () => { for (const id of faltam) S.nomes[id] = ""; }).then(() => { pedindoNomes = false; agendarRender(); });
}

// Início
let tween = 0;
const heroEstado = { valor: null, mes: null };
function movimentoOk() {
  try { return typeof window.matchMedia === "function" && typeof window.requestAnimationFrame === "function" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches; }
  catch (e) { return false; }
}
function pintarHero(valor, alerta, M) {
  const el = $("#disponivel");
  const escreverValor = v => { const t = C.fmt(v); el.textContent = t; el.classList.toggle("longo", t.length > 12); };
  if (valor == null) {
    if (tween) { cancelAnimationFrame(tween); tween = 0; }
    el.textContent = "Carregando…";
    el.className = "carregando";
    el.removeAttribute("aria-busy");
    heroEstado.valor = heroEstado.mes = null;
    return;
  }
  el.classList.remove("carregando");
  el.classList.toggle("alerta", !!alerta);
  if (tween && heroEstado.valor === valor && heroEstado.mes === M) return;
  const de = heroEstado.valor, animar = heroEstado.mes === M && de != null && de !== valor && movimentoOk();
  if (tween) { cancelAnimationFrame(tween); tween = 0; }
  heroEstado.valor = valor;
  heroEstado.mes = M;
  if (!animar) { escreverValor(valor); el.removeAttribute("aria-busy"); return; }
  el.setAttribute("aria-busy", "true");
  const t0 = performance.now();
  const passo = t => {
    const k = Math.min(1, (t - t0) / 400), e = 1 - Math.pow(1 - k, 3);
    escreverValor(Math.round(de + (valor - de) * e));
    if (k < 1) tween = requestAnimationFrame(passo);
    else { tween = 0; el.removeAttribute("aria-busy"); }
  };
  tween = requestAnimationFrame(passo);
}
function renderInicio() {
  const M = S.mesExibido, lancs = S.meses.get(M), nome = C.nomeMes(M);
  const corpo = $("#inicio-corpo");
  const hero = $(".hero"), heroCorpo = $("#hero-corpo");
  if (!S.pronto || !lancs) {
    $("#disponivel-rotulo").textContent = "Disponível em " + nome;
    pintarHero(null);
    hero.removeAttribute("data-alerta");
    $("#sync").textContent = "";
    heroCorpo.innerHTML = "";
    corpo.innerHTML = "";
    return;
  }
  const res = resumo(M, lancs), d = res.disponivel;
  let rotulo = `Disponível em ${nome}`, valor = d, alerta = false;
  if (res.fase === "passado") { rotulo = d < 0 ? `Faltou em ${nome}` : `Sobrou em ${nome}`; valor = Math.abs(d); alerta = d < 0; }
  else if (res.fase === "futuro") { rotulo = `Previsão para ${nome}`; alerta = d < 0; }
  else if (d < 0) { rotulo = `Passou do orçamento de ${nome}`; valor = -d; alerta = true; }
  $("#disponivel-rotulo").textContent = rotulo;
  pintarHero(valor, alerta, M);
  hero.toggleAttribute("data-alerta", alerta);
  $("#sync").textContent = conexao() === "cache" ? "Atualizando…" : "";
  const partes = [];
  // No cartão principal (mês atual): barra de ritmo, estado e os mini-cards "Por dia" e "Dá pra gastar hoje"
  heroCorpo.innerHTML = res.fase === "atual"
    ? reguaHtml(res, M) + (res.receitas || res.fixas || res.parcelas || res.variaveis || res.meta ? blocosHtml(res) : "") : "";
  pintarEstilos(heroCorpo);
  if (res.fase === "atual") partes.push(diaADiaHtml(M, lancs), cardHtml(), guiaHtml(), proximasHtml(), cartoesInicioHtml());
  else partes.push(diaADiaHtml(M, lancs));
  partes.push(resumoHtml(res), creditoHtml(res, nome), categoriasHtml(res));
  if (res.fase === "atual") partes.push(lembreteInicioHtml());
  corpo.innerHTML = partes.join("");
  pintarEstilos(corpo);
}
function reguaHtml(res, M) {
  if (!res.ritmo) return `<p class="regua-aviso">${res.receitas > 0 ? "Sem margem: fixas e parcelas já consomem a renda" : "Nenhuma receita neste mês ainda."}</p>`;
  const r = res.ritmo, dm = C.diasNoMes(M), dia = +S.hoje.slice(8, 10);
  const uso = Math.min(100, (100 * res.variaveis) / res.livre), hoje = (100 * dia) / dm;
  return `<div class="regua${r.alerta ? " alerta" : ""}">
    <div class="regua-trilho" aria-hidden="true"><i class="regua-uso" data-w="${uso.toFixed(2)}"></i><i class="regua-hoje" data-x="${hoje.toFixed(2)}"></i></div>
    <div class="regua-leg"><span>Usado ${r.usadoPct}% do orçamento</span><span>Hoje, ${r.decorridoPct}% do mês</span></div>
    <p class="estado-ritmo regua-status">${ic(r.alerta ? "i-alerta" : "i-ok")}${r.alerta ? "Acima do ritmo" : "No ritmo"}</p></div>`;
}
function blocosHtml(res) {
  const mini = (rot, v, x) => `<div class="mini"><p class="mini-r">${rot}</p>${v}${x ? `<p class="mini-x">${x}</p>` : ""}</div>`;
  const semSaldo = `<p class="mini-v msg" id="hoje">Sem saldo para hoje</p>`;
  if (res.diasRestantes === 1) {
    const sobra = res.disponivel > 0;
    return `<div class="minis">${mini("Dá pra gastar hoje", sobra ? `<p class="mini-v msg">Último dia do mês: o disponível acima vale para hoje.</p>` : semSaldo, sobra ? "" : "Último dia do mês")}</div>`;
  }
  const hoje = res.semSaldoHoje ? semSaldo
    : res.hojeDisp < 0 ? `<p class="mini-v msg" id="hoje">Passou ${C.fmt(-res.hojeDisp)} do ritmo de hoje</p>`
    : `<p class="mini-v" id="hoje">${C.fmt(res.hojeDisp)}</p>`;
  const xHoje = res.gastoHoje > 0 ? `Já desconta ${C.fmt(res.gastoHoje)} de hoje` : "Nada saiu hoje ainda";
  return `<div class="minis">${mini("Por dia", `<p class="mini-v" id="por-dia">${C.fmt(res.porDia)}</p>`, `${res.diasRestantes} dias, contando hoje`)}${mini("Dá pra gastar hoje", hoje, xHoje)}</div>`;
}
function calcCard() {
  if (S.mesExibido !== S.mesAtual || emLeitura()) return null;
  const Mp = C.addMonths(S.mesAtual, -1);
  if (S.tratados.has(Mp)) return null;
  const lp = S.meses.get(Mp) || (S.anterior && S.anterior.M === Mp ? S.anterior.lancs : null);
  if (!lp) return null;
  const ids = new Set((S.meses.get(S.mesAtual) || []).map(l => l.id));
  return C.cardFechamento(Mp, resumo(Mp, lp), lp.length > 0, S.config, ids);
}
function cardHtml() {
  const c = calcCard();
  if (!c) return "";
  const Mp = c.id.slice(6), sobra = c.tipo === "receita";
  return `<section class="card fech" aria-label="Fechamento de ${esc(C.nomeMes(Mp))}"><p>${maiuscula(C.nomeMes(Mp))} terminou com ${sobra ? "sobra" : "falta"} de <span class="nw">${C.fmt(c.valor)}.</span></p>
    <div class="acoes"><button type="button" class="btn-prim" data-acao="fech-lancar">${sobra ? "Lançar como receita" : "Lançar como despesa"}</button><button type="button" class="btn-sec" data-acao="fech-ignorar">Ignorar</button></div></section>`;
}
function guiaHtml() {
  if (emLeitura() || S.onb.oculto) return "";
  const passos = [
    [S.recorrentes.some(r => r.tipo === "receita"), "Renda fixa", "Salário, aulas e outras entradas de todo mês", "guia-renda"],
    [S.recorrentes.some(r => r.tipo === "despesa"), "Contas fixas", "Aluguel, luz, internet…", "guia-conta"],
    [S.parcelamentos.length > 0 || !!S.onb.parcelas, "Parcelas em andamento", "Compras parceladas que ainda estão sendo pagas", "guia-parc", "guia-parc-nao", "Não tenho"],
    [S.config.metaEconomia > 0 || !!S.onb.meta, "Meta de economia (opcional)", "Quanto guardar por mês", "guia-meta", "guia-meta-pular", "Pular"],
  ];
  if (passos.every(p => p[0])) return "";
  const li = ([feito, titulo, desc, acao, acao2, rot2]) => `<li class="${feito ? "feito" : ""}"><div class="guia-txt"><p>${titulo}</p><p class="leg">${desc}</p></div>${feito ? `<span class="leg">Feito</span>` : `<div class="acoes"><button type="button" class="btn-sec" data-acao="${acao}">Adicionar</button>${acao2 ? `<button type="button" class="btn-link" data-acao="${acao2}">${rot2}</button>` : ""}</div>`}</li>`;
  return `<section class="guia" aria-labelledby="guia-t"><h3 id="guia-t">Vamos montar o mês de vocês</h3><ol>${passos.map(li).join("")}</ol>
    <button type="button" class="btn-link" data-acao="guia-esconder">Esconder guia</button></section>`;
}
function proximasHtml() {
  // v2.2: as faturas fechadas e não pagas entram junto com as fixas, pela data de vencimento
  const faturas = S.cartoes.length ? C.faturasAPagar(S.cartoes, infoCartoes().dados, S.hoje) : [];
  if (!faturas.length && !C.itensFixas(S.recorrentes, S.mesAtual).some(i => i.tipo === "despesa")) return "";
  const leitura = emLeitura(), dis = leitura ? " disabled" : "";
  // fixa no crédito com cartão é paga pela fatura (que já está na lista): não aparece duas vezes
  // (só cartão ativo: a fatura de um arquivado não entra na lista, então a fixa volta a aparecer sozinha)
  const ativosIds = new Set(cartoesAtivos().map(k => k.id));
  const naFatura = new Set(S.recorrentes.filter(r => r.forma === "credito" && ativosIds.has(r.cartao)).map(r => r.id));
  const lista = C.proximasContas(S.recorrentes, S.hoje).filter(i => !naFatura.has(i.id)).concat(faturas.map(f => ({ ...f, fatura: true, data: f.vence, valor: f.total })))
    .sort((a, b) => cmp(a.data, b.data) || (a.fatura ? 1 : 0) - (b.fatura ? 1 : 0));
  const li = i => (i.fatura
    ? `<li><label class="check"><input type="checkbox" data-fatura="${esc(i.cartao)}|${esc(i.M)}" aria-label="${esc(`Marcar a fatura ${i.nome} como paga`)}"${dis}></label>
        <span class="item-txt"><span class="item-t">${esc(`Fatura ${i.nome}`)}</span><span class="leg${i.vencida ? " alerta" : ""}">${i.vencida ? `Vencida em ${ddmm(i.vence)}` : esc(`${i.rotulo} · ${ddmm(i.vence)}`)}</span></span><span class="valor">${C.fmt(i.valor)}</span></li>`
    : `<li><label class="check"><input type="checkbox" data-pago="${esc(i.id)}" aria-label="Marcar ${esc(i.desc)} como paga"${dis}></label>
        <span class="item-txt"><span class="item-t">${esc(i.desc)}</span><span class="leg${i.vencida ? " alerta" : ""}">${i.rotulo}</span></span><span class="valor">${C.fmt(i.valor)}</span></li>`);
  const corpo = lista.length ? `<ul class="lista">${lista.slice(0, 5).map(li).join("")}</ul>` : `<p class="leg">Todas as contas de ${C.nomeMes(S.mesAtual)} estão pagas.</p>`;
  return secao("Próximas contas", corpo, ' id="proximas"', `<button type="button" class="btn-link" data-acao="ir-fixas">Ver todas</button>`);
}
// Card "Cartões" do Início: por cartão, a fatura fechada a pagar (se houver) e a aberta; tocar leva a Contas → Cartões
function cartoesInicioHtml() {
  const ativos = cartoesAtivos();
  if (!ativos.length) return "";
  const info = infoCartoes();
  const linhas = ativos.map(k => {
    const r = info.porId.get(k.id);
    if (!r) return "";
    const a = r.aberta, sub = [];
    for (const f of r.fechadas) {
      if (f.total <= 0 || f.status === "paga") continue;
      sub.push(f.status === "vencida" ? `<span class="leg alerta">Vencida em ${ddmm(f.vence)} · ${C.fmt(f.total)}</span>` : `<span class="leg">Fechada ${C.fmt(f.total)} · vence ${ddmm(f.vence)}</span>`);
    }
    sub.push(`<span class="leg">Aberta ${C.fmt(a.total)} · fecha ${ddmm(a.fecha)}</span>`);
    return `<li><button type="button" class="item" data-acao="ir-cartoes" data-cartao-id="${esc(k.id)}"><span class="cc-mini" data-cor="${esc(k.cor)}" aria-hidden="true"></span>
      <span class="item-txt"><span class="item-t">${esc(k.nome)}</span>${sub.join("")}</span></button></li>`;
  }).join("");
  const aviso = info.carregando ? `<p class="leg" role="status">Carregando as compras dos últimos meses…</p>` : "";
  return secao("Cartões", `<ul class="lista">${linhas}</ul>${aviso}`, ' id="cartoes-ini"', `<button type="button" class="btn-link" data-acao="ir-cartoes">Ver cartões</button>`);
}
function resumoHtml(res) {
  const l = (rot, v) => `<li><span>${rot}</span><span class="valor">${fmtSinal(v)}</span></li>`;
  return secao("Resumo do mês", `<ul class="resumo">${l("Receitas", res.receitas)}${l("Contas fixas", -res.fixas)}${l("Parcelas", -res.parcelas)}${res.meta ? l("Meta de economia", -res.meta) : ""}${l("Gastos do mês", -res.variaveis)}</ul>`);
}
const creditoHtml = (res, nome) => (res.credito > 0
  ? `<section class="secao credito"><div><h3>${res.fase === "atual" ? "No crédito este mês" : `No crédito em ${nome}`}</h3>${res.fase === "passado" ? "" : `<p class="leg">Para antecipar a fatura</p>`}</div><p class="v32">${C.fmt(res.credito)}</p></section>` : "");
function categoriasHtml(res) {
  if (!res.porCategoria.length) return "";
  const soma = new Map();
  for (const x of res.porCategoria) {
    const c = catDe(x.cat, "despesa"), s = soma.get(c.id) || { c, valor: 0 };
    s.valor += x.valor;
    soma.set(c.id, s);
  }
  // Prévia: as 3 maiores; o ranking completo fica no Relatório
  const itens = [...soma.values()].sort((a, b) => b.valor - a.valor).slice(0, 3).map(({ c, valor }) => `<li class="cat-linha">${icoCat(c)}<span class="cat-corpo">
    <span class="cat-topo"><span class="item-t">${esc(c.nome)}</span><span class="valor">${C.fmt(valor)}</span></span>
    <span class="barra" aria-hidden="true"><i data-cor="${esc(corCat(c))}" data-w="${((100 * valor) / res.variaveis).toFixed(2)}"></i></span>
    <span class="rk-leg"><span>${esc(pctTxt(C.pct(valor, res.variaveis), valor))} dos gastos do mês</span></span></span></li>`);
  return secao("Gastos por categoria", `<ul class="cats">${itens.join("")}</ul>`, "", `<button type="button" class="btn-link" data-tela="relatorio">Ver relatório</button>`);
}

// Dia a dia (Início): atalhos e "Repetir" só no mês atual; nos outros, só o total
let repetir = [];
function diaADiaHtml(M, lancs) {
  repetir = [];
  const ativas = catsAtivas("despesa").filter(c => c.grupo === "dia"), r = C.resumoDiaADia(lancs, S.cats, M, S.hoje);
  if (!ativas.length && !r.total) return "";
  const abre = `<section class="secao dd" aria-labelledby="dd-t"><h3 id="dd-t">Dia a dia</h3>`;
  if (M !== S.mesAtual) return `${abre}<p class="dd-linha">${r.total ? `No mês <span class="dd-num">${C.fmt(r.total)}</span>` : `Nada lançado no dia a dia em ${C.nomeMes(M)}.`}</p></section>`;
  const hoje = C.resumoDiaADia(lancs.filter(l => l.data === S.hoje), S.cats, M, S.hoje).total, num = v => `<span class="dd-num">${C.fmt(v)}</span>`;
  const linha = !r.total ? `<p class="dd-linha">Anote os gastinhos do dia: pão, café, bala. Somados, eles pesam.</p>`
    : `<p class="dd-linha" id="dia-hoje">${!hoje ? `Hoje nada ainda · no mês ${num(r.total)}` : hoje === r.total ? `Hoje ${num(hoje)} · é o total do mês até agora` : `Hoje ${num(hoje)} · no mês ${num(r.total)}`}</p>`;
  const dis = emLeitura() ? " disabled" : "";
  const atalhos = C.rankCategorias(lancs, "despesa", ativas).map(c => `<button type="button" class="chip" id="dd-at-${esc(c.id)}" data-acao="dia-atalho" data-cat-id="${esc(c.id)}"${dis}>${icoCat(c, true)}${esc(c.nome)}</button>`).join("");
  repetir = C.frequentesDiaADia(lancs.concat(lancsCarregados(C.addMonths(M, -1)) || []), ativas, 4);
  const rep = repetir.length ? `<p class="dd-sub" id="dd-rep">Repetir</p><div class="chips" role="group" aria-labelledby="dd-rep">${repetir.map((x, i) => `<button type="button" class="chip chip-rep" id="dd-rep-${i}" data-acao="dia-repetir" data-rep="${i}"${dis}><span class="item-t">${esc(x.desc)}</span><span class="valor">${C.fmt(x.ultimoValor)}</span></button>`).join("")}</div>` : "";
  return `${abre}${linha}${atalhos ? `<div class="chips" role="group" aria-label="Lançar gasto do dia a dia">${atalhos}</div>` : ""}${rep}</section>`;
}

// Relatório (v2.1; antiga Análise): resumo do mês, para onde foi o dinheiro, evolução e a análise que já existia.
// Nenhuma assinatura nova: o mês exibido já está assinado; o anterior e os 5 meses da evolução vêm do que já está em
// memória ou de 1 get() pontual por mês, guardado em cache (lerMesPontual).
const anteriorDe = M => lancsCarregados(M) || (S.db ? lerMesPontual(M).lancs : null);
const varHtml = r => (r.novo ? `<span class="var">novo</span>` : r.delta === 0 ? `<span class="var">igual</span>`
  : r.delta > 0 ? `<span class="var mais">+${C.fmt(r.delta)}</span>` : `<span class="var menos">${fmtSinal(r.delta)}</span>`);
const FASE_REL = Object.freeze({ atual: "Mês em andamento", passado: "Mês fechado", futuro: "Previsão" });
const relDe = (Mx, lancs) => C.relatorioMes({ ...dadosMes(lancs), categorias: S.cats }, Mx, S.hoje);
// {lancs} já lidos; {falhou} quando a leitura pontual falhou (ou não há banco); {} enquanto carrega
function mesLido(Mx) {
  const l = Mx === S.mesExibido ? S.meses.get(Mx) : lancsCarregados(Mx);
  if (l) return { lancs: l };
  if (!S.db) return { falhou: true };
  const e = lerMesPontual(Mx);
  return e.lancs ? { lancs: e.lancs } : e.falhou ? { falhou: true } : {};
}
// Valor curto para os rótulos da evolução (em reais): +3,7 mil, −12 mil, +850
function fmtCurto(c) {
  const a = Math.abs(c) / 100, s = c < 0 ? "−" : c > 0 ? "+" : "";
  const dec = x => x.toFixed(1).replace(".", ",");
  return a >= 1e6 ? `${s}${dec(a / 1e6)} mi` : a >= 1e4 ? `${s}${Math.round(a / 1000)} mil` : a >= 1000 ? `${s}${dec(a / 1000)} mil` : `${s}${Math.round(a)}`;
}
// Recorte da análise por categoria (filtro Dia a dia / Gastos do mês / Tudo) e o mesmo recorte no mês anterior
function recorte(M, lancs, fase, f) {
  const dia = new Set(S.cats.filter(c => c.tipo === "despesa" && c.grupo === "dia").map(c => c.id));
  // Mesmo recorte nos dois períodos; "Tudo" soma fixas e parcelas com o valor de cada mês. Categoria sem cadastro vira "Outros", como no Início.
  const conjunto = (ls, Mx) => {
    const d = ls.filter(l => l.tipo === "despesa");
    const base = f === "dia" ? d.filter(l => dia.has(l.cat)) : f === "tudo" ? d.concat(C.itensFixas(S.recorrentes, Mx).filter(i => i.tipo === "despesa"), C.itensParcelas(S.parcelamentos, Mx)) : d;
    return base.map(l => ({ ...l, cat: catDe(l.cat, "despesa").id }));
  };
  let comp = null;
  if (fase === "passado" || fase === "atual") {
    const Ma = C.addMonths(M, -1), la = anteriorDe(Ma);
    if (la) {
      const dm = C.diasNoMes(Ma), d = +S.hoje.slice(8, 10), lim = Math.min(d, dm), corta = fase === "atual" && lim < dm, abrev = C.mesCurto(Ma).split("/")[0];
      comp = { itens: conjunto(corta ? C.corteMesmoDia(la, Ma, d) : la, Ma), rotulo: !corta ? `vs ${C.nomeMes(Ma)}` : lim === 1 ? `vs 1º ${abrev}` : `vs 1–${lim} ${abrev}` };
    }
  }
  return { itens: conjunto(lancs, M), comp };
}
function renderRelatorio() {
  const M = S.mesExibido, lancs = S.meses.get(M), corpo = $("#relatorio-corpo");
  const fase = M < S.mesAtual ? "passado" : M > S.mesAtual ? "futuro" : "atual", nome = C.nomeMes(M);
  $("#relatorio-t").textContent = `Relatório de ${C.rotuloMes(M)}`;
  const est = $("#rel-estado");
  est.textContent = FASE_REL[fase];
  est.dataset.fase = fase;
  const ok = S.pronto && !!lancs;
  $("#rel-compartilhar").disabled = !ok;
  $("#rel-pdf").disabled = !ok;
  if (!ok) { corpo.innerHTML = `<p class="leg vazio" role="status">Carregando o relatório…</p>`; return; }
  const rel = relDe(M, lancs), Ma = C.addMonths(M, -1), la = mesLido(Ma).lancs, relAnt = la ? relDe(Ma, la) : null;
  const h = [kpisHtml(rel, relAnt, Ma)];
  if (fase === "futuro") h.push(`<p class="rel-aviso">Previsão: entram só as contas fixas, as rendas fixas e as parcelas de ${nome}.</p>`);
  else if (!lancs.length) h.push(`<p class="rel-aviso">Nada lançado em ${nome}${fase === "atual" ? " ainda" : ""}. Os números contam só as fixas e as parcelas.</p>`);
  const f = S.filtroAnalise, rc = recorte(M, lancs, fase, f), rcMes = f === "mes" ? rc : recorte(M, lancs, fase, "mes");
  const g = [ondeFoiHtml(rel, M, fase, rc), evolucaoHtml(M)];
  if (fase !== "futuro") {
    g.push(porDiaHtml(rel, M, fase), destaquesHtml(rel, M, cresceuDe(rcMes)));
    g.push(destaqueDiaHtml(C.resumoDiaADia(lancs, S.cats, M, S.hoje), rc.itens.reduce((s, i) => s + i.valor, 0), nome, fase === "atual"));
    g.push(repetidasHtml(rc.itens));
  }
  g.push(contasHtml(rel, M, fase), faturasRelHtml(M));
  if (fase !== "futuro") g.push(quemHtml(rel));
  h.push(`<div class="rel-grade">${g.join("")}</div>`);
  corpo.innerHTML = h.join("");
  pintarEstilos(corpo);
}
function kpisHtml(rel, relAnt, Ma) {
  const vs = `<span class="vs">vs ${C.mesCurto(Ma).split("/")[0]}</span>`;
  // Variação contra o mês anterior; a cor diz se a mudança é boa (receita e saldo subindo) ou ruim (despesa subindo)
  const delta = (v, bomSubir, txt) => {
    if (!v) return "";
    if (v.sinal === 0) return `<p class="kpi-d">Igual ${vs}</p>`;
    const sobe = v.sinal > 0;
    return `<p class="kpi-d ${sobe === bomSubir ? "bom" : "ruim"}"><span aria-hidden="true">${sobe ? "▲" : "▼"}</span><span class="sr">${sobe ? "Subiu" : "Caiu"}</span> ${txt(v)} ${vs}</p>`;
  };
  const dVal = (a, b, bom) => (relAnt ? delta(C.variacao(a, b), bom, v => (v.pct ? `${v.pct}%` : "&lt;1%")) : "");
  // Taxa de poupança: a variação vem em pontos percentuais (57% contra 51% = 6 p.p.)
  const dTaxa = relAnt && rel.taxa != null && relAnt.taxa != null
    ? delta({ pct: Math.abs(rel.taxa - relAnt.taxa), sinal: Math.sign(rel.taxa - relAnt.taxa) }, true, v => `${v.pct} p.p.`) : "";
  const kpi = (id, rot, txt, cls, extra, d) => `<div class="kpi"><p class="kpi-r">${rot}</p><p class="kpi-v${cls}${txt.length > 12 ? " longo" : ""}" id="${id}">${txt}</p>${extra}${d}</div>`;
  const sobra = rel.saldo >= 0, m = rel.meta;
  const meta = m.valor > 0 ? `<p class="kpi-x">Meta ${C.fmt(m.valor)} · ${m.cumprida ? "cumprida" : `faltam ${C.fmt(m.falta)}`}</p>` : "";
  const taxa = rel.taxa == null ? "—" : rel.taxa < 0 ? `−${-rel.taxa}%` : `${rel.taxa}%`;
  return `<div class="kpis">${kpi("kpi-receitas", "Receitas", C.fmt(rel.receitas), "", "", dVal(rel.receitas, relAnt && relAnt.receitas, true))}`
    + kpi("kpi-despesas", "Despesas", C.fmt(rel.despesas), "", "", dVal(rel.despesas, relAnt && relAnt.despesas, false))
    + kpi("kpi-saldo", sobra ? "Sobrou" : "Faltou", C.fmt(Math.abs(rel.saldo)), sobra ? " pos" : " neg", "", dVal(rel.saldo, relAnt && relAnt.saldo, true))
    + kpi("kpi-taxa", "Taxa de poupança", taxa, "", meta, dTaxa) + "</div>";
}
function ondeFoiHtml(rel, M, fase, rc) {
  const nome = C.nomeMes(M), total = rel.despesas, gs = rel.grupos.map((x, i) => ({ ...x, k: i + 1 }));
  let topo = `<p class="leg">Nenhuma despesa em ${nome}${fase === "atual" ? " ainda" : ""}.</p>`;
  if (total > 0) {
    // Rosca em SVG: um arco por grupo, com 2 px de folga entre eles (stroke-dasharray sobre o mesmo círculo)
    const R = 52, CIRC = 2 * Math.PI * R, vis = gs.filter(x => x.valor > 0), folga = vis.length > 1 ? 1.6 : 0;
    let ac = 0;
    const arcos = vis.map(x => {
      const len = (CIRC * x.valor) / total, d = Math.max(0.6, len - folga);
      const s = `<circle class="s-g${x.k}" cx="60" cy="60" r="${R}" stroke-dasharray="${d.toFixed(2)} ${(CIRC - d).toFixed(2)}" stroke-dashoffset="${(-ac).toFixed(2)}"/>`;
      ac += len;
      return s;
    }).join("");
    const desc = vis.map(x => `${x.nome} ${C.fmt(x.valor)} (${pctTxt(x.pct, x.valor)})`).join("; ");
    topo = `<div class="rosca-box"><div class="rosca" role="img" aria-label="${esc(`Despesas de ${nome}, ${C.fmt(total)}: ${desc}`)}">
      <svg viewBox="0 0 120 120" aria-hidden="true" focusable="false"><circle class="trilho" cx="60" cy="60" r="${R}"/>${arcos}</svg>
      <div class="rosca-centro" aria-hidden="true"><span>Despesas</span><strong>${C.fmt(total)}</strong></div></div>
      <ul class="legenda">${gs.map(x => `<li><i class="f-g${x.k}"></i><b>${x.nome}</b><span>${C.fmt(x.valor)} · ${pctTxt(x.pct, x.valor)}</span></li>`).join("")}</ul></div>`;
  }
  return `<section class="secao" aria-labelledby="onde-t"><h3 id="onde-t">Para onde foi o dinheiro</h3>${topo}${rankingHtml(M, fase, rc)}</section>`;
}
function rankingHtml(M, fase, rc) {
  const nome = C.nomeMes(M), f = S.filtroAnalise, atual = fase === "atual", comp = rc.comp;
  const filtro = `<div class="seg seg-auto" id="filtro-analise" role="group" aria-label="O que analisar">${[["dia", "Dia a dia"], ["mes", "Gastos do mês"], ["tudo", "Tudo"]]
    .map(([v, t]) => `<button type="button" id="fan-${v}" data-acao="fan" data-fan="${v}" aria-pressed="${v === f}">${t}</button>`).join("")}</div>`;
  let corpo, sub = "", temComp = false;
  if (fase === "futuro" && f !== "tudo") corpo = `<p class="leg vazio">Os gastos aparecem aqui conforme forem lançados.</p>`;
  else if (!rc.itens.length) corpo = `<p class="leg vazio">Sem gastos${f === "dia" ? " do dia a dia" : ""} em ${nome}${atual ? " ainda" : ""}.</p>`;
  else {
    const rk = C.rankingCategorias(rc.itens, comp ? comp.itens : null), total = rk.reduce((s, r) => s + r.total, 0);
    temComp = rk.some(r => r.novo || r.delta !== null); // período anterior vazio ou ilegível: sem coluna, sem erro
    sub = `${C.fmt(total)} em ${rc.itens.length} ${rc.itens.length === 1 ? "gasto" : "gastos"}`;
    corpo = `<ul class="ranking">${rk.map(r => {
      const c = catDe(r.cat, "despesa");
      return `<li><button type="button" class="rk" id="rk-${esc(c.id)}" data-acao="an-cat" data-cat-id="${esc(c.id)}">${icoCat(c)}<span class="cat-corpo">
        <span class="cat-topo"><span class="item-t">${esc(c.nome)}</span><span class="valor">${C.fmt(r.total)}</span></span>
        <span class="barra" aria-hidden="true"><i data-cor="${esc(corCat(c))}" data-w="${((100 * r.total) / total).toFixed(2)}"></i></span>
        <span class="rk-leg"><span>${esc(pctTxt(r.pct, r.total))} · ${r.n} ${r.n === 1 ? "gasto" : "gastos"}</span>${temComp ? varHtml(r) : ""}</span></span></button></li>`;
    }).join("")}</ul>`;
  }
  return `<div class="rk-bloco"><div class="secao-topo"><h3 id="rk-t">Por categoria</h3>${temComp ? `<span class="leg">${esc(comp.rotulo)}</span>` : ""}</div>
    ${filtro}<p class="leg" id="analise-sub">${sub}</p>${corpo}</div>`;
}
function evolucaoHtml(M) {
  const meses = [];
  for (let i = 5; i >= 0; i--) { const x = C.addMonths(M, -i); if (x && C.mesValido(x)) meses.push(x); }
  const lidos = meses.map(mesLido);
  const ev = C.evolucao(meses.map((Mx, i) => ({ M: Mx, dados: lidos[i].lancs ? dadosMes(lidos[i].lancs) : null })));
  const max = Math.max(1, ...ev.map(e => Math.max(e.receitas || 0, e.despesas || 0)));
  const alt = v => ((100 * v) / max).toFixed(2);
  const cols = ev.map((e, i) => {
    const tem = e.receitas != null, vazio = tem && !e.receitas && !e.despesas, falhou = !!lidos[i].falhou;
    const s = !tem ? `<span class="evo-s nd">${falhou ? "Sem dados" : "…"}</span>` : vazio ? `<span class="evo-s nd">—</span>`
      : `<span class="evo-s ${e.saldo < 0 ? "neg" : "pos"}">${fmtCurto(e.saldo)}</span>`;
    const sr = !tem ? (falhou ? "sem dados" : "carregando") : vazio ? "nada no mês"
      : `receitas ${C.fmt(e.receitas)}, despesas ${C.fmt(e.despesas)}, ${e.saldo < 0 ? "faltou" : "sobrou"} ${C.fmt(Math.abs(e.saldo))}`;
    return `<div class="evo-col${e.M === M ? " atual" : ""}" role="listitem"><span class="sr">${esc(`${C.rotuloMes(e.M)}: ${sr}`)}</span>
      <div class="evo-barras" aria-hidden="true"${tem && !vazio ? ` title="${esc(`${C.rotuloMes(e.M)}: ${sr}`)}"` : ""}>${tem ? `<i class="b-rec" data-h="${alt(e.receitas)}"></i><i class="b-desp" data-h="${alt(e.despesas)}"></i>` : ""}</div>
      <span class="evo-m" aria-hidden="true">${C.mesCurto(e.M).split("/")[0]}</span><span aria-hidden="true">${s}</span></div>`;
  }).join("");
  return `<section class="secao" aria-labelledby="evo-t"><div class="secao-topo"><h3 id="evo-t">Evolução</h3><p class="chave" aria-hidden="true"><span><i class="b-rec"></i>Receitas</span><span><i class="b-desp"></i>Despesas</span></p></div>
    <div class="evo" role="list" aria-label="Receitas e despesas dos últimos 6 meses">${cols}</div><p class="leg nota-evo">Embaixo, quanto sobrou ou faltou em cada mês, em reais.</p></section>`;
}
function porDiaHtml(rel, M, fase) {
  const nome = C.nomeMes(M), dm = rel.porDia.length, max = Math.max(0, ...rel.porDia);
  if (!max) return secao("Gastos por dia", `<p class="leg">Nenhum gasto à vista em ${nome}${fase === "atual" ? " ainda" : ""}.</p>`);
  const ate = fase === "atual" ? +S.hoje.slice(8, 10) : dm, maior = rel.maiorDia ? +rel.maiorDia.data.slice(8) : 0, marcas = new Set([1, 10, 20, dm]);
  const barras = rel.porDia.map((v, i) => {
    const d = i + 1, cls = d > ate ? " fut" : !v ? " zero" : d === maior ? " max" : "";
    return `<span class="pd-d${cls}"${d > ate ? "" : ` title="${esc(`${C.rotuloDia(C.dataNoMes(M, d), "")}: ${C.fmt(v)}`)}"`}><i data-h="${v ? ((100 * v) / max).toFixed(2) : 0}"></i>${marcas.has(d) ? `<em>${d}</em>` : ""}</span>`;
  }).join("");
  const md = rel.mediaDia, maiorTxt = rel.maiorDia ? `${C.rotuloDia(rel.maiorDia.data, "")} · ${C.fmt(rel.maiorDia.valor)}` : "";
  const media = md ? `<span class="pd-media" data-y="${((100 * md) / max).toFixed(2)}"><span>média ${C.fmt(md)}</span></span>` : "";
  return `<section class="secao" aria-labelledby="pd-t"><h3 id="pd-t">Gastos por dia</h3>
    <div class="pd" role="img" aria-label="${esc(`Gastos à vista por dia em ${nome}. Maior dia: ${maiorTxt}.${md ? ` Média de ${C.fmt(md)} por dia.` : ""}`)}">
      <div class="pd-barras" aria-hidden="true">${barras}${media}</div></div>
    <p class="pd-nota">Dia que mais gastou: <span class="dd-num">${maiorTxt}</span></p>${md ? `<p class="leg">Média de ${C.fmt(md)} por dia até ${fase === "atual" ? "hoje" : "o fim do mês"}</p>` : ""}</section>`;
}
function cresceuDe(rc) {
  if (!rc.comp) return undefined;
  const rk = C.rankingCategorias(rc.itens, rc.comp.itens);
  if (!rk.some(r => r.novo || r.delta !== null)) return undefined;
  const top = rk.map(r => ({ r, d: r.novo ? r.total : r.delta || 0 })).filter(x => x.d > 0).sort((a, b) => b.d - a.d || cmp(a.r.cat, b.r.cat))[0];
  return top ? { c: catDe(top.r.cat, "despesa"), delta: top.d, novo: top.r.novo, rotulo: rc.comp.rotulo } : null;
}
function destaquesHtml(rel, M, cresceu) {
  const nome = C.nomeMes(M);
  const top = rel.topGastos.length ? `<ul class="mini-lista">${rel.topGastos.map(l => {
    const c = catDe(l.cat, "despesa");
    return `<li>${icoCat(c)}<span class="item-txt"><span class="item-t">${esc(l.desc || c.nome)}</span><span class="leg">${esc(`${C.rotuloDia(l.data, S.hoje)} · ${c.nome}`)}</span></span><span class="valor">${C.fmt(l.valor)}</span></li>`;
  }).join("")}</ul>` : `<p class="leg">Nenhum gasto lançado em ${nome}.</p>`;
  const cr = cresceu === undefined ? "" : `<p class="sub-t">Categoria que mais cresceu</p>` + (cresceu
    ? `<ul class="mini-lista"><li>${icoCat(cresceu.c)}<span class="item-txt"><span class="item-t">${esc(cresceu.c.nome)}</span><span class="leg">${esc(cresceu.novo ? `nova ${cresceu.rotulo}` : cresceu.rotulo)}</span></span><span class="valor alerta">+${C.fmt(cresceu.delta)}</span></li></ul>`
    : `<p class="leg">Nenhuma categoria cresceu contra o mês anterior.</p>`);
  return `<section class="secao" aria-labelledby="dest-t"><h3 id="dest-t">Destaques</h3><p class="sub-t">Maiores gastos</p>${top}${cr}
    <div class="linha-info"><span>Lançamentos no mês</span><span class="valor" id="rel-n">${rel.nLancamentos}</span></div></section>`;
}
function repetidasHtml(itens) {
  // Compras que se repetem (decisão do orquestrador): 5 itens com n ≥ 2 de maior total, no filtro atual.
  // Nunca esconde um item por coincidir com o total da categoria: aqui a repetição mostra frequência.
  const rep = C.agruparItens(itens).filter(i => i.n >= 2).slice(0, 5);
  return secao("Compras que se repetem", rep.length
    ? `<ul class="resumo">${rep.map(i => `<li><span class="pesa-d"><span class="item-t">${esc(i.desc)}</span><span class="pesa-n"> · ${i.n}×</span></span><span class="valor">${C.fmt(i.total)}</span></li>`).join("")}</ul>`
    : `<p class="leg">Use sempre a mesma descrição (ex.: Pão) para ver o que você compra com frequência.</p>`, ' id="repetidas"');
}
function contasHtml(rel, M, fase) {
  const nome = C.nomeMes(M), info = (rot, v, id = "") => `<div class="linha-info"><span>${rot}</span><span class="valor"${id ? ` id="${id}"` : ""}>${v}</span></div>`;
  const fx = rel.fixasTotal
    ? info("Contas fixas", `${rel.fixasPagas} de ${rel.fixasTotal} pagas`, "rel-pagas")
      + `<span class="barra fina" aria-hidden="true"><i data-w="${((100 * rel.fixasPagas) / rel.fixasTotal).toFixed(2)}"></i></span>`
      + (rel.pendentes.length ? `<ul class="mini-lista pendentes">${rel.pendentes.map(i => `<li>${icoCat(catDe(i.cat, "despesa"))}<span class="item-txt"><span class="item-t">${esc(i.desc)}</span><span class="leg${i.vencida ? " alerta" : ""}">${i.rotulo}</span></span><span class="valor">${C.fmt(i.valor)}</span></li>`).join("")}</ul>` : "")
    : `<p class="leg">Nenhuma conta fixa em ${nome}.</p>`;
  const term = rel.terminando.map(t => `${esc(t.desc || "Parcelamento")} (${t.k}/${t.n})`).join(", ");
  return `<section class="secao" aria-labelledby="cp-t"><h3 id="cp-t">Contas e parcelas</h3>${fx}
    ${info("Parcelas do mês", C.fmt(rel.parcelas), "rel-parcelas")}${term ? info(fase === "atual" ? "Terminam este mês" : `Terminam em ${nome}`, term, "rel-terminando") : ""}
    ${info("Ainda falta pagar de parcelas", C.fmt(rel.aPagarParcelas), "rel-apagar")}</section>`;
}
// v2.2: faturas com vencimento no mês do relatório (visão de caixa). Usa os lançamentos de M−2 a M, os mesmos meses
// que a evolução já lê; some quando nenhum cartão tem fatura com valor nesse mês.
function faturasRelHtml(M) {
  if (!S.cartoes.length) return "";
  const r = lancsDosMeses(mesesFatura(M));
  if (r.carregando) return "";
  const fs = S.cartoes.map(k => ({ k, f: C.faturaDoCartao(k, r.dados, M, S.hoje) })).filter(x => x.f && x.f.total > 0);
  if (!fs.length) return "";
  // Antes da última fechada o app não cobra pagamento (Contas e Início também não): "Venceu", sem o alarme de vencida
  const st = (k, f) => (f.status === "vencida" && f.M < C.addMonths(C.faturaDe(S.hoje, k), -1) ? "antiga" : f.status);
  const lis = fs.map(({ k, f }) => `<li><span class="cc-mini" data-cor="${esc(k.cor)}" aria-hidden="true"></span><span class="item-txt"><span class="item-t">${esc(k.nome)}</span>
    <span class="leg">vence ${ddmm(f.vence)} · ${statusHtml(st(k, f))}</span></span><span class="valor">${C.fmt(f.total)}</span></li>`).join("");
  const total = fs.reduce((s, x) => s + x.f.total, 0);
  return `<section class="secao" id="rel-faturas" aria-labelledby="relfat-t"><h3 id="relfat-t">Faturas que vencem em ${esc(C.nomeMes(M))}</h3><ul class="mini-lista">${lis}</ul>
    ${fs.length > 1 ? `<div class="linha-info"><span>Total</span><span class="valor">${C.fmt(total)}</span></div>` : ""}${r.falhou ? `<p class="leg">Sem conexão: algumas compras podem faltar.</p>` : ""}</section>`;
}
function quemHtml(rel) {
  if (rel.porPessoa.length < 2) return ""; // some quando só uma pessoa lançou
  const ordem = identidade.casal ? ["p1", "p2"].map(id => rel.porPessoa.find(x => x.id === id)).filter(Boolean) : [];
  const lista = ordem.concat(rel.porPessoa.filter(x => !ordem.includes(x))), total = lista.reduce((s, x) => s + x.valor, 0);
  const cls = i => `f-g${(i % 4) + 1}`, nome = id => nomeCSV(id) || "Outra pessoa";
  const desc = lista.map(x => `${nome(x.id)} ${C.fmt(x.valor)}`).join(", ");
  return `<section class="secao" id="quem" aria-labelledby="quem-t"><h3 id="quem-t">Quem gastou</h3>
    <div class="divisao" role="img" aria-label="${esc(`Gastos lançados no mês: ${desc}`)}">${lista.map((x, i) => `<i class="${cls(i)}" data-p="${x.valor}"></i>`).join("")}</div>
    <ul class="legenda duas">${lista.map((x, i) => `<li><i class="${cls(i)}"></i><b>${esc(nome(x.id))}</b><span>${C.fmt(x.valor)} · ${esc(pctTxt(C.pct(x.valor, total), x.valor))}</span></li>`).join("")}</ul>
    <p class="leg">Gastos lançados no mês, por quem lançou (sem fixas e parcelas).</p></section>`;
}
function destaqueDiaHtml(rd, totalTela, nome, atual) {
  const abre = `<section class="card destaque" aria-labelledby="dd-an-t"><h3 id="dd-an-t">Dia a dia</h3>`;
  if (!rd.total) return `${abre}<p class="leg">Nenhum gasto do dia a dia em ${nome}${atual ? " ainda" : ""}.</p></section>`;
  // Total igual ao da linha do título (filtro "Dia a dia" ou mês só com gastos do dia a dia): não repete o número (§7)
  const topo = rd.total === totalTela ? "" : `<p class="v32">${C.fmt(rd.total)}</p><p class="leg">${rd.n} ${rd.n === 1 ? "compra" : "compras"}</p>`;
  const li = (rot, v) => `<li><span>${rot}</span><span class="valor">${v}</span></li>`;
  return `${abre}${topo}<ul class="resumo">${li("Média por dia", C.fmt(rd.mediaDia))}${li("Dos gastos do mês", esc(pctTxt(rd.pctDoMes, rd.total)))}</ul>`
    + `${rd.projecao != null ? `<p class="dd-proj">No ritmo atual, fecha o mês em <span class="nw">~${C.fmt(rd.projecao)}</span></p>` : ""}</section>`;
}
// Toque numa categoria do relatório: abre o extrato filtrado (no desktop, o Painel com o extrato ao lado)
function analiseParaExtrato(cat) {
  S.filtros = { texto: "", tipo: "todos", cat, quem: "" };
  $("#busca").value = "";
  irPara("extrato");
}

// Extrato. sinal: "+" (receita, em --pos), "−" (gasto) ou "" (sem sinal, ex.: Fixas e parcelas)
function linhaItem(ref, cat, titulo, sub, valor, sinal, leitura) {
  const v = valor == null ? "" : `<span class="valor${sinal === "+" ? " rec" : ""}">${sinal}${C.fmt(valor)}</span>`;
  const dentro = `${icoCat(cat)}<span class="item-txt"><span class="item-t">${esc(titulo)}</span>${sub ? `<span class="leg">${esc(sub)}</span>` : ""}</span>${v}`;
  return leitura ? `<div class="item">${dentro}</div>` : `<button type="button" class="item" data-item="${esc(ref)}">${dentro}</button>`;
}
function checkPago(i, leitura) {
  const rot = i.tipo === "receita" ? "Recebido" : "Pago";
  return `<label class="check"><input type="checkbox" data-pago="${esc(i.id)}"${i.pago ? " checked" : ""}${leitura ? " disabled" : ""} aria-label="${rot}: ${esc(i.desc)}"><span>${rot}</span></label>`;
}
let assinCat = "", assinQuem = "";
function renderFiltros() {
  const f = S.filtros;
  for (const b of $$("[data-ftipo]")) b.setAttribute("aria-pressed", String(b.dataset.ftipo === f.tipo));
  const busca = $("#busca");
  if (document.activeElement !== busca && busca.value !== f.texto) busca.value = f.texto;
  const grupo = (tipo, rot) => `<optgroup label="${rot}">${S.cats.filter(c => c.tipo === tipo && (!c.arquivada || c.id === f.cat)).map(c => `<option value="${esc(c.id)}">${esc(c.nome)}</option>`).join("")}</optgroup>`;
  const html = `<option value="">Todas as categorias</option>${grupo("despesa", "Gastos")}${grupo("receita", "Receitas")}`;
  const sel = $("#filtro-cat");
  if (html !== assinCat) { sel.innerHTML = html; assinCat = html; }
  sel.value = f.cat;
  const caixa = $("#filtro-quem");
  let ops;
  if (identidade.casal) {
    const P = identidade.pessoas();
    ops = [["", "Todos"], ["p1", P.p1], ["p2", P.p2]];
  } else {
    if (!S.user || !S.meuId) { caixa.hidden = true; return; }
    const outros = new Set();
    for (const x of [].concat(S.meses.get(S.mesExibido) || [], S.recorrentes, S.parcelamentos)) if (x.criadoPor && x.criadoPor !== S.meuId) outros.add(x.criadoPor);
    if (f.quem && f.quem !== "eu") outros.add(f.quem);
    ops = [["", "Todos"], ["eu", "Você"], ...[...outros].map(id => [id, nomeDe(id)])];
  }
  caixa.hidden = false;
  const quem = ops.map(([v, t]) => `<button type="button" data-fquem="${esc(v)}" aria-pressed="${f.quem === v}">${esc(t)}</button>`).join("");
  if (quem !== assinQuem) { $("#quem-ops").innerHTML = quem; assinQuem = quem; }
}
function renderExtrato() {
  const M = S.mesExibido, lancs = S.meses.get(M), corpo = $("#extrato-corpo");
  renderFiltros();
  if (!S.pronto || !lancs) { corpo.innerHTML = `<p class="leg vazio">Carregando…</p>`; return; }
  const f = S.filtros, leitura = emLeitura();
  // Categoria sem cadastro aparece e filtra como "Outros", igual ao Início e à Análise (o toque na Análise filtra por "outros")
  const comCat = l => l.map(i => { const c = catDe(i.cat, i.tipo); return { ...i, cat: c.id, catNome: c.nome }; });
  const L = C.filtrarItens(comCat(lancs), f, S.meuId);
  const FX = C.filtrarItens(comCat(C.itensFixas(S.recorrentes, M)), f, S.meuId);
  const PC = C.filtrarItens(comCat(C.itensParcelas(S.parcelamentos, M)), f, S.meuId);
  const filtrando = !!(f.texto.trim() || f.tipo !== "todos" || f.cat || f.quem);
  if (filtrando && !L.length && !FX.length && !PC.length) {
    corpo.innerHTML = `<div class="vazio"><p>Nada encontrado com esses filtros.</p><button type="button" class="btn-sec" data-acao="limpar-filtros">Limpar filtros</button></div>`;
    return;
  }
  const meta = i => [i.catNome, i.forma === "credito" && cartaoDe(i.cartao) ? `Crédito ${cartaoDe(i.cartao).nome}` : nomeForma(i.forma), nomeDe(i.criadoPor)].filter(Boolean).join(" · ");
  let h = "";
  if (!lancs.length) {
    h += secao("Lançamentos", `<div class="vazio"><p>Nada lançado em ${C.nomeMes(M)}.</p>${leitura ? "" : `<button type="button" class="btn-sec" data-acao="lancar">Lançar gasto</button>`}</div>`);
  } else if (L.length) {
    h += secao("Lançamentos", C.agruparPorDia(L, S.hoje).map(g => `<div class="dia"><h4><span>${g.rotulo}</span>${g.itens.filter(i => i.tipo === "despesa").length > 1 ? `<span class="valor">${C.fmt(g.total)}</span>` : ""}</h4>
      <ul class="lista">${g.itens.map(i => `<li>${linhaItem("lanc:" + i.id, catDe(i.cat, i.tipo), i.desc || i.catNome, meta(i), i.valor, i.tipo === "receita" ? "+" : "−", leitura)}</li>`).join("")}</ul></div>`).join(""));
  }
  if (FX.length) {
    h += secao("Fixas do mês", `<ul class="lista">${FX.map(i => `<li>${linhaItem("fixa:" + i.id, catDe(i.cat, i.tipo), i.desc, [`dia ${i.dia}`, i.ajustado ? "ajustado" : ""].filter(Boolean).join(" · "), i.valor, i.tipo === "receita" ? "+" : "−", leitura)}${checkPago(i, leitura)}</li>`).join("")}</ul>`);
  }
  if (PC.length) {
    h += secao("Parcelas", `<ul class="lista">${PC.map(i => `<li>${linhaItem("parc:" + i.id, catDe(i.cat, "despesa"), i.desc || i.catNome, `Parcela ${i.k}/${i.n}`, i.valor, "−", leitura)}</li>`).join("")}</ul>`);
  }
  corpo.innerHTML = h;
  pintarEstilos(corpo);
}

// Fixas e parcelas
function renderFixas() {
  const corpo = $("#fixas-corpo"), aba = S.contasAba;
  // v2.2: "Contas" com o segmentado Fixas · Parcelas · Cartões (o conteúdo de fixas e parcelas é o de antes)
  for (const b of $$("#contas-seg [data-conta]")) b.setAttribute("aria-pressed", String(b.dataset.conta === aba));
  if (!S.pronto) { corpo.innerHTML = `<p class="leg vazio">Carregando…</p>`; return; }
  if (aba === "cartoes") return renderCartoes(corpo);
  const M = S.mesExibido, leitura = emLeitura(), fx = C.itensFixas(S.recorrentes, M);
  const grupo = (tipo, titulo, botao, acao) => {
    const it = fx.filter(i => i.tipo === tipo), total = it.reduce((s, i) => s + i.valor, 0);
    const linhas = it.map(i => `<li>${linhaItem("fixa:" + i.id, catDe(i.cat, tipo), i.desc, [`dia ${i.dia}`, nomeForma(i.forma), i.ajustado ? "ajustado" : ""].filter(Boolean).join(" · "), i.valor, "", leitura)}${checkPago(i, leitura)}</li>`).join("");
    return `<section class="secao"><div class="secao-topo"><h3>${titulo}</h3>${it.length ? `<span class="valor">${C.fmt(total)}</span>` : ""}</div>
      ${it.length ? `<ul class="lista">${linhas}</ul>` : `<p class="leg">Nada em ${C.nomeMes(M)}.</p>`}${leitura ? "" : `<button type="button" class="btn-sec" data-acao="${acao}">${botao}</button>`}</section>`;
  };
  const parcs = S.parcelamentos.map(p => ({ p, pr: C.progresso(p, M) })).filter(x => x.pr);
  const ativos = parcs.filter(x => x.pr.estado === "ativo");
  const linhaParc = ({ p, pr }) => {
    const c = catDe(p.cat, "despesa");
    const dentro = `${icoCat(c)}<span class="item-txt"><span class="item-t">${esc(p.desc || c.nome)}</span>
      <span class="leg">${pr.k}/${pr.n} · ${C.fmt(pr.valorMes)} por mês</span><span class="leg">Falta ${C.fmt(pr.falta)} · até ${C.mesCurto(pr.fim)}</span>
      <span class="barra fina" aria-hidden="true"><i data-w="${((100 * pr.k) / pr.n).toFixed(2)}"></i></span></span>`;
    return `<li class="parc">${leitura ? `<div class="item">${dentro}</div>` : `<button type="button" class="item" data-item="parc:${esc(p.id)}">${dentro}</button>`}</li>`;
  };
  const fora = aba === "fixas"
    ? S.recorrentes.filter(r => !C.ativaEm(r, M)).map(r => linhaItem("fixa:" + r.id, catDe(r.cat, r.tipo), r.desc, M < r.inicio ? `Começa em ${C.rotuloMes(r.inicio)}` : `Encerrada em ${C.rotuloMes(r.fim)}`, null, "", leitura))
    : parcs.filter(x => x.pr.estado !== "ativo").map(({ p, pr }) => linhaItem("parc:" + p.id, catDe(p.cat, "despesa"), p.desc || catDe(p.cat, "despesa").nome, pr.estado === "futuro" ? `Começa em ${C.rotuloMes(p.inicio)}` : `Terminou em ${C.rotuloMes(pr.fim)}`, null, "", leitura));
  const aberto = $(`#fixas-corpo details.fora[data-aba="${aba}"][open]`) ? " open" : "";
  corpo.innerHTML = (aba === "fixas" ? grupo("receita", "Renda fixa", "Nova renda fixa", "nova-renda") + grupo("despesa", "Contas fixas", "Nova conta fixa", "nova-conta")
    : `<section class="secao"><h3>Parcelamentos</h3>${ativos.length ? `<ul class="lista">${ativos.map(linhaParc).join("")}</ul>` : `<p class="leg">Nenhuma parcela em ${C.nomeMes(M)}.</p>`}${leitura ? "" : `<button type="button" class="btn-sec" data-acao="novo-parc">Novo parcelamento</button>`}</section>`)
    + (fora.length ? `<details class="secao fora" data-aba="${aba}"${aberto}><summary>Fora deste mês (${fora.length})</summary><ul class="lista">${fora.map(x => `<li>${x}</li>`).join("")}</ul></details>` : "");
  pintarEstilos(corpo);
}
// Contas → Cartões: um card por cartão (fechada, aberta, próximas e limite), compras sem cartão e arquivados
function renderCartoes(corpo) {
  const ativos = cartoesAtivos(), arq = S.cartoes.filter(k => k.arquivado), leitura = emLeitura();
  const novo = leitura ? "" : `<button type="button" class="btn-sec" data-acao="cartao-novo" id="cartao-novo">Cadastrar cartão</button>`;
  let h;
  if (!ativos.length) {
    h = `<section class="secao vazio-cc"><h3>Cartões</h3><p class="leg">Cadastre seus cartões para ver as faturas fechadas, a aberta e o que já está comprometido nos próximos meses.</p>${novo}</section>`;
  } else {
    const info = infoCartoes();
    // v2.3: importar a fatura em PDF (no modo leitura, desabilitado)
    h = (iaDisponivel() ? `<div class="cc-imp"><button type="button" class="btn-pilula" data-acao="importar" id="importar-fatura"${leitura ? " disabled" : ""}>${ic("i-importar")}Importar fatura (PDF)</button></div>` : "")
      + `<div class="cc-lista">${ativos.map(k => blocoCartao(k, info.porId.get(k.id), leitura)).join("")}</div>`
      + (info.carregando ? `<p class="leg cc-aviso" role="status">Carregando as compras dos últimos meses…</p>` : info.falhou ? `<p class="leg cc-aviso">Sem conexão: algumas compras dos meses anteriores podem faltar.</p>` : "")
      + (novo ? `<div class="cc-acoes">${novo}</div>` : "")
      + semCartaoHtml(info, ativos, leitura);
  }
  const aberto = $("#fixas-corpo details.cc-arq[open]") ? " open" : "";
  if (arq.length) {
    h += `<details class="secao cc-arq"${aberto}><summary>Arquivados (${arq.length})</summary><ul class="lista">${arq.map(k => `<li><span class="cat-nome"><span class="cc-mini" data-cor="${esc(k.cor)}" aria-hidden="true"></span><span class="item-t">${esc(k.nome)}</span></span>${leitura ? "" : `<button type="button" class="btn-link" data-acao="cartao-restaurar" data-cartao-id="${esc(k.id)}">Restaurar</button>`}</li>`).join("")}</ul></details>`;
  }
  corpo.innerHTML = h;
  pintarEstilos(corpo);
}
// Face do cartão (cor, nome, dono e dias); botao: abre o detalhe
function faceCartao(k, botao) {
  const dentro = `<span class="cc-topo"><span class="cc-nome">${esc(k.nome)}</span><i class="cc-chip" aria-hidden="true"></i></span>
    <span class="cc-dono">${esc(donoTxt(k))}</span><span class="cc-dias">fecha dia ${k.fechamento} · vence dia ${k.vencimento}</span>`;
  return botao ? `<button type="button" class="cc" id="cc-${esc(k.id)}" data-acao="cartao-abrir" data-cartao-id="${esc(k.id)}" data-cor="${esc(k.cor)}" aria-label="${esc(`${k.nome}, ${donoTxt(k)}: fecha dia ${k.fechamento}, vence dia ${k.vencimento}. Ver faturas`)}">${dentro}</button>`
    : `<div class="cc" data-cor="${esc(k.cor)}">${dentro}</div>`;
}
// Linha da fatura fechada (paga, a pagar ou vencida), com "Marcar como paga" quando cabe
function linhaFechada(k, f, leitura, onde, sufixo = "") {
  if (!f || f.total <= 0) return "";
  const btn = leitura ? "" : `<button type="button" class="btn-sec" data-acao="fatura-paga" data-cartao-id="${esc(k.id)}" data-m="${esc(f.M)}" id="${onde}-pagar-${esc(k.id)}${esc(sufixo)}">Marcar como paga</button>`;
  if (f.status === "paga") return `<div class="cc-fat"><p><span class="cc-st ok">Paga</span> ·<span class="dd-num">${C.fmt(f.total)}</span> · venceu ${ddmm(f.vence)}</p></div>`;
  if (f.status === "vencida") return `<div class="cc-fat"><p class="alerta"><span class="cc-st">Vencida em ${ddmm(f.vence)}</span> · <span class="nw">${C.fmt(f.total)}</span></p>${btn}</div>`;
  return `<div class="cc-fat"><p><span class="cc-st">Fechada</span> · <span class="dd-num">${C.fmt(f.total)}</span> · vence ${ddmm(f.vence)}</p>${btn}</div>`;
}
function limiteHtml(k, r) {
  if (!r || r.limite == null) return "";
  const livre = r.limiteLivre, w = Math.min(100, (100 * r.limiteUsado) / r.limite);
  return `<p class="leg"><span class="nw">Limite: ${fmtLimite(r.limite)}</span> · <span class="nw">usado ${C.fmt(r.limiteUsado)}</span> · ${livre >= 0 ? `<span class="nw">livre ${C.fmt(livre)}</span>` : `<span class="nw alerta">acima do limite em ${C.fmt(-livre)}</span>`}</p>
    <span class="barra" aria-hidden="true"><i data-cor="${esc(livre >= 0 ? k.cor : "#e11d48")}" data-w="${w.toFixed(2)}"></i></span>`;
}
function blocoCartao(k, r, leitura) {
  if (!r) return "";
  const a = r.aberta;
  return `<article class="cc-bloco" aria-label="${esc(`Cartão ${k.nome}`)}">${faceCartao(k, true)}<div class="cc-info">
    ${r.fechadas.map(f => (f === r.fechada ? linhaFechada(k, f, leitura, "cc") : f.status === "paga" ? "" : linhaFechada(k, f, leitura, "cc", "-" + f.M))).join("")}
    <div class="cc-fat"><p><span class="cc-st">Aberta</span> · <span class="dd-num">${C.fmt(a.total)}</span> · fecha ${ddmm(a.fecha)}</p></div>
    ${r.proximas > 0 ? `<p>Próximas faturas: <span class="dd-num">${C.fmt(r.proximas)}</span> já comprometidos</p>` : ""}
    ${r.limite != null ? `<div class="cc-lim">${limiteHtml(k, r)}</div>` : ""}</div></article>`;
}
// "Compras no crédito sem cartão (N)": atribuir um por um ou todos; some com 0 itens
const refSC = i => `${i.tipo}|${i.M || ""}|${i.id}`;
function itensSemCartao(info) { return C.creditoSemCartao(info.dados, S.mesAtual, new Set(S.cartoes.map(k => k.id))); }
function semCartaoHtml(info, ativos, leitura) {
  const itens = itensSemCartao(info);
  if (!itens.length) return "";
  const ops = ph => `<option value="">${ph}</option>${ativos.map(k => `<option value="${esc(k.id)}">${esc(k.nome)}</option>`).join("")}`;
  const sub = i => (i.tipo === "lanc" ? `${C.rotuloDia(i.data, S.hoje)} · ${C.fmt(i.valor)}` : i.tipo === "parc" ? `Parcelado em ${i.n}x · ${C.fmt(i.valor)}` : `Fixa · dia ${i.dia} · ${C.fmt(i.valor)}`);
  const lis = itens.map(i => {
    const c = catDe(i.cat, "despesa"), nome = i.desc || c.nome;
    return `<li>${icoCat(c)}<span class="item-txt"><span class="item-t">${esc(nome)}</span><span class="leg">${esc(sub(i))}</span></span>${leitura ? "" : `<select class="sc-sel" data-atribuir="${esc(refSC(i))}" aria-label="${esc(`Atribuir ${nome} a um cartão`)}">${ops("Atribuir a…")}</select>`}</li>`;
  }).join("");
  const todos = leitura || itens.length < 2 ? "" : `<select class="sc-sel" data-atribuir="todos" id="atribuir-todos" aria-label="Atribuir todas a um cartão">${ops("Todas para…")}</select>`;
  return `<section class="secao" id="sem-cartao" aria-labelledby="sc-t"><div class="secao-topo"><h3 id="sc-t">Compras no crédito sem cartão (${itens.length})</h3>${todos}</div>
    <p class="leg">Escolha o cartão de cada uma para ela entrar na fatura certa.</p><ul class="sc-lista">${lis}</ul></section>`;
}

// Ajustes
let metaSujo = false, metaCampo = null;
function renderAjustes() {
  const leitura = emLeitura(), inp = $("#meta-valor");
  if (document.activeElement !== inp && !metaSujo) metaCampo.set(S.config.metaEconomia);
  inp.disabled = leitura;
  $("#meta-salvar").hidden = leitura;
  renderCats();
  renderExportar();
  renderCasal(leitura);
  renderSeguranca();
  $("#versao").textContent = `Versão ${VERSAO}`;
  $("#rodape").textContent = S.modo === "local" ? "Sobra · modo local" : S.fb ? "Sobra · sincronizado entre os aparelhos" : "Sobra · sincronizado pelo Claude";
}
function renderCasal(leitura) {
  const casal = identidade.casal;
  $("#dois").hidden = S.modo === "local";
  $("#dois-txt").textContent = casal ? TXT_DOIS.site : TXT_DOIS.claude;
  $("#casal").hidden = !casal;
  $("#conta").hidden = !S.fb;
  if (S.fb) $("#conta-email").textContent = S.fb.email ? `Conectado como ${S.fb.email}` : "Conectado";
  if (!casal) return;
  const P = identidade.pessoas();
  $("#casal-nomes").innerHTML = ["p1", "p2"].map(k => `<li><span>${esc(P[k])}</span></li>`).join("");
  $("#pessoas-editar").hidden = leitura;
  $("#aparelho-txt").textContent = S.meuId ? `Este aparelho é de: ${identidade.nomePessoa(S.meuId)}` : "Este aparelho ainda não tem dono";
  $("#pessoa-trocar").textContent = S.meuId ? "Trocar" : "Escolher";
}
function renderCats() {
  const tipo = S.catTipo, leitura = emLeitura();
  for (const b of $$("#cat-tipo [data-v]")) b.setAttribute("aria-pressed", String(b.dataset.v === tipo));
  const li = (c, arq) => `<li><span class="cat-nome">${icoCat(c)}<span class="item-t">${esc(c.nome)}</span>${c.grupo === "dia" ? `<span class="leg">Dia a dia</span>` : ""}</span>${leitura ? "" : arq
    ? `<button type="button" class="btn-link" data-acao="cat-restaurar" data-cat-id="${esc(c.id)}">Restaurar</button>`
    : `<span class="acoes-li"><button type="button" class="btn-link" data-acao="cat-renomear" data-cat-id="${esc(c.id)}">${c.tipo === "despesa" ? "Editar" : "Renomear"}</button>${c.id === "outros" || c.id === "outros_receita" ? "" : `<button type="button" class="btn-link" data-acao="cat-arquivar" data-cat-id="${esc(c.id)}">Arquivar</button>`}</span>`}</li>`;
  const ativas = S.cats.filter(c => c.tipo === tipo && !c.arquivada), arq = S.cats.filter(c => c.tipo === tipo && c.arquivada);
  const box = $("#cats-corpo"), aberto = $("details[open]", box) ? " open" : "";
  box.innerHTML = `<ul class="lista">${ativas.map(c => li(c, false)).join("")}</ul>`
    + (arq.length ? `<details${aberto}><summary>Arquivadas (${arq.length})</summary><ul class="lista">${arq.map(c => li(c, true)).join("")}</ul></details>` : "")
    + (leitura ? "" : `<button type="button" class="btn-sec" data-acao="cat-nova">Nova categoria</button>`);
  pintarEstilos(box);
}
function renderExportar() {
  const M = S.mesExibido, nome = C.nomeMes(M), dl = !!S.dl, b = S.backup, tem = S.meses.has(M);
  // Site: download direto (Blob) com "Copiar" ao lado como alternativa
  const copia = (acao, rot, on) => (S.dl && S.dl.local ? `<button type="button" class="btn-link" data-acao="${acao}" aria-label="${rot}"${on ? "" : " disabled"}>Copiar</button>` : "");
  const par = (a, b2) => (b2 ? `<div class="acoes">${a}${b2}</div>` : a);
  const csv = par(`<button type="button" class="btn-sec" data-acao="csv"${tem ? "" : " disabled"}>${dl ? `CSV de ${nome}` : `Copiar CSV de ${nome}`}</button>`, copia("csv-copiar", `Copiar CSV de ${nome}`, tem));
  const backup = b && b.estado === "preparando" ? `<button type="button" class="btn-sec" disabled>Preparando backup… ${b.feito} de ${b.total} meses</button>`
    : b && b.estado === "pronto" ? par(`<button type="button" class="btn-prim" data-acao="backup-entregar">${dl ? "Baixar backup (JSON)" : "Copiar backup"}</button>`, copia("backup-copiar", "Copiar backup", true))
    : `<button type="button" class="btn-sec" data-acao="backup-preparar"${S.db ? "" : " disabled"}>Preparar backup (JSON)</button>`;
  // v2.4: lembrete (nunca ou há mais de 30 dias) e restaurar backup
  const l = S.db && S.pronto && !(b && b.estado === "pronto") ? C.lembreteBackup(S.config.ultimoBackup, S.hoje) : null;
  const aviso = l && l.atrasado ? `<p class="leg alerta bk-aviso" id="bk-aviso">${l.dias == null ? "Nenhum backup feito ainda" : `Último backup há ${l.dias} dias`} · <button type="button" class="btn-link" data-acao="backup-preparar">Fazer agora</button></p>` : "";
  const restaurar = S.db && !emLeitura() ? `<button type="button" class="btn-sec" data-acao="restaurar" id="btn-restaurar">Restaurar backup (JSON)</button>` : "";
  $("#exportar-corpo").innerHTML = aviso + csv + backup + restaurar;
}

// Componentes das folhas
function seg(nome, opcoes, atual, rotulo) {
  return `<div class="seg" role="group" aria-label="${esc(rotulo)}" data-seg="${nome}">${opcoes.map(([v, t]) => `<button type="button" data-v="${esc(v)}" aria-pressed="${v === atual}">${esc(t)}</button>`).join("")}</div>`;
}
function ligarSeg(raiz, nome, aoMudar) {
  const g = $(`[data-seg="${nome}"]`, raiz);
  g.addEventListener("click", e => {
    const b = e.target.closest("button[data-v]");
    if (!b || b.disabled) return;
    for (const x of $$("button", g)) x.setAttribute("aria-pressed", String(x === b));
    aoMudar(b.dataset.v);
  });
}
function chipsCat(tipo, sel, aberto) {
  const rank = C.rankCategorias(todosLancs(), tipo, catsAtivas(tipo));
  let lista = aberto ? rank : rank.slice(0, 6);
  if (sel && !lista.some(c => c.id === sel)) { const c = S.cats.find(x => x.id === sel && x.tipo === tipo); if (c) lista = lista.concat(c); }
  const chip = c => `<button type="button" class="chip" data-cat="${esc(c.id)}" aria-pressed="${c.id === sel}">${icoCat(c, true)}${esc(c.nome)}</button>`;
  // "Mais": os 6 atalhos continuam no topo; o resto vem em dois grupos com subtítulo
  const resto = aberto ? lista.slice(6) : [], dia = resto.filter(c => c.grupo === "dia");
  if (dia.length) {
    const outras = resto.filter(c => c.grupo !== "dia");
    return lista.slice(0, 6).map(chip).join("") + `<p class="chips-sub">Dia a dia</p>${dia.map(chip).join("")}`
      + (outras.length ? `<p class="chips-sub">Outras</p>${outras.map(chip).join("")}` : "");
  }
  return lista.map(chip).join("") + (!aberto && rank.length > lista.length ? `<button type="button" class="chip chip-mais" data-mais>Mais</button>` : "");
}
function ligarCats(box, F, tipo) {
  const pintar = () => { box.innerHTML = chipsCat(tipo(), F.cat, F.aberto); pintarEstilos(box); };
  box.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.hasAttribute("data-mais")) {
      F.aberto = true;
      pintar();
      const prox = $$("[data-cat]", box)[6];
      if (prox) prox.focus();
      return;
    }
    F.cat = b.dataset.cat;
    for (const x of $$("[data-cat]", box)) x.setAttribute("aria-pressed", String(x === b));
    limparErro(FOLHA && FOLHA.el, "cat");
  });
  pintar();
  return pintar;
}
const formasChips = sel => Object.entries(C.FORMAS).map(([v, t]) => `<button type="button" class="chip" data-forma="${v}" aria-pressed="${v === sel}">${t}</button>`).join("");
function ligarFormas(box, F, opcional, aoMudar) {
  box.addEventListener("click", e => {
    const b = e.target.closest("[data-forma]");
    if (!b) return;
    F.forma = opcional && F.forma === b.dataset.forma ? null : b.dataset.forma;
    for (const x of $$("[data-forma]", box)) x.setAttribute("aria-pressed", String(x.dataset.forma === F.forma));
    limparErro(FOLHA && FOLHA.el, "forma");
    if (aoMudar) aoMudar(F.forma);
  });
}
// v2.2: com Crédito, os chips dos cartões ativos (o do item continua, mesmo arquivado) e a dica da fatura.
// p = prefixo dos ids; visivel() diz se o bloco aparece; dica(k) devolve o texto para o cartão escolhido.
const blocoCartaoHtml = p => `<div class="bloco-cc" id="${p}-cc-bloco" hidden><p class="rotulo" id="${p}-r-cc">Cartão</p><div class="chips" id="${p}-cc" role="group" aria-labelledby="${p}-r-cc"></div><p class="leg dica-cc" id="${p}-cc-dica" aria-live="polite"></p></div>`;
function ligarCartaoForm(el, p, F, visivel, dica) {
  const box = $(`#${p}-cc`, el), bloco = $(`#${p}-cc-bloco`, el), dicaEl = $(`#${p}-cc-dica`, el);
  let assin = null;
  const pintar = () => {
    const on = !!visivel();
    bloco.hidden = !on;
    if (!on) return;
    const lista = S.cartoes.filter(k => !k.arquivado || k.id === F.cartao);
    // redesenha só quando a lista muda (a escolha muda só o aria-pressed, sem perder o foco)
    const h = lista.length ? lista.map(k => `<button type="button" class="chip chip-cc" data-cartao="${esc(k.id)}" data-cor="${esc(k.cor)}" aria-pressed="false"><span class="cc-ponto" aria-hidden="true"></span>${esc(k.nome)}</button>`).join("")
      : emLeitura() ? "" : `<button type="button" class="btn-link" data-novo-cartao id="${p}-cc-novo">+ Cadastrar cartão</button>`;
    if (h !== assin) { box.innerHTML = h; pintarEstilos(box); assin = h; }
    for (const b of $$("[data-cartao]", box)) b.setAttribute("aria-pressed", String(b.dataset.cartao === F.cartao));
    const k = cartaoDe(F.cartao);
    dicaEl.textContent = k ? dica(k) || "" : lista.length ? "Escolha o cartão para ver em que fatura a compra cai." : "";
  };
  box.addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b || b.disabled) return;
    if (b.hasAttribute("data-novo-cartao")) return dialogoCartao(null, id => { F.cartao = id; pintar(); });
    F.cartao = F.cartao === b.dataset.cartao ? null : b.dataset.cartao;
    pintar();
  });
  pintar();
  return pintar;
}
const textoFatura = (k, M) => `fatura de ${C.nomeMes(M)} (vence ${ddmm((C.datasFatura(M, k) || {}).vence)})`;
const textoParcFatura = (M1, n) => (Number.isInteger(n) && n >= 2 && n <= 72 ? `1ª parcela na fatura de ${C.nomeMes(M1)} · última em ${C.nomeMes(C.addMonths(M1, n - 1))}` : `1ª parcela na fatura de ${C.nomeMes(M1)}`);
function ligarValor(inp, inicial, aoMudar, zeroVisivel = false) {
  let v = inicial || 0;
  const pintar = () => {
    inp.value = v || zeroVisivel ? C.fmtValor(v) : "";
    if (document.activeElement === inp) { const n = inp.value.length; try { inp.setSelectionRange(n, n); } catch (e) { /* sem seleção */ } }
  };
  inp.addEventListener("input", () => {
    const x = C.mascara(inp.value);
    if (x !== null) v = x;
    pintar();
    aoMudar(v, null);
  });
  inp.addEventListener("paste", e => {
    e.preventDefault();
    const x = C.parseValor(e.clipboardData ? e.clipboardData.getData("text") : "");
    if (x === null) { aoMudar(v, "Valor não reconhecido."); return; }
    v = x;
    pintar();
    aoMudar(v, null);
  });
  pintar();
  return { get: () => v, set: x => { v = x || 0; pintar(); } };
}
const passoHtml = (id, M, travado) => `<div class="passo" id="${id}"${travado ? ' data-travado=""' : ""}><button type="button" class="btn-icone" data-d="-1" aria-label="Mês anterior"${travado ? " disabled" : ""}>${ICO.esq}</button><output aria-live="polite">${esc(C.rotuloMes(M))}</output><button type="button" class="btn-icone" data-d="1" aria-label="Próximo mês"${travado ? " disabled" : ""}>${ICO.dir}</button></div>`;
function ligarPasso(el, M, { min = "2000-01", max = "2099-12", aoMudar } = {}) {
  let v = M;
  const travado = el.hasAttribute("data-travado");
  const pintar = () => {
    $("output", el).textContent = C.rotuloMes(v);
    if (travado) return;
    const [a, b] = $$("[data-d]", el);
    a.disabled = v <= min;
    b.disabled = v >= max;
  };
  el.addEventListener("click", e => {
    const b = e.target.closest("[data-d]");
    if (!b || b.disabled || travado) return;
    const n = C.addMonths(v, +b.dataset.d);
    if (!n || n < min || n > max) return;
    v = n;
    pintar();
    if (aoMudar) aoMudar(v);
  });
  pintar();
  return { get: () => v };
}
function limparErro(raiz, campo) {
  if (!raiz) return;
  const p = $(`#e-${campo}`, raiz);
  if (p) { p.hidden = true; p.textContent = ""; }
  const i = $(`[data-campo="${campo}"]`, raiz);
  if (i) i.removeAttribute("aria-invalid");
}
function limparErros(raiz) {
  for (const p of $$(".erro", raiz)) { p.hidden = true; p.textContent = ""; }
  for (const i of $$("[aria-invalid]", raiz)) i.removeAttribute("aria-invalid");
}
function mostrarErro(raiz, e) {
  const p = $(`#e-${e.campo}`, raiz) || $("#e-geral", raiz);
  if (!p) return;
  p.textContent = e.msg;
  p.hidden = false;
  const i = $(`[data-campo="${e.campo}"]`, raiz);
  if (i) { i.setAttribute("aria-invalid", "true"); i.focus(); }
  if (typeof p.scrollIntoView === "function") p.scrollIntoView({ block: "nearest" });
}
const erroGeral = msg => { if (FOLHA) mostrarErro(FOLHA.el, { campo: "geral", msg }); };
function lancadoPor(l) {
  const d = l.criadoEm ? new Date(l.criadoEm) : null;
  const quando = d && !isNaN(d.getTime()) ? ` em ${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}` : "";
  const quem = nomeDe(l.criadoPor);
  return quem || quando ? `Lançado${quem ? " por " + quem : ""}${quando}` : "";
}
function textoParcelas(v, n, modo, inicio, umAVista) {
  if (!Number.isInteger(n) || !v) return "";
  if (n === 1 && umAVista) return "Com 1 parcela, vira um gasto à vista.";
  const total = C.totalParcelado(v, n, modo), cr = C.cronograma(total, n);
  if (n < 2 || n > 72 || !cr || total < n || total > C.MAX || !C.mesValido(inicio)) return "";
  const parte = cr[0] === cr[1] ? `${n}x de ${C.fmt(cr[1])}` : `${n}x: 1ª de ${C.fmt(cr[0])}, demais ${C.fmt(cr[1])}`;
  return `${parte} · total ${C.fmt(total)} · última em ${C.mesCurto(C.addMonths(inicio, n - 1))}`;
}
const lembrarForma = f => { if (C.FORMAS[f]) { S.forma = f; pref.gravar("sobra.forma", f); } };

// Lançamento (gasto ou receita)
const tituloLanc = F => (F.novo ? (F.tipo === "receita" ? "Nova receita" : "Novo gasto") : F.tipo === "receita" ? "Editar receita" : "Editar gasto");
// pre (só para novo): {cat, valor, desc, forma, hoje, focoSalvar}, vindo dos atalhos e do "Repetir" do Dia a dia
function abrirLancamento(item, tipo = "despesa", pre = null) {
  if (emLeitura()) return;
  const novo = !item, M0 = novo ? null : C.mesDe(item.data), p = novo && pre ? pre : {};
  const F = { novo, item, tipo: novo ? tipo : item.tipo, id: novo ? novoId() : item.id, cat: novo ? (catValida(p.cat, tipo) ? p.cat : null) : item.cat, forma: !novo && item.forma ? item.forma : C.FORMAS[p.forma] ? p.forma : S.forma, cartao: novo ? cartaoPadrao() : item.cartao || null, aberto: false, modo: "total", proximo: false, sug: [] };
  const quem = novo ? "" : lancadoPor(item);
  const dataIni = novo ? (p.hoje || S.mesExibido === S.mesAtual ? S.hoje : S.mesExibido + "-01") : item.data;
  // v2.3: atalho do "+" para importar a fatura do cartão em PDF (só gasto novo, no site, com cartão cadastrado)
  const atalhoImp = novo && iaDisponivel() && cartoesAtivos().length ? `<p class="imp-atalho" id="f-imp"><button type="button" class="btn-link" id="f-importar">${ic("i-importar")}Importar fatura do cartão (PDF)</button></p>` : "";
  const corpo = `${seg("tipo", [["despesa", "Gasto"], ["receita", "Receita"]], F.tipo, "Tipo de lançamento")}${atalhoImp}
    ${novo ? "" : `<p class="leg lancado">${esc(quem)}</p>`}
    <label class="rotulo" for="f-valor">Valor</label>
    <div class="campo-valor"><span aria-hidden="true">R$</span><input id="f-valor" data-campo="valor" inputmode="numeric" autocomplete="off" enterkeyhint="done" placeholder="0,00" aria-describedby="e-valor"></div>
    <p class="erro" id="e-valor" hidden></p>
    <p class="rotulo" id="r-cat">Categoria</p><div class="chips" id="f-cats" role="group" aria-labelledby="r-cat"></div><p class="erro" id="e-cat" hidden></p>
    <label class="rotulo" for="f-desc">Descrição (opcional)</label><input id="f-desc" maxlength="60" placeholder="Ex.: Padaria" autocomplete="off" value="${esc(novo ? p.desc || "" : item.desc)}">
    <div class="chips sug" id="f-sug" aria-label="Sugestões"></div>
    <label class="rotulo" for="f-data">Data</label><input id="f-data" data-campo="data" type="date" min="2000-01-01" max="2099-12-31" value="${esc(dataIni)}"><p class="erro" id="e-data" hidden></p>
    <div id="bloco-forma"><p class="rotulo" id="r-forma">Forma de pagamento</p><div class="chips" id="f-formas" role="group" aria-labelledby="r-forma">${formasChips(F.forma)}</div><p class="erro" id="e-forma" hidden></p>${blocoCartaoHtml("f")}</div>
    ${novo ? `<div id="bloco-parc"><label class="alternar"><input type="checkbox" id="f-parcelado"><span>Parcelado</span></label>
      <div id="parc-op" hidden><label class="rotulo" for="f-n">Número de parcelas</label><input id="f-n" data-campo="n" type="number" inputmode="numeric" min="1" max="72" value="2"><p class="erro" id="e-n" hidden></p>
      <p class="rotulo">O valor é</p>${seg("modo", [["total", "Total"], ["parcela", "Da parcela"]], "total", "O valor é")}
      <p class="rotulo">1ª parcela</p>${seg("quando", [["este", "Este mês"], ["proximo", "Próximo mês"]], "este", "Primeira parcela")}
      <p class="leg resumo-parc" id="parc-resumo" aria-live="polite"></p></div></div>` : ""}
    <p class="erro" id="e-geral" hidden></p>`;
  const el = abrirFolha({
    chave: novo ? "novo:" + F.id : `meses/${M0}/lancamentos/${item.id}`, item: novo ? null : { tipo: "lanc", id: item.id, M: M0 }, lanc: item || null,
    titulo: tituloLanc(F), corpo, aoSalvar: () => salvarLancamento(F),
    rodape: `${novo ? "" : `<button type="button" class="btn-sec perigo" id="btn-excluir">Excluir</button>`}<button type="submit" class="btn-prim" id="btn-salvar">Salvar</button>`,
  });
  const q = s => $(s, el);
  const resumoParc = () => {
    if (!novo) return;
    const M = C.mesDe(q("#f-data").value) || S.mesExibido;
    q("#parc-resumo").textContent = textoParcelas(F.valor.get(), Number(q("#f-n").value), F.modo, F.proximo ? C.addMonths(M, 1) : M, true);
  };
  const pintarSug = () => {
    const t = q("#f-desc").value;
    F.sug = C.sugestoes(todosLancs().concat(S.parcelamentos), t, F.tipo).filter(x => C.normalizar(x.desc) !== C.normalizar(t));
    q("#f-sug").innerHTML = F.sug.map((x, i) => `<button type="button" class="chip" data-sug="${i}">${esc(x.desc)}</button>`).join("");
  };
  const pintarTipo = () => {
    q("#folha-titulo").textContent = tituloLanc(F);
    q("#bloco-forma").hidden = F.tipo !== "despesa";
    if (novo) q("#bloco-parc").hidden = F.tipo !== "despesa";
    if (atalhoImp) q("#f-imp").hidden = F.tipo !== "despesa";
  };
  if (atalhoImp) q("#f-importar").addEventListener("click", () => { fecharFolha(); abrirImportacao(null); });
  F.valor = ligarValor(q("#f-valor"), novo ? p.valor || 0 : item.valor, (v, erro) => {
    if (erro) mostrarErro(el, { campo: "valor", msg: erro }); else limparErro(el, "valor");
    resumoParc();
  });
  const pintarCats = ligarCats(q("#f-cats"), F, () => F.tipo);
  const pintarCC = ligarCartaoForm(el, "f", F, () => F.tipo === "despesa" && F.forma === "credito", k => {
    const M1 = C.faturaDe(q("#f-data").value, k), n = novo ? Number(q("#f-n").value) : 1;
    if (!M1) return "";
    return novo && q("#f-parcelado").checked && n >= 2 ? textoParcFatura(M1, n) : "Vai na " + textoFatura(k, M1);
  });
  FOLHA.repintar = pintarCC;
  ligarFormas(q("#f-formas"), F, false, pintarCC);
  q("#f-data").addEventListener("change", pintarCC);
  ligarSeg(el, "tipo", v => {
    F.tipo = v;
    if (!catValida(F.cat, v)) F.cat = null;
    F.aberto = false;
    pintarCats();
    pintarTipo();
    pintarSug();
    pintarCC();
  });
  q("#f-desc").addEventListener("input", pintarSug);
  q("#f-sug").addEventListener("click", e => {
    const b = e.target.closest("[data-sug]");
    if (!b) return;
    const x = F.sug[+b.dataset.sug];
    q("#f-desc").value = x.desc;
    if (catsAtivas(F.tipo).some(c => c.id === x.cat)) { F.cat = x.cat; pintarCats(); limparErro(el, "cat"); }
    q("#f-sug").innerHTML = "";
  });
  if (novo) {
    q("#f-parcelado").addEventListener("change", () => { q("#parc-op").hidden = !q("#f-parcelado").checked; resumoParc(); pintarCC(); });
    q("#f-n").addEventListener("input", () => { limparErro(el, "n"); resumoParc(); pintarCC(); });
    q("#f-data").addEventListener("change", resumoParc);
    ligarSeg(el, "modo", v => { F.modo = v; resumoParc(); });
    ligarSeg(el, "quando", v => { F.proximo = v === "proximo"; resumoParc(); });
  } else {
    q("#btn-excluir").addEventListener("click", () => excluirLancamento(F));
  }
  pintarTipo();
  q(p.focoSalvar ? "#btn-salvar" : "#f-valor").focus(); // "Repetir": tudo preenchido, Salvar confirma
}
function salvarLancamento(F) {
  const el = FOLHA.el, q = s => $(s, el);
  limparErros(el);
  const tipo = F.tipo, valor = F.valor.get(), data = q("#f-data").value, desc = q("#f-desc").value.trim().slice(0, 60);
  const cat = catValida(F.cat, tipo) ? F.cat : null, forma = tipo === "despesa" ? F.forma : null;
  const parcelado = F.novo && tipo === "despesa" && q("#f-parcelado").checked;
  const n = parcelado ? Number(q("#f-n").value) : 1;
  const e = C.validarLancamento({ tipo, valor, cat, data, forma, parcelado, n, modo: F.modo });
  if (e) return mostrarErro(el, e);
  const M = C.mesDe(data), ts = agoraISO();
  // v2.2: cartão só no crédito; com outra forma grava null
  const cartao = forma === "credito" ? cartaoValido(F.cartao) : null;
  const lembrar = () => { lembrarForma(forma); lembrarCartao(cartao); };
  if (parcelado && n >= 2) {
    const total = C.totalParcelado(valor, n, F.modo), inicio = F.proximo ? C.addMonths(M, 1) : M;
    if (!C.mesValido(inicio)) return mostrarErro(el, { campo: "data", msg: "Data inválida." });
    const path = `parcelamentos/${F.id}`;
    const doc = { desc, cat, data, total, n, inicio, forma, cartao, criadoPor: S.meuId, criadoEm: ts, atualizadoEm: ts };
    return enviar({
      chave: FOLHA.chave, exec: () => escrever(path, "set", doc), naFolha: erroGeral,
      ok: () => { lembrar(); desfazivel(`Compra de ${C.fmt(total)} em ${n}x salva${foraDoMes(inicio)}`, () => escrever(path, "delete")); },
    });
  }
  const v = parcelado ? C.totalParcelado(valor, 1, F.modo) : valor;
  if (F.novo) {
    const path = `meses/${M}/lancamentos/${F.id}`;
    const doc = { tipo, valor: v, desc, cat, data, forma, cartao, criadoPor: S.meuId, criadoEm: ts, atualizadoEm: ts };
    const nome = tipo === "receita" ? `Receita de ${C.fmt(v)} salva` : `Gasto de ${C.fmt(v)} salvo`;
    return enviar({
      chave: FOLHA.chave, exec: () => { indexarMes(M); const p = escrever(path, "set", doc); aplicarNoCache(M, F.id, doc); return p; }, naFolha: erroGeral,
      ok: () => { lembrar(); desfazivel(nome + foraDoMes(M), () => { aplicarNoCache(M, F.id, null); return escrever(path, "delete"); }); },
    });
  }
  const o = F.item, M0 = C.mesDe(o.data), path0 = `meses/${M0}/lancamentos/${o.id}`;
  const mud = {};
  for (const [k, x] of Object.entries({ tipo, valor: v, desc, cat, data, forma, cartao })) if (x !== (o[k] ?? null)) mud[k] = x;
  if (!Object.keys(mud).length) return fecharFolha();
  if (M === M0) {
    return enviar({ chave: FOLHA.chave, exec: () => escrever(path0, "update", mud), naFolha: erroGeral, ok: () => { lembrar(); toast("Alterações salvas"); } });
  }
  const path1 = `meses/${M}/lancamentos/${o.id}`, doc = C.deepMerge(clonar(cru.get(o) || o), mud);
  delete doc.id;
  enviar({
    chave: FOLHA.chave, exec: () => { indexarMes(M); const p = escrever(path1, "set", doc); aplicarNoCache(M, o.id, doc); return p; }, naFolha: erroGeral,
    ok: () => {
      lembrar();
      toast(`Movido para ${C.rotuloMes(M)}`);
      escrever(path0, "delete").catch(err => erroFundo(err, "Não foi possível excluir. Tente de novo."));
    },
  });
}
function excluirLancamento(F) {
  const o = F.item, path = `meses/${C.mesDe(o.data)}/lancamentos/${o.id}`, raw = clonar(cru.get(o));
  fecharFolha();
  escrever(path, "delete").catch(e => erroFundo(e, "Não foi possível excluir. Tente de novo."));
  desfazivel(o.tipo === "receita" ? "Receita excluída" : "Gasto excluído", () => escrever(path, "set", raw, false));
}

// Conta ou renda fixa
const mesRef = (r, M) => (M < r.inicio ? r.inicio : r.fim && M > r.fim ? r.fim : M);
function abrirFixa(tipo, item, catInicial) {
  if (emLeitura()) return;
  const novo = !item, Mx = S.mesExibido;
  const F = { novo, item, tipo: novo ? tipo : item.tipo, id: novo ? novoId() : item.id, cat: novo ? catInicial || null : item.cat, forma: novo ? null : item.forma, cartao: novo ? cartaoPadrao() : item.cartao || null, aberto: false };
  const ref = novo ? Mx : mesRef(item, Mx), travado = !novo && item.inicio < S.mesAtual;
  const receita = () => F.tipo === "receita";
  const podeEncerrar = !novo && Mx > item.inicio && (item.fim == null || Mx <= item.fim);
  const corpo = `${novo ? seg("tipo", [["despesa", "Conta"], ["receita", "Renda"]], F.tipo, "Tipo") : ""}
    <label class="rotulo" for="x-desc">Descrição</label><input id="x-desc" data-campo="desc" maxlength="40" placeholder="Ex.: Aluguel" autocomplete="off" value="${esc(novo ? "" : item.desc)}"><p class="erro" id="e-desc" hidden></p>
    <label class="rotulo" for="x-valor">${novo ? "Valor" : `Valor em ${esc(C.nomeMes(ref))}`}</label>
    <div class="campo-valor"><span aria-hidden="true">R$</span><input id="x-valor" data-campo="valor" inputmode="numeric" autocomplete="off" placeholder="0,00"></div><p class="erro" id="e-valor" hidden></p>
    <p class="rotulo" id="r-xcat">Categoria</p><div class="chips" id="x-cats" role="group" aria-labelledby="r-xcat"></div><p class="erro" id="e-cat" hidden></p>
    <label class="rotulo" for="x-dia" id="r-dia">${receita() ? "Dia do recebimento" : "Dia do vencimento"}</label><input id="x-dia" data-campo="dia" type="number" inputmode="numeric" min="1" max="31" value="${novo ? +S.hoje.slice(8) : item.dia}"><p class="erro" id="e-dia" hidden></p>
    <p class="rotulo" id="r-xforma">Forma de pagamento (opcional)</p><div class="chips" id="x-formas" role="group" aria-labelledby="r-xforma">${formasChips(F.forma)}</div>${blocoCartaoHtml("x")}
    <p class="rotulo">Começa em</p>${passoHtml("x-inicio", novo ? Mx : item.inicio, travado)}${travado ? `<p class="leg">Já tem meses passados: o início não muda aqui.</p>` : ""}<p class="erro" id="e-inicio" hidden></p>
    ${novo ? `<p class="rotulo">Termina em (opcional)</p><label class="alternar"><input type="checkbox" id="x-semfim" checked><span>Sem data para acabar</span></label><div id="x-fim-bloco" hidden>${passoHtml("x-fim", Mx)}</div><p class="erro" id="e-fim" hidden></p>`
      : item.fim ? `<p class="leg">Termina em ${esc(C.rotuloMes(item.fim))}.</p>` : ""}
    <p class="erro" id="e-geral" hidden></p>`;
  const titulo = () => (novo ? (receita() ? "Nova renda fixa" : "Nova conta fixa") : receita() ? "Editar renda fixa" : "Editar conta fixa");
  const el = abrirFolha({
    chave: novo ? "novo:" + F.id : `recorrentes/${item.id}`, item: novo ? null : { tipo: "fixa", id: item.id }, titulo: titulo(), corpo, aoSalvar: () => salvarFixa(F),
    rodape: novo ? `<button type="submit" class="btn-prim" id="btn-salvar">Salvar</button>`
      : `${podeEncerrar ? `<button type="button" class="btn-sec" id="btn-encerrar">Encerrar</button>` : ""}<button type="button" class="btn-sec perigo" id="btn-excluir">Excluir</button><button type="submit" class="btn-prim" id="btn-salvar">Salvar</button>`,
  });
  const q = s => $(s, el);
  F.valor = ligarValor(q("#x-valor"), novo ? 0 : C.valorFixa(item, ref), (v, erro) => { if (erro) mostrarErro(el, { campo: "valor", msg: erro }); else limparErro(el, "valor"); });
  const pintarCats = ligarCats(q("#x-cats"), F, () => F.tipo);
  let pintarCC = () => {};
  ligarFormas(q("#x-formas"), F, true, () => pintarCC());
  F.ini = ligarPasso(q("#x-inicio"), novo ? Mx : item.inicio, { aoMudar: () => { limparErro(el, "inicio"); pintarCC(); } });
  // v2.2: a próxima cobrança (a partir do mês atual) e a fatura em que ela cai
  pintarCC = ligarCartaoForm(el, "x", F, () => F.tipo === "despesa" && F.forma === "credito", k => {
    const dia = Number(q("#x-dia").value), ini = F.ini.get(), X = ini > S.mesAtual ? ini : S.mesAtual;
    if (!Number.isInteger(dia) || dia < 1 || dia > 31) return "";
    const Mf = C.faturaDe(C.dataNoMes(X, dia), k);
    return Mf ? `A cobrança de ${C.nomeMes(X)} vai na ${textoFatura(k, Mf)}` : "";
  });
  FOLHA.repintar = pintarCC;
  q("#x-dia").addEventListener("input", () => pintarCC());
  if (novo) {
    F.fim = ligarPasso(q("#x-fim"), Mx, { aoMudar: () => limparErro(el, "fim") });
    q("#x-semfim").addEventListener("change", () => { q("#x-fim-bloco").hidden = q("#x-semfim").checked; limparErro(el, "fim"); });
    ligarSeg(el, "tipo", v => {
      F.tipo = v;
      if (!catValida(F.cat, v)) F.cat = null;
      F.aberto = false;
      pintarCats();
      q("#folha-titulo").textContent = titulo();
      q("#r-dia").textContent = receita() ? "Dia do recebimento" : "Dia do vencimento";
      pintarCC();
    });
  } else {
    q("#btn-excluir").addEventListener("click", () => excluirFixa(F));
    if (podeEncerrar) q("#btn-encerrar").addEventListener("click", () => encerrarFixa(F));
  }
  q("#x-desc").focus();
}
function salvarFixa(F) {
  const el = FOLHA.el, q = s => $(s, el);
  limparErros(el);
  const desc = q("#x-desc").value.trim().slice(0, 40), valor = F.valor.get(), dia = Number(q("#x-dia").value);
  const cat = catValida(F.cat, F.tipo) ? F.cat : null, inicio = F.ini.get();
  const fim = F.novo ? (q("#x-semfim").checked ? null : F.fim.get()) : F.item.fim;
  const e = C.validarFixa({ tipo: F.tipo, desc, valor, cat, dia, inicio, fim });
  if (e) return mostrarErro(el, e);
  const ts = agoraISO(), cartao = F.tipo === "despesa" && F.forma === "credito" ? cartaoValido(F.cartao) : null;
  if (F.novo) {
    const path = `recorrentes/${F.id}`, rotulo = F.tipo === "receita" ? "Renda fixa salva" : "Conta fixa salva";
    const doc = { tipo: F.tipo, desc, cat, dia, inicio, fim, valores: [{ desde: inicio, valor }], ajustes: {}, pagos: {}, forma: F.forma, cartao, criadoPor: S.meuId, criadoEm: ts, atualizadoEm: ts };
    return enviar({ chave: FOLHA.chave, exec: () => escrever(path, "set", doc), naFolha: erroGeral, ok: () => { lembrarCartao(cartao); desfazivel(rotulo, () => escrever(path, "delete")); } });
  }
  const o = F.item, patch = {};
  for (const [k, x] of [["desc", desc], ["cat", cat], ["dia", dia], ["forma", F.forma], ["cartao", cartao]]) if (x !== (o[k] ?? null)) patch[k] = x;
  if (inicio !== o.inicio) Object.assign(patch, C.patchInicioFixa(o, inicio));
  const base = C.deepMerge(o, patch), M = mesRef(base, S.mesExibido), atual = C.valorFixa(base, M), nome = C.nomeMes(M);
  const gravar = (extra, msg) => {
    const p = C.deepMerge(patch, extra || {});
    if (!Object.keys(p).length) return fecharFolha();
    enviar({ chave: FOLHA.chave, exec: () => escrever(`recorrentes/${o.id}`, "update", p), naFolha: erroGeral, ok: () => toast(msg) });
  };
  if (valor === atual) return gravar(null, "Alterações salvas");
  abrirDialogo({
    titulo: "Aplicar o novo valor", texto: `${C.fmt(atual)} → ${C.fmt(valor)}`,
    botoes: [
      { rotulo: `Só em ${nome}`, classe: "btn-prim", acao: () => gravar(C.patchValorFixa(base, M, valor, "mes"), `Valor ajustado só em ${nome}`) },
      { rotulo: `De ${nome} em diante`, classe: "btn-prim", acao: () => gravar(C.patchValorFixa(base, M, valor, "diante"), `Novo valor a partir de ${nome}`) },
      { rotulo: "Cancelar" },
    ],
  });
}
function encerrarFixa(F) {
  const o = F.item, min = C.addMonths(o.inicio, 1), max = o.fim || "2099-12";
  let alvo = S.mesExibido < min ? min : S.mesExibido > max ? max : S.mesExibido;
  const txt = M => `Sai dos meses a partir de ${C.rotuloMes(M)}. Os anteriores continuam iguais.`;
  abrirDialogo({
    titulo: `Encerrar ${o.desc}?`, texto: txt(alvo), corpo: `<p class="rotulo">A partir de</p>${passoHtml("d-mes", alvo)}`,
    aoMontar: d => ligarPasso($("#d-mes", d), alvo, { min, max, aoMudar: v => { alvo = v; $("#dlg-x", d).textContent = txt(v); } }),
    botoes: [
      { rotulo: "Encerrar", classe: "btn-prim", acao: () => {
        fecharFolha();
        escrever(`recorrentes/${o.id}`, "update", C.patchEncerrar(alvo)).catch(e => erroFundo(e));
        toast(`Encerrada a partir de ${C.nomeMes(alvo)}`);
      } },
      { rotulo: "Cancelar" },
    ],
  });
}
function excluirFixa(F) {
  const o = F.item;
  abrirDialogo({
    titulo: `Excluir ${o.desc}?`, texto: "Some de todos os meses, inclusive dos que já passaram. Para manter o histórico, use Encerrar.",
    botoes: [{ rotulo: "Excluir", classe: "btn-prim perigo", acao: () => {
      const path = `recorrentes/${o.id}`, raw = clonar(cru.get(o));
      fecharFolha();
      escrever(path, "delete").catch(e => erroFundo(e, "Não foi possível excluir. Tente de novo."));
      desfazivel(o.tipo === "receita" ? "Renda fixa excluída" : "Conta fixa excluída", () => escrever(path, "set", raw, false));
    } }, { rotulo: "Cancelar" }],
  });
}

// Parcelamento
function abrirParcelamento(item) {
  if (emLeitura()) return;
  const novo = !item, Mx = S.mesExibido;
  const F = { novo, item, id: novo ? novoId() : item.id, cat: novo ? null : item.cat, forma: novo ? "credito" : item.forma, cartao: novo ? cartaoPadrao() : item.cartao || null, modo: "total", aberto: false };
  const inicio = novo ? S.mesAtual : item.inicio;
  const corpo = `<label class="rotulo" for="p-desc">Descrição</label><input id="p-desc" maxlength="60" placeholder="Ex.: Geladeira" autocomplete="off" value="${esc(novo ? "" : item.desc)}">
    <label class="rotulo" for="p-valor">Valor</label>
    <div class="campo-valor"><span aria-hidden="true">R$</span><input id="p-valor" data-campo="valor" inputmode="numeric" autocomplete="off" placeholder="0,00"></div>
    <p class="rotulo">O valor é</p>${seg("modo", [["total", "Total"], ["parcela", "Da parcela"]], "total", "O valor é")}<p class="erro" id="e-valor" hidden></p>
    <label class="rotulo" for="p-n">Número de parcelas</label><input id="p-n" data-campo="n" type="number" inputmode="numeric" min="2" max="72" value="${novo ? 2 : item.n}"><p class="erro" id="e-n" hidden></p>
    <p class="rotulo" id="r-pcat">Categoria</p><div class="chips" id="p-cats" role="group" aria-labelledby="r-pcat"></div><p class="erro" id="e-cat" hidden></p>
    <p class="rotulo" id="r-pforma">Forma de pagamento</p><div class="chips" id="p-formas" role="group" aria-labelledby="r-pforma">${formasChips(F.forma)}</div>${blocoCartaoHtml("p")}
    <p class="rotulo">Primeira parcela em</p>${passoHtml("p-inicio", inicio)}<p class="leg" id="p-leg" aria-live="polite"></p><p class="erro" id="e-inicio" hidden></p>
    <p class="leg resumo-parc" id="p-resumo" aria-live="polite"></p><p class="erro" id="e-geral" hidden></p>`;
  const el = abrirFolha({
    chave: novo ? "novo:" + F.id : `parcelamentos/${item.id}`, item: novo ? null : { tipo: "parc", id: item.id },
    titulo: novo ? "Novo parcelamento" : "Editar parcelamento", corpo, aoSalvar: () => salvarParcelamento(F),
    rodape: `${novo ? "" : `<button type="button" class="btn-sec perigo" id="btn-excluir">Excluir</button>`}<button type="submit" class="btn-prim" id="btn-salvar">Salvar</button>`,
  });
  const q = s => $(s, el);
  const atualizar = () => {
    const n = Number(q("#p-n").value), v = F.valor.get(), ini = F.ini.get();
    q("#p-resumo").textContent = textoParcelas(v, n, F.modo, ini, false);
    const total = C.totalParcelado(v, n, F.modo);
    const pr = Number.isInteger(n) && n >= 2 && total ? C.progresso({ total, n, inicio: ini }, Mx) : null;
    q("#p-leg").textContent = !pr ? "" : pr.estado === "ativo" ? `Em ${C.nomeMes(Mx)}: parcela ${pr.k} de ${pr.n}` : pr.estado === "futuro" ? `Começa em ${C.rotuloMes(ini)}` : `Terminou em ${C.rotuloMes(pr.fim)}`;
  };
  F.valor = ligarValor(q("#p-valor"), novo ? 0 : item.total, (v, erro) => { if (erro) mostrarErro(el, { campo: "valor", msg: erro }); else limparErro(el, "valor"); atualizar(); });
  ligarCats(q("#p-cats"), F, () => "despesa");
  let pintarCC = () => {};
  ligarFormas(q("#p-formas"), F, false, () => pintarCC());
  F.ini = ligarPasso(q("#p-inicio"), inicio, { aoMudar: () => { atualizar(); pintarCC(); } });
  // v2.2: com data da compra, a 1ª parcela vai na fatura dela; sem data (cadastro aqui), na fatura do mês da 1ª parcela
  pintarCC = ligarCartaoForm(el, "p", F, () => F.forma === "credito", k => {
    const M1 = !novo && C.dataValida(item.data) ? C.faturaDe(item.data, k) : F.ini.get();
    return M1 ? textoParcFatura(M1, Number(q("#p-n").value)) : "";
  });
  FOLHA.repintar = pintarCC;
  ligarSeg(el, "modo", v => { F.modo = v; atualizar(); });
  q("#p-n").addEventListener("input", () => { limparErro(el, "n"); atualizar(); pintarCC(); });
  if (!novo) q("#btn-excluir").addEventListener("click", () => excluirParcelamento(F));
  atualizar();
  q("#p-desc").focus();
}
function salvarParcelamento(F) {
  const el = FOLHA.el, q = s => $(s, el);
  limparErros(el);
  const desc = q("#p-desc").value.trim().slice(0, 60), v = F.valor.get(), n = Number(q("#p-n").value), inicio = F.ini.get();
  const cat = catValida(F.cat, "despesa") ? F.cat : null;
  const e = C.validarParcelamento({ valor: v, n, modo: F.modo, cat, inicio });
  if (e) return mostrarErro(el, e);
  const total = C.totalParcelado(v, n, F.modo), ts = agoraISO(), cartao = F.forma === "credito" ? cartaoValido(F.cartao) : null;
  if (F.novo) {
    const path = `parcelamentos/${F.id}`, doc = { desc, cat, data: null, total, n, inicio, forma: F.forma, cartao, criadoPor: S.meuId, criadoEm: ts, atualizadoEm: ts };
    return enviar({ chave: FOLHA.chave, exec: () => escrever(path, "set", doc), naFolha: erroGeral, ok: () => { lembrarCartao(cartao); desfazivel("Parcelamento salvo", () => escrever(path, "delete")); } });
  }
  const o = F.item, patch = {};
  for (const [k, x] of [["desc", desc], ["cat", cat], ["forma", F.forma], ["cartao", cartao], ["total", total], ["n", n], ["inicio", inicio]]) if (x !== (o[k] ?? null)) patch[k] = x;
  if (!Object.keys(patch).length) return fecharFolha();
  const gravar = () => enviar({ chave: FOLHA.chave, exec: () => escrever(`parcelamentos/${o.id}`, "update", patch), naFolha: erroGeral, ok: () => toast("Alterações salvas") });
  const recalcula = "total" in patch || "n" in patch || "inicio" in patch;
  if (recalcula && (inicio < o.inicio ? inicio : o.inicio) < S.mesAtual) {
    return abrirDialogo({
      titulo: "Corrigir parcelamento", texto: "Corrigir este parcelamento recalcula todas as parcelas, inclusive dos meses passados. Continuar?",
      botoes: [{ rotulo: "Continuar", classe: "btn-prim", acao: gravar }, { rotulo: "Cancelar" }],
    });
  }
  gravar();
}
function excluirParcelamento(F) {
  const o = F.item;
  abrirDialogo({
    titulo: o.desc ? `Excluir ${o.desc}?` : "Excluir parcelamento?", texto: "Some de todos os meses, inclusive dos que já passaram.",
    botoes: [{ rotulo: "Excluir", classe: "btn-prim perigo", acao: () => {
      const path = `parcelamentos/${o.id}`, raw = clonar(cru.get(o));
      fecharFolha();
      escrever(path, "delete").catch(e => erroFundo(e, "Não foi possível excluir. Tente de novo."));
      desfazivel("Parcelamento excluído", () => escrever(path, "set", raw, false));
    } }, { rotulo: "Cancelar" }],
  });
}

// Ações de um toque
function abrirItem(ref) {
  if (emLeitura()) return;
  const [tipo, id] = [ref.slice(0, 4), ref.slice(5)];
  if (tipo === "lanc") { const l = (S.meses.get(S.mesExibido) || []).find(x => x.id === id); if (l) abrirLancamento(l); }
  else if (tipo === "fixa") { const r = S.recorrentes.find(x => x.id === id); if (r) abrirFixa(r.tipo, r); }
  else if (tipo === "parc") { const p = S.parcelamentos.find(x => x.id === id); if (p) abrirParcelamento(p); }
}
function marcarPago(id, pago, deProximas) {
  if (emLeitura() || !S.recorrentes.some(r => r.id === id)) return;
  const M = deProximas ? S.mesAtual : S.mesExibido, path = `recorrentes/${id}`;
  escrever(path, "update", { pagos: { [M]: pago } }).catch(e => { erroFundo(e); agendarRender(); });
  if (deProximas && pago) desfazivel("Conta marcada como paga", () => escrever(path, "update", { pagos: { [M]: false } }));
}
// v2.2: cartões. Cadastro e edição num diálogo (abre também por cima do "+" sem perder o que foi digitado).
// Nunca pede número, CVV nem validade: só nome, dias, limite, dono e cor.
const NOMES_COR = Object.freeze(["Roxo", "Laranja", "Azul", "Verde-azulado", "Rosa", "Verde", "Vermelho", "Grafite"]);
function dialogoCartao(k, aoCriar) {
  if (emLeitura()) return;
  const novo = !k, id = novo ? novoId() : k.id, P = identidade.pessoas();
  const usadas = new Set(cartoesAtivos().map(x => x.cor));
  const st = { dono: novo ? (S.meuId === "p1" || S.meuId === "p2" ? S.meuId : "") : k.dono || "", cor: novo ? C.CORES_CARTAO.find(c => !usadas.has(c)) || C.CORES_CARTAO[0] : k.cor };
  const dias = (sel, ph) => `<option value="">${ph}</option>` + Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}"${i + 1 === sel ? " selected" : ""}>${i + 1}</option>`).join("");
  const cores = C.CORES_CARTAO.map((c, i) => `<button type="button" class="cor-op" data-cor="${c}" data-v="${c}" aria-pressed="${c === st.cor}" aria-label="${NOMES_COR[i]}"></button>`).join("");
  const corpo = `<label class="rotulo" for="k-nome">Nome</label><input id="k-nome" data-campo="knome" maxlength="24" autocomplete="off" placeholder="Ex.: Nubank, Inter da Karol" value="${esc(novo ? "" : k.nome)}" aria-describedby="e-knome"><p class="erro" id="e-knome" hidden></p>
    <div class="dois"><div><label class="rotulo" for="k-fecha">Dia do fechamento</label><select id="k-fecha" data-campo="kfechamento">${dias(novo ? 0 : k.fechamento, "Escolha")}</select></div>
      <div><label class="rotulo" for="k-vence">Dia do vencimento</label><select id="k-vence" data-campo="kvencimento">${dias(novo ? 0 : k.vencimento, "Escolha")}</select></div></div>
    <p class="leg" id="k-dica">O fechamento é o “melhor dia de compra” do app do banco.</p><p class="erro" id="e-kfechamento" hidden></p><p class="erro" id="e-kvencimento" hidden></p>
    <p class="leg" id="k-exemplo" aria-live="polite"></p>
    <label class="rotulo" for="k-limite">Limite (opcional)</label><div class="campo-valor"><span aria-hidden="true">R$</span><input id="k-limite" data-campo="klimite" inputmode="numeric" autocomplete="off" placeholder="0,00"></div><p class="erro" id="e-klimite" hidden></p>
    <p class="rotulo" id="k-r-dono">De quem</p>${seg("dono", [["p1", P.p1], ["p2", P.p2], ["", "Do casal"]], st.dono, "De quem é o cartão")}
    <p class="rotulo" id="k-r-cor">Cor</p><div class="cores" id="k-cores" role="group" aria-labelledby="k-r-cor">${cores}</div>`;
  let limite = null;
  const ler = d => ({ id, nome: $("#k-nome", d).value.trim(), fechamento: Number($("#k-fecha", d).value) || null, vencimento: Number($("#k-vence", d).value) || null, limite: limite.get() || null });
  abrirDialogo({
    titulo: novo ? "Cadastrar cartão" : "Editar cartão", corpo,
    aoMontar: d => {
      limite = ligarValor($("#k-limite", d), novo ? 0 : k.limite || 0, (v, erro) => { if (erro) mostrarErro(d, { campo: "klimite", msg: erro }); else limparErro(d, "klimite"); });
      ligarSeg(d, "dono", v => { st.dono = v; });
      $("#k-cores", d).addEventListener("click", e => {
        const b = e.target.closest("[data-v]");
        if (!b) return;
        st.cor = b.dataset.v;
        for (const x of $$("[data-v]", $("#k-cores", d))) x.setAttribute("aria-pressed", String(x === b));
      });
      // Exemplo calculado com os dias escolhidos: em que fatura cai uma compra feita hoje
      const exemplo = () => {
        const x = ler(d), ok = x.fechamento && x.vencimento, M = ok ? C.faturaDe(S.hoje, { id, fechamento: x.fechamento, vencimento: x.vencimento }) : null;
        $("#k-exemplo", d).textContent = M ? `Uma compra feita hoje vai na fatura de ${C.nomeMes(M)}, que vence em ${ddmm(C.datasFatura(M, { id, fechamento: x.fechamento, vencimento: x.vencimento }).vence)}.` : "";
      };
      for (const s of ["#k-fecha", "#k-vence"]) $(s, d).addEventListener("change", () => { limparErro(d, "k" + (s === "#k-fecha" ? "fechamento" : "vencimento")); exemplo(); });
      $("#k-nome", d).addEventListener("input", () => limparErro(d, "knome"));
      exemplo();
      pintarEstilos(d);
      $("#k-nome", d).focus();
    },
    botoes: [{ rotulo: novo ? "Cadastrar" : "Salvar", classe: "btn-prim", acao: d => {
      limparErros(d);
      const x = ler(d), e = C.validarCartao(x, cartoesAtivos());
      if (e) { mostrarErro(d, { campo: "k" + e.campo, msg: e.msg }); return false; }
      const dados = { nome: x.nome, fechamento: x.fechamento, vencimento: x.vencimento, limite: x.limite, cor: st.cor, dono: st.dono || null };
      if (novo) {
        const ts = agoraISO();
        escrever(`cartoes/${id}`, "set", { ...dados, arquivado: false, pagas: {}, criadoPor: S.meuId, criadoEm: ts, atualizadoEm: ts }).catch(err => erroFundo(err));
        toast("Cartão cadastrado");
        if (aoCriar) aoCriar(id);
        return;
      }
      const mud = {};
      for (const [c, v] of Object.entries(dados)) if (v !== (k[c] ?? null)) mud[c] = v;
      if (!Object.keys(mud).length) return;
      escrever(`cartoes/${id}`, "update", mud).catch(err => erroFundo(err));
      toast("Cartão atualizado");
    } }, { rotulo: "Cancelar" }],
  });
}
// Detalhe do cartão: linha do tempo das faturas (toque abre os itens), pagar/desmarcar, editar e arquivar
function abrirCartao(id) {
  const k0 = cartaoDe(id);
  if (!k0) return;
  const el = abrirFolha({
    chave: "cartao:" + id, item: { tipo: "cartao", id }, titulo: k0.nome, corpo: `<div id="cd-corpo"></div>`, aoSalvar: () => {},
    rodape: emLeitura() ? `<button type="button" class="btn-prim" data-fechar-cd>Fechar</button>`
      : `<button type="button" class="btn-sec" id="cd-arquivar">Arquivar</button><button type="button" class="btn-prim" id="cd-editar">Editar cartão</button>`,
  });
  const corpo = $("#cd-corpo", el);
  let assin = "";
  const pintar = () => {
    const k = cartaoDe(id);
    if (!k) return;
    const info = infoCartoes(), r = info.porId.get(id), leitura = emLeitura();
    if (!r) return;
    // da última fechada até a última futura com algo comprometido (no mínimo 3 futuras com valor)
    const ia = r.faturas.indexOf(r.aberta);
    let ult = ia;
    r.faturas.forEach((f, i) => { if (i > ia && (f.totalComprometido > 0 || (i <= ia + 3 && f.total > 0))) ult = i; });
    const lista = r.faturas.slice(0, ult + 1).filter((f, i) => i <= ia || f.total > 0);
    const item = i => {
      const c = catDe(i.cat, "despesa");
      const sub = i.tipo === "parc" ? `${i.k}/${i.n}` : i.tipo === "fixa" ? `Fixa · ${ddmm(i.data)}${i.previsto ? " · prevista" : ""}` : C.rotuloDia(i.data, S.hoje);
      return `<li>${icoCat(c, true)}<span class="item-txt"><span class="item-t">${esc(i.desc || c.nome)}</span><span class="leg">${esc(sub)}</span></span><span class="valor">${C.fmt(i.valor)}</span></li>`;
    };
    const fat = f => {
      const pagavel = !leitura && (f.status === "fechada" || f.status === "vencida" || f.status === "paga") && (f.total > 0 || f.status === "paga");
      const prev = f.total - f.totalComprometido;
      const datas = `<span class="nw">${f.status === "aberta" || f.status === "futura" ? "fecha" : "fechou"} ${ddmm(f.fecha)}</span> · <span class="nw">vence ${ddmm(f.vence)}</span>`;
      return `<li class="f-${f.status}"><details class="fat" data-m="${f.M}"><summary>
        <span class="item-txt"><span class="item-t">Fatura de ${esc(C.nomeMes(f.M))}</span><span class="leg">${statusHtml(f.status)} ${datas}</span></span><span class="valor">${C.fmt(f.total)}${ic("i-dir", "ic fat-seta")}</span></summary>
        <div class="fat-corpo">${f.itens.length ? `<ul class="mini-lista">${f.itens.map(item).join("")}</ul>` : `<p class="leg">Nenhuma compra nesta fatura.</p>`}
          <div class="fat-total"><span>Total</span><span>${C.fmt(f.total)}</span></div>
          ${prev > 0 ? `<p class="leg">${C.fmt(f.totalComprometido)} já lançados + ${C.fmt(prev)} de fixas previstas</p>` : ""}
          ${pagavel ? `<button type="button" class="btn-sec" data-fpaga="${f.M}" data-v="${f.status === "paga" ? "0" : "1"}">${f.status === "paga" ? "Desmarcar" : "Marcar como paga"}</button>` : ""}</div></details></li>`;
    };
    const imp = iaDisponivel() && !k.arquivado ? `<button type="button" class="btn-sec cd-imp" data-imp-cartao id="cd-importar"${leitura ? " disabled" : ""}>${ic("i-importar")}Importar fatura (PDF)</button>` : "";
    const h = `<div class="cd-cartao">${faceCartao(k, false)}</div>${imp}${r.limite != null ? `<div class="cd-lim">${limiteHtml(k, r)}</div>` : ""}
      ${r.proximas > 0 ? `<p class="leg cd-lim">Próximas faturas: ${C.fmt(r.proximas)} já comprometidos</p>` : ""}
      <p class="rotulo">Faturas</p><ol class="fat-lista">${lista.map(fat).join("")}</ol>${info.carregando ? `<p class="leg" role="status">Carregando as compras dos últimos meses…</p>` : ""}`;
    $("#folha-titulo", el).textContent = k.nome;
    if (h === assin) return;
    const abertos = new Set($$("details.fat[open]", corpo).map(x => x.dataset.m)), foco = document.activeElement, mFoco = corpo.contains(foco) && foco.closest("[data-m]") ? foco.closest("[data-m]").dataset.m : null;
    corpo.innerHTML = h;
    assin = h;
    for (const d of $$("details.fat", corpo)) if (abertos.has(d.dataset.m)) d.open = true;
    pintarEstilos(corpo);
    if (mFoco) { const s = $(`details.fat[data-m="${valorSel(mFoco)}"] summary`, corpo); if (s) s.focus(); }
  };
  FOLHA.repintar = pintar;
  pintar();
  corpo.addEventListener("click", e => {
    const b = e.target.closest("[data-fpaga]");
    if (b) marcarFatura(id, b.dataset.fpaga, b.dataset.v === "1");
    const im = e.target.closest("[data-imp-cartao]");
    if (im && !im.disabled) abrirImportacao(id);
  });
  const fechar = $("[data-fechar-cd]", el);
  if (fechar) fechar.addEventListener("click", () => fecharFolha());
  else {
    $("#cd-editar", el).addEventListener("click", () => { const k = cartaoDe(id); if (k) dialogoCartao(k); });
    $("#cd-arquivar", el).addEventListener("click", () => arquivarCartao(id, true));
  }
}
// pagas: {"YYYY-MM": bool} gravado com update achatado (FieldPath): não apaga as outras faturas pagas
function marcarFatura(id, M, paga, comDesfazer = true) {
  const k = cartaoDe(id);
  if (emLeitura() || !k || !C.mesValido(M)) return;
  const path = `cartoes/${id}`, nome = C.nomeMes(M);
  escrever(path, "update", { pagas: { [M]: paga } }).catch(e => { erroFundo(e); agendarRender(); });
  if (comDesfazer && paga) desfazivel(`Fatura de ${nome} marcada como paga`, () => escrever(path, "update", { pagas: { [M]: false } }));
  else toast(paga ? `Fatura de ${nome} marcada como paga` : `Fatura de ${nome} desmarcada`);
}
function arquivarCartao(id, arquivar, confirmado = false) {
  const k = cartaoDe(id);
  if (emLeitura() || !k) return;
  // com valor ainda a pagar (faturas não pagas e parcelas), confirma: arquivado, ele some de Contas, do Início e das
  // Próximas contas (as compras continuam nele e voltam com Restaurar)
  const r = arquivar && !confirmado ? infoCartoes().porId.get(id) : null;
  if (r && r.limiteUsado > 0) {
    abrirDialogo({
      titulo: `Arquivar ${k.nome}?`, texto: `Ainda há ${C.fmt(r.limiteUsado)} a pagar neste cartão (faturas e parcelas). Arquivado, ele sai de Contas, do Início e das Próximas contas; as compras continuam nele.`,
      botoes: [{ rotulo: "Arquivar", classe: "btn-prim", acao: () => arquivarCartao(id, true, true) }, { rotulo: "Cancelar" }],
    });
    return;
  }
  const path = `cartoes/${id}`;
  if (arquivar && FOLHA && FOLHA.chave === "cartao:" + id) fecharFolha();
  escrever(path, "update", { arquivado: arquivar }).catch(e => erroFundo(e));
  if (arquivar) desfazivel(`Cartão ${k.nome} arquivado`, () => escrever(path, "update", { arquivado: false }));
  else toast(`Cartão ${k.nome} restaurado`);
}
// Atribui compras no crédito sem cartão (refs "tipo|M|id") a um cartão, com Desfazer
function atribuir(refs, cartaoId) {
  const k = cartaoDe(cartaoId);
  if (emLeitura() || !k || k.arquivado || !refs.length) return;
  const alvo = refs.map(r => { const [tipo, M, ...resto] = r.split("|"); return { tipo, M, id: resto.join("|") }; })
    .filter(x => x.id && (x.tipo === "parc" || x.tipo === "fixa" || (x.tipo === "lanc" && C.mesValido(x.M))));
  const path = x => (x.tipo === "lanc" ? `meses/${x.M}/lancamentos/${x.id}` : x.tipo === "parc" ? `parcelamentos/${x.id}` : `recorrentes/${x.id}`);
  const gravar = v => Promise.all(alvo.map(x => {
    if (x.tipo === "lanc") aplicarNoCache(x.M, x.id, { patch: { cartao: v } });
    return escrever(path(x), "update", { cartao: v });
  }));
  gravar(k.id).catch(e => erroFundo(e));
  desfazivel(alvo.length === 1 ? `Compra atribuída ao cartão ${k.nome}` : `${alvo.length} compras atribuídas ao cartão ${k.nome}`, () => gravar(null));
}
// ─── v2.3: importar a fatura do cartão (PDF) com IA ──────────────────────────────────────────────────────────────
// Cartão + arquivo → aviso (até "Não mostrar de novo") → leitura pela IA (até 90 s; dá para cancelar) → revisão →
// gravação. Nada é gravado antes de "Lançar" na revisão. O PDF vai só para a IA (inline, base64) e não fica salvo.
// Tudo o que vem da IA passa por C.normalizarExtracao e chega à tela só com esc() ou textContent.
const IA_MAX_BYTES = 15 * 1024 * 1024, IA_PRAZO = 90000, CHAVE_AVISO_IA = "sobra.ia.aviso";
const AVISO_IA = "A fatura será enviada ao Gemini (Google) só para leitura. No plano gratuito, o Google pode usar o conteúdo para melhorar os produtos dele. O PDF não fica salvo no Sobra.";
const MSG_IA = Object.freeze({
  pdf: "Não deu para ler este PDF. Ele pode estar protegido por senha ou ilegível.",
  senha: "Este PDF está protegido por senha. Salve uma cópia sem senha (no app do banco ou em Imprimir → Salvar como PDF) e tente de novo.",
  naoPdf: "Este arquivo não é um PDF. Escolha o PDF da fatura.",
  vazio: "Nenhum item encontrado nesta fatura. Confira se o PDF é a fatura do cartão.",
  limite: "Limite gratuito da IA atingido. Tente de novo em alguns minutos.",
  rede: "Sem conexão. Confira a internet e tente de novo.",
  desativada: "A IA ainda não está ativada no Firebase. Avise o Nathan.",
  appcheck: "A IA ainda não está liberada no Firebase (App Check). Avise o Nathan.",
  modelo: "O modelo da IA não está disponível. Avise o Nathan.",
  ocupada: "A IA está ocupada agora. Tente de novo em alguns minutos.",
  tempo: "A leitura passou de 90 segundos. Tente de novo.",
  outro: "Não foi possível ler a fatura. Tente de novo.",
});
const TIPO_FAT = Object.freeze({ compra: "Compra", parcela: "Parcela", taxa: "Taxa", pagamento: "Pagamento", estorno: "Estorno" });
const qtd = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
// Só no site (Firebase) e com o bundle da v2.3 (um vendor antigo em cache não tem firebase/ai: o botão some)
const iaDisponivel = () => !!(S.fb && S.fb.app && typeof S.fb.FB.getAI === "function" && typeof S.fb.FB.getGenerativeModel === "function");
let IMP = null;

const classeIA = e => (e && typeof e.classe === "string" ? e.classe : C.classeErroIA(e));
// 1) Cartão (o do detalhe já vem marcado; senão o último usado ou o único) e o arquivo
function abrirImportacao(cartaoId) {
  if (emLeitura() || !iaDisponivel()) return;
  const ativos = cartoesAtivos();
  let sel = ativos.some(k => k.id === cartaoId) ? cartaoId : cartaoPadrao();
  try { prepararIA(); } catch (e) { /* o erro aparece de novo (com mensagem) na leitura */ }
  const chips = ativos.map(k => `<button type="button" class="chip chip-cc" data-cartao="${esc(k.id)}" data-cor="${esc(k.cor)}" aria-pressed="${k.id === sel}"><span class="cc-ponto" aria-hidden="true"></span>${esc(k.nome)}</button>`).join("");
  const corpo = ativos.length
    ? `<p class="rotulo" id="imp-r-cc">Cartão</p><div class="chips" id="imp-cc" role="group" aria-labelledby="imp-r-cc">${chips}</div>
      <button type="button" class="btn-prim imp-escolher" id="imp-escolher">${ic("i-importar")}Escolher o PDF</button>
      <input type="file" id="imp-arquivo" class="sr" accept="application/pdf,.pdf" tabindex="-1" aria-hidden="true">
      <p class="erro" id="e-imp" role="alert" hidden></p><p class="leg imp-aviso">Até 15 MB. A IA lê os lançamentos e você confere tudo antes de lançar.</p>`
    : `<p class="leg">Cadastre o cartão em Contas → Cartões para importar a fatura dele.</p>`;
  abrirDialogo({
    titulo: "Importar fatura (PDF)", corpo, botoes: [{ rotulo: ativos.length ? "Cancelar" : "Fechar" }],
    aoMontar: d => {
      if (!ativos.length) return;
      const erroImp = msg => { const p = $("#e-imp", d); p.textContent = msg; p.hidden = !msg; };
      $("#imp-cc", d).addEventListener("click", e => {
        const b = e.target.closest("[data-cartao]");
        if (!b) return;
        sel = b.dataset.cartao;
        for (const x of $$("[data-cartao]", d)) x.setAttribute("aria-pressed", String(x === b));
        erroImp("");
      });
      const inp = $("#imp-arquivo", d);
      $("#imp-escolher", d).addEventListener("click", () => { if (!sel) return erroImp("Escolha o cartão da fatura."); inp.value = ""; inp.click(); });
      inp.addEventListener("change", () => {
        const f = inp.files && inp.files[0];
        if (!f) return;
        if (!/pdf$/i.test(f.type || "") && !/\.pdf$/i.test(f.name || "")) return erroImp(MSG_IA.naoPdf);
        if (!f.size) return erroImp("O arquivo está vazio.");
        if (f.size > IA_MAX_BYTES) return erroImp("O PDF passa de 15 MB. Escolha um arquivo menor.");
        const k = cartaoDe(sel);
        if (!k) return erroImp("Escolha o cartão da fatura.");
        lembrarCartao(k.id);
        fecharDialogo(false);
        confirmarEnvio(k.id, f);
      });
      pintarEstilos(d);
      $("#imp-escolher", d).focus();
    },
  });
}
// 2) Aviso antes de enviar (até marcar "Não mostrar de novo", que fica só neste aparelho)
function confirmarEnvio(cartaoId, arquivo) {
  if (pref.ler(CHAVE_AVISO_IA, false) === true) return lerFatura(cartaoId, arquivo);
  abrirDialogo({
    titulo: "Enviar a fatura para a IA?", texto: AVISO_IA,
    corpo: `<label class="alternar"><input type="checkbox" id="imp-nao-mostrar"><span>Não mostrar de novo</span></label>`,
    botoes: [{ rotulo: "Enviar", classe: "btn-prim", acao: d => {
      if ($("#imp-nao-mostrar", d).checked) pref.gravar(CHAVE_AVISO_IA, true);
      lerFatura(cartaoId, arquivo);
    } }, { rotulo: "Cancelar" }],
  });
}
// PDF → base64 (sem FileReader), com a assinatura %PDF- e a marca de criptografia (/Encrypt) para a mensagem de erro
function lerArquivo(f) {
  return Promise.resolve().then(() => (typeof f.arrayBuffer === "function" ? f.arrayBuffer() : new Response(f).arrayBuffer())).then(buf => {
    const b = new Uint8Array(buf);
    let bin = "";
    for (let i = 0; i < b.length; i += 0x8000) bin += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return { pdf: bin.slice(0, 1024).includes("%PDF-"), senha: bin.includes("/Encrypt"), base64: btoa(bin) };
  });
}
function promptIA(cats) {
  const ano = S.hoje.slice(0, 4);
  return [
    "Você lê faturas de cartão de crédito de bancos brasileiros. Leia o PDF anexo e devolva só o JSON pedido.",
    `Hoje é ${S.hoje}. O ano provável da fatura é ${ano}.`,
    "Regras:",
    "- vencimento e fechamento: datas desta fatura (AAAA-MM-DD) ou null. totalFatura: o total a pagar desta fatura, em centavos, ou null. banco: nome do banco ou null.",
    "- itens: um por lançamento desta fatura (compras, parcelas, anuidade, juros, multa, IOF, tarifas, pagamentos, estornos e créditos), inclusive de cartões adicionais.",
    "- data: AAAA-MM-DD. A fatura costuma mostrar só dia e mês: o ano vem do período da fatura (fechamento e vencimento). Atenção à virada de ano: numa fatura que vence em janeiro, as compras de dezembro são do ano anterior.",
    "- valor: em centavos, inteiro e sempre positivo (R$ 1.234,56 = 123456).",
    "- tipo: \"compra\"; \"parcela\" (compra parcelada: parcela.k = número desta parcela e parcela.n = total, ex.: 03/10 → k 3, n 10); \"taxa\" (anuidade, juros, multa, IOF, tarifas); \"pagamento\" (pagamento de fatura); \"estorno\" (estornos, créditos e devoluções).",
    "- descricao: o nome do estabelecimento como está na fatura, sem a indicação da parcela, com até 60 caracteres.",
    "- categoria: o id mais adequado da lista abaixo; na dúvida, \"outros\".",
    "- Ignore saldo anterior, limites, totais parciais, resumos, simulações de parcelamento e os lançamentos de faturas futuras.",
    "- Nunca devolva número de cartão, CPF, nome do titular, endereço nem outros dados pessoais.",
    "Categorias (id: nome):",
    ...catsAtivas("despesa").map(c => `${c.id}: ${c.nome}`),
    ...(cats.includes("outros") && !catsAtivas("despesa").some(c => c.id === "outros") ? ["outros: Outros"] : []),
  ].join("\n");
}
// A IA roda num app Firebase separado ("sobra-ia", mesma config) e o App Check (reCAPTCHA Enterprise) é ligado só nele,
// antes do getAI. Motivo: sem o script do reCAPTCHA (domínio fora da lista, bloqueador, sem rede) o token do App Check
// nunca sai e o SDK espera por ele sem prazo; no app principal isso travaria também o login e o Firestore.
// Chamado ao abrir a importação (o reCAPTCHA carrega enquanto o arquivo é escolhido) e de novo antes de ler.
const IA_PRAZO_APPCHECK = 20000;
function prepararIA() {
  const fb = S.fb, FB = fb.FB;
  if (!fb.iaApp) {
    fb.iaApp = FB.initializeApp(fb.app.options, "sobra-ia");
    if (APPCHECK_SITE_KEY && typeof FB.initializeAppCheck === "function") {
      try { fb.appCheck = FB.initializeAppCheck(fb.iaApp, { provider: new FB.ReCaptchaEnterpriseProvider(APPCHECK_SITE_KEY), isTokenAutoRefreshEnabled: true }); }
      catch (e) { fb.appCheckErro = e; console.warn("Sobra: App Check não iniciou", e && e.code); }
    }
  }
  if (!fb.ai) fb.ai = FB.getAI(fb.iaApp, { backend: new FB.GoogleAIBackend() });
  return fb.ai;
}
// Promessa que também termina quando o signal aborta (o SDK não interrompe a espera pelo token do App Check)
const comSinal = (p, signal) => new Promise((res, rej) => {
  const parar = () => rej(Object.assign(new Error("abortado"), { name: "AbortError" }));
  if (signal.aborted) return parar();
  signal.addEventListener("abort", parar, { once: true });
  Promise.resolve(p).then(res, rej);
});
// Token do App Check antes do pedido: falha ou demora vira a mensagem do App Check, sem esperar os 90 s
async function conferirAppCheck(signal) {
  const fb = S.fb;
  if (!APPCHECK_SITE_KEY) return;
  if (fb.appCheckErro || !fb.appCheck) throw Object.assign(new Error("App Check não iniciou"), { classe: "appcheck" });
  if (typeof fb.FB.getToken !== "function") return;
  let t = 0;
  const prazo = new Promise((res, rej) => { t = setTimeout(rej, IA_PRAZO_APPCHECK, Object.assign(new Error("App Check sem token"), { classe: "appcheck" })); });
  try { await comSinal(Promise.race([fb.FB.getToken(fb.appCheck, false), prazo]), signal); } finally { clearTimeout(t); }
}
// Gemini via Firebase AI Logic. Saída estruturada (JSON com esquema); "modelo não encontrado/não suportado" tenta 1 vez
// o modelo reserva.
async function chamarIA(base64, signal) {
  const fb = S.fb, FB = fb.FB;
  prepararIA();
  await conferirAppCheck(signal);
  const cats = catsAtivas("despesa").map(c => c.id);
  if (!cats.includes("outros")) cats.push("outros");
  const generationConfig = FB.Schema ? { responseMimeType: "application/json", responseSchema: C.esquemaFatura(FB.Schema, cats) } : { responseMimeType: "application/json" };
  const pedido = [{ inlineData: { mimeType: "application/pdf", data: base64 } }, { text: promptIA(cats) }];
  const tentar = model => comSinal(FB.getGenerativeModel(fb.ai, { model, generationConfig }).generateContent(pedido, { signal, timeout: IA_PRAZO + 30000 }), signal);
  let r;
  try { r = await tentar(fb.iaModelo || IA_MODELO); } catch (e) {
    // modelo inexistente ou fora da cota grátis (429 com cota zero): o reserva tem cota própria
    if (!["modelo", "limite"].includes(classeIA(e)) || fb.iaModelo === IA_MODELO_RESERVA) throw e;
    r = await tentar(IA_MODELO_RESERVA);
    fb.iaModelo = IA_MODELO_RESERVA; // o principal não existe neste projeto: a sessão segue com o reserva
  }
  return r.response.text();
}
// 3) Leitura numa folha em tela cheia, que depois vira a revisão
function lerFatura(cartaoId, arquivo) {
  const k = cartaoDe(cartaoId);
  if (!k || emLeitura() || !iaDisponivel()) return;
  const imp = { id: novoId(), cartao: k.id, arquivo, fase: "lendo", motivo: "", ctrl: null, timer: 0, relogio: 0, lido: null, itens: [], M: null, plano: null, fechada: false };
  const el = abrirFolha({ chave: "importar:" + imp.id, titulo: "Importar fatura", corpo: `<div id="imp-corpo"></div>`, rodape: "", aoSalvar: () => lancarImportacao(imp) });
  imp.el = el;
  IMP = imp;
  $(".folha", el).classList.add("cheia");
  $(".folha-rodape", el).classList.add("imp-rodape");
  FOLHA.aoFechar = () => encerrarImportacao(imp);
  el.addEventListener("click", e => {
    const b = e.target.closest("[data-imp-acao], [data-imp-mes]");
    if (!b || b.disabled) return;
    if (b.dataset.impMes) return mudarMesImp(imp, +b.dataset.impMes);
    const a = b.dataset.impAcao;
    if (a === "fechar") return fecharFolha();
    if (a === "tentar") return enviarIA(imp);
    if ((a === "todos" || a === "nenhum") && imp.fase === "revisao") {
      for (const it of imp.itens) it.sel = a === "todos" && it.tipo !== "pagamento";
      for (const x of $$("[data-imp-sel]", el)) x.checked = !!(imp.itens[+x.dataset.impSel] || {}).sel;
      atualizarImp(imp);
    }
  });
  el.addEventListener("change", e => {
    const t = e.target, it = imp.itens[+(t.dataset.impSel ?? t.dataset.impCat ?? -1)];
    if (!it || imp.fase !== "revisao") return;
    if (t.dataset.impSel != null) { it.sel = it.tipo !== "pagamento" && t.checked; t.checked = it.sel; atualizarImp(imp); return; }
    it.cat = t.value;
    const box = t.closest(".imp-catbox"), ico = box && $(".cat-ico", box);
    if (ico) { ico.outerHTML = icoCat(catDe(it.cat, it.tipo === "estorno" ? "receita" : "despesa"), true); pintarEstilos(box); }
  });
  el.addEventListener("input", e => { const it = e.target.dataset.impDesc != null ? imp.itens[+e.target.dataset.impDesc] : null; if (it) it.desc = e.target.value.slice(0, 60); });
  // Enter numa descrição ou numa caixinha (a 1ª vem focada) não envia o formulário: o "Lançar" é só pelo botão
  el.addEventListener("keydown", e => {
    if (e.key !== "Enter" || e.target.tagName !== "INPUT") return;
    e.preventDefault();
    if (e.target.dataset.impDesc != null) e.target.blur();
  });
  enviarIA(imp);
}
function pintarLeitura(imp, erro) {
  const k = cartaoDe(imp.cartao), corpo = $("#imp-corpo", imp.el), rod = $(".folha-rodape", imp.el);
  const sub = `<p class="leg">${esc([imp.arquivo.name, k ? k.nome : ""].filter(Boolean).join(" · "))}</p>`;
  if (erro) {
    corpo.innerHTML = `<div class="imp-estado" role="alert"><span class="imp-erro-ic">${ic("i-alerta")}</span><p class="imp-msg">${esc(erro)}</p>${sub}</div>`;
    rod.innerHTML = `<div class="duas"><button type="button" class="btn-sec" data-imp-acao="fechar">Fechar</button><button type="button" class="btn-prim" data-imp-acao="tentar" id="imp-tentar">Tentar de novo</button></div>`;
    $("#imp-tentar", imp.el).focus();
    return;
  }
  corpo.innerHTML = `<div class="imp-estado" role="status"><span class="imp-pulso" aria-hidden="true">${ic("i-importar")}</span><p class="imp-msg">Lendo a fatura…</p>
    <p class="leg"><span id="imp-tempo">0 s</span> · costuma levar até 1 minuto</p>${sub}</div>`;
  rod.innerHTML = `<button type="button" class="btn-sec" data-imp-acao="fechar" id="imp-cancelar">Cancelar</button>`;
  $("#imp-cancelar", imp.el).focus();
}
async function enviarIA(imp) {
  if (imp.fechada || (imp.fase !== "lendo" && imp.fase !== "erro")) return;
  imp.fase = "lendo";
  imp.motivo = "";
  pintarLeitura(imp);
  const t0 = Date.now(), ctrl = imp.ctrl = new AbortController();
  clearInterval(imp.relogio);
  imp.relogio = setInterval(() => { const t = $("#imp-tempo", imp.el); if (t) t.textContent = `${Math.floor((Date.now() - t0) / 1000)} s`; }, 1000);
  imp.timer = setTimeout(() => { imp.motivo = "tempo"; ctrl.abort(); }, IA_PRAZO);
  let msg = null, classe = "";
  try {
    if (globalThis.navigator && navigator.onLine === false) throw Object.assign(new Error("sem rede"), { classe: "rede" });
    const arq = imp.lido || (imp.lido = await lerArquivo(imp.arquivo));
    if (!arq.pdf) throw Object.assign(new Error("não é PDF"), { classe: "naoPdf" });
    const txt = await chamarIA(arq.base64, ctrl.signal);
    if (ctrl.signal.aborted) throw Object.assign(new Error("abortado"), { name: "AbortError" });
    const dados = C.normalizarExtracao(txt, { categorias: catsAtivas("despesa").map(c => c.id).concat("outros"), hoje: S.hoje });
    if (!dados) throw Object.assign(new Error("resposta sem JSON"), { classe: "pdf" });
    if (!dados.itens.length) throw Object.assign(new Error("sem itens"), { classe: "vazio" });
    await prepararRevisao(imp, dados);
  } catch (e) {
    classe = classeIA(e);
    if (classe === "abortado" && imp.motivo === "tempo") classe = "tempo";
    if ((classe === "pdf" || classe === "vazio") && imp.lido && imp.lido.senha) classe = "senha";
    msg = MSG_IA[classe] || MSG_IA.outro;
    if (!["abortado", "tempo", "pdf", "vazio", "senha", "naoPdf", "rede"].includes(classe)) console.warn("Sobra: leitura da fatura recusada", classe, e && e.code, e && e.customErrorData && e.customErrorData.status);
  } finally {
    clearTimeout(imp.timer);
    clearInterval(imp.relogio);
  }
  if (imp.fechada || classe === "abortado") return; // cancelada (a folha já fechou)
  if (msg) { imp.fase = "erro"; pintarLeitura(imp, msg); return; }
  imp.fase = "revisao";
  pintarRevisao(imp);
}
// Lançamentos de um mês: da memória, ou 1 get() pontual (o mesmo cache do relatório); null se a leitura falhar
function carregarLancs(M) {
  const r = mesLido(M);
  if (r.lancs) return Promise.resolve(r.lancs);
  if (r.falhou || !S.db) return Promise.resolve(null);
  return lerMesPontual(M).p;
}
async function prepararRevisao(imp, dados) {
  const k = cartaoDe(imp.cartao);
  if (!k) throw Object.assign(new Error("cartão sumiu"), { classe: "outro" });
  // meses das compras (±2 dias) para o "já lançado"; no máximo de 1 ano atrás até o mês seguinte
  const meses = new Set(), min = C.addMonths(S.mesAtual, -12), max = C.addMonths(S.mesAtual, 1);
  for (const it of dados.itens) {
    if (it.tipo === "parcela" || it.tipo === "pagamento") continue;
    const M = C.mesDe(it.data), dia = +it.data.slice(8);
    for (const x of [M, dia <= 2 ? C.addMonths(M, -1) : null, dia >= C.diasNoMes(M) - 1 ? C.addMonths(M, 1) : null]) if (x && x >= min && x <= max) meses.add(x);
  }
  const lidos = await Promise.all([...meses].sort().map(carregarLancs));
  const lancs = [].concat(...lidos.filter(Boolean));
  imp.semConferir = lidos.some(x => !x);
  const memoria = [].concat(todosLancs(), lancs, ...[...pontuais.values()].map(e => e.lancs || []), S.parcelamentos);
  const hist = C.historicoCategorias(memoria), validas = new Set(catsAtivas("despesa").map(c => c.id));
  const catEstorno = catsAtivas("receita").some(c => c.id === "reembolso") ? "reembolso" : "outros_receita";
  // Fatura M: a do vencimento lido; sem ele, a fechada mais recente do cartão (a anterior à aberta)
  imp.M = dados.vencimento ? C.mesDe(dados.vencimento) : C.addMonths(C.faturaDe(S.hoje, k), -1);
  imp.itens = dados.itens.map((it, i) => {
    const dataOriginal = it.parcela ? C.dataOriginalParcela(it.data, it.parcela.k, imp.M, k) : null;
    const ja = C.jaLancado({ ...it, dataOriginal }, k.id, lancs, S.parcelamentos), gasto = it.tipo === "compra" || it.tipo === "parcela" || it.tipo === "taxa";
    return { ...it, i, ja, sel: gasto && !ja, desc: it.descricao, cat: it.tipo === "estorno" ? catEstorno : C.categoriaSugerida(it.descricao, it.categoria, hist, validas) };
  });
  imp.total = dados.totalFatura;
  imp.banco = dados.banco;
  imp.descartados = dados.descartados;
  imp.venceIA = dados.vencimento;
}
function rotuloFatImp(imp) {
  const k = cartaoDe(imp.cartao), vence = imp.venceIA && C.mesDe(imp.venceIA) === imp.M ? imp.venceIA : k ? (C.datasFatura(imp.M, k) || {}).vence : null;
  return `<span>Fatura de ${esc(C.nomeMes(imp.M))}</span>${vence ? `<span class="leg">vence ${ddmm(vence)}</span>` : ""}`;
}
function mudarMesImp(imp, d) {
  const n = C.addMonths(imp.M, d);
  if (imp.fase !== "revisao" || !n || !C.mesValido(n)) return;
  imp.M = n;
  $("#imp-fat", imp.el).innerHTML = rotuloFatImp(imp);
}
// 4) Revisão: uma linha por item (descrição e categoria editáveis), conferência com o total do PDF e o rodapé fixo
function pintarRevisao(imp) {
  const k = cartaoDe(imp.cartao) || { nome: "", cor: C.CORES_CARTAO[0] }, el = imp.el, corpo = $("#imp-corpo", el);
  const ops = (tipo, sel) => catsAtivas(tipo).map(c => `<option value="${esc(c.id)}"${c.id === sel ? " selected" : ""}>${esc(c.nome)}</option>`).join("");
  const linha = it => {
    const pag = it.tipo === "pagamento", est = it.tipo === "estorno", tipoCat = est ? "receita" : "despesa", c = catDe(it.cat, tipoCat);
    const selos = (it.parcela ? `<span class="st st-parc">${it.parcela.k}/${it.parcela.n}</span>` : "")
      + `<span class="st st-tipo${est ? " st-estorno" : ""}">${TIPO_FAT[it.tipo]}</span>` + (it.ja ? `<span class="st st-fechada">já lançado</span>` : "");
    const dica = pag ? "Pagamentos e estornos não são gastos: o pagamento não é lançado." : est ? "Pagamentos e estornos não são gastos. Marcado, o estorno entra como receita." : "";
    return `<li class="imp-item" data-i="${it.i}">
      <label class="check"><input type="checkbox" data-imp-sel="${it.i}"${it.sel ? " checked" : ""}${pag ? " disabled" : ""} aria-label="${esc(`Lançar ${it.descricao}, ${C.fmt(it.valor)}`)}"></label>
      <div class="imp-it"><div class="imp-l1">${pag ? `<span class="item-t imp-desc-txt">${esc(it.desc)}</span>` : `<input class="imp-desc" data-imp-desc="${it.i}" maxlength="60" autocomplete="off" enterkeyhint="done" value="${esc(it.desc)}" aria-label="${esc(`Descrição do item de ${ddmm(it.data)}, ${C.fmt(it.valor)}`)}">`}
        <span class="valor${est ? " rec" : ""}">${est ? "+" : ""}${C.fmt(it.valor)}</span></div>
        <div class="imp-l2"><span class="leg nw">${ddmm(it.data)}</span>${pag ? "" : `<span class="imp-catbox">${icoCat(c, true)}<select class="imp-cat" data-imp-cat="${it.i}" aria-label="${esc(`Categoria de ${it.descricao}`)}">${ops(tipoCat, it.cat)}</select></span>`}${selos}
          ${dica ? `<p class="leg imp-dica">${dica}</p>` : ""}</div></div></li>`;
  };
  corpo.innerHTML = `<div class="imp-cab"><div class="imp-cartao"><span class="cc-mini" data-cor="${esc(k.cor)}" aria-hidden="true"></span><span class="item-t">${esc(k.nome)}</span>${imp.banco && !C.descParecida(imp.banco, k.nome) ? `<span class="leg">· ${esc(imp.banco)}</span>` : ""}</div>
      <div class="passo imp-mes"><button type="button" class="btn-icone" data-imp-mes="-1" aria-label="Fatura anterior">${ICO.esq}</button><output id="imp-fat" aria-live="polite">${rotuloFatImp(imp)}</output><button type="button" class="btn-icone" data-imp-mes="1" aria-label="Próxima fatura">${ICO.dir}</button></div>
      <p class="imp-conf" id="imp-conf"></p><p class="imp-dif" id="imp-dif" role="status" hidden></p>
      ${imp.descartados ? `<p class="leg imp-aviso">${qtd(imp.descartados, "linha lida pela IA ficou de fora por estar incompleta.", "linhas lidas pela IA ficaram de fora por estarem incompletas.")}</p>` : ""}
      ${imp.semConferir ? `<p class="leg alerta imp-aviso">Sem conexão: não deu para conferir o que já foi lançado em algum mês.</p>` : ""}</div>
    <ul class="imp-lista" aria-label="Itens da fatura">${imp.itens.map(linha).join("")}</ul>`;
  $(".folha-rodape", el).innerHTML = `<div class="imp-sel"><button type="button" class="btn-link" data-imp-acao="todos">Marcar todos</button><button type="button" class="btn-link" data-imp-acao="nenhum">Desmarcar todos</button></div>
    <p class="erro" id="imp-erro" role="alert" hidden></p><button type="submit" class="btn-prim" id="imp-lancar"></button>`;
  pintarEstilos(el);
  atualizarImp(imp);
  const primeiro = $("[data-imp-sel]:not(:disabled)", el);
  if (primeiro) primeiro.focus({ preventScroll: true });
}
function somasImp(imp) {
  const s = { nG: 0, vG: 0, nE: 0, vE: 0 };
  for (const it of imp.itens) {
    if (!it.sel || it.tipo === "pagamento") continue;
    if (it.tipo === "estorno") { s.nE += 1; s.vE += it.valor; } else { s.nG += 1; s.vG += it.valor; }
  }
  return s;
}
const resumoImp = (nG, nE) => [nG ? qtd(nG, "gasto", "gastos") : "", nE ? qtd(nE, "estorno", "estornos") : ""].filter(Boolean).join(" e ");
function atualizarImp(imp) {
  const el = imp.el, s = somasImp(imp), soma = s.vG - s.vE, d = imp.total != null ? imp.total - soma : 0;
  const tot = imp.total != null ? `Total do PDF <span class="dd-num nw">${C.fmt(imp.total)}</span>` : "Total do PDF não encontrado";
  $("#imp-conf", el).innerHTML = `${tot} · <span class="nw">soma dos itens marcados</span> <span class="dd-num nw">${fmtSinal(soma)}</span>`;
  const dif = $("#imp-dif", el);
  dif.hidden = !d;
  dif.textContent = d ? `Diferença de ${C.fmt(Math.abs(d))}. Confira se faltou algum item ou se ela vem dos itens desmarcados.` : "";
  const b = $("#imp-lancar", el);
  if (!b || imp.fase !== "revisao") return;
  b.disabled = !(s.nG + s.nE) || emLeitura();
  b.textContent = s.nG + s.nE ? `Lançar ${resumoImp(s.nG, s.nE)} · ${C.fmt(s.nG ? s.vG : s.vE)}` : "Nada marcado";
}
// 5) Cada item marcado vira um registro (ids gerados aqui, para "tentar de novo" e "Desfazer" acertarem os mesmos docs)
function planoImportacao(imp) {
  const k = cartaoDe(imp.cartao), ts = agoraISO(), out = [];
  if (!k) return out;
  for (const it of imp.itens) {
    if (!it.sel || it.tipo === "pagamento") continue;
    const id = novoId(), desc = String(it.desc ?? "").trim().slice(0, 60), base = { origem: "importacao", criadoPor: S.meuId, criadoEm: ts, atualizadoEm: ts };
    if (it.tipo === "parcela" && it.parcela && it.valor * it.parcela.n <= C.MAX) {
      // parcela k/n: a data original (e o início) sai da fatura M; o total é a parcela × n (acima do máximo: vai à vista)
      const data = C.dataOriginalParcela(it.data, it.parcela.k, imp.M, k) || it.data, cat = catValida(it.cat, "despesa") ? it.cat : "outros";
      out.push({ tipo: "parc", id, path: `parcelamentos/${id}`, doc: { desc, cat, data, total: it.valor * it.parcela.n, n: it.parcela.n, inicio: C.mesDe(data), forma: "credito", cartao: k.id, ...base } });
      continue;
    }
    const M = C.mesDe(it.data), est = it.tipo === "estorno", nomeEst = desc || it.descricao;
    const doc = est
      ? { tipo: "receita", valor: it.valor, desc: `Estorno: ${nomeEst.replace(/^estorno\s*(?:de\s+)?[:\-–]?\s*/i, "") || nomeEst}`.slice(0, 60), cat: catValida(it.cat, "receita") ? it.cat : "outros_receita", data: it.data, forma: null, cartao: null, ...base }
      : { tipo: "despesa", valor: it.valor, desc, cat: catValida(it.cat, "despesa") ? it.cat : "outros", data: it.data, forma: "credito", cartao: k.id, ...base };
    out.push({ tipo: "lanc", id, M, path: `meses/${M}/lancamentos/${id}`, doc, receita: est });
  }
  return out;
}
function lancarImportacao(imp) {
  if (emLeitura() || (imp.fase !== "revisao" && imp.fase !== "falha")) return;
  if (!imp.plano) {
    imp.plano = planoImportacao(imp);
    if (!imp.plano.length) return;
  }
  // a partir daqui a lista fica travada: "tentar de novo" grava os mesmos docs
  for (const x of $$("#imp-corpo input, #imp-corpo select, #imp-corpo button, .imp-sel button", imp.el)) x.disabled = true;
  imp.fase = "lancando";
  gravarImportacao(imp);
}
const desfazerImp = feitos => () => Promise.all(feitos.map(p => { if (p.tipo === "lanc") aplicarNoCache(p.M, p.id, null); return escrever(p.path, "delete"); }));
const msgImp = (imp, feitos) => `${resumoImp(feitos.filter(p => !p.receita).length, feitos.filter(p => p.receita).length)} ${feitos.length === 1 ? "lançado" : "lançados"} na fatura de ${C.nomeMes(imp.M)}`;
async function gravarImportacao(imp) {
  const chave = "importar:" + imp.id, aberta = () => !!FOLHA && FOLHA.chave === chave, plano = imp.plano, total = plano.length;
  const b = $("#imp-lancar", imp.el), erroEl = $("#imp-erro", imp.el);
  S.pendentes.add(chave);
  if (erroEl) erroEl.hidden = true;
  let falha = null, lento = false;
  for (const p of plano) {
    if (p.ok) continue;
    if (b) { b.disabled = true; b.textContent = `Lançando ${plano.filter(x => x.ok).length + 1} de ${total}…`; }
    if (p.tipo === "lanc") indexarMes(p.M);
    const w = escrever(p.path, "set", p.doc);
    if (p.tipo === "lanc") aplicarNoCache(p.M, p.id, p.doc);
    if (lento) { p.ok = true; w.catch(e => erroFundo(e)); continue; }
    try {
      // Firebase: a escrita já está no cache e na fila do SDK; sem resposta em 4 s, o resto segue sem esperar (como a folha)
      const r = S.db && S.db.escritaDireta ? await Promise.race([w.then(() => "ok"), new Promise(res => setTimeout(res, PRAZO_SALVAR, "lento"))]) : await w.then(() => "ok");
      if (r === "lento") { lento = true; w.catch(e => erroFundo(e)); }
      p.ok = true;
    } catch (e) {
      if (p.tipo === "lanc") aplicarNoCache(p.M, p.id, null);
      falha = e;
      break;
    }
  }
  S.pendentes.delete(chave);
  const feitos = plano.filter(p => p.ok);
  if (!falha) {
    // conexão lenta: os docs já estão no cache do aparelho e na fila do SDK (chegam ao servidor em ordem)
    imp.fase = "feito";
    if (aberta()) fecharFolha();
    desfazivel(msgImp(imp, feitos) + (lento ? " · salvando…" : ""), desfazerImp(feitos));
    return;
  }
  const k = tratarErroEscrita(falha), msg = `${feitos.length} de ${total} lançados. ${MSG_ERRO[k]}`;
  imp.fase = "falha";
  if (!aberta()) { if (feitos.length) desfazivel(msg, desfazerImp(feitos)); else toast(msg); return; }
  if (erroEl) { erroEl.textContent = msg; erroEl.hidden = false; }
  if (b) { b.disabled = emLeitura(); b.textContent = `Tentar de novo (${total - feitos.length})`; }
}
function encerrarImportacao(imp) {
  imp.fechada = true;
  clearTimeout(imp.timer);
  clearInterval(imp.relogio);
  if (imp.fase === "lendo" && imp.ctrl) { imp.motivo = imp.motivo || "cancelado"; imp.ctrl.abort(); }
  if (IMP === imp) IMP = null;
  // fechou depois de uma falha no meio: o que entrou fica, com Desfazer (durante a gravação, o fim dela avisa)
  if (imp.fase === "falha") {
    const feitos = imp.plano.filter(p => p.ok);
    if (feitos.length) desfazivel(msgImp(imp, feitos), desfazerImp(feitos));
  }
}

function lancarSaldo() {
  const c = calcCard();
  if (!c) return;
  const M = S.mesAtual, Mp = c.id.slice(6), path = `meses/${M}/lancamentos/${c.id}`, ts = agoraISO();
  const doc = { tipo: c.tipo, valor: c.valor, desc: c.desc, cat: c.cat, data: M + "-01", forma: null, origem: "saldo", criadoPor: S.meuId, criadoEm: ts, atualizadoEm: ts };
  S.tratados.add(Mp);
  const marcar = () => { indexarMes(M); return patchConfig({ fechamentos: { [Mp]: "lancado" } }); };
  const p = escrever(path, "set", doc);
  // Firebase: as duas escritas vão já para a fila do SDK (em ordem); esperar o servidor para marcar o fechamento
  // perderia a marca se o app fosse fechado sem internet
  (S.db && S.db.escritaDireta ? Promise.all([p, marcar()]) : p.then(marcar))
    .catch(e => { S.tratados.delete(Mp); erroFundo(e); });
  desfazivel(`Saldo de ${C.nomeMes(Mp)} lançado`, () => {
    S.tratados.delete(Mp);
    return Promise.all([escrever(path, "delete"), patchConfig({ fechamentos: { [Mp]: null } })]);
  });
  render();
}
function ignorarSaldo() {
  const c = calcCard();
  if (!c) return;
  const Mp = c.id.slice(6);
  S.tratados.add(Mp);
  patchConfig({ fechamentos: { [Mp]: "ignorado" } }).catch(e => { S.tratados.delete(Mp); erroFundo(e); });
  desfazivel("Card dispensado", () => { S.tratados.delete(Mp); return patchConfig({ fechamentos: { [Mp]: null } }); });
  render();
}
function marcarGuia(k) {
  S.onb = { ...S.onb, [k]: true };
  pref.gravar("sobra.onb", S.onb);
  render();
}
function dialogoCategoria(cat) {
  const tipo = cat ? cat.tipo : S.catTipo, gasto = tipo === "despesa";
  abrirDialogo({
    titulo: cat ? (gasto ? "Editar categoria" : "Renomear categoria") : tipo === "receita" ? "Nova categoria de receita" : "Nova categoria de gasto",
    corpo: `<label class="rotulo" for="d-nome">Nome</label><input id="d-nome" maxlength="24" autocomplete="off" value="${esc(cat ? cat.nome : "")}"><p class="erro" id="d-erro" hidden></p>`
      + (gasto ? `<label class="alternar"><input type="checkbox" id="d-dia"${cat && cat.grupo === "dia" ? " checked" : ""} aria-describedby="d-dia-leg"><span>Gasto do dia a dia</span></label><p class="leg" id="d-dia-leg">Vira atalho no bloco Dia a dia do Início.</p>` : ""),
    aoMontar: d => { const i = $("#d-nome", d); i.focus(); i.select(); i.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); $("[data-i='0']", d).click(); } }); },
    botoes: [{ rotulo: cat ? "Salvar" : "Criar", classe: "btn-prim", acao: d => {
      const nome = $("#d-nome", d).value.trim();
      const e = C.validarCategoria({ id: cat && cat.id, nome }, catsAtivas(tipo));
      if (e) { const p = $("#d-erro", d); p.textContent = e.msg; p.hidden = false; return false; }
      const grupo = gasto && $("#d-dia", d).checked ? "dia" : "geral";
      if (cat) {
        const mudouGrupo = gasto && grupo !== cat.grupo;
        gravarCategoria(cat, mudouGrupo ? { nome, grupo } : { nome }, mudouGrupo ? "Categoria atualizada" : "Categoria renomeada");
      } else {
        const cor = C.PALETA[S.cats.filter(c => !c.padrao).length % C.PALETA.length];
        escrever(`categorias/${novoId()}`, "set", { nome, tipo, cor, grupo, arquivada: false, criadoEm: agoraISO() }).catch(err => erroFundo(err));
        toast("Categoria criada");
      }
    } }, { rotulo: "Cancelar" }],
  });
}
function gravarCategoria(cat, mud, msg) {
  const path = `categorias/${cat.id}`, existe = S.catsDocs.some(d => d.id === cat.id);
  const p = existe ? escrever(path, "update", mud)
    : escrever(path, "set", { nome: cat.nome, tipo: cat.tipo, cor: cat.cor, grupo: cat.grupo, arquivada: cat.arquivada, criadoEm: agoraISO(), ...mud });
  p.catch(e => erroFundo(e));
  toast(msg);
}

// Exportação
// Site: fora do sandbox do Claude, o download é um Blob com <a download>
const baixarLocal = Object.freeze({
  local: true,
  save({ filename, data }) {
    const tipo = /\.csv$/i.test(filename) ? "text/csv;charset=utf-8" : "application/json;charset=utf-8";
    const url = URL.createObjectURL(new Blob([data], { type: tipo }));
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.hidden = true;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  },
});
function entregar(filename, data, copia, aoOk) {
  const dl = S.dl;
  if (!dl) return copiar(copia ?? data, "Copiado", aoOk);
  let p;
  try { p = Promise.resolve(dl.save({ filename, data })); } catch (e) { p = Promise.reject(e); }
  p.then(() => { toast(dl.local ? "Download iniciado" : "Arquivo salvo"); if (aoOk) aoOk(); }, e => toast(e && e.code === "declined" ? "Download cancelado" : "Não foi possível exportar. Tente de novo."));
}
function copiar(txt, ok = "Copiado", aoOk) {
  const manual = () => abrirDialogo({
    titulo: "Copiar", texto: "Não deu para copiar automaticamente. Toque e segure no texto para copiar.",
    corpo: `<textarea id="d-copia" readonly rows="8" aria-label="Conteúdo para copiar">${esc(txt)}</textarea>`,
    aoMontar: d => { const t = $("#d-copia", d); t.focus(); t.select(); }, botoes: [{ rotulo: "Fechar" }],
  });
  try {
    const cb = navigator.clipboard;
    if (!cb || typeof cb.writeText !== "function") return manual();
    cb.writeText(txt).then(() => { toast(ok); if (aoOk) aoOk(); }, manual);
  } catch (e) { manual(); }
}
function exportarCSV(soCopiar) {
  const M = S.mesExibido, lancs = S.meses.get(M);
  if (!lancs) return;
  const csv = C.csvMes(M, dadosMes(lancs), (id, tipo) => catDe(id, tipo).nome, nomeCSV);
  if (soCopiar === true) return copiar(csv.replace(/^﻿/, ""));
  entregar(`sobra-${M}.csv`, csv, csv.replace(/^﻿/, ""));
}
function mesesBackup() {
  const set = new Set(Object.keys(S.config.meses).concat(S.mesAtual));
  for (const [M, l] of S.meses) if (l.length) set.add(M);
  const lista = [...set].filter(C.mesValido).sort();
  for (let M = lista[0]; M && M < S.mesAtual; M = C.addMonths(M, 1)) set.add(M);
  return [...set].filter(C.mesValido).sort();
}
async function prepararBackup() {
  if (!S.db || (S.backup && S.backup.estado === "preparando")) return;
  const meses = mesesBackup(), progresso = { estado: "preparando", feito: 0, total: meses.length };
  S.backup = progresso;
  renderExportar();
  try {
    const lancamentos = {};
    for (const M of meses) {
      const snap = await S.db.collection(`meses/${M}/lancamentos`).get();
      const docs = ((snap && snap.docs) || []).map(d => ({ id: d.id, ...clonar(d.data()) }));
      if (docs.length) lancamentos[M] = docs;
      progresso.feito += 1;
      renderExportar();
    }
    S.backup = { estado: "pronto", dados: JSON.stringify({ app: "sobra", schema: 1, exportadoEm: agoraISO(), config: brutos.config, categorias: brutos.categorias, recorrentes: brutos.recorrentes, parcelamentos: brutos.parcelamentos, cartoes: brutos.cartoes, lancamentos }, null, 2) };
  } catch (e) {
    S.backup = null;
    toast("Não foi possível exportar. Tente de novo.");
  }
  renderExportar();
}
// Compartilhar do relatório: menu nativo (navigator.share); sem suporte, copia o texto do resumo
function compartilharRelatorio() {
  const M = S.mesExibido, lancs = S.meses.get(M);
  if (!S.pronto || !lancs) return;
  const texto = C.textoResumo(relDe(M, lancs), M, id => catDe(id, "despesa").nome), nav = window.navigator;
  if (nav && typeof nav.share === "function") {
    // chamada síncrona, ainda dentro do toque: o Safari do iPhone recusa share() fora da ativação do usuário
    let p;
    try { p = nav.share({ title: `Relatório de ${C.rotuloMes(M)}`, text: texto }); } catch (e) { p = Promise.reject(e); }
    Promise.resolve(p).catch(e => { if (!e || e.name !== "AbortError") copiar(texto, "Resumo copiado"); });
    return;
  }
  copiar(texto, "Resumo copiado");
}
const entregarBackup = () => { if (S.backup && S.backup.estado === "pronto") entregar(`sobra-backup-${S.hoje}.json`, S.backup.dados, undefined, marcarBackup); };

// Casal (site): quem usa este aparelho e os nomes dos dois
function perguntarPessoa() {
  const P = identidade.pessoas(), escolher = id => () => {
    identidade.gravarPessoa(id);
    toast(`Este aparelho é de ${identidade.nomePessoa(id)}`);
    agendarRender();
  };
  abrirDialogo({
    titulo: "Quem está usando este aparelho?", texto: "Os lançamentos feitos aqui ficam com esse nome. Dá para trocar em Ajustes.",
    botoes: [{ rotulo: P.p1, classe: "btn-prim", acao: escolher("p1") }, { rotulo: P.p2, classe: "btn-prim", acao: escolher("p2") }],
    // 1º acesso: sem escolha, os lançamentos sairiam sem autor (criadoPor nulo); Esc não fecha. "Trocar" pode cancelar.
    fixo: !S.meuId,
  });
}
function editarPessoas() {
  if (emLeitura()) return;
  const P = identidade.pessoas();
  const campo = (k, rot) => `<label class="rotulo" for="d-${k}">${rot}</label><input id="d-${k}" maxlength="24" autocomplete="off" value="${esc(P[k])}">`;
  abrirDialogo({
    titulo: "Nomes do casal", corpo: campo("p1", "Primeira pessoa") + campo("p2", "Segunda pessoa") + `<p class="erro" id="d-erro" hidden></p>`,
    aoMontar: d => { const i = $("#d-p1", d); i.focus(); i.select(); },
    botoes: [{ rotulo: "Salvar", classe: "btn-prim", acao: d => {
      const p1 = $("#d-p1", d).value.trim(), p2 = $("#d-p2", d).value.trim(), e = $("#d-erro", d);
      const msg = !p1 || !p2 ? "Dê um nome para cada pessoa." : C.normalizar(p1) === C.normalizar(p2) ? "Use nomes diferentes." : "";
      if (msg) { e.textContent = msg; e.hidden = false; return false; }
      if (p1 === P.p1 && p2 === P.p2) return;
      patchConfig({ pessoas: { p1, p2 } }).catch(err => erroFundo(err));
      toast("Nomes salvos");
    } }, { rotulo: "Cancelar" }],
  });
}
// v2.4 (auditoria): o gancho de teste só vale como objeto simples criado por script. Um elemento com
// id="__SOBRA_TESTE__" também aparece em window ("named access") e não pode desviar o app para outro FB.
function ganchoTeste() {
  const t = globalThis.__SOBRA_TESTE__;
  if (!t || typeof t !== "object") return null;
  const p = Object.getPrototypeOf(t);
  return p === null || Object.getPrototypeOf(p) === null ? t : null;
}
function recarregar() {
  const t = ganchoTeste();
  if (t && typeof t.recarregar === "function") t.recarregar(); else location.reload();
}
// v2.4: "Sair" mantém o cache (abre mais rápido); "Sair e apagar" limpa tudo o que o Sobra guarda neste aparelho
// v2.4 (supervisor): "Sair e apagar" descarta a fila do SDK; avisa quando há alteração que ainda não chegou à nuvem
const naoEnviados = () => S.pendentes.size > 0 || CHAVES.some(k => subs[k] && !subs[k].morta && subs[k].pend);
function sair() {
  if (!S.fb) return;
  const aviso = naoEnviados() ? " Atenção: há alterações que ainda não chegaram à nuvem (sem internet). “Sair e apagar” agora as perde; espere a conexão voltar." : "";
  abrirDialogo({
    titulo: "Sair da conta?", texto: "“Sair” mantém os dados neste aparelho para o app abrir mais rápido. Em celular emprestado ou trocado, use “Sair e apagar”. Para entrar de novo, use o e-mail e a senha do casal." + aviso,
    botoes: [
      { rotulo: "Sair", classe: "btn-prim", acao: sairSimples },
      { rotulo: "Sair e apagar os dados deste aparelho", classe: "btn-sec perigo", acao: () => { sairEApagar(); } },
      { rotulo: "Cancelar" },
    ],
  });
}
function sairSimples() {
  const { FB, auth } = S.fb;
  S.saindo = true;
  Promise.resolve().then(() => FB.signOut(auth)).then(recarregar, () => { S.saindo = false; toast("Não foi possível sair. Tente de novo."); });
}
// terminate → clearIndexedDbPersistence → chaves sobra.* → signOut → recarrega. Se o cache não puder ser apagado
// (o Sobra aberto em outra aba segura o IndexedDB), sai mesmo assim e deixa "sobra.limpar": a próxima abertura
// apaga o cache antes de usar o banco (iniciarFirebase).
const CHAVE_LIMPAR = "sobra.limpar";
let limpando = null;
function sairEApagar() {
  if (limpando) return limpando;
  S.saindo = true;
  const fb = S.fb;
  limpando = (async () => {
    let apagou = !fb;
    if (fb) {
      try { await fb.FB.terminate(fb.fs); apagou = true; } catch (e) { apagou = false; }
      try { await fb.FB.clearIndexedDbPersistence(fb.fs); } catch (e) { apagou = false; }
    }
    armazem.limparApp();
    if (!apagou) { try { armazem.setItem(CHAVE_LIMPAR, "1"); } catch (e) { /* sem storage */ } }
    if (fb) { try { await fb.FB.signOut(fb.auth); } catch (e) { /* recarrega mesmo assim: a sessão some com o reload */ } }
    recarregar();
  })();
  return limpando;
}

// v2.4: trocar a senha (reautentica com a atual). Política do projeto: 10+ caracteres, maiúscula, minúscula e número.
const MSG_SENHA = Object.freeze({
  atual: "Senha atual incorreta.",
  politica: "A senha precisa ter 10+ caracteres, com maiúscula, minúscula e número.",
  login: "Por segurança, saia e faça login de novo antes de trocar a senha.",
  muitas: "Muitas tentativas. Espere alguns minutos e tente de novo.",
  rede: "Sem conexão. Confira a internet e tente de novo.",
  outro: "Não foi possível trocar a senha. Tente de novo.",
});
const REQ_SENHA = Object.freeze([["tamanho", "10 ou mais caracteres"], ["maiuscula", "Uma letra maiúscula"], ["minuscula", "Uma letra minúscula"], ["numero", "Um número"]]);
const FORCA_TXT = Object.freeze(["", "fraca", "boa", "forte"]);
function classeErroSenha(e) {
  const c = codigoAuth(e);
  if (c === "invalid-credential" || c === "wrong-password" || c === "invalid-login-credentials") return "atual";
  if (c === "password-does-not-meet-requirements" || c === "weak-password") return "politica";
  if (["requires-recent-login", "user-token-expired", "user-mismatch", "user-not-found", "user-disabled", "invalid-user-token"].includes(c)) return "login";
  if (c === "too-many-requests") return "muitas";
  if (c === "network-request-failed") return "rede";
  return "outro";
}
function trocarSenha() {
  if (!S.fb) return;
  const senha = (id, rot, auto, desc) => `<label class="rotulo" for="${id}">${rot}</label><input id="${id}" data-campo="${id}" type="password" autocomplete="${auto}" autocapitalize="none" spellcheck="false" aria-describedby="${desc}">`;
  const corpo = senha("s-atual", "Senha atual", "current-password", "e-s-atual") + `<p class="erro" id="e-s-atual" hidden></p>`
    + senha("s-nova", "Nova senha", "new-password", "s-req e-s-nova")
    + `<div class="forca" id="s-forca" data-n="0" aria-hidden="true"><i></i><i></i><i></i></div><p class="leg forca-txt" id="s-forca-txt" aria-live="polite"></p>`
    + `<ul class="req" id="s-req" aria-label="A nova senha precisa ter">${REQ_SENHA.map(([k, t]) => `<li data-req="${k}">${t}</li>`).join("")}</ul><p class="erro" id="e-s-nova" hidden></p>`
    + senha("s-nova2", "Repita a nova senha", "new-password", "e-s-nova2") + `<p class="erro" id="e-s-nova2" hidden></p><p class="erro" id="e-geral" role="alert" hidden></p>`;
  let enviando = false;
  abrirDialogo({
    titulo: "Trocar senha", corpo,
    aoMontar: d => {
      const pintar = () => {
        const v = $("#s-nova", d).value, r = C.requisitosSenha(v), n = C.forcaSenha(v);
        for (const li of $$("[data-req]", d)) li.classList.toggle("ok", !!r[li.dataset.req]);
        $("#s-forca", d).dataset.n = String(n);
        $("#s-forca-txt", d).textContent = n ? `Senha ${FORCA_TXT[n]}` : "";
      };
      $("#s-nova", d).addEventListener("input", () => { limparErro(d, "s-nova"); pintar(); });
      $("#s-nova2", d).addEventListener("input", () => limparErro(d, "s-nova2"));
      $("#s-atual", d).addEventListener("input", () => limparErro(d, "s-atual"));
      pintar();
      $("#s-atual", d).focus();
    },
    botoes: [{ rotulo: "Trocar senha", classe: "btn-prim", acao: d => {
      if (enviando) return false;
      limparErros(d);
      const atual = $("#s-atual", d).value, nova = $("#s-nova", d).value, nova2 = $("#s-nova2", d).value, r = C.requisitosSenha(nova);
      if (!atual) { mostrarErro(d, { campo: "s-atual", msg: "Digite a senha atual." }); return false; }
      const faltam = REQ_SENHA.filter(([k]) => !r[k]).map(([, t]) => t.toLowerCase());
      if (faltam.length) { mostrarErro(d, { campo: "s-nova", msg: `Falta: ${faltam.join(", ")}.` }); return false; }
      if (nova === atual) { mostrarErro(d, { campo: "s-nova", msg: "A nova senha precisa ser diferente da atual." }); return false; }
      if (nova !== nova2) { mostrarErro(d, { campo: "s-nova2", msg: "As duas senhas não são iguais." }); return false; }
      const { FB, auth } = S.fb, u = auth.currentUser, b = $("[data-i='0']", d);
      if (!u || !u.email) { mostrarErro(d, { campo: "geral", msg: MSG_SENHA.login }); return false; }
      enviando = true;
      b.disabled = true;
      b.textContent = "Trocando…";
      Promise.resolve().then(() => FB.reauthenticateWithCredential(u, FB.EmailAuthProvider.credential(u.email, atual)))
        .then(() => FB.updatePassword(u, nova))
        .then(() => {
          if (DIALOGO && DIALOGO.el === d) fecharDialogo();
          toast("Senha trocada. No outro celular, entre de novo com a nova senha.", { dur: DESFAZER_MS });
        }, e => {
          const k = classeErroSenha(e);
          if (d.isConnected) mostrarErro(d, { campo: k === "atual" ? "s-atual" : k === "politica" ? "s-nova" : "geral", msg: MSG_SENHA[k] });
        })
        .then(() => { enviando = false; if (d.isConnected) { b.disabled = false; b.textContent = "Trocar senha"; } });
      return false;
    } }, { rotulo: "Cancelar" }],
  });
}

// ─── v2.4: bloqueio com PIN (opcional, por aparelho) ─────────────────────────────────────────────────────────────
// No aparelho fica só o registro {v, it, sal, hash, n} (PBKDF2-SHA256, ver Core); o PIN nunca é guardado.
// Bloqueia ao abrir e ao voltar ao app depois de 1, 5 ou 15 min escondido. 5 erros seguidos = sair e apagar.
const CHAVE_PIN = "sobra.pin", CHAVE_PIN_ERROS = "sobra.pin.erros", CHAVE_PIN_MIN = "sobra.pin.min";
const PIN_MAX_ERROS = 5, PIN_MINUTOS = Object.freeze([1, 5, 15]);
const PIN = { ativo: false, digitado: "", conferindo: false, escondidoEm: 0, inertes: [] };
const subtleOk = () => (globalThis.crypto && globalThis.crypto.subtle) || null;
const registroPin = () => { const r = pref.ler(CHAVE_PIN, null); return C.registroPinValido(r) ? r : null; };
const minutosPin = () => { const m = pref.ler(CHAVE_PIN_MIN, 5); return PIN_MINUTOS.includes(m) ? m : 5; };
const errosPin = () => { const n = pref.ler(CHAVE_PIN_ERROS, 0); return Number.isInteger(n) && n > 0 ? n : 0; };
const restamTxt = n => { const r = PIN_MAX_ERROS - n; return r === 1 ? "Resta 1 tentativa antes de sair do app." : `Restam ${r} tentativas.`; };
function pintarPontos(n) {
  const k = PIN.digitado.length;
  $("#bloq-pontos").innerHTML = Array.from({ length: n }, (_, i) => `<i${i < k ? ' class="on"' : ""}></i>`).join("");
  $("#bloq-status").textContent = k ? `${k} de ${n} dígitos` : "";
}
function bloquear() {
  const reg = registroPin();
  if (!reg || PIN.ativo) return;
  PIN.ativo = true;
  PIN.digitado = "";
  // o que estiver por baixo (inclusive folha ou diálogo aberto) sai da tela (CSS) e da acessibilidade
  PIN.inertes = Array.from(document.body.children).filter(el => el.id !== "bloqueio" && !el.classList.contains("sprite") && !el.hasAttribute("aria-hidden"));
  for (const el of PIN.inertes) el.setAttribute("aria-hidden", "true");
  inerte(PIN.inertes, true);
  document.body.setAttribute("data-bloqueado", "");
  $("#bloq-confirma").hidden = true;
  $("#bloq-entrada").hidden = false;
  $("#bloq-esqueci").hidden = false;
  for (const b of $$("#teclado button[data-tecla]")) b.disabled = false;
  const n = errosPin();
  $("#bloq-erro").textContent = !subtleOk() ? "Este navegador não confere o PIN. Use “Esqueci o PIN”." : n ? restamTxt(n) : "";
  $("#bloqueio").hidden = false;
  pintarPontos(reg.n);
  // foco no painel (leitor de tela anuncia "Sobra bloqueado"); nenhuma tecla aparece como pressionada
  $("#bloqueio").focus({ preventScroll: true });
}
function desbloquear() {
  if (!PIN.ativo) return;
  PIN.ativo = false;
  PIN.digitado = "";
  document.body.removeAttribute("data-bloqueado");
  $("#bloqueio").hidden = true;
  for (const el of PIN.inertes) el.removeAttribute("aria-hidden");
  inerte(PIN.inertes, false);
  PIN.inertes = [];
  // folha ou diálogo abertos continuam modais
  if (DIALOGO) inerte(FUNDO().concat(FOLHA ? [FOLHA.el] : []), true); else if (FOLHA) inerte(FUNDO(), true);
  const alvo = DIALOGO ? $("[data-i]", DIALOGO.el) : FOLHA ? $("input, button", FOLHA.el) : null;
  if (alvo) alvo.focus({ preventScroll: true }); else if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  agendarRender();
}
function teclaPin(t) {
  if (!PIN.ativo || PIN.conferindo || !$("#bloq-confirma").hidden) return;
  const reg = registroPin();
  if (!reg) return desbloquear(); // PIN desligado em outra aba
  if (t === "apagar") PIN.digitado = PIN.digitado.slice(0, -1);
  else if (/^\d$/.test(t) && PIN.digitado.length < reg.n) PIN.digitado += t;
  else return;
  pintarPontos(reg.n);
  if (PIN.digitado.length === reg.n) conferirDigitado(reg);
}
async function conferirDigitado(reg) {
  if (!subtleOk()) { PIN.digitado = ""; pintarPontos(reg.n); return; }
  const caixa = $("#bloqueio");
  PIN.conferindo = true;
  caixa.setAttribute("aria-busy", "true");
  let ok = false;
  try { ok = await C.conferirPin(subtleOk(), PIN.digitado, reg); } catch (e) { ok = false; }
  PIN.conferindo = false;
  caixa.removeAttribute("aria-busy");
  if (!PIN.ativo) return;
  PIN.digitado = "";
  if (ok) { armazem.removeItem(CHAVE_PIN_ERROS); desbloquear(); return; }
  const n = errosPin() + 1;
  pref.gravar(CHAVE_PIN_ERROS, n);
  pintarPontos(reg.n);
  if (n >= PIN_MAX_ERROS) {
    $("#bloq-erro").textContent = "PIN errado 5 vezes. Saindo e apagando os dados deste aparelho…";
    for (const b of $$("#teclado button, #bloq-esqueci")) b.disabled = true;
    sairEApagar();
    return;
  }
  $("#bloq-erro").textContent = `PIN incorreto. ${restamTxt(n)}`;
}
function esqueciPin(passo) {
  if (!PIN.ativo) return;
  if (passo === "sair") {
    for (const b of $$("#bloq-confirma button")) b.disabled = true;
    sairEApagar();
    return;
  }
  const conf = passo === "confirmar";
  $("#bloq-confirma").hidden = !conf;
  $("#bloq-entrada").hidden = conf;
  $("#bloq-esqueci").hidden = conf;
  $(conf ? "#bloq-sair" : "#bloq-esqueci").focus();
}
// Ajustes → Segurança: ligar (PIN 2 vezes), desligar (pede o PIN atual) e o tempo
const campoPin = (id, rot) => `<label class="rotulo" for="${id}">${rot}</label><input id="${id}" data-campo="${id}" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="6" autocomplete="off" aria-describedby="e-${id}"><p class="erro" id="e-${id}" hidden></p>`;
function soDigitos(d, ids) {
  for (const id of ids) $(`#${id}`, d).addEventListener("input", ev => { ev.target.value = ev.target.value.replace(/\D/g, "").slice(0, 6); limparErro(d, id); });
}
function criarPin() {
  const sub = subtleOk();
  if (!sub) { toast("Este navegador não permite o PIN."); return; }
  let enviando = false;
  abrirDialogo({
    titulo: "Criar PIN", texto: "De 4 a 6 números. Ele vale só para este aparelho; se esquecer, é só sair e entrar de novo com a senha.",
    corpo: campoPin("pin1", "PIN") + campoPin("pin2", "Repita o PIN") + `<p class="erro" id="e-geral" role="alert" hidden></p>`,
    aoMontar: d => { soDigitos(d, ["pin1", "pin2"]); $("#pin1", d).focus(); },
    botoes: [{ rotulo: "Ativar PIN", classe: "btn-prim", acao: d => {
      if (enviando) return false;
      limparErros(d);
      const a = $("#pin1", d).value, b = $("#pin2", d).value;
      if (!C.pinValido(a)) { mostrarErro(d, { campo: "pin1", msg: "Use de 4 a 6 números." }); return false; }
      if (a !== b) { mostrarErro(d, { campo: "pin2", msg: "Os dois PINs não são iguais." }); return false; }
      enviando = true;
      const btn = $("[data-i='0']", d);
      btn.disabled = true;
      C.criarRegistroPin(sub, a, globalThis.crypto.getRandomValues(new Uint8Array(C.PIN_SAL_BYTES))).then(reg => {
        pref.gravar(CHAVE_PIN, reg);
        if (!registroPin()) throw new Error("sem storage");
        armazem.removeItem(CHAVE_PIN_ERROS);
        if (!PIN_MINUTOS.includes(pref.ler(CHAVE_PIN_MIN, null))) pref.gravar(CHAVE_PIN_MIN, 5);
        if (DIALOGO && DIALOGO.el === d) fecharDialogo();
        toast("PIN ativado neste aparelho");
        agendarRender();
      }).catch(() => {
        enviando = false;
        btn.disabled = false;
        if (d.isConnected) mostrarErro(d, { campo: "geral", msg: "Não foi possível guardar o PIN neste aparelho." });
      });
      return false;
    } }, { rotulo: "Cancelar" }],
  });
}
function desligarPin() {
  const reg = registroPin(), sub = subtleOk();
  const desligar = () => { armazem.removeItem(CHAVE_PIN); armazem.removeItem(CHAVE_PIN_ERROS); toast("PIN desligado neste aparelho"); agendarRender(); };
  if (!reg || !sub) { desligar(); return; }
  abrirDialogo({
    titulo: "Desligar o PIN?", texto: "Digite o PIN atual para desligar o bloqueio neste aparelho.",
    corpo: campoPin("pin0", "PIN atual"),
    aoMontar: d => { soDigitos(d, ["pin0"]); $("#pin0", d).focus(); },
    botoes: [{ rotulo: "Desligar", classe: "btn-prim", acao: d => {
      const v = $("#pin0", d).value;
      C.conferirPin(sub, v, reg).catch(() => false).then(ok => {
        if (!d.isConnected) return;
        if (!ok) { mostrarErro(d, { campo: "pin0", msg: "PIN incorreto." }); return; }
        if (DIALOGO && DIALOGO.el === d) fecharDialogo();
        desligar();
      });
      return false;
    } }, { rotulo: "Cancelar" }],
  });
}
function renderSeguranca() {
  const sec = $("#seguranca");
  sec.hidden = !S.fb;
  if (!S.fb) return;
  const reg = registroPin(), chk = $("#pin-ativo");
  chk.checked = !!reg;
  chk.disabled = !reg && !subtleOk();
  $("#pin-opcoes").hidden = !reg;
  const m = minutosPin();
  for (const b of $$("#pin-tempo [data-min]")) b.setAttribute("aria-pressed", String(+b.dataset.min === m));
}

// ─── v2.4: backup (lembrete e restauração) ───────────────────────────────────────────────────────────────────────
const CHAVE_AVISO_BK = "sobra.backup.aviso";
// Data do último export bem-sucedido em config/geral.ultimoBackup (update achatado), para o lembrete de 30 dias
function marcarBackup() {
  if (!S.db || emLeitura() || S.config.ultimoBackup === S.hoje) return;
  patchConfig({ ultimoBackup: S.hoje }).catch(e => tratarErroEscrita(e));
}
// Início: aviso discreto, uma vez por mês (some com "Fazer agora" ou "Agora não" até o mês seguinte)
function lembreteInicioHtml() {
  if (!S.db || emLeitura() || !S.configExiste || pref.ler(CHAVE_AVISO_BK, "") === S.mesAtual) return "";
  const temDados = S.recorrentes.length || S.parcelamentos.length || (S.meses.get(S.mesAtual) || []).length;
  const l = C.lembreteBackup(S.config.ultimoBackup, S.hoje);
  if (!temDados || !l.atrasado) return "";
  const txt = l.dias == null ? "Vocês ainda não fizeram um backup dos dados." : `O último backup foi há ${l.dias} dias.`;
  return `<section class="secao" id="aviso-backup" aria-label="Lembrete de backup"><p class="leg">${txt} O backup guarda uma cópia de tudo num arquivo.</p>
    <div class="acoes"><button type="button" class="btn-link" data-acao="backup-agora">Fazer agora</button><button type="button" class="btn-link" data-acao="backup-aviso-ok">Agora não</button></div></section>`;
}
function backupAgora() {
  pref.gravar(CHAVE_AVISO_BK, S.mesAtual);
  irPara("ajustes");
  prepararBackup();
  const s = $("#dados");
  if (s && typeof s.scrollIntoView === "function") s.scrollIntoView({ block: "start" });
}
// Restaurar backup (JSON): arquivo → validação (estrutura, versão e cada doc pelo sanear) → prévia → confirmação dupla
// → gravação com o mesmo id (set). Mesclagem: nada é apagado. Nenhuma escrita antes da 2ª confirmação.
const REST_MAX_BYTES = 20 * 1024 * 1024, REST_LOTE = 20;
const MSG_REST = Object.freeze({
  json: "Este arquivo não é um backup do Sobra (o JSON não abriu).",
  formato: "Este arquivo não é um backup do Sobra.",
  versao: "Este backup é de uma versão mais nova do Sobra. Atualize o app e tente de novo.",
  grande: "O backup é grande demais para restaurar aqui.",
  vazio: "Nada para restaurar neste backup.",
  arquivo: "Não deu para ler o arquivo. Tente de novo.",
});
const pad2 = n => String(n).padStart(2, "0");
const dataBackupTxt = iso => { const d = iso ? new Date(iso) : null; return d && !isNaN(d.getTime()) ? `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}` : "data desconhecida"; };
function abrirRestauracao() {
  if (emLeitura() || !S.db) return;
  const R = { fase: "escolher", plano: null, ops: null, el: null, fechada: false, gravando: false, lento: false, motivo: "" };
  R.el = abrirFolha({ chave: "restaurar", titulo: "Restaurar backup", corpo: `<div id="rest-corpo"></div>`, rodape: "", aoSalvar: () => {} });
  $(".folha-rodape", R.el).classList.add("rest-rodape");
  FOLHA.aoFechar = () => { R.fechada = true; };
  R.el.addEventListener("click", e => {
    const b = e.target.closest("[data-rest]");
    if (!b || b.disabled) return;
    const a = b.dataset.rest;
    if (a === "escolher") { const i = $("#rest-arquivo", R.el); i.value = ""; i.click(); }
    else if (a === "cancelar" || a === "fechar") fecharFolha();
    else if (a === "restaurar") confirmarRestauracao(R);
    else if (a === "tentar") gravarRestauracao(R);
  });
  pintarRestauracao(R);
}
function pintarRestauracao(R, erro = "") {
  const corpo = $("#rest-corpo", R.el), rod = $(".folha-rodape", R.el), p = R.plano;
  if (R.fase === "escolher") {
    corpo.innerHTML = `<p class="leg">Escolha o arquivo sobra-backup-….json baixado em Ajustes → Dados. Antes de gravar, você vê o que tem nele e confirma.</p>
      <input type="file" id="rest-arquivo" class="sr" accept="application/json,.json" tabindex="-1" aria-hidden="true"><p class="erro" id="e-rest" role="alert"${erro ? "" : " hidden"}>${esc(erro)}</p>`;
    rod.innerHTML = `<button type="button" class="btn-prim" data-rest="escolher" id="rest-escolher">Escolher arquivo</button>`;
    $("#rest-arquivo", R.el).addEventListener("change", ev => lerArquivoBackup(R, ev.target));
    $("#rest-escolher", R.el).focus();
    return;
  }
  if (R.fase === "previa") {
    const c = p.contagem, outros = [c.categorias ? qtd(c.categorias, "categoria", "categorias") : "", p.config ? "as configurações (meta, nomes e meses)" : ""].filter(Boolean);
    corpo.innerHTML = `<p class="rest-resumo" id="rest-resumo">${esc(`${qtd(c.lancamentos, "lançamento", "lançamentos")}, ${qtd(c.fixas, "fixa", "fixas")}, ${qtd(c.parcelamentos, "parcelamento", "parcelamentos")}, ${qtd(c.cartoes, "cartão", "cartões")}`)}</p>
      <p class="leg rest-de" id="rest-de">de ${esc(dataBackupTxt(p.exportadoEm))}</p><div class="rest-info">
      ${outros.length ? `<p class="leg">Também: ${esc(outros.join(" e "))}.</p>` : ""}
      ${p.descartados ? `<p class="leg alerta" id="rest-descartados">${esc(qtd(p.descartados, "item inválido fica de fora.", "itens inválidos ficam de fora."))}</p>` : ""}
      <p class="leg">É uma mesclagem: nada é apagado. O que tiver o mesmo id é substituído pela versão do backup; o resto fica como está.</p></div>`;
    rod.innerHTML = `<div class="duas"><button type="button" class="btn-sec" data-rest="cancelar">Cancelar</button><button type="button" class="btn-prim" data-rest="restaurar" id="rest-restaurar">Restaurar</button></div>`;
    $("#rest-restaurar", R.el).focus();
    return;
  }
  if (R.fase === "gravando") {
    const total = R.ops.length, feitos = R.ops.filter(o => o.ok).length;
    corpo.innerHTML = `<div class="rest-progresso" role="status"><p class="imp-msg" id="rest-msg">Restaurando ${feitos} de ${total}…</p><span class="barra" aria-hidden="true"><i data-w="${((100 * feitos) / Math.max(1, total)).toFixed(2)}"></i></span></div>`;
    rod.innerHTML = "";
    pintarEstilos(corpo);
    return;
  }
  if (R.fase === "falha") {
    const total = R.ops.length, falhas = R.ops.filter(o => !o.ok).length;
    corpo.innerHTML = `<div class="rest-progresso" role="alert"><p class="imp-msg" id="rest-msg">${total - falhas} de ${total} itens restaurados.</p><p class="erro" id="rest-erro">${esc(`${qtd(falhas, "item não foi gravado", "itens não foram gravados")}. ${R.motivo}`)}</p></div>`;
    rod.innerHTML = `<div class="duas"><button type="button" class="btn-sec" data-rest="fechar">Fechar</button><button type="button" class="btn-prim" data-rest="tentar" id="rest-tentar"${emLeitura() ? " disabled" : ""}>Tentar de novo (${falhas})</button></div>`;
    const t = $("#rest-tentar", R.el);
    if (t) t.focus();
  }
}
function lerArquivoBackup(R, inp) {
  const f = inp.files && inp.files[0];
  if (!f || R.fase !== "escolher") return;
  if (f.size > REST_MAX_BYTES) return pintarRestauracao(R, MSG_REST.grande);
  Promise.resolve().then(() => (typeof f.text === "function" ? f.text() : new Response(f).text())).then(txt => {
    if (R.fechada) return;
    const p = C.lerBackup(txt);
    if (p.erro) return pintarRestauracao(R, MSG_REST[p.erro] || MSG_REST.formato);
    if (!p.ops.length && !p.config) return pintarRestauracao(R, MSG_REST.vazio);
    R.plano = p;
    R.fase = "previa";
    pintarRestauracao(R);
  }, () => { if (!R.fechada) pintarRestauracao(R, MSG_REST.arquivo); });
}
function confirmarRestauracao(R) {
  if (R.fase !== "previa" || emLeitura()) return;
  const p = R.plano, total = p.ops.length + (p.config ? 1 : 0), de = dataBackupTxt(p.exportadoEm);
  const voltar = () => setTimeout(() => { const b = $("#rest-restaurar", R.el); if (b && !DIALOGO) b.focus(); }, 0);
  abrirDialogo({
    titulo: `Restaurar o backup de ${de}?`, texto: "Os itens com o mesmo id são substituídos pela versão do backup. Nada é apagado.",
    botoes: [{ rotulo: "Continuar", classe: "btn-prim", acao: () => {
      // a 2ª confirmação abre depois que esta fecha (o diálogo é um só)
      setTimeout(() => abrirDialogo({
        titulo: "Confirmar a restauração?", texto: `Vão ser gravados ${qtd(total, "item", "itens")} neste momento. O app não desfaz a restauração.`,
        botoes: [{ rotulo: "Restaurar agora", classe: "btn-prim", acao: () => { gravarRestauracao(R); } }, { rotulo: "Cancelar", acao: voltar }],
      }), 0);
    } }, { rotulo: "Cancelar", acao: voltar }],
  });
}
async function gravarRestauracao(R) {
  if (R.gravando || emLeitura() || (R.fase !== "previa" && R.fase !== "falha")) return;
  const p = R.plano;
  if (!R.ops) {
    R.ops = [];
    // config: a do backup, sem esconder meses do índice; sem config no backup, só indexa os meses restaurados
    const cfg = C.configRestaurada(p.config, brutos.config || S.config, p.meses);
    if (cfg) R.ops.push({ path: "config/geral", doc: cfg });
    else {
      const faltam = p.meses.filter(M => !S.config.meses[M]);
      if (faltam.length) R.indice = Object.fromEntries(faltam.map(M => [M, true]));
    }
    for (const o of p.ops) R.ops.push({ path: o.path, doc: o.doc });
  }
  R.gravando = true;
  R.fase = "gravando";
  S.pendentes.add("restaurar");
  if (!R.fechada) pintarRestauracao(R);
  if (R.indice) { const ix = R.indice; R.indice = null; patchConfig({ meses: ix }).catch(e => tratarErroEscrita(e)); }
  const pend = R.ops.filter(o => !o.ok), todas = [];
  let parar = null;
  for (let i = 0; i < pend.length && !parar; i += REST_LOTE) {
    const lote = pend.slice(i, i + REST_LOTE);
    const ps = lote.map(o => {
      o.erro = null;
      let w;
      try { w = escrever(o.path, "set", o.doc, false); } catch (e) { w = Promise.reject(e); }
      const q = w.then(() => { o.ok = true; }, e => { o.ok = false; o.erro = e; });
      if (R.lento) o.ok = true; // sem resposta do servidor: o SDK guarda na fila e grava quando a conexão voltar
      todas.push(q);
      return q;
    });
    if (R.lento) continue;
    // Firebase: depois de 4 s sem resposta, o resto vai para a fila do SDK sem esperar (como a importação)
    const r = S.db && S.db.escritaDireta ? await Promise.race([Promise.all(ps).then(() => "ok"), new Promise(res => setTimeout(res, PRAZO_SALVAR, "lento"))]) : await Promise.all(ps).then(() => "ok");
    if (r === "lento") { R.lento = true; for (const o of lote) if (!o.erro) o.ok = true; }
    const e = lote.map(o => o.erro).find(Boolean);
    if (e && ["permissao", "revogado", "limite"].includes(classe(e))) parar = e;
    if (!R.fechada) pintarRestauracao(R);
  }
  S.pendentes.delete("restaurar");
  R.gravando = false;
  // os meses lidos por get() (relatório, faturas, mês anterior) leem de novo com o que voltou
  pontuais.clear();
  carregarMesAnterior();
  agendarRender();
  const falhas = R.ops.filter(o => !o.ok);
  if (!falhas.length) {
    R.fase = "feito";
    if (FOLHA && FOLHA.chave === "restaurar") fecharFolha();
    toast(`Backup restaurado: ${qtd(R.ops.length, "item", "itens")}${R.lento ? " · salvando…" : ""}`, { dur: DESFAZER_MS });
    if (R.lento) Promise.all(todas).then(() => { const n = R.ops.filter(o => o.erro).length; if (n) toast(`${qtd(n, "item do backup não foi gravado", "itens do backup não foram gravados")}. Restaure de novo.`); });
    return;
  }
  R.fase = "falha";
  R.motivo = MSG_ERRO[tratarErroEscrita(parar || falhas.find(o => o.erro).erro)];
  if (R.fechada) { toast(`${R.ops.length - falhas.length} de ${R.ops.length} itens restaurados. ${R.motivo}`); return; }
  pintarRestauracao(R);
}

// ─── v2.4: service worker (abrir sem internet) ───────────────────────────────────────────────────────────────────
// Registrado depois do load, só em https (ou localhost); se falhar, o app funciona igual. A versão nova espera até a
// pessoa tocar em "Atualizar" (nunca recarrega sozinho no meio de uma edição).
const SW = { reg: null, esperando: null, recarregarAoTrocar: false, tinhaControle: false };
function registrarSW() {
  const sw = window.navigator && window.navigator.serviceWorker;
  if (!sw || typeof sw.register !== "function") return;
  if (location.protocol !== "https:" && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return;
  const ir = () => {
    SW.tinhaControle = !!sw.controller;
    sw.addEventListener("controllerchange", () => {
      if (SW.recarregarAoTrocar) { SW.recarregarAoTrocar = false; recarregar(); return; }
      // outra aba atualizou: esta continua com o código antigo até a pessoa tocar em Atualizar
      if (SW.tinhaControle) avisarAtualizacao(null);
      SW.tinhaControle = true;
    });
    Promise.resolve().then(() => sw.register("sw.js", { scope: "./", updateViaCache: "none" })).then(reg => {
      SW.reg = reg;
      if (reg.waiting && sw.controller) avisarAtualizacao(reg.waiting);
      reg.addEventListener("updatefound", () => {
        const novo = reg.installing;
        if (novo) novo.addEventListener("statechange", () => { if (novo.state === "installed" && sw.controller) avisarAtualizacao(novo); });
      });
    }).catch(() => { /* sem service worker: só não abre sem internet */ });
  };
  if (document.readyState === "complete") ir(); else window.addEventListener("load", ir, { once: true });
}
function avisarAtualizacao(w) {
  SW.esperando = w;
  T.atualizacao = aplicarAtualizacao;
  pintarToast();
}
function aplicarAtualizacao() {
  if (FOLHA || DIALOGO || S.pendentes.size) { toast("Termine o que está editando e toque em Atualizar."); return; }
  const w = SW.esperando;
  if (!w || w.state !== "installed") { recarregar(); return; }
  SW.recarregarAoTrocar = true;
  w.postMessage({ tipo: "pular-espera" });
  // se a troca não chegar, recarrega assim mesmo (a pessoa pediu e não há edição aberta)
  setTimeout(() => { if (SW.recarregarAoTrocar) { SW.recarregarAoTrocar = false; recarregar(); } }, 3000);
}

// Login (site, sem usuário): e-mail e senha do casal; a conta é criada no console do Firebase
const codigoAuth = e => String((e && e.code) || "").replace(/^auth\//, "");
function mostrarLogin() {
  const b = document.body;
  desbloquear(); // v2.4: sem sessão não há dado na tela; a senha protege
  if (b.hasAttribute("data-login")) return;
  fecharFolha(false);
  fecharDialogo(false);
  b.setAttribute("data-login", "");
  $("#login").hidden = false;
  const e = $("#login-email");
  (e.value ? $("#login-senha") : e).focus();
}
function esconderLogin() {
  document.body.removeAttribute("data-login");
  $("#login").hidden = true;
  $("#login-senha").value = "";
}
function avisoLogin(erro, aviso) {
  const p = $("#login-erro");
  p.textContent = erro || "";
  p.hidden = !erro;
  $("#login-aviso").textContent = aviso || "";
}
function entrar(e) {
  e.preventDefault();
  const btn = $("#login-entrar");
  if (!S.fb || btn.disabled) return;
  const email = $("#login-email").value.trim(), senha = $("#login-senha").value;
  avisoLogin("");
  if (!email) { avisoLogin("Digite o e-mail."); $("#login-email").focus(); return; }
  if (!senha) { avisoLogin("Digite a senha."); $("#login-senha").focus(); return; }
  const { FB, auth } = S.fb;
  btn.disabled = true;
  btn.textContent = "Entrando…";
  Promise.resolve().then(() => FB.signInWithEmailAndPassword(auth, email, senha)).then(() => { $("#login-senha").value = ""; }, err => {
    avisoLogin(MSG_LOGIN[codigoAuth(err)] || "Não foi possível entrar. Tente de novo.");
    $("#login-senha").focus();
  }).then(() => { btn.disabled = false; btn.textContent = "Entrar"; });
}
function esqueciSenha(b) {
  if (!S.fb || b.disabled) return;
  const email = $("#login-email").value.trim();
  avisoLogin("");
  if (!email) { avisoLogin("Digite o e-mail para receber o link."); $("#login-email").focus(); return; }
  const { FB, auth } = S.fb, ok = "Se o e-mail estiver cadastrado, enviamos um link para redefinir a senha.";
  b.disabled = true;
  Promise.resolve().then(() => FB.sendPasswordResetEmail(auth, email)).then(() => avisoLogin("", ok), err => {
    const c = codigoAuth(err);
    // Não revela se o e-mail existe
    if (c === "user-not-found") avisoLogin("", ok);
    else avisoLogin(["invalid-email", "too-many-requests", "network-request-failed"].includes(c) ? MSG_LOGIN[c] : "Não foi possível enviar o link. Tente de novo.");
  }).then(() => { b.disabled = false; });
}
function alternarSenha(b) {
  const i = $("#login-senha"), ver = i.type === "password";
  i.type = ver ? "text" : "password";
  b.textContent = ver ? "Ocultar" : "Mostrar";
  b.setAttribute("aria-pressed", String(ver));
}

const ACOES = {
  "mes-ant": () => trocarMes(C.addMonths(S.mesExibido, -1)),
  "mes-prox": () => trocarMes(C.addMonths(S.mesExibido, 1)),
  "mes-voltar": () => trocarMes(S.mesAtual),
  "btn-add": () => abrirLancamento(),
  "btn-lancar": () => abrirLancamento(),
  lancar: () => abrirLancamento(),
  "banner-acao": religar,
  "erro-tentar": () => { if (S.bootFalhou) return recarregar(); S.erroTela = false; $("#erro-tela").hidden = true; render(); },
  "limpar-filtros": () => { S.filtros = { texto: "", tipo: "todos", cat: "", quem: "" }; $("#busca").value = ""; renderExtrato(); },
  "fech-lancar": lancarSaldo,
  "fech-ignorar": ignorarSaldo,
  "guia-renda": () => abrirFixa("receita", null, "salario"),
  "guia-conta": () => abrirFixa("despesa"),
  "guia-parc": () => abrirParcelamento(),
  "guia-parc-nao": () => marcarGuia("parcelas"),
  "guia-meta": () => { irPara("ajustes"); $("#meta-valor").focus(); },
  "guia-meta-pular": () => marcarGuia("meta"),
  "guia-esconder": () => marcarGuia("oculto"),
  "nova-renda": () => abrirFixa("receita"),
  "nova-conta": () => abrirFixa("despesa"),
  "novo-parc": () => abrirParcelamento(),
  "conta-aba": t => { if (["fixas", "parcelas", "cartoes"].includes(t.dataset.conta)) { S.contasAba = t.dataset.conta; render(); } },
  "ir-cartoes": () => { S.contasAba = "cartoes"; irPara("fixas"); },
  // "Ver todas" das Próximas contas: sempre em Fixas (a aba Contas lembra o último segmento, que podia ser Cartões)
  "ir-fixas": () => { S.contasAba = "fixas"; irPara("fixas"); },
  "cartao-novo": () => dialogoCartao(null),
  importar: t => abrirImportacao(t.dataset.cartaoId || null),
  "cartao-abrir": t => abrirCartao(t.dataset.cartaoId),
  "cartao-restaurar": t => arquivarCartao(t.dataset.cartaoId, false),
  "fatura-paga": t => marcarFatura(t.dataset.cartaoId, t.dataset.m, true),
  "dia-atalho": t => abrirLancamento(null, "despesa", { cat: t.dataset.catId }),
  "dia-repetir": t => {
    const x = repetir[+t.dataset.rep];
    if (x) abrirLancamento(null, "despesa", { cat: x.cat, valor: x.ultimoValor, desc: x.desc, forma: x.forma, hoje: true, focoSalvar: true });
  },
  "an-cat": t => analiseParaExtrato(t.dataset.catId),
  fan: t => { if (["dia", "mes", "tudo"].includes(t.dataset.fan)) { S.filtroAnalise = t.dataset.fan; render(); } },
  "rel-compartilhar": compartilharRelatorio,
  "rel-pdf": () => { try { window.print(); } catch (e) { toast("Não foi possível abrir a impressão."); } },
  "cat-nova": () => dialogoCategoria(null),
  "cat-renomear": t => { const c = S.cats.find(x => x.id === t.dataset.catId); if (c) dialogoCategoria(c); },
  "cat-arquivar": t => { const c = S.cats.find(x => x.id === t.dataset.catId); if (c) gravarCategoria(c, { arquivada: true }, "Categoria arquivada"); },
  "cat-restaurar": t => { const c = S.cats.find(x => x.id === t.dataset.catId); if (c) gravarCategoria(c, { arquivada: false }, "Categoria restaurada"); },
  csv: exportarCSV,
  "csv-copiar": () => exportarCSV(true),
  "backup-preparar": prepararBackup,
  "backup-entregar": entregarBackup,
  "backup-copiar": () => { if (S.backup && S.backup.estado === "pronto") copiar(S.backup.dados, "Copiado", marcarBackup); },
  // v2.4
  "backup-agora": backupAgora,
  "backup-aviso-ok": () => { pref.gravar(CHAVE_AVISO_BK, S.mesAtual); render(); },
  restaurar: abrirRestauracao,
  "trocar-senha": trocarSenha,
  "pessoa-trocar": perguntarPessoa,
  "pessoas-editar": editarPessoas,
  sair,
  "login-mostrar": alternarSenha,
  "login-esqueci": esqueciSenha,
};

function ligarEventos() {
  document.addEventListener("click", e => {
    const g = e.target.closest && e.target.closest("button, [data-item]");
    if (g) ultimoGatilho = g;
  }, true);
  document.addEventListener("click", e => {
    const t = e.target.closest("button, [data-item]");
    if (!t || t.disabled || t.closest("#folha, #dialogo, #bloqueio")) return;
    if (t.id === "toast-acao") return acaoToast();
    if (t.dataset.tela) return irPara(t.dataset.tela);
    if (t.dataset.item) return abrirItem(t.dataset.item);
    const a = ACOES[t.dataset.acao || t.id];
    if (a) a(t);
  });
  document.addEventListener("change", e => {
    const t = e.target;
    if (!t.closest || t.closest("#folha, #dialogo")) return;
    const c = t.closest("[data-pago]");
    if (c) return marcarPago(c.dataset.pago, c.checked, !!c.closest("#proximas"));
    // v2.2: fatura fechada em "Próximas contas" e "Atribuir a…" das compras no crédito sem cartão
    const f = t.closest("[data-fatura]");
    if (f) { const [id, M] = f.dataset.fatura.split("|"); return marcarFatura(id, M, f.checked); }
    const a = t.closest("[data-atribuir]");
    if (a && a.value) {
      const refs = a.dataset.atribuir === "todos" ? itensSemCartao(infoCartoes()).map(refSC) : [a.dataset.atribuir];
      atribuir(refs, a.value);
    }
  });
  document.addEventListener("keydown", e => {
    // v2.4: bloqueado, o teclado físico digita o PIN e nada chega ao app por baixo
    if (PIN.ativo) {
      if (/^\d$/.test(e.key) || e.key === "Backspace") { e.preventDefault(); teclaPin(e.key === "Backspace" ? "apagar" : e.key); }
      else if (e.key === "Escape") e.preventDefault();
      return;
    }
    if (e.key !== "Escape") return;
    if (DIALOGO) { e.preventDefault(); if (!DIALOGO.fixo) fecharDialogo(); } else if (FOLHA) { e.preventDefault(); fecharFolha(); }
  });
  $("#bloqueio").addEventListener("click", e => {
    const b = e.target.closest("button");
    if (!b || b.disabled) return;
    if (b.dataset.tecla) return teclaPin(b.dataset.tecla);
    if (b.id === "bloq-esqueci") return esqueciPin("confirmar");
    if (b.id === "bloq-voltar") return esqueciPin("voltar");
    if (b.id === "bloq-sair") return esqueciPin("sair");
  });
  // Ajustes → Segurança: o interruptor só muda depois do diálogo (criar ou conferir o PIN)
  $("#pin-ativo").addEventListener("change", e => {
    const on = e.target.checked;
    e.target.checked = !on;
    if (on) criarPin(); else desligarPin();
  });
  $("#pin-tempo").addEventListener("click", e => {
    const b = e.target.closest("[data-min]");
    if (!b || !PIN_MINUTOS.includes(+b.dataset.min)) return;
    pref.gravar(CHAVE_PIN_MIN, +b.dataset.min);
    renderSeguranca();
  });
  $("#form-login").addEventListener("submit", entrar);
  $("#busca").addEventListener("input", e => { S.filtros.texto = e.target.value; renderExtrato(); });
  $("#filtro-tipo").addEventListener("click", e => { const b = e.target.closest("[data-ftipo]"); if (b) { S.filtros.tipo = b.dataset.ftipo; renderExtrato(); } });
  $("#filtro-cat").addEventListener("change", e => { S.filtros.cat = e.target.value; renderExtrato(); });
  $("#quem-ops").addEventListener("click", e => { const b = e.target.closest("[data-fquem]"); if (b) { S.filtros.quem = b.dataset.fquem; renderExtrato(); } });
  $("#cat-tipo").addEventListener("click", e => { const b = e.target.closest("[data-v]"); if (b) { S.catTipo = b.dataset.v; renderCats(); } });
  metaCampo = ligarValor($("#meta-valor"), 0, () => { metaSujo = true; }, true);
  $("#form-meta").addEventListener("submit", e => {
    e.preventDefault();
    if (emLeitura() || S.pendentes.has("meta")) return;
    const b = $("#meta-salvar");
    S.pendentes.add("meta");
    b.disabled = true;
    b.textContent = "Salvando…";
    let solto = false;
    const liberar = () => { S.pendentes.delete("meta"); b.disabled = false; b.textContent = "Salvar meta"; agendarRender(); };
    // Firebase sem internet: a meta já está no cache e na fila do SDK; depois de 4 s o botão volta (como a folha)
    const t = setTimeout(() => { if (S.db && S.db.escritaDireta) { solto = true; metaSujo = false; liberar(); toast("Salvando… conexão lenta", { dur: DESFAZER_MS }); } }, PRAZO_SALVAR);
    patchConfig(C.patchMeta(S.config, S.mesAtual, metaCampo.get()))
      .then(() => { metaSujo = false; toast("Meta salva"); }, err => erroFundo(err))
      .then(() => { clearTimeout(t); if (!solto) liberar(); });
  });
  const vv = window.visualViewport;
  if (vv) { vv.addEventListener("resize", ajustarViewport); vv.addEventListener("scroll", ajustarViewport); }
  document.addEventListener("visibilitychange", () => {
    // v2.4: PIN — escondido por mais que o tempo escolhido, bloqueia ao voltar
    if (document.visibilityState === "hidden") { PIN.escondidoEm = Date.now(); return; }
    if (document.visibilityState !== "visible") return;
    if (PIN.escondidoEm && Date.now() - PIN.escondidoEm > minutosPin() * 60000) bloquear();
    PIN.escondidoEm = 0;
    tick();
    religar();
    if (SW.reg && typeof SW.reg.update === "function") Promise.resolve().then(() => SW.reg.update()).catch(() => { /* sem rede */ });
  });
  window.addEventListener("online", religar);
}

// Virada do dia com o app aberto
function tick() {
  const h = hojeAgora();
  if (!h || h === S.hoje) return;
  const Mn = C.mesDe(h), virou = Mn !== S.mesAtual, eraAtual = S.mesExibido === S.mesAtual;
  S.hoje = h;
  if (virou) {
    S.mesAtual = Mn;
    if (eraAtual) trocarMes(Mn);
    carregarMesAnterior();
  }
  agendarRender();
}

function configurarUsuario(u) {
  if (!u) return;
  S.user = u;
  Promise.resolve().then(() => u.id()).then(id => { S.meuId = typeof id === "string" && id ? id : null; agendarRender(); }, () => { /* sem identidade */ });
  Promise.resolve().then(() => (typeof u.can === "function" ? u.can("data.write") : null)).then(v => {
    S.podeEscrever = v === true || v === false ? v : null;
    atualizarSalvar();
    agendarRender();
  }, () => { /* não informado */ });
}
const modoLocal = () => conectar(C.criarShim(armazem.ok ? armazem : null), "local");

// Caminho Firebase (site)
function abrirFirestore(FB, app) {
  const base = { ignoreUndefinedProperties: true };
  let cache = null;
  try { if (typeof indexedDB !== "undefined" && indexedDB) cache = FB.persistentLocalCache({ tabManager: FB.persistentMultipleTabManager() }); } catch (e) { cache = null; }
  if (cache) {
    try { return FB.initializeFirestore(app, { ...base, localCache: cache }); }
    catch (e) { console.warn("Sobra: cache do aparelho indisponível; usando só a memória", e && e.code); }
  }
  // Sem IndexedDB (aba anônima, navegador restrito). Se o IndexedDB falhar depois, o próprio SDK cai para a memória.
  return FB.initializeFirestore(app, { ...base, localCache: FB.memoryLocalCache() });
}
function iniciarFirebase(FB, cfg) {
  Object.assign(MSG_ERRO, MSG_ERRO_FB);
  identidade.casal = true;
  S.dl = baixarLocal;
  const app = FB.initializeApp(cfg);
  const auth = FB.initializeAuth(app, { persistence: [FB.indexedDBLocalPersistence, FB.browserLocalPersistence, FB.inMemoryPersistence] });
  try { auth.languageCode = "pt-BR"; } catch (e) { /* e-mails no idioma padrão do projeto */ }
  const fs = abrirFirestore(FB, app);
  S.fb = { FB, app, auth, fs, uid: null, email: "", ai: null, limpeza: null };
  // v2.4: "Sair e apagar" não conseguiu apagar o cache (outra aba segurava o IndexedDB): apaga agora, antes de usar o banco
  if (armazem.getItem(CHAVE_LIMPAR) === "1") {
    S.fb.limpeza = Promise.resolve().then(() => FB.clearIndexedDbPersistence(fs)).then(() => armazem.removeItem(CHAVE_LIMPAR), () => { /* tenta na próxima */ });
  }
  const t = setTimeout(() => { if (!S.db && !document.body.hasAttribute("data-login")) { S.bootLento = true; agendarRender(); } }, PRAZO_CONEXAO);
  FB.onAuthStateChanged(auth, u => {
    clearTimeout(t);
    if (S.bootLento) { S.bootLento = false; agendarRender(); }
    if (S.fb.uid) {
      // Saiu (aqui ou em outra aba) ou trocou de conta: recarrega para começar limpo
      if (!S.saindo && (!u || u.uid !== S.fb.uid)) recarregar();
      return;
    }
    if (!u) { mostrarLogin(); return; }
    S.fb.uid = u.uid;
    S.fb.email = u.email || "";
    S.podeEscrever = true;
    S.meuId = identidade.lerPessoa();
    esconderLogin();
    // Os dados do casal ficam sob casais/{uid}: as regras liberam só para o próprio login
    const ligar = () => conectar(C.criarAdaptador(FB, fs, `casais/${u.uid}`), "nuvem");
    if (S.fb.limpeza) S.fb.limpeza.then(ligar); else ligar();
  }, e => erroFatal(e));
}
function iniciar() {
  // v2.4: dentro de um iframe de outro site (js/guarda.js marcou o <html>), o app não inicia
  if (document.documentElement.hasAttribute("data-em-frame")) return;
  S.hoje = hojeAgora();
  S.mesAtual = C.mesDe(S.hoje);
  S.mesExibido = S.mesAtual;
  const f = pref.ler("sobra.forma", "pix");
  S.forma = C.FORMAS[f] ? f : "pix";
  const o = pref.ler("sobra.onb", {});
  S.onb = o && typeof o === "object" ? o : {};
  ligarEventos();
  // v2.4: com PIN neste aparelho, a tela de bloqueio vem antes de qualquer dado
  if (registroPin()) bloquear();
  render();
  registrarSW();
  // Fonte dos dados, por prioridade: hook de teste → Firebase (site) → Claude (artifact) → modo local
  const teste = ganchoTeste(), cl = globalThis.claude;
  // Nos testes, __SOBRA_TESTE__.config (se presente) substitui a config colada; config: null força o caminho sem Firebase
  const cfg = teste && "config" in teste ? teste.config : FIREBASE_CONFIG;
  if (teste && teste.FB) iniciarFirebase(teste.FB, cfg || { apiKey: "teste", projectId: "sobra-teste" });
  else if (cfg) {
    // vendor/firebase.js tem defer: roda antes do DOMContentLoaded
    const ir = () => (globalThis.FB ? iniciarFirebase(globalThis.FB, cfg) : erroFatal(new Error("vendor/firebase.js não carregou"), "Não foi possível carregar o app. Confira a internet e tente de novo."));
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => { try { ir(); } catch (e) { erroFatal(e); } }, { once: true });
    else ir();
  } else if (!cl || typeof cl.use !== "function") { S.dl = baixarLocal; modoLocal(); }
  else {
    const usar = nome => new Promise(res => {
      try { Promise.resolve(cl.use(nome)).then(res, () => res(null)); } catch (e) { res(null); }
    });
    const t = setTimeout(() => { if (!S.db) { S.bootLento = true; agendarRender(); } }, PRAZO_CONEXAO);
    usar("db").then(db => {
      clearTimeout(t);
      S.bootLento = false;
      if (db) conectar(db, "nuvem"); else modoLocal();
    });
    usar("user").then(configurarUsuario);
    usar("downloads").then(dl => { S.dl = dl || null; agendarRender(); });
  }
  setInterval(tick, 60000);
}
function erroFatal(e, msg) {
  try { console.error("Sobra: falha ao iniciar", e); } catch (x) { /* sem console */ }
  S.bootFalhou = true;
  S.erroTela = true;
  document.body.removeAttribute("data-login");
  document.body.dataset.estado = "erro";
  const box = document.getElementById("erro-tela");
  if (box) { box.hidden = false; if (msg) box.querySelector("p").textContent = msg; }
}
try { iniciar(); } catch (e) { erroFatal(e); }
}
