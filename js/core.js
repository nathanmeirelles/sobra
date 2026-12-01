"use strict";
{
const MAX = 999999999;
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MES3 = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const FORMAS = Object.freeze({ pix: "Pix", debito: "Débito", credito: "Crédito", dinheiro: "Dinheiro" });
const TIPOS = ["despesa", "receita"];
const RE_SEG = /^[A-Za-z0-9_\-.~:@+]+$/;
const RE_COR = /^#[0-9a-f]{6}$/i;
const PROIBIDAS = new Set(["__proto__", "constructor", "prototype"]);
const CATEGORIAS = Object.freeze([
  ["mercado", "Mercado", "despesa", "#62af7a"], ["alimentacao", "Alimentação fora", "despesa", "#f96f14"],
  ["transporte", "Transporte", "despesa", "#0a9cff"], ["moradia", "Moradia", "despesa", "#a782c2"],
  ["contas_casa", "Contas da casa", "despesa", "#c0970b"], ["saude", "Saúde", "despesa", "#09a199"],
  ["educacao", "Educação", "despesa", "#81af1d"], ["lazer", "Lazer", "despesa", "#ca71e0"],
  ["compras", "Compras", "despesa", "#cd8256"], ["cuidados", "Cuidados pessoais", "despesa", "#f562a2"],
  ["assinaturas", "Assinaturas", "despesa", "#22add0"], ["doacoes", "Doações", "despesa", "#8784f9"],
  // Dia a dia (v1.1): ordem alternada para vizinhas seguirem distintas também para daltonismo
  ["padaria", "Padaria", "despesa", "#bf8618", "dia"], ["doces", "Doces e balas", "despesa", "#f64acb", "dia"],
  ["cafe", "Café", "despesa", "#d18190", "dia"], ["bebidas", "Bebidas", "despesa", "#41a1e2", "dia"],
  ["lanches", "Lanches e salgados", "despesa", "#fd5813", "dia"], ["mercadinho", "Mercadinho", "despesa", "#b976fb", "dia"],
  ["outros", "Outros", "despesa", "#a69eab"],
  ["salario", "Salário", "receita", "#0bb980"], ["renda_extra", "Renda extra", "receita", "#b59a0b"],
  ["aulas_musica", "Aulas de música", "receita", "#a580fe"], ["reembolso", "Reembolso", "receita", "#119fb5"],
  ["outros_receita", "Outros", "receita", "#aea6b3"],
].map(([id, nome, tipo, cor, grupo = "geral"]) => Object.freeze({ id, nome, tipo, cor, grupo })));
const CAT_ID = new Map(CATEGORIAS.map(c => [c.id, c]));
// Site (v2.0): um login para o casal; cada aparelho escolhe quem é (p1/p2). Nomes editáveis em config/geral.pessoas.
const PESSOAS_PADRAO = Object.freeze({ p1: "Nathan", p2: "Esposa" });
const CAT_FIXAS = new Set(["outros", "outros_receita"]);
const PALETA = Object.freeze(CATEGORIAS.filter(c => c.tipo === "despesa" && c.grupo === "geral").map(c => c.cor));
// v2.2: cores dos cartões (texto branco com contraste ≥ 4,5 em todas)
const CORES_CARTAO = Object.freeze(["#7c3aed", "#c2410c", "#2563eb", "#0f766e", "#be185d", "#15803d", "#b91c1c", "#334155"]);
// grupo: só gasto pode ser "dia"; ausente ou inválido vale o do padrão (ou "geral")
const grupoOk = (g, tipo, padrao) => (tipo !== "despesa" ? "geral" : g === "dia" || g === "geral" ? g : padrao || "geral");

const pad = n => String(n).padStart(2, "0");
const ehInt = v => Number.isSafeInteger(v);
const ehObj = v => v !== null && typeof v === "object" && !Array.isArray(v);
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const erro = (code, msg) => Object.assign(new Error(msg), { code });

// Datas
function partesMes(M) {
  const m = typeof M === "string" && /^(\d{4})-(\d{2})$/.exec(M);
  if (!m) return null;
  const a = +m[1], n = +m[2];
  return n >= 1 && n <= 12 ? [a, n] : null;
}
function mesValido(M) { const p = partesMes(M); return !!p && p[0] >= 2000 && p[0] <= 2099; }
function diasNoMes(M) {
  const p = partesMes(M);
  if (!p) return 0;
  const [a, m] = p;
  if (m === 2) return (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0 ? 29 : 28;
  return m === 4 || m === 6 || m === 9 || m === 11 ? 30 : 31;
}
function dataValida(d) {
  const m = typeof d === "string" && /^(\d{4}-\d{2})-(\d{2})$/.exec(d);
  return !!m && mesValido(m[1]) && +m[2] >= 1 && +m[2] <= diasNoMes(m[1]);
}
const mesDe = d => (dataValida(d) ? d.slice(0, 7) : null);
function hojeISO(agora = new Date()) {
  if (!agora || typeof agora.getTime !== "function" || isNaN(agora.getTime())) return null;
  return `${agora.getFullYear()}-${pad(agora.getMonth() + 1)}-${pad(agora.getDate())}`;
}
function addMonths(M, n) {
  const p = partesMes(M);
  if (!p || !ehInt(n)) return null;
  const t = p[0] * 12 + p[1] - 1 + n, a = Math.floor(t / 12);
  return a >= 1000 && a <= 9999 ? `${a}-${pad(t - a * 12 + 1)}` : null;
}
function mesesEntre(A, B) {
  const a = partesMes(A), b = partesMes(B);
  return a && b ? b[0] * 12 + b[1] - (a[0] * 12 + a[1]) : null;
}
function dataNoMes(M, dia) {
  const dm = diasNoMes(M);
  return dm && ehInt(dia) && dia >= 1 ? `${M}-${pad(Math.min(dia, dm))}` : null;
}
const utc = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
const difDias = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
function rotuloDia(d, hoje) {
  if (!dataValida(d)) return "";
  if (dataValida(hoje)) {
    const k = difDias(d, hoje);
    if (k === 0) return "Hoje";
    if (k === 1) return "Ontem";
  }
  return `${SEMANA[new Date(utc(d)).getUTCDay()]}, ${+d.slice(8)} ${MES3[+d.slice(5, 7) - 1]}`;
}
const nomeMes = M => { const p = partesMes(M); return p ? MESES[p[1] - 1] : ""; };
const rotuloMes = M => { const p = partesMes(M); return p ? `${MESES[p[1] - 1]} de ${p[0]}` : ""; };
const mesCurto = M => { const p = partesMes(M); return p ? `${MES3[p[1] - 1]}/${p[0]}` : ""; };
function rotuloVencimento(d, hoje) {
  if (!dataValida(d) || !dataValida(hoje)) return "";
  const k = difDias(hoje, d);
  return k < 0 ? "Vencida" : k === 0 ? "Vence hoje" : k === 1 ? "Vence amanhã" : `Vence em ${k} dias`;
}

// Dinheiro (centavos inteiros)
const milhar = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
function partesValor(c) {
  const v = ehInt(c) ? c : 0, a = Math.abs(v);
  return [v < 0 ? "-" : "", Math.floor(a / 100), pad(a % 100)];
}
function fmt(c) { const [s, r, ct] = partesValor(c); return `${s}R$ ${milhar(r)},${ct}`; }
function fmtValor(c) { const [s, r, ct] = partesValor(c); return `${s}${milhar(r)},${ct}`; }
function fmtCSV(c) { const [s, r, ct] = partesValor(c); return `${s}${r},${ct}`; }
const pct = (a, b) => (Number.isFinite(a) && Number.isFinite(b) && b > 0 ? Math.round((100 * a) / b) : 0);
function mascara(t) {
  const d = String(t ?? "").replace(/\D/g, "").replace(/^0+/, "");
  return d.length > 9 ? null : d ? +d : 0;
}
function parseValor(t) {
  const s = String(t ?? "").replace(/[^\d.,]/g, "");
  if (!/\d/.test(s)) return null;
  let int = s, dec = "";
  const v = s.lastIndexOf(",");
  if (v >= 0) {
    if (s.indexOf(",") !== v) return null;
    int = s.slice(0, v);
    dec = s.slice(v + 1);
    if (dec.includes(".")) return null;
  } else {
    const p = s.lastIndexOf(".");
    if (p >= 0) {
      const ult = s.slice(p + 1);
      if (ult.length === 1 || ult.length === 2) { int = s.slice(0, p); dec = ult; }
      else if (ult.length !== 3) return null;
    }
  }
  if (dec.length > 2) return null;
  if (int.includes(".") && !/^\d{1,3}(\.\d{3})+$/.test(int)) return null;
  int = int.replace(/\./g, "");
  if (int.length > 10) return null;
  const c = (+int || 0) * 100 + (+dec.padEnd(2, "0") || 0);
  return c <= MAX ? c : null;
}

// Parcelas
function valorParcela(total, n, k) {
  const base = Math.floor(total / n);
  return k === 1 ? total - base * (n - 1) : base;
}
function cronograma(total, n) {
  if (!ehInt(total) || !ehInt(n) || total < 0 || n < 1 || n > 1000) return null;
  return Array.from({ length: n }, (_, i) => valorParcela(total, n, i + 1));
}
function totalParcelado(v, n, modo) {
  if (!ehInt(v) || !ehInt(n) || v < 0 || n < 1) return null;
  return modo === "parcela" ? v * n : v;
}
function parcelaNoMes(p, M) {
  if (!p || !ehInt(p.total) || !ehInt(p.n) || p.n < 1) return null;
  const d = mesesEntre(p.inicio, M);
  if (d === null) return null;
  const k = d + 1;
  return k >= 1 && k <= p.n ? { k, valor: valorParcela(p.total, p.n, k) } : null;
}
function progresso(p, M) {
  if (!p || !ehInt(p.total) || !ehInt(p.n) || p.n < 1) return null;
  const d = mesesEntre(p.inicio, M);
  if (d === null) return null;
  const k = d + 1, kk = Math.max(0, Math.min(p.n, k));
  const pago = kk ? valorParcela(p.total, p.n, 1) + Math.floor(p.total / p.n) * (kk - 1) : 0;
  return {
    k, n: p.n, valorMes: k >= 1 && k <= p.n ? valorParcela(p.total, p.n, k) : 0, falta: p.total - pago,
    fim: addMonths(p.inicio, p.n - 1), estado: k < 1 ? "futuro" : k > p.n ? "concluido" : "ativo",
  };
}

// Fixas e meta
const ativaEm = (r, M) => !!r && mesValido(M) && typeof r.inicio === "string" && r.inicio <= M && (r.fim == null || M <= r.fim);
function valorBase(r, M) {
  let v = 0;
  for (const x of (r && r.valores) || []) if (x.desde <= M) v = x.valor;
  return v;
}
function valorFixa(r, M) {
  if (!r) return 0;
  const aj = r.ajustes ? r.ajustes[M] : null;
  return aj != null && ehInt(aj) ? aj : valorBase(r, M);
}
function patchValorFixa(r, M, v, modo) {
  if (modo === "mes") return { ajustes: { [M]: v } };
  const valores = ((r && r.valores) || []).filter(x => x.desde < M).map(x => ({ desde: x.desde, valor: x.valor }));
  valores.push({ desde: M, valor: v });
  return { valores, ajustes: { [M]: null } };
}
function patchInicioFixa(r, novo) {
  const vs = (r && r.valores) || [];
  const v0 = vs.length && novo < vs[0].desde ? vs[0].valor : valorBase(r, novo);
  const ajustes = {};
  for (const k of Object.keys((r && r.ajustes) || {})) if (k < novo) ajustes[k] = null;
  return { inicio: novo, valores: [{ desde: novo, valor: v0 }, ...vs.filter(x => x.desde > novo).map(x => ({ desde: x.desde, valor: x.valor }))], ajustes };
}
const patchEncerrar = M => ({ fim: addMonths(M, -1) });
function metaNoMes(cfg, M) {
  for (const x of (cfg && cfg.metaHistorico) || []) if (M <= x.ate) return x.valor;
  return cfg && ehInt(cfg.metaEconomia) ? cfg.metaEconomia : 0;
}
function patchMeta(cfg, Mc, v) {
  const h = ((cfg && cfg.metaHistorico) || []).map(x => ({ ate: x.ate, valor: x.valor }));
  const ant = addMonths(Mc, -1);
  if (!h.length || h[h.length - 1].ate < ant) h.push({ ate: ant, valor: cfg && ehInt(cfg.metaEconomia) ? cfg.metaEconomia : 0 });
  return { metaHistorico: h, metaEconomia: v };
}

function resumoMes(M, dados, hoje) {
  const recs = (dados && dados.recorrentes) || [], parcs = (dados && dados.parcelamentos) || [];
  const lancs = (dados && dados.lancamentos) || [], cfg = (dados && dados.config) || {};
  let receitas = 0, fixas = 0, parcelas = 0, variaveis = 0, credito = 0;
  for (const r of recs) {
    if (!ativaEm(r, M)) continue;
    const v = valorFixa(r, M);
    if (r.tipo === "receita") receitas += v;
    else { fixas += v; if (r.forma === "credito") credito += v; }
  }
  for (const p of parcs) {
    const x = parcelaNoMes(p, M);
    if (x) { parcelas += x.valor; if (p.forma === "credito") credito += x.valor; }
  }
  const cats = new Map();
  for (const l of lancs) {
    if (l.tipo === "receita") { receitas += l.valor; continue; }
    variaveis += l.valor;
    if (l.forma === "credito") credito += l.valor;
    cats.set(l.cat, (cats.get(l.cat) || 0) + l.valor);
  }
  const meta = metaNoMes(cfg, M), livre = receitas - fixas - parcelas - meta, disponivel = livre - variaveis;
  const porCategoria = [...cats].map(([cat, valor]) => ({ cat, valor, pct: pct(valor, variaveis) }))
    .sort((a, b) => b.valor - a.valor || cmp(a.cat, b.cat));
  const mh = mesDe(hoje);
  const fase = !mh ? null : M < mh ? "passado" : M > mh ? "futuro" : "atual";
  const r = {
    receitas, fixas, parcelas, variaveis, meta, livre, disponivel, credito, porCategoria, fase,
    diasRestantes: null, porDia: null, gastoHoje: null, hojeDisp: null, semSaldoHoje: null, ritmo: null, semMargem: null,
  };
  if (fase !== "atual") return r;
  const dm = diasNoMes(M), dia = +hoje.slice(8, 10), dr = dm - dia + 1;
  let gh = 0;
  for (const l of lancs) if (l.tipo === "despesa" && l.data === hoje && l.origem !== "saldo") gh += l.valor;
  for (const p of parcs) if (p.data === hoje) { const x = parcelaNoMes(p, M); if (x) gh += x.valor; }
  const base = disponivel + gh;
  r.diasRestantes = dr;
  r.porDia = Math.floor(Math.max(0, disponivel) / dr);
  r.gastoHoje = gh;
  r.semSaldoHoje = base <= 0;
  r.hojeDisp = base > 0 ? Math.floor(base / dr) - gh : null;
  r.ritmo = livre > 0 ? { usadoPct: pct(variaveis, livre), decorridoPct: pct(dia, dm), alerta: variaveis * dm > dia * livre } : null;
  r.semMargem = livre <= 0;
  return r;
}

// Listas
const normalizar = s => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const primeiroNome = s => String(s ?? "").trim().split(/\s+/)[0] || "";
function agruparPorDia(lancs, hoje) {
  const m = new Map();
  for (const l of lancs || []) { if (!m.has(l.data)) m.set(l.data, []); m.get(l.data).push(l); }
  return [...m.keys()].sort().reverse().map(data => {
    const itens = m.get(data).slice().sort((a, b) => cmp(b.criadoEm || "", a.criadoEm || "") || cmp(a.id, b.id));
    return { data, rotulo: rotuloDia(data, hoje), itens, total: itens.reduce((s, l) => s + (l.tipo === "despesa" ? l.valor : 0), 0) };
  });
}
function itensFixas(recs, M) {
  return (recs || []).filter(r => ativaEm(r, M)).map(r => ({
    id: r.id, tipo: r.tipo, desc: r.desc, cat: r.cat, forma: r.forma, criadoPor: r.criadoPor,
    dia: Math.min(r.dia, diasNoMes(M)), data: dataNoMes(M, r.dia), valor: valorFixa(r, M),
    pago: !!(r.pagos && r.pagos[M]), ajustado: !!(r.ajustes && r.ajustes[M] != null),
  })).sort((a, b) => a.dia - b.dia || cmp(normalizar(a.desc), normalizar(b.desc)));
}
function itensParcelas(parcs, M) {
  return (parcs || []).map(p => {
    const x = parcelaNoMes(p, M);
    return x && {
      id: p.id, tipo: "despesa", desc: p.desc, cat: p.cat, forma: p.forma, criadoPor: p.criadoPor,
      k: x.k, n: p.n, valor: x.valor, data: dataNoMes(M, dataValida(p.data) ? +p.data.slice(8) : 1),
    };
  }).filter(Boolean).sort((a, b) => cmp(a.data, b.data) || cmp(normalizar(a.desc), normalizar(b.desc)));
}
function proximasContas(recs, hoje) {
  const M = mesDe(hoje);
  if (!M) return [];
  return itensFixas(recs, M).filter(i => i.tipo === "despesa" && !i.pago)
    .map(i => ({ ...i, rotulo: rotuloVencimento(i.data, hoje), vencida: i.data < hoje }));
}
function sugestoes(hist, texto, tipo, max = 5) {
  const q = normalizar(texto);
  if (!q) return [];
  const itens = (hist || []).filter(h => h && h.desc && !String(h.id || "").startsWith("saldo-") && (h.tipo || "despesa") === tipo)
    .sort((a, b) => cmp(b.criadoEm || "", a.criadoEm || ""));
  const vistos = new Set(), pre = [], meio = [];
  for (const h of itens) {
    const n = normalizar(h.desc);
    if (vistos.has(n)) continue;
    vistos.add(n);
    if (n.startsWith(q)) pre.push(h); else if (n.includes(q)) meio.push(h);
  }
  return pre.concat(meio).slice(0, max).map(h => ({ desc: h.desc, cat: h.cat }));
}
function rankCategorias(lancs, tipo, ativas) {
  const uso = new Map();
  for (const l of lancs || []) if (l.tipo === tipo) uso.set(l.cat, (uso.get(l.cat) || 0) + 1);
  return (ativas || []).filter(c => c.tipo === tipo).map((c, i) => ({ c, i, u: uso.get(c.id) || 0 }))
    .sort((a, b) => b.u - a.u || a.i - b.i).map(x => x.c);
}
function categoriasEfetivas(docs) {
  const porId = new Map((docs || []).filter(d => d && typeof d.id === "string").map(d => [d.id, d]));
  const padrao = CATEGORIAS.map(p => {
    const d = porId.get(p.id) || {};
    return {
      id: p.id, nome: typeof d.nome === "string" && d.nome.trim() ? d.nome.trim() : p.nome, tipo: p.tipo,
      cor: RE_COR.test(d.cor) ? d.cor : p.cor, grupo: grupoOk(d.grupo, p.tipo, p.grupo), arquivada: !CAT_FIXAS.has(p.id) && d.arquivada === true, padrao: true,
    };
  });
  const novas = [...porId.values()].filter(d => !CAT_ID.has(d.id) && TIPOS.includes(d.tipo) && typeof d.nome === "string" && d.nome.trim())
    .sort((a, b) => cmp(a.criadoEm || "", b.criadoEm || "") || cmp(normalizar(a.nome), normalizar(b.nome)))
    .map(d => ({ id: d.id, nome: d.nome.trim(), tipo: d.tipo, cor: RE_COR.test(d.cor) ? d.cor : PALETA[0], grupo: grupoOk(d.grupo, d.tipo), arquivada: d.arquivada === true, padrao: false }));
  return padrao.concat(novas);
}
function filtrarItens(itens, f, meuId) {
  f = f || {};
  const q = normalizar(f.texto);
  return (itens || []).filter(i =>
    (!f.tipo || f.tipo === "todos" || i.tipo === f.tipo) &&
    (!f.cat || i.cat === f.cat) &&
    (!f.quem || (f.quem === "eu" ? meuId != null && i.criadoPor === meuId : i.criadoPor === f.quem)) &&
    (!q || normalizar(`${i.desc || ""} ${i.catNome || ""}`).includes(q)));
}
function cardFechamento(Mp, resP, temLanc, cfg, idsDoMes) {
  if (!temLanc || !resP || !ehInt(resP.disponivel) || resP.disponivel === 0 || Math.abs(resP.disponivel) > MAX) return null;
  if (cfg && cfg.fechamentos && cfg.fechamentos[Mp] != null) return null;
  const id = "saldo-" + Mp;
  if (idsDoMes && (typeof idsDoMes.has === "function" ? idsDoMes.has(id) : idsDoMes.includes(id))) return null;
  const rec = resP.disponivel > 0;
  return { id, tipo: rec ? "receita" : "despesa", valor: Math.abs(resP.disponivel), desc: "Saldo de " + nomeMes(Mp), cat: rec ? "outros_receita" : "outros", origem: "saldo" };
}

// Dia a dia e análise (só gastos; receitas são ignoradas)
const normDesc = s => normalizar(s);
const ehGasto = l => !!l && l.tipo !== "receita" && ehInt(l.valor) && l.valor > 0;
const maisRecente = (a, b) => cmp(a.data || "", b.data || "") || cmp(a.criadoEm || "", b.criadoEm || "") || cmp(String(a.id ?? ""), String(b.id ?? ""));
const idsDia = cats => new Set((cats || []).filter(c => c && c.tipo === "despesa" && c.grupo === "dia").map(c => c.id));
function faseDe(M, hoje) {
  const mh = mesDe(hoje);
  return !mh || !mesValido(M) ? null : M < mh ? "passado" : M > mh ? "futuro" : "atual";
}
function agruparItens(lancs) {
  const m = new Map();
  for (const l of lancs || []) {
    const chave = ehGasto(l) ? normDesc(l.desc) : "";
    if (!chave) continue;
    const g = m.get(chave);
    if (!g) { m.set(chave, { chave, n: 1, total: l.valor, ult: l }); continue; }
    g.n += 1;
    g.total += l.valor;
    if (maisRecente(l, g.ult) > 0) g.ult = l;
  }
  return [...m.values()].map(({ chave, n, total, ult }) => ({
    chave, desc: String(ult.desc).trim(), n, total, ultimoValor: ult.valor, ultimaData: ult.data || null, cat: ult.cat, forma: ult.forma || null,
  })).sort((a, b) => b.total - a.total || b.n - a.n || cmp(a.chave, b.chave));
}
function rankingCategorias(itens, anteriores) {
  const somar = lista => {
    const m = new Map();
    for (const l of lista || []) {
      if (!ehGasto(l)) continue;
      const x = m.get(l.cat) || { total: 0, n: 0 };
      x.total += l.valor;
      x.n += 1;
      m.set(l.cat, x);
    }
    return m;
  };
  const atual = somar(itens), ant = anteriores ? somar(anteriores) : null;
  const totalGeral = [...atual.values()].reduce((s, x) => s + x.total, 0);
  const compara = !!ant && [...ant.values()].reduce((s, x) => s + x.total, 0) > 0;
  return [...atual].map(([cat, { total, n }]) => {
    const a = compara ? ant.get(cat) : null;
    return { cat, total, n, pct: totalGeral > 0 ? Math.round((total * 100) / totalGeral) : 0, delta: a ? total - a.total : null, novo: compara && !a };
  }).sort((x, y) => y.total - x.total || y.n - x.n || cmp(x.cat, y.cat));
}
function corteMesmoDia(lancs, Mant, dia) {
  const dm = diasNoMes(Mant);
  if (!dm || !ehInt(dia) || dia < 1) return [];
  const lim = Math.min(dia, dm);
  return (lancs || []).filter(l => l && dataValida(l.data) && l.data.slice(0, 7) === Mant && +l.data.slice(8) <= lim);
}
// mediaDia: ÷ dia de hoje no mês atual, ÷ diasNoMes nos passados, null no futuro
function resumoDiaADia(lancs, cats, M, hoje) {
  const dia = idsDia(cats);
  let total = 0, n = 0, mes = 0;
  for (const l of lancs || []) {
    if (!ehGasto(l)) continue;
    mes += l.valor;
    if (dia.has(l.cat)) { total += l.valor; n += 1; }
  }
  const f = faseDe(M, hoje), dm = diasNoMes(M), d = f === "atual" ? +hoje.slice(8, 10) : 0;
  return {
    total, n, mediaDia: f === "atual" ? Math.floor(total / d) : f === "passado" ? Math.floor(total / dm) : null,
    pctDoMes: pct(total, mes), projecao: f === "atual" && d >= 5 ? Math.floor((total * dm) / d) : null,
  };
}
function frequentesDiaADia(lancs, cats, max = 4) {
  const dia = idsDia(cats);
  return agruparItens((lancs || []).filter(l => l && dia.has(l.cat))).filter(i => i.n >= 2)
    .sort((a, b) => b.n - a.n || cmp(b.ultimaData || "", a.ultimaData || "") || cmp(a.chave, b.chave)).slice(0, Math.max(0, max));
}

// Validação
const MSG_MAX = "O valor máximo é R$ 9.999.999,99.";
function erroValor(v) { return !ehInt(v) || v <= 0 ? "Digite um valor." : v > MAX ? MSG_MAX : null; }
function erroParcelas(v, n, modo, min) {
  if (!ehInt(n) || n < min || n > 72) return { campo: "n", msg: `Parcelas: de ${min} a 72.` };
  const total = totalParcelado(v, n, modo);
  if (total > MAX) return { campo: "valor", msg: "O total passa de R$ 9.999.999,99." };
  if (total < n) return { campo: "valor", msg: `Valor pequeno demais para ${n} parcelas.` };
  return null;
}
function validarLancamento(l) {
  if (!l || !TIPOS.includes(l.tipo)) return { campo: "tipo", msg: "Escolha gasto ou receita." };
  const m = erroValor(l.valor);
  if (m) return { campo: "valor", msg: m };
  if (l.parcelado) { const e = erroParcelas(l.valor, l.n, l.modo, 1); if (e) return e; }
  if (!l.cat) return { campo: "cat", msg: "Escolha uma categoria." };
  if (!dataValida(l.data)) return { campo: "data", msg: "Data inválida." };
  if (l.tipo === "despesa" && !FORMAS[l.forma] && l.origem !== "saldo") return { campo: "forma", msg: "Escolha a forma de pagamento." };
  return null;
}
function validarFixa(f) {
  if (!f || !TIPOS.includes(f.tipo)) return { campo: "tipo", msg: "Escolha conta ou renda." };
  if (!String(f.desc ?? "").trim()) return { campo: "desc", msg: "Dê um nome à conta." };
  const m = erroValor(f.valor);
  if (m) return { campo: "valor", msg: m };
  if (!f.cat) return { campo: "cat", msg: "Escolha uma categoria." };
  if (!ehInt(f.dia) || f.dia < 1 || f.dia > 31) return { campo: "dia", msg: "Dia: de 1 a 31." };
  if (!mesValido(f.inicio)) return { campo: "inicio", msg: "Mês inválido." };
  if (f.fim != null && (!mesValido(f.fim) || f.fim < f.inicio)) return { campo: "fim", msg: "O fim precisa ser depois do início." };
  return null;
}
function validarParcelamento(p) {
  if (!p) return { campo: "valor", msg: "Digite um valor." };
  const m = erroValor(p.valor);
  if (m) return { campo: "valor", msg: m };
  const e = erroParcelas(p.valor, p.n, p.modo, 2);
  if (e) return e;
  if (!p.cat) return { campo: "cat", msg: "Escolha uma categoria." };
  if (!mesValido(p.inicio)) return { campo: "inicio", msg: "Mês inválido." };
  return null;
}
function validarCategoria(c, ativasDoTipo) {
  const nome = String((c && c.nome) ?? "").trim();
  if (!nome) return { campo: "nome", msg: "Dê um nome à categoria." };
  if (nome.length > 24) return { campo: "nome", msg: "Use até 24 caracteres." };
  const n = normalizar(nome);
  if ((ativasDoTipo || []).some(a => a.id !== (c && c.id) && normalizar(a.nome) === n)) return { campo: "nome", msg: "Já existe uma categoria com esse nome." };
  return null;
}
// Cartão: nome (sem cara de número de cartão), dias de 1 a 31 e limite opcional (0 ou null = sem limite)
function validarCartao(k, ativos) {
  const nome = String((k && k.nome) ?? "").trim();
  if (!nome) return { campo: "nome", msg: "Dê um nome ao cartão." };
  if (nome.length > 24) return { campo: "nome", msg: "Use até 24 caracteres." };
  if (/\d{6,}/.test(nome.replace(/[\s.\-]/g, ""))) return { campo: "nome", msg: "Não guarde o número do cartão: use só um nome, como “Nubank”." };
  const n = normalizar(nome);
  if ((ativos || []).some(a => a.id !== (k && k.id) && normalizar(a.nome) === n)) return { campo: "nome", msg: "Já existe um cartão com esse nome." };
  if (!ehInt(k.fechamento) || k.fechamento < 1 || k.fechamento > 31) return { campo: "fechamento", msg: "Escolha o dia do fechamento." };
  if (!ehInt(k.vencimento) || k.vencimento < 1 || k.vencimento > 31) return { campo: "vencimento", msg: "Escolha o dia do vencimento." };
  if (k.limite != null && k.limite !== 0) { const m = erroValor(k.limite); if (m) return { campo: "limite", msg: m }; }
  return null;
}

// Saneamento de documentos lidos do banco
const texto = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const inteiro = (v, min, max) => (ehInt(v) && v >= min && v <= max ? v : null);
const catOk = (c, tipo) => (typeof c === "string" && RE_SEG.test(c) ? c : tipo === "receita" ? "outros_receita" : "outros");
const pessoasOk = o => ({ p1: texto(ehObj(o) ? o.p1 : "", 24) || PESSOAS_PADRAO.p1, p2: texto(ehObj(o) ? o.p2 : "", 24) || PESSOAS_PADRAO.p2 });
function porMes(o, f) {
  const r = {};
  if (ehObj(o)) for (const k of Object.keys(o)) if (mesValido(k)) { const v = f(o[k]); if (v !== undefined) r[k] = v; }
  return r;
}
function sanear(tipoDoc, id, d, M) {
  if (!ehObj(d) || typeof id !== "string" || !RE_SEG.test(id)) return null;
  const forma = FORMAS[d.forma] ? d.forma : null;
  const criadoPor = typeof d.criadoPor === "string" && d.criadoPor ? d.criadoPor : null;
  const criadoEm = typeof d.criadoEm === "string" ? d.criadoEm : "", atualizadoEm = typeof d.atualizadoEm === "string" ? d.atualizadoEm : "";
  if (tipoDoc === "config") {
    return {
      schema: 1, metaEconomia: inteiro(d.metaEconomia, 0, MAX) ?? 0,
      metaHistorico: (Array.isArray(d.metaHistorico) ? d.metaHistorico : [])
        .filter(x => ehObj(x) && mesValido(x.ate) && inteiro(x.valor, 0, MAX) !== null)
        .map(x => ({ ate: x.ate, valor: x.valor })).sort((a, b) => cmp(a.ate, b.ate)),
      fechamentos: porMes(d.fechamentos, v => (v === "lancado" || v === "ignorado" || v === null ? v : undefined)),
      meses: porMes(d.meses, v => (v === true ? true : undefined)), pessoas: pessoasOk(d.pessoas), atualizadoEm,
      // v2.4: data (AAAA-MM-DD) do último backup exportado, para o lembrete de 30 dias
      ultimoBackup: dataValida(d.ultimoBackup) ? d.ultimoBackup : null,
    };
  }
  if (tipoDoc === "categoria") {
    const p = CAT_ID.get(id), tipo = p ? p.tipo : TIPOS.includes(d.tipo) ? d.tipo : null;
    const nome = texto(d.nome, 24) || (p ? p.nome : "");
    if (!tipo || !nome) return null;
    return { id, nome, tipo, cor: RE_COR.test(d.cor) ? d.cor.toLowerCase() : p ? p.cor : PALETA[0], grupo: grupoOk(d.grupo, tipo, p && p.grupo), arquivada: d.arquivada === true, criadoEm, atualizadoEm };
  }
  // v2.2: cartão de crédito. Só nome, dias, limite, cor e dono: nunca número, CVV ou validade.
  if (tipoDoc === "cartao") {
    const nome = texto(d.nome, 24), fechamento = inteiro(d.fechamento, 1, 31), vencimento = inteiro(d.vencimento, 1, 31);
    if (!nome || fechamento === null || vencimento === null) return null;
    const cor = typeof d.cor === "string" ? d.cor.toLowerCase() : "";
    return {
      id, nome, fechamento, vencimento, limite: inteiro(d.limite, 1, MAX), cor: CORES_CARTAO.includes(cor) ? cor : CORES_CARTAO[0],
      dono: d.dono === "p1" || d.dono === "p2" ? d.dono : null, arquivado: d.arquivado === true,
      pagas: porMes(d.pagas, v => (typeof v === "boolean" ? v : undefined)), criadoPor, criadoEm, atualizadoEm,
    };
  }
  // cartão do item: só no crédito (com outra forma vale null)
  const cartao = forma === "credito" && typeof d.cartao === "string" && RE_SEG.test(d.cartao) ? d.cartao : null;
  if (tipoDoc === "recorrente") {
    const desc = texto(d.desc, 40), dia = inteiro(d.dia, 1, 31);
    if (!TIPOS.includes(d.tipo) || !mesValido(d.inicio) || !desc || dia === null) return null;
    const vals = new Map();
    for (const x of Array.isArray(d.valores) ? d.valores : []) if (ehObj(x) && mesValido(x.desde) && inteiro(x.valor, 1, MAX) !== null) vals.set(x.desde, x.valor);
    if (!vals.size) return null;
    return {
      id, tipo: d.tipo, desc, cat: catOk(d.cat, d.tipo), dia, inicio: d.inicio, fim: mesValido(d.fim) ? d.fim : null,
      valores: [...vals].sort((a, b) => cmp(a[0], b[0])).map(([desde, valor]) => ({ desde, valor })),
      ajustes: porMes(d.ajustes, v => (v === null ? null : inteiro(v, 1, MAX) ?? undefined)),
      pagos: porMes(d.pagos, v => (typeof v === "boolean" ? v : undefined)), forma, cartao, criadoPor, criadoEm, atualizadoEm,
    };
  }
  if (tipoDoc === "parcelamento") {
    const n = inteiro(d.n, 2, 72), total = inteiro(d.total, 1, MAX);
    if (n === null || total === null || total < n || !mesValido(d.inicio)) return null;
    return { id, desc: texto(d.desc, 60), cat: catOk(d.cat, "despesa"), data: dataValida(d.data) ? d.data : null, total, n, inicio: d.inicio, forma, cartao, criadoPor, criadoEm, atualizadoEm };
  }
  if (tipoDoc === "lancamento") {
    if (!TIPOS.includes(d.tipo) || inteiro(d.valor, 1, MAX) === null) return null;
    const Mx = mesValido(M) ? M : mesDe(d.data);
    if (!Mx) return null;
    const data = dataValida(d.data) && d.data.slice(0, 7) === Mx ? d.data : dataNoMes(Mx, dataValida(d.data) ? +d.data.slice(8) : 1);
    return {
      id, tipo: d.tipo, valor: d.valor, desc: texto(d.desc, 60), cat: catOk(d.cat, d.tipo), data,
      forma: d.tipo === "receita" ? null : forma, cartao: d.tipo === "receita" ? null : cartao, origem: d.origem === "saldo" || d.origem === "importacao" ? d.origem : null, criadoPor, criadoEm, atualizadoEm,
    };
  }
  return null;
}

// CSV do mês
function celula(s) {
  s = String(s ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function csvMes(M, dados, nomeCat, nomeDe) {
  const nc = typeof nomeCat === "function" ? nomeCat : c => c;
  const nd = typeof nomeDe === "function" ? nomeDe : () => "";
  const d = dados || {}, linhas = [];
  const lancs = (d.lancamentos || []).slice().sort((a, b) => cmp(a.data, b.data) || cmp(a.criadoEm || "", b.criadoEm || ""));
  for (const l of lancs) linhas.push([l.data, l.tipo, l.desc, nc(l.cat, l.tipo), l.forma, l.valor, nd(l.criadoPor), l.origem === "saldo" ? "Saldo do mês anterior" : "Lançamento"]);
  for (const f of itensFixas(d.recorrentes, M)) linhas.push([f.data, f.tipo, f.desc, nc(f.cat, f.tipo), f.forma, f.valor, nd(f.criadoPor), f.tipo === "receita" ? "Renda fixa" : "Conta fixa"]);
  for (const p of itensParcelas(d.parcelamentos, M)) linhas.push([p.data, "despesa", p.desc, nc(p.cat, "despesa"), p.forma, p.valor, nd(p.criadoPor), `Parcela ${p.k}/${p.n}`]);
  linhas.sort((a, b) => cmp(a[0], b[0]));
  const corpo = linhas.map(([data, tipo, desc, cat, forma, valor, quem, origem]) =>
    [data, tipo === "receita" ? "Receita" : "Gasto", celula(desc), celula(cat), FORMAS[forma] || "", fmtCSV(tipo === "receita" ? valor : -valor), celula(quem), celula(origem)].join(";"));
  return "﻿" + ["data;tipo;descricao;categoria;forma;valor;quem;origem", ...corpo].map(l => l + "\r\n").join("");
}

// Utilitários e shim do banco
function deepMerge(a, b) {
  if (!ehObj(b)) return b === undefined ? a : b;
  const out = ehObj(a) ? { ...a } : {};
  for (const k of Object.keys(b)) {
    if (PROIBIDAS.has(k)) continue;
    out[k] = ehObj(b[k]) ? deepMerge(out[k], b[k]) : b[k];
  }
  return out;
}
function congelar(v) {
  if (v && typeof v === "object" && !Object.isFrozen(v)) { Object.freeze(v); for (const k of Object.keys(v)) congelar(v[k]); }
  return v;
}
function validarPath(p, doc) {
  const s = typeof p === "string" ? p.split("/") : [];
  if (!s.length || !s.every(x => RE_SEG.test(x)) || (s.length % 2 === 0) !== doc) throw new TypeError("Caminho inválido: " + String(p));
}
function criarShim(storage) {
  const CHAVE = "sobra.local.v1";
  const banco = Object.create(null), ouvintes = new Set();
  let persistente = false;
  if (storage) {
    try {
      const t = storage.getItem(CHAVE), o = t ? JSON.parse(t) : {};
      if (ehObj(o)) for (const k of Object.keys(o)) {
        try { validarPath(k, true); if (ehObj(o[k])) banco[k] = o[k]; } catch (e) { /* entrada inválida descartada */ }
      }
      storage.setItem(CHAVE, JSON.stringify(banco));
      persistente = true;
    } catch (e) { persistente = false; }
  }
  const tem = p => Object.prototype.hasOwnProperty.call(banco, p);
  const copia = v => JSON.parse(JSON.stringify(v));
  const meta = () => ({ fromCache: false, hasPendingWrites: false });
  function snapDoc(p) {
    const ex = tem(p), v = ex ? congelar(copia(banco[p])) : undefined;
    return { id: p.slice(p.lastIndexOf("/") + 1), exists: ex, data: () => v, metadata: meta() };
  }
  function snapCol(p) {
    const pre = p + "/";
    const docs = Object.keys(banco).filter(k => k.startsWith(pre) && k.indexOf("/", pre.length) < 0).sort().map(snapDoc);
    return { docs, size: docs.length, empty: docs.length === 0, docChanges: () => [], metadata: meta() };
  }
  function emitir(o) { if (o.ativo) o.next(o.col ? snapCol(o.path) : snapDoc(o.path)); }
  function gravar(p, v) {
    const tinha = tem(p), antes = banco[p];
    if (v === undefined) delete banco[p]; else banco[p] = v;
    if (persistente) {
      try { storage.setItem(CHAVE, JSON.stringify(banco)); } catch (e) {
        if (tinha) banco[p] = antes; else delete banco[p];
        throw erro("unknown", "Não foi possível gravar neste aparelho.");
      }
    }
    const col = p.slice(0, p.lastIndexOf("/"));
    for (const o of ouvintes) if (o.path === p || o.path === col) Promise.resolve().then(() => emitir(o));
  }
  function ouvir(p, col, next, err) {
    if (typeof next !== "function") throw new TypeError("onSnapshot precisa de uma função.");
    const o = { path: p, col, next, err, ativo: true };
    ouvintes.add(o);
    Promise.resolve().then(() => emitir(o));
    return () => { o.ativo = false; ouvintes.delete(o); };
  }
  const assinc = f => new Promise((res, rej) => { try { res(f()); } catch (e) { rej(e); } });
  const objeto = d => { if (!ehObj(d)) throw erro("invalid_argument", "Dados inválidos."); return copia(d); };
  function docRef(p) {
    validarPath(p, true);
    return Object.freeze({
      id: p.slice(p.lastIndexOf("/") + 1), path: p,
      get: () => assinc(() => snapDoc(p)),
      set: d => assinc(() => { gravar(p, objeto(d)); }),
      update: d => assinc(() => {
        const o = objeto(d);
        if (!tem(p)) throw erro("not_found", "Documento não existe.");
        gravar(p, deepMerge(banco[p], o));
      }),
      delete: () => assinc(() => { if (tem(p)) gravar(p, undefined); }),
      onSnapshot: (next, err) => ouvir(p, false, next, err),
    });
  }
  function colRef(p) {
    validarPath(p, false);
    return Object.freeze({
      id: p.slice(p.lastIndexOf("/") + 1), path: p,
      doc: id => { if (typeof id !== "string") throw new TypeError("Id inválido."); return docRef(p + "/" + id); },
      get: () => assinc(() => snapCol(p)),
      onSnapshot: (next, err) => ouvir(p, true, next, err),
    });
  }
  return Object.freeze({ doc: docRef, collection: colRef, persistente });
}

// Adaptador Firestore (site): mesma interface do db do artifact e do shim, com a semântica dele.
// FB = módulo do Firebase (bundle ou falso dos testes); fs = instância do Firestore; raiz = doc onde ficam os dados do casal.
const ERROS_FS = Object.freeze({
  "permission-denied": "permission_denied", unauthenticated: "permission_denied", "not-found": "not_found",
  unavailable: "unavailable", "deadline-exceeded": "unavailable", "resource-exhausted": "resource_exhausted", "invalid-argument": "invalid_argument",
});
const CODIGOS_APP = new Set(Object.values(ERROS_FS));
function erroFirestore(e) {
  const c = String((e && e.code) || "").replace(/^firestore\//, "");
  const x = erro(CODIGOS_APP.has(c) ? c : ERROS_FS[c] || "unavailable", (e && e.message) || "Falha no banco.");
  if (e && e !== x) x.causa = e;
  return x;
}
// Objeto simples de qualquer realm (protótipo Object.prototype ou null); FieldPath, Date etc. não são achatados
const simples = v => { if (v === null || typeof v !== "object" || Array.isArray(v)) return false; const p = Object.getPrototypeOf(v); return p === null || Object.getPrototypeOf(p) === null; };
function criarAdaptador(FB, fs, raiz) {
  const pre = raiz ? String(raiz).replace(/\/+$/, "") + "/" : "";
  // updateDoc SUBSTITUI mapas aninhados; o db do artifact fazia merge. Achata objetos simples em caminhos de campo
  // (FieldPath, forma varargs): {pagos: {"2026-12": true}} → FieldPath("pagos", "2026-12"). Arrays e valores não-objeto
  // substituem o campo; objeto aninhado vazio não gera nada; undefined é ignorado (como no shim).
  function achatar(d) {
    if (!simples(d)) throw Object.assign(new Error("Dados inválidos."), { code: "invalid-argument" });
    const pares = [];
    const ir = (o, cam) => {
      for (const k of Object.keys(o)) {
        const v = o[k];
        if (PROIBIDAS.has(k) || v === undefined) continue;
        if (simples(v)) ir(v, cam.concat(k));
        else pares.push(new FB.FieldPath(...cam, k), v);
      }
    };
    ir(d, []);
    return pares;
  }
  const meta = m => ({ fromCache: !!(m && m.fromCache), hasPendingWrites: !!(m && m.hasPendingWrites) });
  // exists é método no Firestore; o app espera booleano
  const snapDoc = s => ({ id: s.id, exists: typeof s.exists === "function" ? s.exists() : !!s.exists, data: () => s.data(), metadata: meta(s.metadata) });
  const snapCol = q => {
    const docs = q.docs.map(snapDoc);
    return {
      docs, size: docs.length, empty: docs.length === 0, metadata: meta(q.metadata),
      docChanges: () => q.docChanges().map(c => ({ type: c.type, oldIndex: c.oldIndex, newIndex: c.newIndex, doc: snapDoc(c.doc) })),
    };
  };
  const prometer = f => new Promise((res, rej) => {
    try { Promise.resolve(f()).then(res, e => rej(erroFirestore(e))); } catch (e) { rej(erroFirestore(e)); }
  });
  // includeMetadataChanges: sem ele a troca do cache pelo servidor (mesmos dados) não chama o callback e o app acusa "desatualizado"
  function ouvir(alvo, conv, next, err) {
    if (typeof next !== "function") throw new TypeError("onSnapshot precisa de uma função.");
    return FB.onSnapshot(alvo, { includeMetadataChanges: true }, s => next(conv(s)), e => { if (typeof err === "function") err(erroFirestore(e)); });
  }
  function docRef(p) {
    validarPath(p, true);
    const r = FB.doc(fs, pre + p);
    return Object.freeze({
      id: p.slice(p.lastIndexOf("/") + 1), path: p,
      get: () => prometer(() => FB.getDoc(r).then(snapDoc)),
      set: d => prometer(() => { if (!simples(d)) throw Object.assign(new Error("Dados inválidos."), { code: "invalid-argument" }); return FB.setDoc(r, d); }),
      update: d => prometer(() => { const a = achatar(d); return a.length ? FB.updateDoc(r, ...a) : undefined; }),
      delete: () => prometer(() => FB.deleteDoc(r)),
      onSnapshot: (next, err) => ouvir(r, snapDoc, next, err),
    });
  }
  // get() pontual (mês anterior, backup): sem internet o getDocs devolve só o que estiver no cache (às vezes nada) e
  // sem erro. O app trata get() como leitura confirmada; resultado só do cache vira "unavailable" (o backup falha
  // com aviso em vez de sair incompleto, e o card de fechamento não soma um mês vazio).
  const confirmada = q => {
    if (q && q.metadata && q.metadata.fromCache) throw Object.assign(new Error("Sem conexão: leitura só do cache."), { code: "unavailable" });
    return snapCol(q);
  };
  function colRef(p) {
    validarPath(p, false);
    const r = FB.collection(fs, pre + p);
    return Object.freeze({
      id: p.slice(p.lastIndexOf("/") + 1), path: p,
      doc: id => { if (typeof id !== "string") throw new TypeError("Id inválido."); return docRef(p + "/" + id); },
      get: () => prometer(() => FB.getDocs(r).then(confirmada)),
      onSnapshot: (next, err) => ouvir(r, snapCol, next, err),
    });
  }
  // escritaDireta: o SDK ordena e persiste as escritas; o app não precisa da fila por documento (ver escrever())
  return Object.freeze({ doc: docRef, collection: colRef, persistente: true, escritaDireta: true });
}

// Relatório mensal (v2.1). Despesas = fixas + parcelas + gastos do mês; saldo = receitas − despesas (a meta não entra:
// ela é o alvo do saldo). "À vista" = gasto lançado no mês, sem o saldo trazido do mês anterior (origem "saldo").
const ehAVista = l => ehGasto(l) && l.origem !== "saldo";
function relatorioMes(dados, M, hoje) {
  const d = dados || {}, lancs = d.lancamentos || [], recs = d.recorrentes || [], parcs = d.parcelamentos || [];
  const r = resumoMes(M, d, hoje), fase = faseDe(M, hoje), dm = diasNoMes(M);
  const despesas = r.fixas + r.parcelas + r.variaveis, saldo = r.receitas - despesas;
  const dia = idsDia(Array.isArray(d.categorias) ? d.categorias : categoriasEfetivas([]));
  let vDia = 0;
  for (const l of lancs) if (ehGasto(l) && dia.has(l.cat)) vDia += l.valor;
  const grupos = [["fixas", "Contas fixas", r.fixas], ["parcelas", "Parcelas", r.parcelas], ["dia", "Dia a dia", vDia], ["outros", "Outros gastos", r.variaveis - vDia]]
    .map(([id, nome, valor]) => ({ id, nome, valor, pct: pct(valor, despesas) }));
  const porDia = new Array(dm).fill(0), vista = lancs.filter(ehAVista);
  for (const l of vista) if (dataValida(l.data) && l.data.slice(0, 7) === M) porDia[+l.data.slice(8) - 1] += l.valor;
  let maiorDia = null;
  porDia.forEach((v, i) => { if (v > 0 && (!maiorDia || v > maiorDia.valor)) maiorDia = { data: dataNoMes(M, i + 1), valor: v }; });
  const corridos = fase === "atual" ? +hoje.slice(8, 10) : fase === "passado" ? dm : 0;
  const topGastos = vista.slice().sort((a, b) => b.valor - a.valor || cmp(a.data || "", b.data || "") || cmp(String(a.id ?? ""), String(b.id ?? ""))).slice(0, 3)
    .map(l => ({ id: l.id, desc: l.desc, cat: l.cat, valor: l.valor, data: l.data, forma: l.forma || null, criadoPor: l.criadoPor || null }));
  const contas = itensFixas(recs, M).filter(i => i.tipo === "despesa");
  const pendentes = contas.filter(i => !i.pago).map(i => ({
    id: i.id, desc: i.desc, cat: i.cat, valor: i.valor, data: i.data, dia: i.dia, rotulo: rotuloVencimento(i.data, hoje), vencida: dataValida(hoje) && i.data < hoje,
  }));
  const terminando = [];
  let aPagarParcelas = 0;
  for (const p of parcs) {
    const x = parcelaNoMes(p, M), pr = progresso(p, M);
    if (x && x.k === p.n) terminando.push({ id: p.id, desc: p.desc, cat: p.cat, k: x.k, n: p.n, valor: x.valor });
    if (pr) aPagarParcelas += pr.falta; // parcelas dos meses depois de M (todas, se ainda não começou)
  }
  terminando.sort((a, b) => cmp(normalizar(a.desc), normalizar(b.desc)) || cmp(String(a.id), String(b.id)));
  const pp = new Map();
  for (const l of vista) if (l.criadoPor) pp.set(l.criadoPor, (pp.get(l.criadoPor) || 0) + l.valor);
  return {
    M, fase, receitas: r.receitas, fixas: r.fixas, parcelas: r.parcelas, variaveis: r.variaveis, despesas, saldo,
    taxa: r.receitas > 0 ? Math.round((saldo * 100) / r.receitas) : null,
    meta: { valor: r.meta, cumprida: saldo >= r.meta, falta: Math.max(0, r.meta - saldo) },
    grupos, porCategoria: r.porCategoria,
    porDia, maiorDia, mediaDia: corridos ? Math.floor(porDia.reduce((s, v) => s + v, 0) / corridos) : null, topGastos,
    fixasPagas: contas.length - pendentes.length, fixasTotal: contas.length, pendentes,
    terminando, aPagarParcelas, porPessoa: [...pp].map(([id, valor]) => ({ id, valor })).sort((a, b) => b.valor - a.valor || cmp(a.id, b.id)),
    nLancamentos: lancs.length,
  };
}
// Variação contra o mês anterior: pct sobre o valor absoluto do anterior (sinal 1 subiu, -1 caiu, 0 igual); anterior 0 → null
function variacao(atual, anterior) {
  if (!Number.isFinite(atual) || !Number.isFinite(anterior) || anterior === 0) return null;
  const dif = atual - anterior;
  return { pct: Math.round((Math.abs(dif) * 100) / Math.abs(anterior)), sinal: dif > 0 ? 1 : dif < 0 ? -1 : 0 };
}
// lista: [{M, dados}] (dados = {recorrentes, parcelamentos, lancamentos, config}, ou null quando a leitura falhou)
function evolucao(lista) {
  return (lista || []).filter(x => x && mesValido(x.M)).map(({ M, dados }) => {
    if (!dados) return { M, receitas: null, despesas: null, saldo: null };
    const r = resumoMes(M, dados, null), despesas = r.fixas + r.parcelas + r.variaveis;
    return { M, receitas: r.receitas, despesas, saldo: r.receitas - despesas };
  });
}
// Texto curto para compartilhar. nomes: função (cat → nome) ou objeto {cat: nome}; categorias de mesmo nome somam juntas.
function textoResumo(rel, M, nomes) {
  if (!rel) return "";
  const nome = typeof nomes === "function" ? nomes : c => (nomes && typeof nomes[c] === "string" ? nomes[c] : c);
  const linhas = [`Sobra: relatório de ${rotuloMes(M)}`, `Receitas: ${fmt(rel.receitas)}`, `Despesas: ${fmt(rel.despesas)}`,
    `${rel.saldo < 0 ? "Faltou" : "Sobrou"} ${fmt(Math.abs(rel.saldo))}`];
  if (rel.taxa != null) linhas.push(`Taxa de poupança: ${rel.taxa}%`);
  const soma = new Map();
  for (const x of rel.porCategoria || []) { const n = String(nome(x.cat) || x.cat); soma.set(n, (soma.get(n) || 0) + x.valor); }
  const top = [...soma].sort((a, b) => b[1] - a[1] || cmp(a[0], b[0])).slice(0, 3);
  if (top.length) linhas.push(`Onde mais gastamos: ${top.map(([n, v]) => `${n} ${fmt(v)}`).join(", ")}`);
  return linhas.join("\n");
}

// Faturas do cartão (v2.2): visão de CAIXA (quanto sai em cada vencimento). O disponível segue por competência.
// F = dia do fechamento, V = dia do vencimento, limitados aos dias do mês. A chave da fatura é o mês do vencimento.
const cartaoOk = k => !!k && typeof k.id === "string" && inteiro(k.fechamento, 1, 31) !== null && inteiro(k.vencimento, 1, 31) !== null;
// Compra antes do fechamento fecha no mesmo mês; no dia do fechamento ou depois, no seguinte. V > F vence no mês do
// fechamento; V ≤ F, no mês seguinte.
function faturaDe(data, k) {
  if (!dataValida(data) || !cartaoOk(k)) return null;
  const M = data.slice(0, 7), fecha = +data.slice(8) < Math.min(k.fechamento, diasNoMes(M)) ? M : addMonths(M, 1);
  return k.vencimento > k.fechamento ? fecha : addMonths(fecha, 1);
}
function datasFatura(M, k) {
  if (!mesValido(M) || !cartaoOk(k)) return null;
  return { fecha: dataNoMes(k.vencimento > k.fechamento ? M : addMonths(M, -1), k.fechamento), vence: dataNoMes(M, k.vencimento) };
}
function statusFatura(M, k, hoje) {
  const d = datasFatura(M, k);
  if (!d || !dataValida(hoje)) return null;
  if (k.pagas && k.pagas[M]) return "paga";
  if (hoje >= d.fecha) return hoje > d.vence ? "vencida" : "fechada";
  return M === faturaDe(hoje, k) ? "aberta" : "futura";
}
// Parcela 1 cai na fatura da data da compra; parcelamento sem data (cadastrado em Contas) usa o mês da 1ª parcela.
const primeiraFatura = (p, k) => (dataValida(p.data) ? faturaDe(p.data, k) : mesValido(p.inicio) ? p.inicio : null);
const doCartao = (x, k) => !!x && x.forma === "credito" && x.cartao === k.id;
// Itens das faturas de ini a fim (meses de vencimento): Map M → itens. Recorrentes com cobrança depois de hoje: previsto.
function itensFaturas(k, dados, hoje, ini, fim) {
  const d = dados || {}, mapa = new Map(), vistos = new Set();
  const por = (M, it) => { if (M && M >= ini && M <= fim) { if (!mapa.has(M)) mapa.set(M, []); mapa.get(M).push(it); } };
  for (const l of d.lancamentos || []) {
    if (!ehGasto(l) || !doCartao(l, k) || vistos.has(l.id)) continue;
    vistos.add(l.id);
    por(faturaDe(l.data, k), { tipo: "lanc", id: l.id, desc: l.desc, cat: l.cat, valor: l.valor, data: l.data, previsto: false });
  }
  for (const p of d.parcelamentos || []) {
    const base = doCartao(p, k) && ehInt(p.n) && ehInt(p.total) ? primeiraFatura(p, k) : null;
    if (!base) continue;
    const j0 = Math.max(1, mesesEntre(base, ini) + 1), j1 = Math.min(p.n, mesesEntre(base, fim) + 1);
    for (let j = j0; j <= j1; j++) por(addMonths(base, j - 1), { tipo: "parc", id: p.id, desc: p.desc, cat: p.cat, valor: valorParcela(p.total, p.n, j), k: j, n: p.n, data: p.data, previsto: false });
  }
  for (const r of d.recorrentes || []) {
    if (r.tipo !== "despesa" || !doCartao(r, k)) continue;
    // a cobrança do mês X cai na fatura de X, X+1 ou X+2
    for (let X = addMonths(ini, -2); X && X <= fim; X = addMonths(X, 1)) {
      if (!ativaEm(r, X)) continue;
      const c = dataNoMes(X, r.dia), v = valorFixa(r, X);
      if (v > 0) por(faturaDe(c, k), { tipo: "fixa", id: r.id, desc: r.desc, cat: r.cat, valor: v, data: c, previsto: !!hoje && c > hoje });
    }
  }
  for (const l of mapa.values()) l.sort((a, b) => cmp(a.data || "", b.data || "") || cmp(normalizar(a.desc), normalizar(b.desc)) || cmp(String(a.id), String(b.id)));
  return mapa;
}
function montarFatura(k, M, itens, hoje) {
  const d = datasFatura(M, k), lista = itens || [];
  let total = 0, comp = 0;
  for (const i of lista) { total += i.valor; if (!i.previsto) comp += i.valor; }
  return { M, fecha: d.fecha, vence: d.vence, status: statusFatura(M, k, hoje), total, totalComprometido: comp, itens: lista };
}
// dados = {lancamentos, parcelamentos, recorrentes}; lançamentos de até 2 meses antes do vencimento
function faturaDoCartao(k, dados, M, hoje) {
  if (!cartaoOk(k) || !mesValido(M) || !dataValida(hoje)) return null;
  return montarFatura(k, M, itensFaturas(k, dados, hoje, M, M).get(M), hoje);
}
// Da última fatura fechada (paga ou não) até a aberta + horizonte. A penúltima também entra enquanto não venceu: com
// V = F (ou F 31 e V 30 num mês de 30 dias) ela vence no mesmo dia em que a seguinte fecha e sumiria no dia do vencimento.
function faturasDoCartao(k, dados, hoje, horizonte = 12) {
  const aberta = faturaDe(hoje, k);
  if (!aberta) return [];
  const pen = addMonths(aberta, -2), dp = datasFatura(pen, k), ini = dp && hoje <= dp.vence ? pen : addMonths(aberta, -1);
  const fim = addMonths(aberta, Math.max(0, ehInt(horizonte) ? horizonte : 12));
  const mapa = itensFaturas(k, dados, hoje, ini, fim), out = [];
  for (let M = ini; M && M <= fim; M = addMonths(M, 1)) out.push(montarFatura(k, M, mapa.get(M), hoje));
  return out;
}
// Limite usado = comprometido (sem as fixas previstas) de todas as faturas não pagas, inclusive parcelas além do horizonte
function resumoCartao(k, dados, hoje, horizonte = 12) {
  const faturas = faturasDoCartao(k, dados, hoje, horizonte);
  if (!faturas.length) return null;
  const fim = faturas[faturas.length - 1].M;
  let alem = 0;
  for (const p of (dados && dados.parcelamentos) || []) {
    const base = doCartao(p, k) && ehInt(p.n) && ehInt(p.total) ? primeiraFatura(p, k) : null;
    if (base) for (let j = Math.max(1, mesesEntre(base, fim) + 2); j <= p.n; j++) alem += valorParcela(p.total, p.n, j);
  }
  // fechadas: 1 (a última) ou 2 (a anterior ainda não venceu); fechada = a última, para quem mostra uma só
  const ia = faturas.findIndex(f => f.M === faturaDe(hoje, k)), fechadas = faturas.slice(0, ia);
  const naoPaga = f => (f.status === "paga" ? 0 : f.totalComprometido), futuras = faturas.slice(ia + 1);
  const usado = faturas.reduce((s, f) => s + naoPaga(f), 0) + alem, limite = ehInt(k.limite) && k.limite > 0 ? k.limite : null;
  return {
    faturas, fechadas, fechada: fechadas[fechadas.length - 1], aberta: faturas[ia], futuras, proximas: futuras.reduce((s, f) => s + naoPaga(f), 0) + alem,
    limite, limiteUsado: usado, limiteLivre: limite == null ? null : limite - usado,
  };
}
// Faturas fechadas e não pagas (com valor) dos cartões ativos, para "Próximas contas"
function faturasAPagar(cartoes, dados, hoje) {
  const out = [];
  for (const k of cartoes || []) {
    if (!cartaoOk(k) || k.arquivado || !dataValida(hoje)) continue;
    // horizonte 0: só as fechadas (1 ou 2, ver faturasDoCartao) e a aberta
    for (const f of faturasDoCartao(k, dados, hoje, 0)) {
      if ((f.status !== "fechada" && f.status !== "vencida") || f.total <= 0) continue;
      out.push({ cartao: k.id, nome: k.nome, cor: k.cor, M: f.M, vence: f.vence, total: f.total, vencida: f.status === "vencida", rotulo: rotuloVencimento(f.vence, hoje) });
    }
  }
  return out.sort((a, b) => cmp(a.vence, b.vence) || cmp(normalizar(a.nome), normalizar(b.nome)));
}
// Itens no crédito sem cartão (ou com um cartão que não existe mais) que ainda pesam nas faturas: lançamentos
// recebidos (mês atual e 2 anteriores), parcelamentos e fixas de despesa que não terminaram antes do mês passado.
function creditoSemCartao(dados, mesAtual, idsCartoes) {
  const d = dados || {}, ids = idsCartoes instanceof Set ? idsCartoes : new Set(idsCartoes || []), corte = addMonths(mesAtual, -1);
  const sem = x => !!x && x.forma === "credito" && !(x.cartao && ids.has(x.cartao));
  const lancs = (d.lancamentos || []).filter(l => ehGasto(l) && sem(l)).sort((a, b) => cmp(b.data || "", a.data || "") || cmp(String(a.id), String(b.id)))
    .map(l => ({ tipo: "lanc", id: l.id, M: mesDe(l.data), desc: l.desc, cat: l.cat, valor: l.valor, data: l.data }));
  const parcs = (d.parcelamentos || []).filter(p => sem(p) && corte && addMonths(p.inicio, p.n - 1) >= corte)
    .map(p => ({ tipo: "parc", id: p.id, desc: p.desc, cat: p.cat, valor: p.total, n: p.n, data: p.data }));
  const fixas = (d.recorrentes || []).filter(r => r.tipo === "despesa" && sem(r) && (r.fim == null || r.fim >= corte))
    .map(r => ({ tipo: "fixa", id: r.id, desc: r.desc, cat: r.cat, valor: valorFixa(r, mesAtual < r.inicio ? r.inicio : mesAtual), dia: r.dia }));
  return lancs.concat(parcs, fixas);
}

// Importar fatura em PDF com IA (v2.3). A resposta da IA é dado NÃO confiável: passa toda por aqui antes de chegar à tela.
const TIPOS_FATURA = Object.freeze(["compra", "parcela", "taxa", "pagamento", "estorno"]);
// "PARC 03/10", "- 3 de 10", "03/10" no fim da descrição de uma parcela
const MARCA_PARCELA = /\s*-?\s*(?:parc(?:ela)?\.?\s*)?\d{1,2}\s*(?:\/|de)\s*\d{1,2}\s*$/i;
// Sequências longas de dígitos (número de cartão, CPF, conta) nunca chegam à tela nem ao banco
const semDocumentos = s => s.replace(/\d(?:[\s.\-/]?\d){8,}/g, "…");
const intIA = v => (typeof v === "number" ? v : typeof v === "string" && /^\s*\d{1,3}\s*$/.test(v) ? +v : NaN);
function dataIA(v) {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (dataValida(s)) return s;
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  const d = m ? `${m[3]}-${pad(+m[2])}-${pad(+m[1])}` : "";
  return dataValida(d) ? d : null;
}
// Centavos inteiros e positivos. Número inteiro = centavos (como o esquema pede); número com fração = reais;
// texto = valor escrito ("1.234,56", "R$ 45,90", "-50,00") lido como reais.
function centavosIA(v) {
  let c = null;
  if (typeof v === "number" && Number.isFinite(v)) c = Number.isInteger(v) ? Math.abs(v) : Math.round(Math.abs(v) * 100);
  else if (typeof v === "string") c = parseValor(v);
  return ehInt(c) && c >= 1 && c <= MAX ? c : null;
}
function textoIA(v, max) {
  if (typeof v !== "string") return "";
  return semDocumentos(v.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim()).slice(0, max).trim();
}
function somarAnos(d, n) {
  const M = `${+d.slice(0, 4) + n}-${d.slice(5, 7)}`;
  return mesValido(M) ? dataNoMes(M, +d.slice(8)) : null;
}
// Virada de ano: nada da fatura é depois do vencimento (sem ele, depois de hoje); e, numa fatura que vence em janeiro,
// compra de janeiro lida com o ano anterior volta ao ano certo (parcelas podem ser antigas e ficam como vieram).
function anoDaFatura(d, tipo, vence, hoje) {
  const lim = vence || (dataValida(hoje) ? hoje : null);
  if (lim && d > lim) d = somarAnos(d, -1) || d;
  if (vence && tipo !== "parcela" && difDias(d, vence) > 330) { const x = somarAnos(d, 1); if (x && x <= vence) d = x; }
  return d;
}
function itemIA(x, validas, vence, hoje) {
  if (!ehObj(x)) return null;
  let tipo = TIPOS_FATURA.includes(x.tipo) ? x.tipo : "compra";
  const p = ehObj(x.parcela) ? x.parcela : null, k = p ? intIA(p.k) : NaN, n = p ? intIA(p.n) : NaN;
  let parcela = ehInt(k) && ehInt(n) && k >= 1 && k <= n && n <= 72 && n >= 2 ? { k, n } : null;
  if (tipo === "parcela" && !parcela) tipo = "compra";
  if (tipo === "compra" && parcela) tipo = "parcela";
  if (tipo !== "parcela") parcela = null;
  let descricao = textoIA(x.descricao, 120);
  if (parcela) descricao = descricao.replace(MARCA_PARCELA, "").trim();
  descricao = descricao.slice(0, 60).trim();
  const data = dataIA(x.data), valor = centavosIA(x.valor);
  if (!data || !valor || !descricao) return null;
  return { data: anoDaFatura(data, tipo, vence, hoje), descricao, valor, tipo, parcela, categoria: typeof x.categoria === "string" && validas.has(x.categoria) ? x.categoria : "outros" };
}
// op: {categorias: ids válidos (despesa), hoje}. Devolve null se a resposta não for um objeto.
function normalizarExtracao(bruto, op = {}) {
  let o = bruto;
  if (typeof o === "string") { try { o = JSON.parse(o.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "")); } catch (e) { o = null; } }
  if (!ehObj(o)) return null;
  const validas = new Set(op.categorias || []), vencimento = dataIA(o.vencimento), fechamento = dataIA(o.fechamento);
  const itens = [];
  let descartados = 0;
  for (const x of Array.isArray(o.itens) ? o.itens.slice(0, 500) : []) {
    const r = itemIA(x, validas, vencimento, op.hoje);
    if (r) itens.push(r); else descartados += 1;
  }
  return { vencimento, fechamento, totalFatura: centavosIA(o.totalFatura), banco: textoIA(o.banco, 40) || null, itens, descartados };
}
// Descrição parecida: iguais sem acento/pontuação, uma contém a outra (4+ letras) ou poucas letras de diferença
function distancia(a, b) {
  let ant = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(ant[j] + 1, cur[j - 1] + 1, ant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    ant = cur;
  }
  return ant[b.length];
}
function descParecida(a, b) {
  const x = normDesc(a).replace(/[^a-z0-9]/g, ""), y = normDesc(b).replace(/[^a-z0-9]/g, "");
  if (!x || !y) return false;
  if (x === y) return true;
  const [c, l] = x.length <= y.length ? [x, y] : [y, x];
  if (c.length >= 4 && l.includes(c)) return true;
  return distancia(x, y) <= Math.max(1, Math.floor(l.length / 5));
}
// "Já lançado": mesmo cartão, valor igual, data ±2 dias e descrição parecida. Parcela: parcelamento do mesmo cartão com
// o mesmo n e a mesma parcela (±1 centavo). Estorno: receita "Estorno: …" de mesmo valor e data ±2 dias.
// Supervisor v2.3: no crédito SEM cartão (dados de antes da v2.2) também conta (na dúvida, vem desmarcado); e o que a
// importação já gravou e foi renomeado é reconhecido pela data exata (compra/estorno com origem "importacao"; parcela
// pela data da compra, a que veio ou item.dataOriginal, calculada para a fatura M).
function jaLancado(item, cartao, lancs, parcs) {
  if (!item || !cartao || !dataValida(item.data) || item.tipo === "pagamento") return false;
  const doCartao = x => x.forma === "credito" && (x.cartao === cartao || !x.cartao);
  if (item.tipo === "parcela" && item.parcela) {
    const { k, n } = item.parcela, datas = [item.data, item.dataOriginal].filter(dataValida);
    return (parcs || []).some(p => !!p && doCartao(p) && p.n === n && ehInt(p.total)
      && [valorParcela(p.total, n, k), Math.floor(p.total / n)].some(v => Math.abs(v - item.valor) <= 1)
      && (descParecida(p.desc, item.descricao) || datas.includes(p.data)));
  }
  const estorno = item.tipo === "estorno", importado = l => l.origem === "importacao" && l.data === item.data;
  return (lancs || []).some(l => !!l && l.valor === item.valor && dataValida(l.data) && Math.abs(difDias(l.data, item.data)) <= 2 && (estorno
    ? l.tipo === "receita" && (descParecida(l.desc, "Estorno: " + item.descricao) || importado(l))
    : l.tipo === "despesa" && doCartao(l) && (descParecida(l.desc, item.descricao) || importado(l))));
}
// Data da compra de uma parcela k/n que está na fatura M: a fatura mostra a data da compra (a 1ª parcela caiu k−1
// faturas antes) ou a data desta parcela (cai na própria M: volta k−1 meses, mesmo dia, limitado ao mês).
function dataOriginalParcela(data, k, M, cartao) {
  if (!dataValida(data) || !ehInt(k) || k < 1) return null;
  const f = faturaDe(data, cartao);
  if (!f || !mesValido(M)) return data;
  if (addMonths(f, k - 1) === M) return data;
  if (f === M) { const Mx = addMonths(mesDe(data), -(k - 1)); return Mx && mesValido(Mx) ? dataNoMes(Mx, +data.slice(8)) : data; }
  return data;
}
// Categoria de uma descrição já usada (a mais recente vence); só gastos
function historicoCategorias(lista) {
  const m = new Map();
  for (const l of lista || []) {
    if (!l || l.tipo === "receita" || typeof l.cat !== "string" || !l.cat) continue;
    const k = normDesc(l.desc);
    if (!k) continue;
    const a = m.get(k);
    if (!a || maisRecente(l, a) > 0) m.set(k, l);
  }
  return new Map([...m].map(([k, l]) => [k, l.cat]));
}
// Saída estruturada pedida ao Gemini. Sc = Schema do firebase/ai (Schema.object/array/string/integer/enumString);
// cats = ids das categorias de gasto aceitas (com "outros").
function esquemaFatura(Sc, cats) {
  const nulo = (f, description) => f({ nullable: true, description });
  return Sc.object({
    properties: {
      vencimento: nulo(Sc.string, "Vencimento da fatura, AAAA-MM-DD"), fechamento: nulo(Sc.string, "Fechamento da fatura, AAAA-MM-DD"),
      totalFatura: nulo(Sc.integer, "Total a pagar desta fatura, em centavos"), banco: nulo(Sc.string, "Banco ou emissor do cartão"),
      itens: Sc.array({ items: Sc.object({
        properties: {
          data: Sc.string({ description: "AAAA-MM-DD" }), descricao: Sc.string({ description: "Estabelecimento, sem a parcela" }),
          valor: Sc.integer({ description: "Centavos, sempre positivo" }), tipo: Sc.enumString({ enum: TIPOS_FATURA.slice() }),
          parcela: Sc.object({ nullable: true, properties: { k: Sc.integer(), n: Sc.integer() } }), categoria: Sc.enumString({ enum: cats.slice() }),
        },
        optionalProperties: ["parcela"],
      }) }),
    },
  });
}
// Erro da IA (firebase/ai 13.4.0) → motivo para a mensagem. AIError: code sem prefixo ("fetch-error", "error"...),
// status HTTP em customErrorData.status; fetch que não saiu (sem rede) = "error"; signal abortado = DOMException AbortError.
function classeErroIA(e) {
  if (e && e.name === "AbortError") return "abortado";
  const code = e && typeof e.code === "string" ? e.code : "", st = e && e.customErrorData ? e.customErrorData.status : null, msg = String((e && e.message) || "");
  if (code.startsWith("appCheck/")) return /network/.test(code) ? "rede" : "appcheck"; // token do App Check recusado
  if (["api-not-enabled", "no-api-key", "no-project-id", "no-app-id"].includes(code)) return "desativada";
  if (/app.?check/i.test(msg)) return "appcheck";
  if (st === 429 || /resource.?exhausted|quota/i.test(msg)) return "limite";
  if (code === "fetch-error") {
    if (st === 404 || (st === 400 && /model/i.test(msg) && /not (?:be )?found|not supported|unsupported/i.test(msg))) return "modelo";
    if (st === 401 || st === 403) return "desativada";
    if (st === 400 || st === 413) return "pdf";
    return st >= 500 ? "ocupada" : "outro";
  }
  if (code === "error") return "rede";
  if (code === "response-error" || code === "parse-failed" || code === "invalid-content") return "pdf";
  return "outro";
}
// Ordem: histórico (mesma descrição) → sugestão da IA → "outros". validas: Set de ids ativos (opcional)
function categoriaSugerida(desc, catIA, hist, validas) {
  const ok = c => typeof c === "string" && !!c && (!validas || validas.has(c));
  const h = hist && typeof hist.get === "function" ? hist.get(normDesc(desc)) : null;
  return ok(h) ? h : ok(catIA) ? catIA : "outros";
}

// ─── v2.4: segurança ───────────────────────────────────────────────────────────────────────────────────────────────
// PIN do aparelho: só o hash (PBKDF2-SHA256, 150.000 iterações, sal de 16 bytes) fica guardado; nunca o PIN.
// subtle = crypto.subtle do navegador (ou do Node nos testes). Sem TextEncoder/btoa: o PIN só tem dígitos (ASCII)
// e o registro usa hexadecimal, então roda igual no navegador, no jsdom e num contexto vm.
const PIN_ITERACOES = 150000, PIN_SAL_BYTES = 16, PIN_HASH_BITS = 256;
const pinValido = p => typeof p === "string" && /^\d{4,6}$/.test(p);
const paraHex = b => Array.from(b, x => x.toString(16).padStart(2, "0")).join("");
function deHex(s) {
  if (typeof s !== "string" || s.length % 2 || !/^[0-9a-f]*$/.test(s)) return null;
  const b = new Uint8Array(s.length / 2);
  for (let i = 0; i < b.length; i++) b[i] = parseInt(s.slice(2 * i, 2 * i + 2), 16);
  return b;
}
// Comparação em tempo constante: percorre sempre o tamanho maior, sem sair no 1º byte diferente
function iguaisTempoConstante(a, b) {
  const x = a || [], y = b || [], n = Math.max(x.length, y.length);
  let d = x.length ^ y.length;
  for (let i = 0; i < n; i++) d |= (x[i] | 0) ^ (y[i] | 0);
  return d === 0;
}
async function derivarPin(subtle, pin, sal, iteracoes = PIN_ITERACOES) {
  if (!subtle || !pinValido(pin) || !sal || sal.length < PIN_SAL_BYTES || !ehInt(iteracoes) || iteracoes < 1) throw erro("invalid_argument", "PIN inválido.");
  const chave = await subtle.importKey("raw", Uint8Array.from(pin, c => c.charCodeAt(0)), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: sal, iterations: iteracoes }, chave, PIN_HASH_BITS));
}
// Registro guardado no aparelho: {v, it, sal, hash, n}. n (tamanho do PIN) só serve para conferir sem botão "OK".
const registroPinValido = r => ehObj(r) && r.v === 1 && ehInt(r.it) && r.it >= 100000 && r.it <= 10000000 && ehInt(r.n) && r.n >= 4 && r.n <= 6
  && !!deHex(r.sal) && deHex(r.sal).length === PIN_SAL_BYTES && !!deHex(r.hash) && deHex(r.hash).length === PIN_HASH_BITS / 8;
async function criarRegistroPin(subtle, pin, sal) {
  const h = await derivarPin(subtle, pin, sal, PIN_ITERACOES);
  return { v: 1, it: PIN_ITERACOES, sal: paraHex(sal), hash: paraHex(h), n: pin.length };
}
async function conferirPin(subtle, pin, reg) {
  if (!registroPinValido(reg) || !pinValido(pin)) return false;
  return iguaisTempoConstante(await derivarPin(subtle, pin, deHex(reg.sal), reg.it), deHex(reg.hash));
}
// Política de senha do projeto (Firebase Auth): 10+ caracteres, maiúscula, minúscula e número (ASCII, como o SDK confere)
function requisitosSenha(s) {
  const t = typeof s === "string" ? s : "";
  return { tamanho: t.length >= 10, maiuscula: /[A-Z]/.test(t), minuscula: /[a-z]/.test(t), numero: /[0-9]/.test(t) };
}
// 0 vazia · 1 fraca (falta requisito) · 2 boa (todos) · 3 forte (todos e 14+ caracteres ou símbolo)
function forcaSenha(s) {
  const t = typeof s === "string" ? s : "", r = requisitosSenha(t);
  if (!t) return 0;
  if (!(r.tamanho && r.maiuscula && r.minuscula && r.numero)) return 1;
  return t.length >= 14 || /[^A-Za-z0-9]/.test(t) ? 3 : 2;
}
// Lembrete de backup: atrasado quando nunca houve backup ou passou de 30 dias
function lembreteBackup(ultimo, hoje) {
  if (!dataValida(hoje)) return { atrasado: false, dias: null };
  if (!dataValida(ultimo) || ultimo > hoje) return { atrasado: !dataValida(ultimo), dias: null };
  const dias = difDias(ultimo, hoje);
  return { atrasado: dias > 30, dias };
}

// Restauração do backup (JSON do "Preparar backup"). Valida estrutura e versão e passa cada doc pelo sanear: o que
// volta ao banco é o doc saneado (sem o id), com o mesmo id; os inválidos ficam de fora e são contados.
const BACKUP_MAX_DOCS = 50000;
const COLECOES_BACKUP = Object.freeze([["categorias", "categoria"], ["cartoes", "cartao"], ["recorrentes", "recorrente"], ["parcelamentos", "parcelamento"]]);
function semId(s) { const o = { ...s }; delete o.id; return o; }
// v2.4 (supervisor): o RE_SEG aceita ".", ".." e "__x__", que o Firestore recusa como id (reservados); vindos de um
// arquivo, entrariam no cache local por um instante e ficariam em "Tentar de novo" para sempre
const idRestauravel = id => typeof id === "string" && id.length <= 200 && id !== "." && id !== ".." && !/^__.*__$/.test(id);
function lerBackup(bruto) {
  let o = bruto;
  if (typeof o === "string") { try { o = JSON.parse(o); } catch (e) { return { erro: "json" }; } }
  if (!ehObj(o) || o.app !== "sobra") return { erro: "formato" };
  if (!ehInt(o.schema)) return { erro: "formato" };
  if (o.schema > 1) return { erro: "versao" };
  if (o.schema < 1) return { erro: "formato" };
  const quando = typeof o.exportadoEm === "string" && !isNaN(Date.parse(o.exportadoEm)) ? o.exportadoEm : null;
  let descartados = 0, total = 0;
  const ops = [];
  const cfg = o.config == null ? null : sanear("config", "geral", o.config);
  if (o.config != null && !cfg) descartados += 1;
  for (const [col, tipo] of COLECOES_BACKUP) {
    const vistos = new Map();
    for (const x of Array.isArray(o[col]) ? o[col] : []) {
      if (++total > BACKUP_MAX_DOCS) return { erro: "grande" };
      const s = ehObj(x) && idRestauravel(x.id) ? sanear(tipo, x.id, x) : null;
      if (!s) { descartados += 1; continue; }
      vistos.set(s.id, { col, id: s.id, path: `${col}/${s.id}`, doc: semId(s) });
    }
    ops.push(...vistos.values());
  }
  const lancs = ehObj(o.lancamentos) ? o.lancamentos : {}, meses = new Set();
  for (const M of Object.keys(lancs).sort()) {
    const lista = Array.isArray(lancs[M]) ? lancs[M] : [];
    if (!mesValido(M)) { descartados += lista.length; continue; }
    const vistos = new Map();
    for (const x of lista) {
      if (++total > BACKUP_MAX_DOCS) return { erro: "grande" };
      const s = ehObj(x) && idRestauravel(x.id) ? sanear("lancamento", x.id, x, M) : null;
      if (!s) { descartados += 1; continue; }
      vistos.set(s.id, { col: "lancamentos", M, id: s.id, path: `meses/${M}/lancamentos/${s.id}`, doc: semId(s) });
    }
    if (vistos.size) meses.add(M);
    ops.push(...vistos.values());
  }
  const n = c => ops.filter(x => x.col === c).length;
  return {
    exportadoEm: quando, config: cfg ? semId(cfg) : null, ops, meses: [...meses].sort(), descartados,
    contagem: { lancamentos: n("lancamentos"), fixas: n("recorrentes"), parcelamentos: n("parcelamentos"), cartoes: n("cartoes"), categorias: n("categorias") },
  };
}
// Config que volta ao banco: a do backup, sem esconder meses (índice = atual ∪ backup ∪ meses restaurados) e com o
// backup mais recente que se conhece
function configRestaurada(cfgBackup, cfgAtual, mesesRestaurados) {
  if (!ehObj(cfgBackup)) return null; // backup sem config: o app só indexa os meses (patch), sem trocar a config atual
  const meses = {};
  for (const m of [cfgAtual && cfgAtual.meses, cfgBackup && cfgBackup.meses]) if (ehObj(m)) for (const k of Object.keys(m)) if (mesValido(k) && m[k] === true) meses[k] = true;
  for (const k of mesesRestaurados || []) if (mesValido(k)) meses[k] = true;
  const ub = [cfgAtual && cfgAtual.ultimoBackup, cfgBackup && cfgBackup.ultimoBackup].filter(dataValida).sort().pop() || null;
  return { ...(cfgBackup || {}), meses, ultimoBackup: ub };
}

globalThis.Core = Object.freeze({
  MAX, FORMAS, CATEGORIAS, PALETA,
  hojeISO, mesDe, mesValido, dataValida, diasNoMes, addMonths, mesesEntre, dataNoMes, difDias,
  rotuloDia, rotuloMes, mesCurto, nomeMes, rotuloVencimento,
  fmt, fmtValor, fmtCSV, pct, mascara, parseValor,
  cronograma, totalParcelado, parcelaNoMes, progresso,
  ativaEm, valorFixa, patchValorFixa, patchInicioFixa, patchEncerrar, metaNoMes, patchMeta, resumoMes,
  agruparPorDia, itensFixas, itensParcelas, proximasContas, sugestoes, rankCategorias, categoriasEfetivas,
  filtrarItens, normalizar, primeiroNome, cardFechamento,
  normDesc, agruparItens, rankingCategorias, corteMesmoDia, resumoDiaADia, frequentesDiaADia,
  validarLancamento, validarFixa, validarParcelamento, validarCategoria, sanear, csvMes, deepMerge, criarShim,
  PESSOAS_PADRAO, criarAdaptador, erroFirestore,
  relatorioMes, variacao, evolucao, textoResumo,
  CORES_CARTAO, validarCartao, faturaDe, datasFatura, statusFatura, faturaDoCartao, faturasDoCartao, resumoCartao, faturasAPagar, creditoSemCartao,
  TIPOS_FATURA, normalizarExtracao, descParecida, jaLancado, dataOriginalParcela, historicoCategorias, categoriaSugerida, classeErroIA, esquemaFatura,
  PIN_ITERACOES, PIN_SAL_BYTES, pinValido, iguaisTempoConstante, derivarPin, registroPinValido, criarRegistroPin, conferirPin,
  requisitosSenha, forcaSenha, lembreteBackup, lerBackup, configRestaurada,
});
}
