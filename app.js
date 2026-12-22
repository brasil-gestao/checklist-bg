/* Checklist BG — aplicativo de checklist da Brasil Gestão
   A estrutura (contratos, turnos, nomes, checklists, campos e itens) vem da planilha-mestre,
   entregue pelo receptor do Google (ENDPOINT). Sem ENDPOINT e com config_demo.js, roda em demonstração. */
const VERSAO_APP = "0.9.34";
/* 0.9.25 (Magno 07/12): turnos das 7h e das 10h são UM plantão do dia: a chave do plantão do turno das 10h usa T07 (o que um fez aparece feito para o outro; Bunker e Rádio continuam 1 por bombeiro). A coluna turno continua T10. */
const turnoPlantao = t => (t === "T10" ? "T07" : t);
const plNorm = p => String(p || "").replace(/^([^|]*\|\d{4}-\d{2}-\d{2}\|)T10\|/, "$1T07|");   // envios antigos (chave T10) contam no plantão do dia
/* 0.9.24 (Magno 07/12): o app procura versão nova sozinho ao abrir e ao voltar para ele; na identificação ou na lista instala sozinho; no meio de um checklist mostra a faixa amarela e instala quando ele voltar para a lista */
/* 0.9.23 (Magno 07/12): o botão Atualizar também instala a versão nova do app na hora (só na tela de identificação ou na lista, nunca no meio de um checklist); volta para a mesma tela com nome e turno; a fila de envio não é apagada */
/* 0.9.22 (Magno 06/12): campo Turno com as 6 escalas (Alfa 07, Alfa 10, Bravo 19, Charlie 07, Charlie 10, Delta 19); o turno gravado continua T07/T10/T19 e a escala vai em payload.escala; já vem marcada pela escala do mês (CFG.escala: matrícula + data do plantão), o bombeiro pode trocar */
/* 0.9.21 (Magno 06/12): texto de item com alteração / não operacional precisa ter no mínimo 15 letras e 3 palavras (a foto já era obrigatória desde a 0.9.19) */
const TXT_MIN = 15, TXT_PAL = 3, TXT_REGRA = "mínimo " + TXT_MIN + " letras e " + TXT_PAL + " palavras";
const textoOk = t => { const x = String(t || "").trim(); return x.length >= TXT_MIN && x.split(/\s+/).filter(w => /[0-9A-Za-zÀ-ÿ]/.test(w)).length >= TXT_PAL; };
const FOTO_NC = true;   // 0.9.19 (Magno 29/11 11:40): todo NÃO / Não conforme exige foto da pendência, em TODOS os checklists (inclusive os que forem criados depois)
const ENDPOINT = "https://script.google.com/macros/s/AKfycbxqprpvQazbTNF9wAdGRIJA-wSmx_kWhV6sgCiiZ21D2Gn7yy2Wl4Cgpq3XWRiWHohu7w/exec"; // endereço do receptor (Google Apps Script) — preenchido na ligação
const MODO_DEMO = !!window.CONFIG_DEMO;

/* ===== Guardar no celular (IndexedDB, com reserva em memória) ===== */
const mem = { fila: [], cfg: null };
let db = null;
function abrirDB() { return new Promise(res => { try { const r = indexedDB.open("checklist_bg", 1);
  r.onupgradeneeded = () => { const d = r.result; d.createObjectStore("fila", { keyPath: "id" }); d.createObjectStore("cfg"); };
  r.onsuccess = () => { db = r.result; res(); }; r.onerror = () => res(); } catch (e) { res(); } }); }
function tx(store, modo, fn) { return new Promise(res => { if (!db) return res(null);
  try { const t = db.transaction(store, modo); const out = fn(t.objectStore(store));
    t.oncomplete = () => res(out && out.result !== undefined ? out.result : null); t.onerror = () => res(null); } catch (e) { res(null); } }); }
async function filaListar() { if (!db) return mem.fila; return (await tx("fila", "readonly", s => s.getAll())) || []; }
async function filaSalvar(reg) { if (!db) { const i = mem.fila.findIndex(r => r.id === reg.id); i >= 0 ? mem.fila[i] = reg : mem.fila.push(reg); return; } await tx("fila", "readwrite", s => s.put(reg)); }
/* Ativação e lista também ficam numa cópia de reserva (localStorage), para não pedir ativação de novo */
function lsLer(k) { try { const t = localStorage.getItem("bg_" + k); return t ? JSON.parse(t) : null; } catch (e) { return null; } }
function lsSalvar(k, v) { try { localStorage.setItem("bg_" + k, JSON.stringify(v)); } catch (e) {} }
async function cfgLer(k) { let v = db ? await tx("cfg", "readonly", s => s.get(k)) : mem[k]; if (v == null) v = lsLer(k); return v; }
async function cfgSalvar(k, v) { lsSalvar(k, v); if (!db) { mem[k] = v; return; } await tx("cfg", "readwrite", s => s.put(v, k)); }

/* ===== Utilidades ===== */
const $ = s => document.querySelector(s);
const el = (tag, attrs = {}, ...filhos) => { const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) { if (k === "class") e.className = v; else if (k.startsWith("on")) e.addEventListener(k.slice(2), v); else if (v !== false && v != null) e.setAttribute(k, v === true ? "" : v); }
  for (const f of filhos.flat()) { if (f == null) continue; e.append(f.nodeType ? f : document.createTextNode(f)); } return e; };
const agoraISO = () => new Date().toISOString();
const horaLocal = d => new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const horaCompleta = d => new Date(d).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const opcoes = s => String(s || "").split(";").map(x => x.trim()).filter(Boolean);
async function sha256(t) { try { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t)); return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, "0")).join(""); } catch (e) { return ""; } }
const SIT = { C: "Conforme", N: "Não conforme", A: "Não se aplica" };

/* ===== Estado ===== */
let CFG = null, cfgEm = null, CHAVE = "";
/* 0.9.18 (Magno 29/11 11:16): pendências dinâmicas – o problema do checklist anterior do MESMO equipamento passa para o próximo */
let PEND = null;
const RES_OP = [["voltou", "✅ Voltou a funcionar"], ["consertado", "🔧 Foi consertado"], ["encontrado", "🔍 Foi encontrado / apareceu"]];
const RES_TXT = { voltou: "Voltou a funcionar", consertado: "Foi consertado", encontrado: "Foi encontrado / apareceu" };
const COMB_BAIXO = v => /^(1\/4|reserva)$/i.test(String(v || "").trim());   // abaixo de meio tanque = pendência (Magno 29/11)
function chavePend(c) { return c.id + (NUMERADOS[c.id] && S.numFixo ? "|" + String(S.numFixo).padStart(2, "0") : "") + (c.id === "AMB_VEICULO" && S.cab.viatura ? "|" + S.cab.viatura : ""); }
function pendAnt(c, it) { const p = PEND && PEND[chavePend(c)]; if (!p) return null; const x = (p.itens || []).find(i => i.item_id === it.id); return x ? Object.assign({ em: p.em, nome: p.nome }, x) : null; }
/* 0.9.20 (v0.60, Magno 01/12 13:34): "Itens com alterações" – 1º bloco do checklist com as pendências que já existem.
   NÃO (uma resposta para todos) = herdam quem identificou, data e hora. SIM = item por item: como resolveu, o que fez, foto, 🟢.
   Pendência com 7 dias ou mais sem confirmação pede foto nova. Substitui a pergunta "O que aconteceu?" da 0.9.18. */
const TZ = "America/Sao_Paulo", HER_DIAS = 7;
const COMO_OP = [["consertado", "🔧 Consertado"], ["trocado", "🔁 Trocado"], ["encontrado", "🔍 Encontrado"]];
const COMO_TXT = { consertado: "Consertado", trocado: "Trocado", encontrado: "Encontrado" };
const dm = d => { const x = new Date(d); if (isNaN(x)) return "";
  const p = {}; new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(x).forEach(o => p[o.type] = o.value);
  return p.day + "/" + p.month + " " + (p.hour === "24" ? "00" : p.hour) + ":" + p.minute; };
const ORIG_RE = /\s*\(([^(),]+), (\d{2})\/(\d{2}) (\d{2}):(\d{2})\)/;
const CONF_RE = /\s*· confirmado (\d{2})\/(\d{2}) (\d{2}):(\d{2})(?: por [^·;()]+)?/;
function dataDe(dd, mm, hh, mi) { const ag = new Date(), y = Number(new Intl.DateTimeFormat("en", { timeZone: TZ, year: "numeric" }).format(ag));
  const f = a => new Date(a + "-" + mm + "-" + dd + "T" + hh + ":" + mi + ":00-03:00"); let d = f(y); if (d - ag > 864e5) d = f(y - 1); return d; }
function herInfo(c, it) {
  if (!it || ehFora(it) || ehPasso(it) || ehSN(it) || !(it.tipo === "status" || it.tipo === "quantidade_status")) return null;
  const pa = pendAnt(c, it); if (!pa) return null;
  const d = String(pa.desc || "").trim(); if (/^RESOLVIDO/.test(d)) return null;
  const sem = d.replace(/\s*·\s*RESOLVIDO\b.*$/i, ""), mo = sem.match(ORIG_RE), mc = sem.match(CONF_RE);
  const orig = mo ? { nome: mo[1].trim(), em: dataDe(mo[2], mo[3], mo[4], mo[5]).toISOString() } : { nome: primeiroNome(pa.nome) || "—", em: pa.em };
  const conf = mc ? dataDe(mc[1], mc[2], mc[3], mc[4]).toISOString() : orig.em;
  const base = sem.replace(CONF_RE, "").replace(ORIG_RE, "").replace(/\s*– \d+ com problema/g, "").trim() || "sem descrição";
  const total = qtdTotal(it), prob = total > 1 ? Math.min(total, Math.max(1, Number(pa.prob) || 1)) : 0;
  return { it, base, orig, conf, confTxt: mc ? mc[0].trim() : "", total, prob, venceu: Date.now() - new Date(conf).getTime() >= HER_DIAS * 864e5 };
}
const herTodos = c => CFG.itens.filter(i => i.checklist === c.id).map(it => herInfo(c, it)).filter(Boolean);
const herSozinho = h => !(h.total > 1);                       // item de 1 unidade: fica só no bloco (o cartão some)
const herSt = id => ((S.her || {}).it || {})[id] || {};
const herResolvido = h => (S.her || {}).resp === "sim" && herSt(h.it.id).acao === "resolvido";
const herQRes = h => herResolvido(h) ? (h.total > 1 ? Math.min(h.prob, Number(herSt(h.it.id).qtdRes) || 0) : 1) : 0;
const herResto = h => h.total > 1 ? h.prob - herQRes(h) : (herResolvido(h) ? 0 : 1);
const herBoas = h => h.total - herResto(h);
const herDesc = (h, confAgora) => h.base + " (" + h.orig.nome + ", " + dm(h.orig.em) + ")" + (confAgora ? " · confirmado " + dm(new Date()) + " por " + primeiroNome(S.nome) : h.confTxt ? " " + h.confTxt : "");
const herLinha = (h, k) => (k + 1) + ". " + h.it.nome.replace(/\s*\(\d+\)\s*$/, "") + (h.total > 1 ? " – " + h.prob + " com problema" : "") + ": " + h.base + " · " + h.orig.nome + ", " + dm(h.orig.em).replace(" ", " às ");
function herProblemas(hs) { const f = [];
  if (!hs.length) return f;
  if (!S.her.resp) { f.push("Itens com alterações: responda se algum item foi resolvido."); return f; }
  hs.forEach(h => { const st = herSt(h.it.id), nm = h.it.nome;
    if (herResolvido(h)) {
      if (!st.como) f.push(nm + ": diga como foi resolvido (consertado, trocado ou encontrado).");
      if (h.total > 1 && !(Number(st.qtdRes) >= 1 && Number(st.qtdRes) <= h.prob)) f.push(nm + ": diga quantos foram resolvidos (de " + h.prob + ").");
      if ((st.feito || "").trim().length < 3) f.push(nm + ": escreva o que foi feito.");
      if (!st.foto) f.push(nm + ": bata a foto do item resolvido.");
    }
    if (h.venceu && herResto(h) > 0 && !st.fotoConf) f.push(nm + ": pendência há " + HER_DIAS + " dias ou mais – bata uma foto nova para confirmar.");
  });
  return f; }
/* resposta que vai para o envio de um item que estava no bloco (r = o cartão, quando o item tem mais de 1 unidade) */
function herEfetivo(h, r, naTela) {
  r = r || {}; const st = herSt(h.it.id), res = herResolvido(h), qRes = herQRes(h), resto = herResto(h);
  const novo = h.total > 1 && naTela && r.sit === "N" ? Number(r.qtdProb) || 0 : 0;
  const resTxt = res ? "RESOLVIDO – " + COMO_TXT[st.como] + (h.total > 1 && qRes < h.prob ? " " + qRes + " de " + h.prob : "") + ": " + String(st.feito || "").trim() +
    " (pendência de " + dm(h.orig.em) + ", " + h.orig.nome + ": " + h.base + ")" : "";
  const partes = [];
  if (resto > 0) partes.push(herDesc(h, !!st.fotoConf) + (h.total > 1 ? " – " + resto + " com problema" : ""));
  if (novo > 0) partes.push(String(r.desc || "").trim() + " (" + primeiroNome(S.nome) + ", " + dm(new Date()) + ")");
  const tot = resto + novo;
  return Object.assign({}, r, { _her: true, sit: tot > 0 ? "N" : "C", desc: tot > 0 ? partes.join("; ") + (res ? " · " + resTxt : "") : resTxt,
    qtdProb: h.total > 1 ? String(tot) : "", _comProb: h.total > 1 && tot > 0 ? String(tot) : "", res: "",
    foto: (novo > 0 && r.foto) || (res && st.foto) || st.fotoConf || "", fotoEm: (novo > 0 && r.foto && r.fotoEm) || (res && st.foto && st.fotoEm) || (st.fotoConf && st.fotoConfEm) || "" });
}
/* o bloco "Itens com alterações" (tela dos itens e tela do lacre) */
function blocoHer(hs, aoMudar, soNao) {
  const caixa = el("div", { class: "bloco her" });
  function desenhar() {
    const sim = el("button", { class: "ok", type: "button", "aria-pressed": String(S.her.resp === "sim"), onclick: () => { S.her.resp = "sim"; desenhar(); aoMudar(); } }, "Sim");
    const nao = el("button", { class: "nc", type: "button", "aria-pressed": String(S.her.resp === "nao"), onclick: () => { S.her.resp = "nao"; desenhar(); aoMudar(); } }, "Não");
    const porItem = hs.map(h => { const st = S.her.it[h.it.id] = S.her.it[h.it.id] || { acao: "continua" }, partes = [];
      if (S.her.resp === "sim") {
        const bt = (v, t, cl) => el("button", { class: cl, type: "button", "aria-pressed": String(st.acao === v), onclick: () => { st.acao = v; desenhar(); aoMudar(); } }, t);
        partes.push(el("div", { class: "sit" }, bt("continua", "Continua com problema", "nc"), bt("resolvido", "Foi resolvido", "ok")));
        if (st.acao === "resolvido") {
          partes.push(el("div", { class: "sit pend-bts", style: "flex-wrap:wrap" }, COMO_OP.map(([v, t]) => el("button", { class: "ok", type: "button", "aria-pressed": String(st.como === v), onclick: () => { st.como = v; desenhar(); aoMudar(); } }, t))));
          if (h.total > 1) partes.push(el("label", {}, "Quantos foram resolvidos? (" + h.prob + " estavam com problema)"),
            el("input", { inputmode: "numeric", pattern: "[0-9]*", autocomplete: "off", placeholder: "Só números", value: st.qtdRes ?? "", oninput: e => { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 3); st.qtdRes = e.target.value; aoMudar(); } }));
          partes.push(el("label", {}, "O que foi feito?"), el("textarea", { placeholder: "Ex.: troquei a pilha; achei no armário; chegou peça nova", oninput: e => { st.feito = e.target.value; aoMudar(); } }, st.feito || ""),
            el("p", { class: "info", style: "margin:0" }, "Foto do item resolvido"), camera(st.foto, (d, em) => { st.foto = d; st.fotoEm = em; aoMudar(); }),
            el("p", { class: "info", style: "margin:4px 0 0" }, h.total > 1 && herResto(h) > 0 ? "🟢 Os resolvidos voltam para a lista; os outros continuam com o problema." : "🟢 O item volta a ficar Operacional."));
        }
      }
      if (S.her.resp && h.venceu && (S.her.resp === "nao" || st.acao !== "resolvido" || (h.total > 1 && herResto(h) > 0)))
        partes.push(el("p", { class: "info", style: "margin:6px 0 0" }, "⚠️ Esta pendência está assim há " + HER_DIAS + " dias ou mais. Bata uma foto nova dela para confirmar que continua."),
          camera(st.fotoConf, (d, em) => { st.fotoConf = d; st.fotoConfEm = em; aoMudar(); }));
      return partes.length ? el("div", { class: "item her-item" }, el("div", { class: "item-topo" }, el("span", { class: "item-nome" }, h.it.nome)), ...partes) : null; });
    caixa.replaceChildren(el("h2", { class: "bloco-titulo" }, "Itens com alterações"),
      el("p", { class: "info", style: "margin:0 0 6px" }, "Estes itens já estavam com problema. Não precisa conferir de novo – só diga se algum foi resolvido."),
      el("ol", { class: "her-lista", style: "margin:0 0 10px;padding-left:0;list-style:none" }, hs.map((h, k) => el("li", { style: "margin:0 0 6px" }, herLinha(h, k) + (h.venceu ? " ⚠️ " + HER_DIAS + " dias ou mais" : "")))),
      soNao ? null : el("strong", {}, "Algum dos itens acima foi resolvido (consertado, trocado, encontrado)?"),
      soNao ? null : el("div", { class: "sit" }, sim, nao), ...porItem.filter(Boolean));
  }
  desenhar(); return caixa;
}
const S = { contrato: "", matricula: "", nome: "", turno: "", escala: "", escalaManual: false, inicioSessao: null, ck: null, inicio: null, cab: {}, resp: {}, foto: null, fotoEm: null };

/* ===== Lista (planilha-mestre) ===== */
async function carregarConfig() {
  if (MODO_DEMO) { CFG = window.CONFIG_DEMO; return; }
  const salva = await cfgLer("atual"); CHAVE = (await cfgLer("chave")) || "";
  if (salva && salva.cfg) { CFG = salva.cfg; cfgEm = salva.em; }
  if (CHAVE && navigator.onLine) await baixarConfig(CHAVE);
}
/* Ativação: código + matrícula + número do celular, depois a declaração (termo) aceita */
async function postAtivacao(dados) {
  try { const r = await fetch(ENDPOINT, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(dados) });
    return await r.json(); } catch (e) { return { ok: false, erro: "rede" }; }
}
const TERMO_CORP = "CORPORATIVO-1.0", TERMO_VOL = "VOLUNTARIO-1.1";
function textoTermo(vol, nome, mat, tel) {
  if (!vol) return ["Declaro que este aparelho é o celular corporativo da base, de propriedade da Brasil Gestão, e que estou ativando o aplicativo Checklist BG para uso exclusivo no trabalho.",
    "Nome: " + nome + " · Matrícula: " + mat + " · Celular informado: " + tel];
  return ["TERMO DE INSTALAÇÃO VOLUNTÁRIA EM CELULAR PARTICULAR",
    "Eu, " + nome + ", matrícula " + mat + ", declaro, para os devidos fins, que:",
    "1. O número que informei (" + tel + ") não é o do celular corporativo da base. Estou instalando o aplicativo Checklist BG em celular de minha propriedade, por minha livre e espontânea vontade, sem pedido, ordem ou exigência da Brasil Gestão.",
    "2. A instalação no meu celular tem como finalidade teste, treinamento, familiarização com o aplicativo e outros, por iniciativa minha.",
    "3. Tenho ciência de que a Brasil Gestão disponibiliza o celular corporativo da base para fazer os checklists e de que posso usá-lo a qualquer momento, sem nenhum prejuízo por não usar o meu celular.",
    "4. Tenho ciência de que o aplicativo funciona sem internet e de que o envio pode ser feito pela rede Wi-Fi do local de trabalho, sem necessidade de usar o meu pacote de dados. Se eu usar meus dados móveis, será por escolha própria.",
    "5. A instalação é opcional. Não fui obrigado a instalar e posso desinstalar o aplicativo e pedir ao supervisor o bloqueio deste aparelho a qualquer momento.",
    "6. Estou ciente de que o número informado, a minha matrícula, a data e a hora desta ativação ficam registrados como prova desta declaração, e de que informar um número falso é uma declaração falsa.",
    "Declaro que li todo este termo e concordo com ele."];
}
async function baixarConfig(chave) {
  try { const r = await fetch(ENDPOINT + "?acao=config&chave=" + encodeURIComponent(chave), { cache: "no-store" });
    const c = await r.json(); if (c && c.versao_lista) { CFG = c; cfgEm = agoraISO(); CHAVE = chave; await cfgSalvar("atual", { cfg: c, em: cfgEm }); await cfgSalvar("chave", chave); return true; }
  } catch (e) {} return false;
}
function textoFaixa() {
  $("#faixa").textContent = MODO_DEMO ? "Demonstração · lista " + CFG.versao_lista + " · app " + VERSAO_APP
    : "Lista " + (((CFG && CFG.versao_lista) || "").match(/^\d{4}-(\d{2})-(\d{2})/) ? CFG.versao_lista.replace(/^\d{4}-(\d{2})-(\d{2})(?:\.(\d+))?.*$/, (m, mm, dd, n) => dd + "/" + mm + (n ? " nº " + n : "")) : (CFG ? CFG.versao_lista : "—")) + " · App " + VERSAO_APP;   // 0.9.16: mostra o nº da lista do dia
}

/* ===== Fila de envio ===== */
async function atualizarChip() {
  const f = (await filaListar()).filter(r => r.situacao !== "enviado"), n = f.length, rec = f.filter(r => r.recusado).length;
  const c = $("#filaChip"); c.textContent = n ? n + " aguardando envio" + (rec ? " · " + rec + " com problema" : "") : "Fila vazia"; c.classList.toggle("tem", n > 0);
  avisoFila(f);
}
/* 0.9.28: a fila nunca trava. Checklist recusado pelo sistema fica marcado com o motivo e o app segue para o próximo
   (ele continua guardado e é tentado de novo no fim de cada rodada). Para a rodada só sem internet, sem resposta
   ou quando o celular está desativado no sistema (erro "chave": todos seriam recusados). */
let enviando = false, celularDesativado = false;
function avisoFila(pend) {
  const velho = document.getElementById("avisoFila"); if (velho) velho.remove();
  const rec = (pend || []).filter(r => r.recusado); if (!rec.length) return;
  const txt = celularDesativado
    ? "Este celular está DESATIVADO no sistema e os checklists não estão saindo. Eles continuam guardados aqui. Avise o supervisor agora."
    : "⚠ " + rec.length + (rec.length === 1 ? " checklist não foi aceito" : " checklists não foram aceitos") + " pelo sistema. Toque em \"Ver fila de envio\" para ver o motivo e avise o supervisor.";
  const t = document.getElementById("tela"); if (!t) return;
  t.before(el("div", { id: "avisoFila", style: "background:#FDE2E1;color:#8A1C14;border:2px solid #C0392B;border-radius:8px;padding:10px 12px;margin:8px 0;font-weight:700;line-height:1.35" }, txt));
}
async function enviarFila() {
  if (enviando) return; enviando = true;
  try {
    const pend = (await filaListar()).filter(r => r.situacao !== "enviado")
      .sort((a, b) => (a.recusado ? 1 : 0) - (b.recusado ? 1 : 0) || String(a.criado_em || "").localeCompare(String(b.criado_em || "")));
    for (const reg of pend) {
      if (MODO_DEMO) { reg.situacao = "enviado"; reg.enviado_em = agoraISO(); await filaSalvar(reg); continue; }
      if (!navigator.onLine) break;
      let r = null;
      const ctrl = window.AbortController ? new AbortController() : null, limite = ctrl ? setTimeout(() => ctrl.abort(), 240000) : null;
      try { r = await fetch(ENDPOINT, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(Object.assign({ chave: CHAVE }, reg.payload)), signal: ctrl ? ctrl.signal : undefined }); }
      catch (e) { break; } // sem sinal ou sem resposta em 4 min: para e tenta de novo depois
      finally { if (limite) clearTimeout(limite); }
      const j = await r.json().catch(() => null);
      if (j && j.ok) {
        reg.situacao = "enviado"; reg.enviado_em = agoraISO(); reg.payload = { id: reg.payload.id }; delete reg.recusado; delete reg.motivo;
        await filaSalvar(reg); celularDesativado = false; atualizarChip(); continue;
      }
      reg.recusado = true; reg.recusado_em = agoraISO();
      reg.motivo = !j ? "o sistema não respondeu direito (código " + r.status + "); será tentado de novo"
        : j.erro === "chave" ? "este celular está desativado no sistema"
        : "recusado pelo sistema: " + String(j.erro || "sem motivo informado").slice(0, 200);
      await filaSalvar(reg);
      if (j && j.erro === "chave") { celularDesativado = true; break; } // todos seriam recusados: para e avisa
    }
  } finally { enviando = false; atualizarChip(); }
}
window.addEventListener("online", enviarFila);
/* 0.9.12: botão Atualizar no topo (pedido do Magno) – envia a fila, baixa a lista nova e busca no sistema o que já foi feito */
let atualizarTela = null;
/* 0.9.24: procura versão nova sozinho (ao abrir, ao voltar para o app e a cada 30 min com o app na tela) */
let versaoPronta = false, ultimaBusca = 0;
function mostrarFaixaVersao() {
  versaoPronta = true; if (document.getElementById("faixaVersao")) return;
  const f = el("div", { id: "faixaVersao", style: "background:#FFF3C4;color:#5a4500;border:1px solid #f0c040;border-radius:8px;padding:10px 12px;margin:8px 0;font-weight:600" },
    "Versão nova disponível. Ao terminar este checklist, toque em Atualizar.");
  const t = document.getElementById("tela"); if (t) t.before(f);
}
/* 0.9.33 (Magno 15/12 19:34): app desatualizado → faixa VERMELHA fixa no topo, em todas as telas, com botão de atualização forçada.
   Compara VERSAO_APP com versao.json do site. A atualização forçada apaga só a cópia do app (service worker e cache); a fila de envio fica no IndexedDB e NÃO é apagada. */
const cmpVer = (a, b) => { const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d < 0 ? -1 : 1; } return 0; };
let versaoSite = "";
async function checarDesatualizado() {
  if (MODO_DEMO && !window.TESTE_SW) return; if (!navigator.onLine) return;
  try { const j = await fetch("versao.json?x=" + Date.now(), { cache: "no-store" }).then(r => r.json()); versaoSite = String(((j || {}).atual || {}).versao || ""); } catch (e) { return; }
  const velha = document.getElementById("faixaDesat");
  if (!versaoSite || cmpVer(VERSAO_APP, versaoSite) >= 0) { if (velha) velha.remove(); return; }
  if (document.getElementById("nome")) { if (appBloqueado() && !document.getElementById("cartaoDesat") && typeof telaInicio === "function" && CFG) telaInicio(); return; }
  if (velha) return;
  const bt = el("button", { type: "button", style: "display:block;width:100%;margin-top:8px;min-height:46px;border:0;border-radius:8px;background:#C0392B;color:#fff;font-weight:700;font-size:16px",
    onclick: () => forcarAtualizacao(bt) }, "Toque aqui para atualizar");
  const f = el("div", { id: "faixaDesat", role: "alert", style: "background:#FDE2E1;color:#8A1C14;border:2px solid #C0392B;border-radius:8px;padding:10px 12px;margin:8px 0;font-weight:700;line-height:1.35" },
    "⚠️ APP DESATUALIZADO (" + VERSAO_APP + "). A versão atual é a " + versaoSite + ".", bt);
  const t = document.getElementById("tela"); if (t) t.before(f);
}
/* 0.9.33 (Magno 15/12 19:35/20:32): na identificação, o cartão vermelho fica NO LUGAR do nome (obriga a atualizar).
   Depois de 2 tentativas sem sucesso aparece "Fazer o checklist mesmo assim" (não perder inspeção sem internet). Foto: bravo.png (se existir no site). */
const tentUpd = () => { try { const t = JSON.parse(localStorage.getItem("cbg_tent_upd") || "{}"); return t.v === versaoSite ? (t.n || 0) : 0; } catch (e) { return 0; } };
const liberadoMesmoAssim = () => { try { return sessionStorage.getItem("cbg_mesmoassim") === versaoSite; } catch (e) { return false; } };
const appBloqueado = () => !!versaoSite && cmpVer(VERSAO_APP, versaoSite) < 0 && !liberadoMesmoAssim();
function cartaoDesat() {
  const txt = el("strong", { style: "display:block;font-size:20px;margin:6px 0" }, "Toque aqui para atualizar");
  const c = el("button", { id: "cartaoDesat", type: "button", role: "alert", style: "display:block;width:100%;text-align:center;background:#FDE2E1;color:#8A1C14;border:3px solid #C0392B;border-radius:12px;padding:14px 12px;margin:4px 0 10px;font-weight:700;line-height:1.35;font-size:16px",
    onclick: () => forcarAtualizacao(txt) },
    el("img", { src: "bravo.png", alt: "", style: "display:block;width:120px;height:120px;object-fit:cover;border-radius:50%;margin:0 auto 6px;border:3px solid #C0392B", onerror: e => { e.target.replaceWith(el("div", { style: "font-size:56px;line-height:1" }, "🚒")); } }),
    el("div", { style: "font-size:22px" }, "⚠️ APP DESATUALIZADO"),
    el("div", {}, "Este celular está na versão " + VERSAO_APP + ". A versão atual é a " + versaoSite + "."),
    el("div", { style: "font-weight:400;margin-top:4px" }, "Para escolher o seu nome e fazer o checklist, atualize primeiro."), txt);
  const sair = tentUpd() >= 2 ? el("button", { type: "button", class: "voltar", style: "display:block;margin:0 auto 8px;color:#8A1C14;text-decoration:underline",
    onclick: () => { try { sessionStorage.setItem("cbg_mesmoassim", versaoSite); } catch (e) {} telaInicio(); setTimeout(() => { const v = document.getElementById("faixaDesat"); if (v) v.remove(); checarDesatualizadoTopo(); }, 50); } },
    "Não consegui atualizar: fazer o checklist mesmo assim") : null;
  return el("div", {}, c, sair);
}
function checarDesatualizadoTopo() {   // faixa pequena do topo (para quem seguiu "mesmo assim" ou está fora da identificação)
  if (document.getElementById("faixaDesat") || !versaoSite || cmpVer(VERSAO_APP, versaoSite) >= 0) return;
  const bt = el("button", { type: "button", style: "display:block;width:100%;margin-top:8px;min-height:46px;border:0;border-radius:8px;background:#C0392B;color:#fff;font-weight:700;font-size:16px", onclick: () => forcarAtualizacao(bt) }, "Toque aqui para atualizar");
  const f = el("div", { id: "faixaDesat", role: "alert", style: "background:#FDE2E1;color:#8A1C14;border:2px solid #C0392B;border-radius:8px;padding:10px 12px;margin:8px 0;font-weight:700;line-height:1.35" },
    "⚠️ APP DESATUALIZADO (" + VERSAO_APP + "). A versão atual é a " + versaoSite + ".", bt);
  const t = document.getElementById("tela"); if (t) t.before(f);
}
async function forcarAtualizacao(bt) {
  try { localStorage.setItem("cbg_tent_upd", JSON.stringify({ v: versaoSite, n: tentUpd() + 1 })); } catch (e) {}
  if (!telaSegura()) { bt.textContent = "Termine e envie este checklist, depois toque aqui de novo"; return; }
  if (!navigator.onLine) { bt.textContent = "Sem internet. Conecte e toque de novo"; if (document.getElementById("nome") && tentUpd() >= 2) setTimeout(telaInicio, 1200); return; }
  bt.disabled = true; bt.textContent = "⬆️ Atualizando… não feche o app";
  try { await enviarFila(); } catch (e) {}
  try { if ("serviceWorker" in navigator) { const regs = await navigator.serviceWorker.getRegistrations(); await Promise.all(regs.map(r => r.unregister())); } } catch (e) {}
  try { if (window.caches) { const ks = await caches.keys(); await Promise.all(ks.filter(k => /^checklist-bg-/.test(k)).map(k => caches.delete(k))); } } catch (e) {}
  location.replace(location.pathname + "?v=" + encodeURIComponent(versaoSite || Date.now()));
}
async function buscarVersaoNova(forcar) {
  if (MODO_DEMO && !window.TESTE_SW) return; if (!navigator.onLine) return;
  if (!forcar && Date.now() - ultimaBusca < 60000) return; ultimaBusca = Date.now();
  await aplicarVersaoNova(null);
  checarDesatualizado();   // 0.9.33
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") buscarVersaoNova(); });
setInterval(() => { if (document.visibilityState === "visible") buscarVersaoNova(true); }, 30 * 60000);
/* 0.9.23: instala a versão nova (se houver) quando é seguro: tela de identificação ou lista de checklists */
const telaSegura = () => !!((atualizarTela && atualizarTela.vivo()) || document.getElementById("nome"));
async function aplicarVersaoNova(bt) {
  try {
    if (!("serviceWorker" in navigator) || (MODO_DEMO && !window.TESTE_SW) || !navigator.onLine) return false;
    const reg = await navigator.serviceWorker.getRegistration(); if (!reg) return false;
    await reg.update().catch(() => {});
    if (!reg.waiting && reg.installing) await new Promise(ok => { const w = reg.installing, t = setTimeout(ok, 12000);
      w.addEventListener("statechange", () => { if (w.state === "installed" || w.state === "redundant") { clearTimeout(t); ok(); } }); });
    if (!reg.waiting) return false;
    if (!telaSegura()) { if (bt) bt.textContent = "Versão nova pronta: toque em Atualizar na lista"; mostrarFaixaVersao(); return false; }
    if (!bt) { try { const t = Number(sessionStorage.getItem("cbg_tentou") || 0); if (Date.now() - t < 120000) return false; sessionStorage.setItem("cbg_tentou", String(Date.now())); } catch (e) {} }
    try { sessionStorage.setItem("cbg_volta", JSON.stringify({ contrato: S.contrato, matricula: S.matricula, nome: S.nome, turno: S.turno, escala: S.escala, escalaManual: S.escalaManual,
      inicioSessao: S.inicioSessao, lista: !!(atualizarTela && atualizarTela.vivo()) })); } catch (e) {}
    if (bt) bt.textContent = "⬆️ Instalando versão nova…";
    let foi = false; const recarregar = () => { if (!foi) { foi = true; location.reload(); } };
    navigator.serviceWorker.addEventListener("controllerchange", recarregar);
    reg.waiting.postMessage("atualizar"); setTimeout(recarregar, 4000);
    return true;
  } catch (e) { return false; }
}
async function botaoAtualizar(bt) {
  if (bt.disabled) return; bt.disabled = true; bt.textContent = "⏳ Atualizando…";
  try { await enviarFila();
    if (atualizarTela && atualizarTela.vivo()) { const antes = CFG && CFG.versao_lista; await atualizarLista(); textoFaixa();   // só na tela da lista (nunca no meio de um checklist)
      if (CFG && CFG.versao_lista !== antes) await telaEscolha(); else await atualizarTela.run(); }
    if (await aplicarVersaoNova(bt)) return;   // 0.9.23: recarrega com a versão nova
    bt.textContent = navigator.onLine ? "✓ Atualizado " + new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "Sem internet";
  } catch (e) { bt.textContent = "Tente de novo"; }
  setTimeout(() => { bt.textContent = "🔄 Atualizar"; bt.disabled = false; }, 2500);
}
document.addEventListener("DOMContentLoaded", () => { const b = $("#btAtualizar"); if (b) b.onclick = () => botaoAtualizar(b); });
{ const b = document.getElementById("btAtualizar"); if (b) b.onclick = () => botaoAtualizar(b); }

/* ===== Câmera (foto só tirada na hora, dentro do app) ===== */
let fluxo = null;
function pararCamera() { if (fluxo) { fluxo.getTracks().forEach(t => t.stop()); fluxo = null; } }
function camera(fotoAtual, aoBater, rotuloSimular) {
  const prev = el("img", { alt: "Foto", hidden: !fotoAtual, src: fotoAtual || "" });
  const video = el("video", { playsinline: true, muted: true, autoplay: true, hidden: true });
  const msg = el("p", { class: "info", style: "margin:0", hidden: true });
  const bater = el("button", { class: "btn btn-pri", hidden: true, type: "button", onclick: baterFoto }, "Bater a foto");
  const abrir = el("button", { class: "btn btn-sec", type: "button", onclick: abrirCam }, fotoAtual ? "Bater outra foto" : "Abrir a câmera");
  const simular = el("button", { class: "btn btn-sec", hidden: true, type: "button", onclick: () => {
    const cv = document.createElement("canvas"); cv.width = 640; cv.height = 420; const g = cv.getContext("2d");
    g.fillStyle = "#1F273F"; g.fillRect(0, 0, 640, 420); g.fillStyle = "#3DD84B"; g.fillRect(0, 380, 640, 40);
    g.fillStyle = "#fff"; g.font = "bold 34px sans-serif"; g.fillText("FOTO SIMULADA", 170, 190); g.font = "22px sans-serif"; g.fillText(new Date().toLocaleString("pt-BR"), 200, 235);
    terminar(cv.toDataURL("image/jpeg", 0.8)); simular.hidden = true; msg.hidden = true; } }, "Usar foto simulada (só na prévia)");
  async function abrirCam() { msg.hidden = true; pararCamera();
    try { fluxo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      video.srcObject = fluxo; video.hidden = false; bater.hidden = false; abrir.hidden = true; prev.hidden = true;
    } catch (e) {
      msg.textContent = MODO_DEMO ? "Na prévia a câmera não abre. No celular ela abre aqui dentro do app e só deixa bater a foto na hora." : "Não foi possível abrir a câmera. Libere a câmera para o app nas configurações do celular e tente de novo.";
      msg.hidden = false; if (MODO_DEMO) simular.hidden = false; } }
  function baterFoto() { const w = video.videoWidth || 1280, h = video.videoHeight || 720, k = Math.min(1, 1280 / Math.max(w, h));
    const cv = document.createElement("canvas"); cv.width = Math.round(w * k); cv.height = Math.round(h * k); cv.getContext("2d").drawImage(video, 0, 0, cv.width, cv.height);
    pararCamera(); video.hidden = true; bater.hidden = true; terminar(cv.toDataURL("image/jpeg", 0.72)); }
  function terminar(dados) { prev.src = dados; prev.hidden = false; abrir.hidden = false; abrir.textContent = "Bater outra foto"; aoBater(dados, agoraISO()); }
  return el("div", { class: "camera" }, video, prev, msg, bater, abrir, simular);
}

/* ===== Telas ===== */
function barra(...b) { $("#barraDentro").replaceChildren(...b); $("#barra").hidden = b.length === 0; }
function tela(...filhos) { pararCamera(); $("#tela").replaceChildren(...filhos.filter(f => f != null)); window.scrollTo(0, 0);
  if (versaoPronta) setTimeout(() => { if (telaSegura()) aplicarVersaoNova(null); }, 400); }   // 0.9.24: voltou para a lista → instala

/* No iPhone, o Safari e o app instalado guardam dados separados: só deixa ativar pelo ícone */
const ehIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const estaInstalado = () => (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
/* Desenho do botão Compartilhar do iPhone (quadrado com seta para cima) */
function iconeCompartilhar() {
  const s = document.createElement("span");
  s.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-label="botão Compartilhar" style="vertical-align:-5px;margin:0 2px"><path d="M12 3v12M7.5 7.5 12 3l4.5 4.5" fill="none" stroke="#1F6FEB" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 10H6.5A1.5 1.5 0 0 0 5 11.5v8A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-8A1.5 1.5 0 0 0 17.5 10H16" fill="none" stroke="#1F6FEB" stroke-width="2" stroke-linecap="round"/></svg>';
  return s;
}
/* Qual navegador do iPhone: o Safari e o Chrome instalam pelo Compartilhar (em lugares diferentes); os outros, abrir no Safari */
function navegadorIOS() { const u = navigator.userAgent; return /CriOS/.test(u) ? "chrome" : /FxiOS|EdgiOS|OPiOS|GSA\/|Instagram|FBAN|FBAV|WhatsApp/.test(u) ? "outro" : "safari"; }
function telaAtivar() {
  barra();
  if (!MODO_DEMO && ehIOS() && !estaInstalado()) {
    const nav = navegadorIOS();
    const lista = (...itens) => el("div", { class: "bloco" }, el("ol", { style: "margin:0;padding-left:20px;display:grid;gap:10px" }, itens.map(i => el("li", {}, ...i))));
    const fim = [[el("strong", {}, "Escolha Adicionar à Tela de Início"), " (se não aparecer, role a lista para baixo) e toque em ", el("strong", {}, "Adicionar"), "."],
      [el("strong", {}, "Feche o navegador"), " e abra o Checklist BG pelo ícone novo na tela de início."],
      ["No aplicativo, digite o código de ativação."]];
    let passos;
    if (nav === "chrome") passos = lista(["Toque no botão ", el("strong", {}, "Compartilhar"), " ", iconeCompartilhar(), ", no ", el("strong", {}, "alto da tela, à direita do endereço"), " (brasil-gestao.github.io)."],
      ["Na janela que abrir, ", el("strong", {}, "arraste a lista para cima"), " com o dedo até aparecer ", el("strong", {}, "Adicionar à Tela de Início"), " (fica lá embaixo)."], ...fim);
    else if (nav === "safari") passos = lista(["Toque no botão ", el("strong", {}, "Compartilhar"), " ", iconeCompartilhar(), ", na barra do Safari (embaixo ou no alto da tela)."], ...fim);
    else {
      const copiar = el("button", { class: "btn btn-pri", onclick: async () => {
        try { await navigator.clipboard.writeText(location.href.split("#")[0]); copiar.textContent = "Link copiado! Agora abra o Safari e cole"; } catch (e) { copiar.textContent = "Copie o endereço lá em cima e cole no Safari"; } } }, "Copiar o link");
      passos = el("div", {}, el("div", { class: "bloco" }, el("p", { style: "margin:0" }, "Este navegador não instala o aplicativo. Abra este mesmo link no ", el("strong", {}, "Safari"), " ou no ", el("strong", {}, "Chrome"), " e siga as instruções que vão aparecer.")), copiar);
    }
    return tela(el("div", {}, el("h1", {}, "Instale antes de ativar"),
        el("p", { class: "sub" }, "No iPhone, o Checklist BG só pode ser ativado pelo ícone na tela de início. O que for feito aqui no navegador não aparece no aplicativo.")),
      passos);
  }
  const soNum = e => { e.target.value = e.target.value.replace(/\D/g, ""); };
  const cod = el("input", { type: "text", id: "codigo", autocomplete: "off", placeholder: "Código de ativação" });
  const mat = el("input", { type: "text", id: "mat", inputmode: "numeric", maxlength: "6", autocomplete: "off", placeholder: "Sua matrícula (6 números)", oninput: soNum });
  const tel = el("input", { type: "tel", id: "tel", inputmode: "numeric", maxlength: "13", autocomplete: "off", placeholder: "DDD + número", oninput: soNum });
  const erro = el("div", { class: "erro", hidden: true });
  const msgErro = { expirado: "Este código já venceu (vale 2 dias). Peça um código novo ao supervisor.", matricula: "Matrícula não encontrada ou inativa. Confira com o supervisor.", outra_matricula: "Este código foi liberado para outra matrícula. Confira a sua matrícula ou peça um código novo ao supervisor por e-mail.",
    telefone: "Digite o número deste celular com DDD.", rede: "Sem conexão com o servidor. Tente de novo.", termo: "É preciso ler e aceitar a declaração." };
  const ok = el("button", { class: "btn btn-pri", onclick: async () => {
    const f = [];
    if (!cod.value.trim()) f.push("Digite o código de ativação.");
    if (mat.value.length < 1) f.push("Digite a sua matrícula.");
    if (tel.value.length < 10) f.push("Digite o número deste celular com DDD.");
    if (f.length) { erro.replaceChildren(el("ul", {}, f.map(t => el("li", {}, t)))); erro.hidden = false; return; }
    if (!navigator.onLine) { erro.textContent = "Sem internet. Para ativar, o celular precisa estar conectado."; erro.hidden = false; return; }
    ok.disabled = true; ok.textContent = "Conferindo…";
    const dados = { codigo: cod.value.trim().toUpperCase(), matricula: mat.value.padStart(6, "0"), telefone: tel.value };
    const j = await postAtivacao(Object.assign({ acao: "checar_ativacao" }, dados));
    if (j && j.ok) return telaTermo(dados, j.nome, !j.celular_da_base);
    erro.textContent = msgErro[j && j.erro] || "Código não aceito. Confira com o supervisor e tente de novo.";
    erro.hidden = false; ok.disabled = false; ok.textContent = "Continuar"; } }, "Continuar");
  tela(el("div", {}, el("h1", {}, "Ativar o celular"), el("p", { class: "sub" }, "Faça uma vez só, com internet. Peça o código ao supervisor por e-mail; ele vale 2 dias.")),
    el("div", { class: "bloco" }, el("label", { class: "rot", for: "codigo" }, "Código de ativação"), cod,
      el("label", { class: "rot", for: "mat" }, "Sua matrícula"), mat,
      el("label", { class: "rot", for: "tel" }, "Número deste celular (com DDD)"), tel), erro, ok);
}

/* Declaração: celular da base = declaração curta; outro número = termo de instalação voluntária, que precisa ser lido até o fim */
function telaTermo(dados, nome, vol) {
  barra();
  const linhas = textoTermo(vol, nome, dados.matricula, dados.telefone);
  const caixa = el("div", { class: "termo" + (vol ? " longo" : "") }, linhas.map((t, i) => el("p", i === 0 && vol ? { class: "termo-tit" } : {}, t)));
  const aceite = el("input", { type: "checkbox", id: "aceite", disabled: vol ? true : null });
  const dica = el("p", { class: "info", style: "margin:0" }, vol ? "Role o texto até o fim para liberar o aceite." : "");
  const liberar = () => { if (caixa.scrollTop + caixa.clientHeight >= caixa.scrollHeight - 6) { aceite.disabled = false; dica.textContent = ""; } };
  if (vol) { caixa.addEventListener("scroll", liberar); setTimeout(liberar, 300); }
  const erro = el("div", { class: "erro", hidden: true });
  const ok = el("button", { class: "btn btn-pri", onclick: async () => {
    if (!aceite.checked) { erro.textContent = vol ? "Leia o termo até o fim e marque \"Li e concordo\"." : "Marque \"Li e concordo\"."; erro.hidden = false; return; }
    telaSenhaAtivacao(dados, vol, () => telaTermo(dados, nome, vol)); } }, "Continuar");
  tela(el("button", { class: "voltar", onclick: telaAtivar }, "‹ Voltar"),
    el("div", {}, el("h1", {}, vol ? "Este não é o celular da base" : "Declaração"),
      el("p", { class: "sub" }, vol ? "O número informado não é o do celular corporativo da base. Para continuar, leia e aceite o termo abaixo." : "Confirme que este é o celular corporativo da base.")),
    caixa, dica, el("label", { class: "decl", for: "aceite" }, aceite, el("span", {}, "Li e concordo")), erro, ok);
}

/* Última etapa da ativação: o funcionário cria a senha pessoal (assinatura dos checklists). Sem senha provisória. */
function telaSenhaAtivacao(dados, vol, voltar) {
  barra();
  const campo = ph => el("input", { type: "password", inputmode: "numeric", autocomplete: "off", maxlength: "6", placeholder: ph, oninput: e => { e.target.value = e.target.value.replace(/\D/g, ""); } });
  const a = campo("Senha (6 números)"), b = campo("Repita a senha");
  const erro = el("div", { class: "erro", hidden: true });
  const fraca = s => /^(\d)\1{5}$/.test(s) || "01234567890".includes(s) || "09876543210".includes(s);
  const ok = el("button", { class: "btn btn-pri", onclick: async () => {
    const f = [];
    if (a.value.length !== 6) f.push("A senha precisa ter 6 números.");
    else if (fraca(a.value)) f.push("Senha muito fácil (sequência ou números repetidos). Escolha outra.");
    if (a.value !== b.value) f.push("As duas senhas não são iguais.");
    if (f.length) { erro.replaceChildren(el("ul", {}, f.map(t => el("li", {}, t)))); erro.hidden = false; return; }
    if (!navigator.onLine) { erro.textContent = "Sem internet. Para ativar, o celular precisa estar conectado."; erro.hidden = false; return; }
    ok.disabled = true; ok.textContent = "Ativando…";
    const novo = await sha256(dados.matricula + ":" + a.value);
    const j = await postAtivacao(Object.assign({ acao: "ativar", termo: vol ? TERMO_VOL : TERMO_CORP, aceite: true, novo_hash: novo }, dados));
    if (j && j.ok && j.token && await baixarConfig(j.token)) { textoFaixa(); return telaInicio(); }
    erro.textContent = j && j.erro === "expirado" ? "Este código já venceu. Peça um código novo ao supervisor." : "Não foi possível ativar. Confira com o supervisor e tente de novo.";
    erro.hidden = false; ok.disabled = false; ok.textContent = "Ativar este celular"; } }, "Ativar este celular");
  tela(el("button", { class: "voltar", onclick: voltar }, "‹ Voltar"),
    el("div", {}, el("h1", {}, "Crie sua senha"), el("p", { class: "sub" }, "Agora crie a sua senha de 6 números. Ela é a sua assinatura: sem ela, o checklist não é enviado. Escolha um número fácil de lembrar para você, mas não use sequência (123456) nem números repetidos (111111). Não passe a senha para ninguém.")),
    el("div", { class: "bloco" }, el("label", { class: "rot" }, "Senha"), a, el("label", { class: "rot" }, "Repita a senha"), b),
    el("p", { class: "info", style: "margin:0" }, "Esqueceu a senha depois? Peça um código de ativação novo por e-mail e ative de novo: você cria outra senha."),
    erro, ok);
}

/* v0.9.4 – "Criar meu acesso": o bombeiro cria a senha no celular da base (ou em qualquer celular com o app), sem ativar o aparelho.
   Código de acesso (pedido por e-mail) + matrícula (com ou sem zeros) + celular dele (para contato) + senha de 6 números. */
const temSenha = m => !!((CFG.funcionarios || []).find(x => x.matricula === m) || {}).h;
async function atualizarLista() { if (MODO_DEMO || !CHAVE || !navigator.onLine) return false; const ok = await baixarConfig(CHAVE); if (ok) textoFaixa(); return ok; }
function telaAcesso() {
  barra();
  const soNum = e => { e.target.value = e.target.value.replace(/\D/g, ""); };
  const cod = el("input", { type: "text", autocomplete: "off", placeholder: "Código que chegou no seu e-mail" });
  const mat = el("input", { type: "text", inputmode: "numeric", maxlength: "6", autocomplete: "off", placeholder: "Sua matrícula (ex.: 109)", oninput: soNum });
  const tel = el("input", { type: "tel", inputmode: "numeric", maxlength: "13", autocomplete: "off", placeholder: "DDD + número do SEU celular", oninput: soNum });
  const campo = ph => el("input", { type: "password", inputmode: "numeric", autocomplete: "off", maxlength: "6", placeholder: ph, oninput: soNum });
  const a = campo("Senha (6 números)"), b = campo("Repita a senha");
  const erro = el("div", { class: "erro", hidden: true });
  const fraca = s => /^(\d)\1{5}$/.test(s) || "01234567890".includes(s) || "09876543210".includes(s);
  const msgErro = { codigo: "Código não encontrado ou já usado. Confira o código do e-mail ou peça um novo.", expirado: "Este código já venceu (vale 2 dias). Peça um código novo por e-mail.",
    matricula: "Matrícula não encontrada ou inativa. Confira com o supervisor.", outra_matricula: "Este código foi liberado para outra matrícula. Confira a sua matrícula.",
    telefone: "Digite o número do seu celular com DDD.", rede: "Sem conexão com o servidor. Tente de novo.", nova_senha: "Não foi possível gravar a senha. Tente de novo." };
  const ok = el("button", { class: "btn btn-pri", onclick: async () => {
    const f = [];
    if (!cod.value.trim()) f.push("Digite o código que chegou no seu e-mail.");
    if (!mat.value) f.push("Digite a sua matrícula.");
    if (tel.value.length < 10) f.push("Digite o número do seu celular com DDD.");
    if (a.value.length !== 6) f.push("A senha precisa ter 6 números.");
    else if (fraca(a.value)) f.push("Senha muito fácil (sequência ou números repetidos). Escolha outra.");
    if (a.value !== b.value) f.push("As duas senhas não são iguais.");
    if (f.length) { erro.replaceChildren(el("ul", {}, f.map(t => el("li", {}, t)))); erro.hidden = false; return; }
    if (!navigator.onLine) { erro.textContent = "Sem internet. Para criar o acesso, o celular precisa estar conectado."; erro.hidden = false; return; }
    ok.disabled = true; ok.textContent = "Criando…";
    const m6 = mat.value.padStart(6, "0");
    const j = await postAtivacao({ acao: "criar_acesso", codigo: cod.value.trim().toUpperCase(), matricula: m6, telefone: tel.value, novo_hash: await sha256(m6 + ":" + a.value) });
    if (j && j.ok) {
      await atualizarLista();
      const fx = (CFG.funcionarios || []).find(x => x.matricula === m6);
      if (fx) { S.matricula = fx.matricula; S.nome = fx.nome; S.contrato = fx.contrato || S.contrato; if (!S.inicioSessao) S.inicioSessao = agoraISO(); }
      return tela(el("div", {}, el("h1", {}, "Acesso criado!"), el("p", { class: "sub" }, (j.nome ? j.nome.split(" ")[0] + ", a" : "A") + " sua senha está pronta. Ela vale neste celular e em qualquer outro que tenha o Checklist BG. Não passe a senha para ninguém.")),
        el("button", { class: "btn btn-pri", onclick: telaInicio }, "Continuar"));
    }
    erro.textContent = msgErro[j && j.erro] || "Não foi possível criar o acesso. Confira os dados e tente de novo.";
    erro.hidden = false; ok.disabled = false; ok.textContent = "Criar meu acesso"; } }, "Criar meu acesso");
  tela(el("button", { class: "voltar", onclick: telaInicio }, "‹ Voltar"),
    el("div", {}, el("h1", {}, "Criar meu acesso"), el("p", { class: "sub" }, "Use na primeira vez ou quando esquecer a senha. Peça o código por e-mail para gestaodequalidade.brasilgestao@gmail.com (com seu nome e matrícula). Este celular continua ativado como está.")),
    el("div", { class: "bloco" }, el("label", { class: "rot" }, "Código de acesso"), cod,
      el("label", { class: "rot" }, "Sua matrícula"), mat,
      el("label", { class: "rot" }, "Seu celular (com DDD)"), tel,
      el("label", { class: "rot" }, "Crie a sua senha"), a, el("label", { class: "rot" }, "Repita a senha"), b),
    el("p", { class: "info", style: "margin:0" }, "A senha é a sua assinatura nos checklists. Não use sequência (123456) nem números repetidos (111111)."),
    erro, ok);
}

/* ===== 0.9.22: escalas ===== */
const ESCALAS = ["Alfa 07", "Alfa 10", "Bravo 19", "Charlie 07", "Charlie 10", "Delta 19"];
const escHora = r => (String(r).match(/(\d{1,2})\s*$/) || [])[1];
const escTurno = (r, turnos) => { const h = escHora(r); if (!h) return null;
  return (turnos || []).find(t => String(t.id).replace(/\D/g, "").padStart(2, "0") === h.padStart(2, "0")) || null; };
const escNorm = r => { const x = String(r || "").trim().replace(/\s+/g, " "); const e = ESCALAS.find(o => o.toLowerCase() === x.toLowerCase()); return e || x; };
const escData = d => { const x = String(d || "").trim(); let m = x.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[1] + "-" + m[2] + "-" + m[3];
  m = x.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); return m ? m[3] + "-" + m[2].padStart(2, "0") + "-" + m[1].padStart(2, "0") : ""; };
/* A escala prevista para o bombeiro agora: entre os plantões dele na escala (ontem a +2 dias), o de início mais recente
   até 2 h à frente e no máximo 16 h atrás (o turno da noite depois da meia-noite continua sendo o do dia anterior). */
function escPrevista(mat, turnos) {
  if (!mat || !CFG || !Array.isArray(CFG.escala)) return "";
  const agora = Date.now(); let melhor = "", melhorIni = -Infinity;
  for (const e of CFG.escala) {
    if (String(e.mat || e.matricula || "").trim() !== String(mat).trim()) continue;
    const rot = escNorm(e.escala), t = escTurno(rot, turnos), d = escData(e.data); if (!t || !d) continue;
    const ini = t.inicio || (escHora(rot) + ":00"); const [h, m] = String(ini).split(":").map(Number);
    const [a, mo, di] = d.split("-").map(Number); const ts = new Date(a, mo - 1, di, h, m || 0).getTime();
    if (ts <= agora + 2 * 3600e3 && ts >= agora - 16 * 3600e3 && ts > melhorIni) { melhor = rot; melhorIni = ts; }
  }
  return melhor;
}

function telaInicio() {
  barra();
  if (!S.contrato) S.contrato = CFG.contratos[0].id;
  const turnos = CFG.turnos.filter(t => t.contrato === S.contrato);
  const funcs = CFG.funcionarios.filter(f => f.contrato === S.contrato).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const mat = el("strong", {}, S.matricula || "—");
  const erro = el("div", { class: "erro", hidden: true });
  const selContrato = el("select", { id: "contrato", onchange: e => { S.contrato = e.target.value; S.matricula = ""; S.turno = ""; S.escala = ""; S.escalaManual = false; telaInicio(); } },
    CFG.contratos.map(c => el("option", { value: c.id, selected: c.id === S.contrato }, c.nome)));
  const selNome = el("select", { id: "nome", onchange: e => { const f = funcs.find(x => x.matricula === e.target.value); S.matricula = f ? f.matricula : ""; S.nome = f ? f.nome : ""; if (f && !S.inicioSessao) S.inicioSessao = agoraISO(); mat.textContent = S.matricula || "—"; erro.hidden = true; marcarEscala(); } },
    el("option", { value: "" }, "Escolha o seu nome"), funcs.map(f => el("option", { value: f.matricula, selected: f.matricula === S.matricula }, f.nome)));
  /* 0.9.22: as 6 escalas; o valor é o rótulo e o turno (T07/T10/T19) sai da hora do rótulo */
  const opEsc = ESCALAS.filter(r => escTurno(r, turnos));
  const usaEsc = opEsc.length > 0;
  const dica = el("p", { class: "info", style: "margin:6px 0 0", hidden: true });
  const selTurno = usaEsc
    ? el("select", { id: "turno", onchange: e => { S.escala = e.target.value; const t = escTurno(S.escala, turnos); S.turno = t ? t.id : ""; S.escalaManual = true; erro.hidden = true; mostrarDica(); } },
        el("option", { value: "" }, "Escolha o turno de hoje"), opEsc.map(r => el("option", { value: r, selected: r === S.escala }, r + " · " + ((escTurno(r, turnos) || {}).nome || ""))))
    : el("select", { id: "turno", onchange: e => { S.turno = e.target.value; S.escala = ""; erro.hidden = true; } },
        el("option", { value: "" }, "Escolha o turno de hoje"), turnos.map(t => el("option", { value: t.id, selected: t.id === S.turno }, t.nome)));
  function mostrarDica() { if (!usaEsc) return; const prev = escPrevista(S.matricula, turnos);
    if (!S.matricula) { dica.hidden = true; return; }
    dica.textContent = !prev ? "Você não está na escala deste horário. Escolha o turno em que está trabalhando (troca ou extra)."
      : prev === S.escala ? "Marcado pela escala. Se for troca ou extra, mude aqui." : "Pela escala você estaria na " + prev + ". Confira se é troca ou extra.";
    dica.hidden = false; }
  function marcarEscala() { if (!usaEsc) return; if (!S.escalaManual) { const prev = escPrevista(S.matricula, turnos);
      S.escala = prev; const t = escTurno(prev, turnos); S.turno = t ? t.id : ""; selTurno.value = prev; }
    mostrarDica(); }
  if (usaEsc && S.escala && !opEsc.includes(S.escala)) { S.escala = ""; S.turno = ""; }
  const seguir = el("button", { class: "btn btn-pri", onclick: async () => {
    const f = []; if (!S.matricula) f.push("Escolha o seu nome."); if (!S.turno) f.push("Escolha o turno.");
    if (f.length) { erro.replaceChildren("Antes de continuar:", el("ul", {}, f.map(t => el("li", {}, t)))); erro.hidden = false; return; }
    if (!MODO_DEMO && !temSenha(S.matricula)) { await atualizarLista(); }
    if (!MODO_DEMO && !temSenha(S.matricula)) { erro.replaceChildren("Você ainda não criou o seu acesso. Toque em ", el("strong", {}, "Criar meu acesso"), " e use o código que chegou no seu e-mail."); erro.hidden = false; return; }
    telaEscolha(); } }, "Continuar");
  tela(MODO_DEMO ? el("div", { class: "demo" }, "Demonstração: nada é enviado de verdade.") : null,
    el("div", {}, el("h1", {}, "Identificação"), el("p", { class: "sub" }, "Escolha o contrato, o seu nome e o turno em que está trabalhando.")),
    el("div", { class: "bloco" },
      el("div", {}, el("label", { class: "rot", for: "contrato" }, "Contrato"), selContrato),
      (bloq => { if (bloq) selNome.hidden = true; return el("div", {}, bloq ? cartaoDesat() : null, el("label", { class: "rot", for: "nome", hidden: bloq }, "Seu nome"), selNome, el("p", { class: "info", style: "margin:6px 0 0", hidden: bloq }, "Matrícula: ", mat)); })(appBloqueado()),
      el("div", {}, el("label", { class: "rot", for: "turno" }, "Turno"), selTurno, dica)),
    erro, seguir, el("button", { class: "btn btn-sec", onclick: telaAcesso }, "Criar meu acesso (primeira vez ou senha nova)"),
    el("button", { class: "btn btn-sec", onclick: telaFila }, "Ver fila de envio"),
    el("button", { class: "voltar", style: "align-self:center", onclick: telaAcesso }, "Esqueci minha senha"));
  marcarEscala();
}

/* Esqueceu a senha: pede código novo por e-mail e ativa de novo (cria senha nova). Sem senha provisória. */
async function telaEsqueci() {
  barra();
  const n = (await filaListar()).filter(r => r.situacao !== "enviado").length;
  tela(el("button", { class: "voltar", onclick: telaInicio }, "‹ Voltar"),
    el("div", {}, el("h1", {}, "Esqueci minha senha"), el("p", { class: "sub" }, "Para criar uma senha nova, é preciso ativar o celular de novo com um código novo.")),
    n ? el("div", { class: "erro" }, "Você tem " + n + " checklist(s) esperando envio. Conecte à internet e espere enviar ANTES de ativar de novo.") : null,
    el("div", { class: "bloco" }, el("ol", { style: "margin:0;padding-left:20px;display:grid;gap:8px" },
      el("li", {}, "Avise o supervisor."),
      el("li", {}, "Mande um e-mail para ", el("b", { style: "overflow-wrap:anywhere" }, "gestaodequalidade.brasilgestao@gmail.com"), " pedindo um código de ativação novo, com seu nome completo e matrícula."),
      el("li", {}, "Quando receber o código, toque em \"Já tenho o código novo\", ative de novo e crie a sua senha nova."))),
    el("button", { class: "btn btn-pri", onclick: telaAtivar }, "Já tenho o código novo"));
}

/* Plantão = contrato + data do início do turno + turno + checklist (+ bombeiro, quando é 1 por bombeiro).
   O turno da noite (19h–7h) continua sendo o mesmo plantão depois da meia-noite. */
function dataPlantao(turnoId, iso) {
  const t = (CFG.turnos || []).find(x => x.id === turnoId) || {};
  const ini = t.inicio || ((String(t.nome || "").match(/^(\d{1,2})h/) || [])[1] ? (String(t.nome).match(/^(\d{1,2})h/)[1] + ":00") : "00:00");
  const [h, m] = String(ini).split(":").map(Number);
  const d = new Date(iso || Date.now());
  if (d.getHours() * 60 + d.getMinutes() < h * 60 + (m || 0) - 120) d.setDate(d.getDate() - 1);
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function chavePlantao(c, matricula, turnoId, iso) { return [S.contrato, dataPlantao(turnoId, iso), turnoPlantao(turnoId), c.id].concat(c.id === "RADIO" && S.numFixo ? ["R" + S.numFixo] : c.por_bombeiro ? [matricula] : []).join("|"); }   // 0.9.17: rádio conta por número (um bombeiro pode fazer mais de um)

/* ===== Situação do plantão (app 0.9.5) =====
   O que já foi feito no plantão vem do sistema (todos os celulares) + da fila deste celular (ainda sem sinal).
   Verde = bloqueado. Amarelo/Vermelho = bloqueado, mas pode abrir um checklist de CORREÇÃO da pendência. */
const ehTeste = m => /^9999\d\d$/.test(String(m || ""));
function alertaDe(p) { const sf = String(p.status_final || ""); return !sf ? "VERDE" : sf === "NÃO OPERACIONAL" ? "VERMELHO" : p.tem_nao_conforme ? "AMARELO" : "VERDE"; }
function ncsDe(p) { return (p.respostas || []).filter(r => r.situacao === "Não conforme" || (r.descricao && r.tipo === "lista")).map(r => r.item + (r.descricao ? " (" + r.descricao + ")" : "")); }
async function buscarSituacao(prefixo) {
  if (MODO_DEMO || !navigator.onLine || !CHAVE) return null;
  try {
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 9000);
    const r = await fetch(ENDPOINT + "?acao=status&chave=" + encodeURIComponent(CHAVE) + "&prefixo=" + encodeURIComponent(prefixo), { cache: "no-store", signal: ctl.signal });
    clearTimeout(tm); const j = await r.json();
    if (j && j.ok && j.pend) { PEND = j.pend; await cfgSalvar("pend", j.pend); }   // 0.9.18
    if (j && j.ok && Array.isArray(j.itens)) { await cfgSalvar("sit_" + prefixo, { em: agoraISO(), itens: j.itens, bunkers: j.bunkers || [], radios: j.radios || [] });
      if (j.lacres) { // o lacre de um checklist deste celular que ainda não saiu vale mais que o do sistema
        const fila = await filaListar(), pend = (await cfgLer("lacres_local_pend")) || {};
        Object.keys(pend).forEach(k => { if (!fila.some(r => r.checklist_id === k && r.situacao !== "enviado")) delete pend[k]; });
        await cfgSalvar("lacres_local_pend", pend); await cfgSalvar("lacres", Object.assign({}, j.lacres, pend)); }
      return { em: agoraISO(), itens: j.itens, bunkers: j.bunkers || [], radios: j.radios || [], aoVivo: true }; }
  } catch (e) {}
  return null;
}
async function situacaoPlantao(prefixo, servidor) {
  const doServ = servidor || (await cfgLer("sit_" + prefixo)) || { itens: [] };
  const lista = (doServ.itens || []).map(x => Object.assign({}, x, { plantao: plNorm(x.plantao) })), ids = new Set(lista.map(x => x.id));
  for (const r of await filaListar()) {               // o que está neste celular e ainda não chegou ao sistema
    const p = r.payload || {}; if (ids.has(r.id) || !plNorm(r.plantao).startsWith(prefixo)) continue;
    const st = r.sit || (p.checklist_id ? { alerta: alertaDe(p), motivo: p.status_motivo || "", ncs: ncsDe(p), correcao_de: p.correcao_de || "" } : { alerta: "VERDE", motivo: "", ncs: [], correcao_de: "" });
    lista.push(Object.assign({ id: r.id, checklist_id: r.checklist_id, matricula: r.matricula, nome: r.nome, fim: r.criado_em, plantao: plNorm(r.plantao), local: r.situacao !== "enviado" }, st));
  }
  // a correção substitui o anterior; vale o mais recente de cada plantão
  const corrigidos = new Set(lista.map(x => x.correcao_de).filter(Boolean));
  /* app 0.9.9: bunkers numerados – o número fica travado até o fim do turno de quem pegou (7h→19h, 10h→22h, 19h→7h) */
  /* app 0.9.11: rádios 01–05 travados igual aos bunkers (mesmas horas) */
  const fila = await filaListar(), trav = {};
  for (const ck of Object.keys(NUMERADOS)) { const N = NUMERADOS[ck], arr = (doServ[N.chave] || []).slice(), bIds = new Set(arr.map(x => x.id));
    for (const r of fila) { const p = r.payload || {}; if (r.checklist_id !== ck || bIds.has(r.id) || !p[N.campo]) continue;
      const ate = travaAte(r.turno, dataPlantao(r.turno, r.criado_em)); if (Date.now() >= ate) continue;
      const st = r.sit || { alerta: alertaDe(p), motivo: p.status_motivo || "", ncs: ncsDe(p), correcao_de: p.correcao_de || "" };
      arr.push(Object.assign({ id: r.id, num: p[N.campo], matricula: r.matricula, nome: r.nome, fim: r.criado_em, turno: r.turno, ate: new Date(ate).toISOString(), local: r.situacao !== "enviado" }, st)); }
    const corrB = new Set(arr.map(x => x.correcao_de).filter(Boolean));
    trav[N.chave] = arr.filter(x => !corrB.has(x.id) && (ehTeste(S.matricula) || !ehTeste(x.matricula))).sort((a, b) => String(a.fim).localeCompare(String(b.fim))); }
  return Object.assign({ em: doServ.em, aoVivo: !!(servidor && servidor.aoVivo), itens: lista.filter(x => !corrigidos.has(x.id) && (ehTeste(S.matricula) || !ehTeste(x.matricula))).sort((a, b) => String(a.fim).localeCompare(String(b.fim))) }, trav);
}
function travaAte(tid, ymd) { const fim = { T07: "19:00", T10: "22:00", T19: "07:00" }[tid] || "19:00", d = new Date(ymd + "T" + fim + ":00-03:00");
  if (tid === "T19") d.setDate(d.getDate() + 1); return d.getTime(); }
const NUM_BUNKERS = ["01", "02", "03", "04", "05"];
const RADIO_SN = { "01": "J368", "02": "00P7", "03": "6096", "04": "032S", "05": "00RC" };   // final do SN de cada rádio (Magno, 28/11; Rádio 05 trocado em 08/12: SN 752NRK00RC)
const NUMERADOS = {
  BUNKER: { campo: "num_bunker", chave: "bunkers", oque: "bunker", nome: (c, n) => c.nome + " " + n, livre: "⏳ Livre – toque se este é o SEU bunker (número do capacete)" },
  RADIO: { campo: "num_radio", chave: "radios", oque: "rádio", nome: (c, n) => "Rádio " + n + " – SN final " + (RADIO_SN[n] || "?"), livre: "⏳ Livre – toque se este é o rádio que está com você (confira o SN)" } };
const primeiroNome = n => String(n || "").trim().split(/\s+/)[0] || "";
const hm = d => { const x = new Date(d); return isNaN(x) ? "" : x.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }); };
const COR = { VERDE: ["ok", "🟢"], AMARELO: ["amarelo", "🟡"], VERMELHO: ["vermelho", "🔴"] };
/* ===== Lacre das bolsas (app 0.9.8) ===== */
/* app 0.9.9: lacres de cada kit. r = rótulo do lacre; b = bloco de itens daquela bolsa; i = item daquele volume (para conferir só a bolsa cujo lacre não bateu). */
const LACRES_DEF = {
  BOLSA_AZUL: [{ r: "Lacre da bolsa" }], BOLSA_VERMELHA: [{ r: "Lacre da bolsa" }],
  KIT_START: [{ r: "Lacre 1 – Bolsa de triagem vermelha", b: "Bolsa de triagem vermelha" }, { r: "Lacre 2 – Bolsa de triagem vermelha", b: "Bolsa de triagem vermelha" },
    { r: "Lacre 3 – Tenda", i: "KIT_START_01" }, { r: "Lacre 4 – Tenda", i: "KIT_START_02" }],   // 0.9.14 (Magno 02:41): nomes como a equipe fala
  KIT_BUSCA: [{ r: "Lacre 1 da bolsa laranja" }, { r: "Lacre 2 da bolsa laranja" }],
  MACA_SKED: [{ r: "Lacre 1 da bolsa verde" }, { r: "Lacre 2 da bolsa verde" }, { r: "Lacre 3 da bolsa verde" }],
  KIT_CARROS: [{ r: "Bolsa Fire Blanket (manta)", i: "KIT_CARROS_01" }, { r: "Extintor F-500", i: "KIT_CARROS_02" }] };   // 0.9.27 (Magno 08/12): saem os 2 extintores reserva; os 2 lacres ficam dentro da caixa vermelha e preta
const LACRE_CKS = Object.keys(LACRES_DEF);
/* 0.9.14: rótulo de cada campo de lacre diz de qual bolsa/volume ele é (Lacre N – onde fica) */
const rotLacre = (d, i) => /^lacre\s*\d/i.test(d.r) ? d.r : "Lacre " + (i + 1) + " – " + d.r;
const lacreJunta = l => (l || []).map(x => lacreNorm(x)).join("");
/* app 0.9.9 (kits novos, fase 2 parte 1): B = só verde/vermelho, perguntas Sim/Não, qualquer Não = Não operacional automático.
   A = verde escondido quando há item com problema (só "Operacional com alterações" ou "Não operacional"). */
const CORES_B = ["KIT_BUSCA", "MACA_SKED", "KIT_CARROS", "BUNKER", "BUNKER_EXTRA", "KIT_ALTURA", "RADIO", "PRANCHAS"];
const CORES_A = ["KIT_CRISE", "KIT_START", "BOLSA_AZUL", "BOLSA_VERMELHA"];
const SEM_FOTO = ["BUNKER_EXTRA"];
/* 0.9.13 (Magno 02:28): perguntas Sim/Não, mas com algum Não o bombeiro escolhe 🟡 Operacional com alterações ou 🔴 Não operacional (ex.: rádio sem a tecla do PTT que ainda funciona) */
const ESCOLHE_B = ["RADIO", "PRANCHAS"];   // 0.9.30 (Magno 10/12 19:53): pranchas da base – com algum Não, escolhe Operacional com alterações ou Não operacional
const ehPasso = it => /^PASSO\b/i.test(String(it.nome || ""));
/* 0.9.32 (Magno 15/12 16:02): tirante de tórax – arreio de edição antiga não tem tirante e está certo (🟢). Vale para todo arreio (reconhece pelo texto do item). */
const ehTirante = it => /tirante de t[oó]rax/i.test(String(it.nome || ""));
const ROT_TIR = { C: "Sim, está travando", N: "Não, está com defeito", A: "Não se aplica – meu arreio é uma edição antiga, sem tirante" };
/* 0.9.34 (Magno 22/12 14:37): pergunta invertida – opcoes da planilha = inv. A planilha guarda só o nome (ex.: "Estruturas e acessórios internos");
   o app pergunta "existe alguma coisa a relatar?": Sim = tem problema (abre descrição e foto), Não = está tudo certo. Celular antigo vê Conforme/Não conforme, que também faz sentido. */
const ehInv = it => /(^|;)\s*inv\s*($|;)/i.test(String(it.opcoes || ""));
const ROT_INV = { N: "Sim, tenho algo a relatar", C: "Não, está tudo certo" };
const INV_DICA = "Peça solta, faltando ou quebrada, parafuso frouxo, acabamento solto.";
const nomeItem = it => ehTirante(it) ? "Arreio – tirante de tórax: está travando?" : ehInv(it) ? it.nome + ": existe alguma coisa a relatar?" : it.nome;
const itemNA = (c, it) => c.na || /(^|;)\s*na\s*($|;)/i.test(String(it.opcoes || ""));
/* app 0.9.10: item "fora" (opções da planilha = fora) fica FORA da bolsa lacrada (ex.: lanternas do Kit de Busca).
   É perguntado sempre, também quando o lacre confere. NÃO → descreve + "Quantas estão funcionando?".
   0 funcionando = Não operacional automático; 1 ou mais = o bombeiro escolhe Operacional com alterações ou Não operacional. */
const ehFora = it => /(^|;)\s*fora\s*($|;)/i.test(String(it.opcoes || ""));
const ROT_B = { C: "Sim", N: "Não", A: "Não se aplica" };
const lacreNorm = x => String(x || "").toUpperCase().replace(/[^0-9A-Z]/g, "").replace(/^0+(?=.)/, "");   // 0002641 = 2641
async function lacresGuardados() { return (await cfgLer("lacres")) || {}; }

async function telaEscolha() {
  barra();
  const t = CFG.turnos.find(x => x.id === S.turno);
  const permitidos = t.checklists === "todos" ? null : t.checklists.split(",").map(s => s.trim());
  const lista = CFG.checklists.filter(c => c.contrato === S.contrato && (!permitidos || permitidos.includes(c.id)));
  const prefixo = [S.contrato, dataPlantao(S.turno), turnoPlantao(S.turno), ""].join("|");   // 0.9.25: 10h vê o plantão do dia (T07)
  const faixa = el("p", { class: "info sit-faixa" }, "Conferindo no sistema o que já foi feito neste plantão…");
  const aviso = el("div", { class: "aviso", hidden: true });
  const caixa = el("div", { class: "lista-check" });
  let cartaoAberto = null;                                           // a mensagem entra no lugar do cartão tocado
  const fecharAviso = () => { aviso.hidden = true; if (cartaoAberto) cartaoAberto.hidden = false; cartaoAberto = null; };
  const mostrarAviso = (cartao, ...f) => { fecharAviso(); aviso.replaceChildren(...f); if (cartao && cartao.isConnected) { cartao.after(aviso); cartao.hidden = true; cartaoAberto = cartao; }
    aviso.hidden = false; aviso.scrollIntoView({ behavior: "smooth", block: "center" }); };
  const btFechar = () => el("button", { class: "btn btn-sec", type: "button", style: "margin-top:12px", onclick: fecharAviso }, "Fechar");
  function desenhar(sit) {
    if (aviso.parentNode === caixa) caixa.after(aviso); cartaoAberto = null; aviso.hidden = true;
    const cartaoDe = c => {
      const n = CFG.itens.filter(i => i.checklist === c.id).length;
      const chave = chavePlantao(c, S.matricula, S.turno);
      const doCk = sit.itens.filter(x => x.checklist_id === c.id);
      const meu = doCk.filter(x => x.plantao === chave).pop();      // o que vale para mim (por bombeiro: só o meu)
      const outros = c.por_bombeiro ? doCk.filter(x => x.plantao !== chave) : [];
      const dosOutros = outros.length ? el("div", { class: "det" }, "Já fizeram neste plantão: " + outros.map(x => primeiroNome(x.nome) + " " + hm(x.fim)).join(", ")) : null;
      if (!meu) return el("button", { class: "cartao-check", onclick: async ev => {   // confere de novo na hora de abrir
          const cartao = ev.currentTarget;
          if (navigator.onLine && !MODO_DEMO) { const s2 = await situacaoPlantao(prefixo, await buscarSituacao(prefixo));
            if (s2.itens.some(x => x.plantao === chave)) { desenhar(s2); return mostrarAviso(null, el("strong", {}, c.nome + ": um colega acabou de fazer este checklist."), el("br"), "Veja a situação atualizada na lista.", el("br"), btFechar()); } }
          if (LACRE_CKS.includes(c.id)) return perguntarModo(c, cartao);
          abrirChecklist(c); } },
        el("div", {}, el("div", { class: "nome" }, c.nome), el("div", { class: "det pend" }, "⏳ Pendente – " + (c.por_bombeiro ? "você ainda não fez o seu" : "ninguém fez ainda")), el("div", { class: "det" }, n + " itens · " + c.quantos), dosOutros),
        el("span", { class: "seta", "aria-hidden": "true" }, "›"));
      const [cl, bola] = COR[meu.alerta] || COR.VERDE;
      const quem = primeiroNome(meu.nome) + " às " + hm(meu.fim) + (meu.local ? " (ainda no celular, esperando sinal)" : "");
      const pend = meu.alerta === "VERMELHO" ? "Não operacional: " + (meu.motivo || "motivo não informado")
        : meu.alerta === "AMARELO" ? "Pendência: " + ((meu.ncs || []).slice(0, 3).join("; ") || "não conformidade") + ((meu.ncs || []).length > 3 ? " e mais " + (meu.ncs.length - 3) : "") : "";
      const abrir = ev => { const cartao = ev.currentTarget;
        if (meu.alerta === "VERDE") return mostrarAviso(cartao, el("strong", {}, "🟢 " + c.nome + ": já realizado neste plantão"), el("br"),
          "Feito por " + quem + ". Não é preciso fazer de novo. Se o primeiro teve erro, fale com o supervisor.", el("br"), btFechar());
        const sim = el("button", { class: "btn btn-pri", type: "button", onclick: () => abrirChecklist(c, meu) }, "Sim, vou corrigir");
        const nao = el("button", { class: "btn btn-sec", type: "button", onclick: fecharAviso }, "Não");
        mostrarAviso(cartao, el("strong", {}, bola + " " + c.nome + " – feito por " + quem), el("br"), pend, el("br"), el("br"),
          el("strong", {}, "Você vai corrigir a pendência?"), el("br"), "Se sim, você faz o checklist completo de novo, já com o problema resolvido.",
          el("div", { class: "sit-botoes" }, sim, nao));
      };
      return el("button", { class: "cartao-check feito " + cl, "aria-disabled": meu.alerta === "VERDE" ? "true" : null, onclick: abrir },
        el("div", {}, el("div", { class: "nome" }, c.nome), el("div", { class: "det" }, bola + " " + quem), pend ? el("div", { class: "det pend" }, pend) : null, dosOutros),
        el("span", { class: "seta", "aria-hidden": "true" }, meu.alerta === "VERDE" ? "✓" : "!"));
    };
    const cartoesBunker = c => NUM_BUNKERS.map(num => { const N = NUMERADOS[c.id];
      const nomeB = N.nome(c, num), reg = (sit[N.chave] || []).filter(x => x.num === num).pop();
      if (!reg) return el("button", { class: "cartao-check", onclick: async ev => {
          if (navigator.onLine && !MODO_DEMO) { const s2 = await situacaoPlantao(prefixo, await buscarSituacao(prefixo));
            if ((s2[N.chave] || []).some(x => x.num === num)) { desenhar(s2); return mostrarAviso(null, el("strong", {}, nomeB + ": um colega acabou de pegar este número."), el("br"), "Veja a situação atualizada na lista.", el("br"), btFechar()); } }
          abrirChecklist(c, null, { num }); } },
        el("div", {}, el("div", { class: "nome" }, nomeB), el("div", { class: "det pend" }, N.livre), el("div", { class: "det" }, CFG.itens.filter(i => i.checklist === c.id).length + " itens")),
        el("span", { class: "seta", "aria-hidden": "true" }, "›"));
      const [cl, bola] = COR[reg.alerta] || COR.VERDE, ate = reg.ate ? hm(reg.ate) : "";
      const quem = primeiroNome(reg.nome) + " às " + hm(reg.fim) + (reg.local ? " (ainda no celular, esperando sinal)" : "");
      const pend = reg.alerta === "VERMELHO" ? "Não operacional: " + (reg.motivo || "motivo não informado") : reg.alerta === "AMARELO" ? "Pendência: " + ((reg.ncs || []).slice(0, 3).join("; ") || "não conformidade") : "";
      return el("button", { class: "cartao-check feito " + cl, "aria-disabled": reg.alerta === "VERDE" ? "true" : null, onclick: ev => { const cartao = ev.currentTarget;
          if (reg.alerta === "VERDE") return mostrarAviso(cartao, el("strong", {}, "🟢 " + nomeB + ": já conferido"), el("br"), "Feito por " + quem + ". Este número fica travado" + (ate ? " até as " + ate : "") + ". Se este é o seu " + N.oque + ", fale com o supervisor.", el("br"), btFechar());
          mostrarAviso(cartao, el("strong", {}, bola + " " + nomeB + " – feito por " + quem), el("br"), pend, el("br"), el("br"), el("strong", {}, "Você vai corrigir a pendência?"), el("br"), "Se sim, você faz o checklist completo de novo, já com o problema resolvido.",
            el("div", { class: "sit-botoes" }, el("button", { class: "btn btn-pri", type: "button", onclick: () => abrirChecklist(c, reg, { num }) }, "Sim, vou corrigir"), el("button", { class: "btn btn-sec", type: "button", onclick: fecharAviso }, "Não"))); } },
        el("div", {}, el("div", { class: "nome" }, nomeB), el("div", { class: "det" }, bola + " " + quem + (ate ? " · travado até " + ate : "")), pend ? el("div", { class: "det pend" }, pend) : null),
        el("span", { class: "seta", "aria-hidden": "true" }, reg.alerta === "VERDE" ? "✓" : "!"));
    });
    caixa.replaceChildren(...lista.flatMap(c => NUMERADOS[c.id] ? cartoesBunker(c) : [cartaoDe(c)]));
  }
  async function perguntarModo(c, cartao) {
    const item = el("button", { class: "btn btn-sec", type: "button", onclick: () => abrirChecklist(c) }, "Item por item");
    const lacre = el("button", { class: "btn btn-pri", type: "button", onclick: () => pedirLacre(c, cartao) }, "Por lacre");
    mostrarAviso(cartao, el("strong", {}, c.nome), el("br"), "O checklist será feito por LACRE ou ITEM POR ITEM?",
      el("div", { class: "sit-botoes" }, lacre, item), btFechar());
  }
  async function pedirLacre(c, cartao) {
    const L = (await lacresGuardados())[c.id], D = LACRES_DEF[c.id], varios = D.length > 1;
    const irItem = (txt, op) => mostrarAviso(cartao, el("strong", {}, c.nome), el("br"), txt,
      el("div", { class: "sit-botoes" }, el("button", { class: "btn btn-pri", type: "button", onclick: () => abrirChecklist(c, null, op) }, "Fazer item por item"), btFechar()));
    if (!L || !L.h) return irItem("Ainda não há lacre registrado para " + (varios ? "este kit" : "esta bolsa") + (navigator.onLine ? "" : " neste celular (sem internet)") + ". Faça o checklist item por item e, no final, informe " + (varios ? "os números dos lacres novos." : "o número do lacre novo."));
    if (L.alerta === "VERMELHO") return irItem("🔴 A última inspeção ficou NÃO OPERACIONAL. Não dá para conferir por lacre: faça o checklist item por item.");
    let tentativas = 0; const digitados = [];
    const campos = D.map((d, i) => el("input", { type: "text", inputmode: "numeric", autocomplete: "off", maxlength: "20", placeholder: varios ? "Número do lacre" : "Número do lacre" }));
    const msg = el("p", { class: "info", style: "margin:8px 0 0", hidden: true });
    const conferir = el("button", { class: "btn btn-pri", type: "button", onclick: async () => {
      const vals = campos.map(f => f.value.trim());
      if (vals.some(x => !lacreNorm(x))) { msg.textContent = varios ? "Digite o número de todos os lacres." : "Digite o número do lacre."; msg.hidden = false; return; }
      /* 0.9.10: SEM ORDEM – cada número digitado só precisa bater com um dos lacres registrados (cada lacre conta uma vez).
         ruins = lacres registrados que ninguém digitou; erradosDig = campos digitados que não batem com nenhum. */
      let ruins = [], erradosDig = [], ordenado = vals.slice();
      if (Array.isArray(L.hs) && L.hs.length === D.length) {
        const livres = L.hs.map((h, i) => i);
        for (let k = 0; k < vals.length; k++) { const h = await sha256(lacreNorm(vals[k])), j = livres.findIndex(i => L.hs[i] === h);
          if (j >= 0) { ordenado[livres[j]] = vals[k]; livres.splice(j, 1); } else erradosDig.push(k); }
        ruins = livres;
      } else {
        const perms = a => a.length <= 1 ? [a] : a.flatMap((x, i) => perms(a.slice(0, i).concat(a.slice(i + 1))).map(r => [x].concat(r)));
        let achou = null; for (const pm of perms(vals)) if (await sha256(lacreJunta(pm)) === L.h) { achou = pm; break; }
        if (achou) ordenado = achou; else { ruins = D.map((d, i) => i); erradosDig = D.map((d, i) => i); }
      }
      if (!ruins.length) return abrirLacre(c, L, ordenado);
      tentativas++; digitados.push(vals.map(lacreNorm).join(" / "));
      if (tentativas >= 3) {
        try { if (navigator.onLine && !MODO_DEMO) fetch(ENDPOINT, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
          body: JSON.stringify({ acao: "lacre_divergente", chave: CHAVE, checklist_id: c.id, checklist: c.nome, digitados, nome: S.nome, matricula: S.matricula }) }).catch(() => {}); } catch (e) {}
        const chaveDe = d => d.b || d.i || "", todos = D.some(d => !chaveDe(d)) || ruins.length === D.length || !Array.isArray(L.hs);
        const ks = new Set(ruins.map(i => chaveDe(D[i]))), pend = todos ? null : D.map((d, i) => i).filter(i => ks.has(chaveDe(D[i])));
        const op = todos ? {} : { pend, keep: vals, parcial: it => ks.has(it.bloco) || ks.has(it.id) };
        return irItem("❌ " + (varios ? "Lacre que não confere: " + ruins.map(i => D[i].r).join(", ") + "." : "O número do lacre não confere com o da última inspeção.") + " (3 tentativas.) Faça item por item " +
          (todos ? "o kit inteiro" : "só de: " + [...new Set(pend.map(i => D[i].b || D[i].r))].join(", ")) + " e, no final, coloque lacre novo e informe o número.", op);
      }
      const errDig = erradosDig.length ? erradosDig : ruins;
      msg.textContent = (varios ? "Não confere: " + errDig.map(k => "o número " + (lacreNorm(vals[k]) || "(vazio)")).join(", ") + " (a ordem não importa). " : "O número não confere com o lacre anterior. ") + "Pode ser erro de digitação" + (navigator.onLine ? "" : " ou, como está sem internet, o celular pode estar com o lacre desatualizado") +
        ". Confira e digite de novo (tentativa " + tentativas + " de 3)."; msg.hidden = false; errDig.forEach(k => { campos[k].value = ""; }); campos[errDig[0]].focus(); } }, "Conferir lacre" + (varios ? "s" : ""));
    mostrarAviso(cartao, el("strong", {}, c.nome + " – por lacre"), el("br"), varios ? "Digite o número de cada lacre, em qualquer ordem." : "Digite o número do lacre que está na bolsa.",
      (L.alerta === "AMARELO" ? el("p", { class: "info", style: "margin:8px 0 0" }, "🟡 A última inspeção teve pendência: " + ((L.ncs || []).join("; ") || "não conformidade") + ". O checklist por lacre continua com essa pendência.") : null),
      el("div", { style: "margin-top:10px;display:grid;gap:8px" }, campos.map((f, i) => varios ? el("label", { class: "rot" }, rotLacre(D[i], i), f) : f)), msg, el("div", { class: "sit-botoes" }, conferir, btFechar()));
    campos[0].focus();
  }
  tela(el("button", { class: "voltar", onclick: telaInicio }, "‹ Voltar"),
    el("div", {}, el("h1", {}, "Qual checklist?"), el("p", { class: "sub" }, S.nome + " · " + t.nome + " · prazo até " + t.prazo.replace(":00", "h"))),
    faixa, caixa, aviso);
  desenhar(await situacaoPlantao(prefixo, null));                  // primeiro: o que já se sabe (rápido, sem internet)
  async function atualizar() {
    const serv = await buscarSituacao(prefixo);
    if (!caixa.isConnected || cartaoAberto) return;                 // saiu da tela ou está lendo uma mensagem
    const sit = await situacaoPlantao(prefixo, serv); desenhar(sit);
    faixa.classList.toggle("off", !sit.aoVivo);
    faixa.textContent = sit.aoVivo ? "Situação do plantão conferida no sistema às " + hm(sit.em) + "."
      : "Sem conexão com o sistema" + (sit.em ? " (última conferência às " + hm(sit.em) + ")" : "") + ". Antes de começar, confirme com a equipe se o checklist já foi feito.";
  }
  atualizarTela = { vivo: () => caixa.isConnected, run: atualizar };
  await atualizar();
  // app parado nesta tela ou voltando do segundo plano: confere de novo
  const aoVoltar = () => { if (!caixa.isConnected) return document.removeEventListener("visibilitychange", aoVoltar); if (document.visibilityState === "visible") atualizar(); };
  document.addEventListener("visibilitychange", aoVoltar);
  const relogio = setInterval(() => { if (!caixa.isConnected) return clearInterval(relogio); if (document.visibilityState === "visible") atualizar(); }, 60000);
}

function abrirLacre(c, L, lista, herOk) { S.corrige = null; S.ck = c; S.modo = "lacre"; S.lacreLista = lista; S.lacre = lista.join(", "); S.lacreInfo = L; S.lacreNovo = ""; S.parcial = null; S.lacrePend = null; S.lacreKeep = null; S.lacresNovos = []; S.numFixo = "";
  S.her = { resp: herOk ? "nao" : "", it: {} }; if (!herOk) { const hs = herTodos(c); if (hs.length) return telaHerLacre(c, L, lista, hs); }   // 0.9.20
  S.inicio = agoraISO(); S.cab = {}; S.resp = {}; S.foto = null; S.fotoEm = null; S.status = ""; S.statusMotivo = "";
  if (CFG.itens.some(i => i.checklist === c.id && ehFora(i))) { S.parcial = () => false; return telaItens(); }   // 0.9.10: lacre ok → só os itens de fora
  telaFinal(); }
/* 0.9.20: lacre conferido e o kit tem itens com alterações → mostra o bloco. Resolver ou confirmar com foto exige abrir a bolsa (item por item). */
function telaHerLacre(c, L, lista, hs) {
  barra(); const venc = hs.some(h => h.venceu);
  const irItem = el("button", { class: "btn btn-pri", type: "button", onclick: () => abrirChecklist(c) }, "Fazer item por item");
  const fim = el("div", { hidden: true }, el("p", { class: "info" }, "Para resolver é preciso abrir a bolsa: o checklist passa para ITEM POR ITEM e, no final, você coloca lacre novo."), irItem);
  const sim = el("button", { class: "ok", type: "button", onclick: () => { fim.hidden = false; sim.setAttribute("aria-pressed", "true"); } }, "Sim");
  const nao = el("button", { class: "nc", type: "button", onclick: () => abrirLacre(c, L, lista, true) }, "Não");
  tela(el("button", { class: "voltar", onclick: telaEscolha }, "‹ Trocar de checklist"),
    el("div", {}, el("h1", {}, c.nome), el("p", { class: "sub" }, "✅ Lacre" + (lista.length > 1 ? "s conferidos" : " conferido") + ".")),
    blocoHer(hs, () => {}, true),
    venc ? el("div", { class: "aviso" }, "⚠️ Há pendência com " + HER_DIAS + " dias ou mais. Para confirmar com foto nova é preciso abrir a bolsa: faça item por item.", el("div", { style: "margin-top:10px" }, el("button", { class: "btn btn-pri", type: "button", onclick: () => abrirChecklist(c) }, "Fazer item por item")))
      : el("div", { class: "bloco" }, el("strong", {}, "Algum dos itens acima foi resolvido (consertado, trocado, encontrado)?"), el("div", { class: "sit" }, sim, nao), fim));
}
function abrirChecklist(c, corrige, op) { op = op || {}; S.corrige = corrige || null; S.modo = "item"; S.lacre = ""; S.lacreLista = null; S.lacreInfo = null; S.lacreNovo = "";
  S.parcial = op.parcial || null; S.lacrePend = op.pend || null; S.lacreKeep = op.keep || null; S.lacresNovos = []; S.numFixo = op.num || (corrige && corrige.num) || ""; S.her = { resp: "", it: {} };
  S.ck = c; S.inicio = agoraISO(); S.cab = S.numFixo && NUMERADOS[c.id] ? { [NUMERADOS[c.id].campo]: S.numFixo } : {}; S.resp = {}; S.foto = null; S.fotoEm = null; S.status = ""; S.statusMotivo = ""; telaItens(); }

function campoEntrada(id, tipo, ops, valor, aoMudar, rotulo) {
  if (tipo === "lista") return el("select", { id, onchange: e => aoMudar(e.target.value) }, el("option", { value: "" }, "Escolha"), opcoes(ops).map(o => el("option", { value: o, selected: o === valor }, o)));
  if (tipo === "numero") return el("input", { id, inputmode: "numeric", pattern: "[0-9]*", autocomplete: "off", value: valor ?? "", placeholder: "Só números", "aria-label": rotulo,
    oninput: e => { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 9); aoMudar(e.target.value); } });
  return el("textarea", { id, oninput: e => aoMudar(e.target.value), "aria-label": rotulo }, valor || "");
}

const itensDoCk = c => CFG.itens.filter(i => i.checklist === c.id && (!S.parcial || S.parcial(i) || ehFora(i)))
  .map(i => String(i.nome || "").includes("{SN}") ? Object.assign({}, i, { nome: i.nome.split("{SN}").join(RADIO_SN[S.numFixo] || "?") }) : i);   // 0.9.11: SN do rádio escolhido
/* 0.9.15 (Magno 02:56): item com opcoes "corta" (pressão do cilindro) respondido NÃO pula o resto do checklist – sem pressão não tem teste; fica Não operacional */
/* 0.9.17 (Magno 10:54): item com mais de 1 unidade "(NN)" e com problema → "Quantos estão com problema?" (vale para todos os checklists) */
const qtdTotal = it => Number((String(it.nome || "").match(/\((\d+)\)/) || [])[1] || 0);
const pedeQtdProb = it => qtdTotal(it) > 1 && !ehFora(it);
const ehCorta = it => /(^|;)\s*corta\s*($|;)/i.test(String(it.opcoes || ""));
const ehSN = it => /(^|;)\s*sn\s*($|;)/i.test(String(it.opcoes || ""));
function telaItens() {
  const c = S.ck, itens = itensDoCk(c), campos = (CFG.campos || []).filter(f => f.checklist === c.id && !(S.numFixo && NUMERADOS[c.id] && f.id === NUMERADOS[c.id].campo));
  const prog = el("span", { class: "progresso" });
  const resumo = el("div", { class: "erro", hidden: true });
  const caixas = {}, notasHer = {};
  S.her = S.her || { resp: "", it: {} };
  const hs = S.modo === "item" ? itens.map(it => herInfo(c, it)).filter(Boolean) : [], HER = {}; hs.forEach(h => HER[h.it.id] = h);   // 0.9.20
  const herOculto = it => HER[it.id] && herSozinho(HER[it.id]);
  function problemasItem(it) {
    if ((S.resp[it.id] || {}).pulado || herOculto(it)) return [];
    const r = S.resp[it.id] || {}, f = [];
    if (it.tipo === "quantidade_status") { if (r.qtd === undefined || r.qtd === "") f.push("Falta a quantidade."); }
    if (it.tipo === "quantidade_status" || it.tipo === "status") {
      if (!r.sit) f.push(ehPasso(it) ? "Faça o passo e toque em Feito." : CORES_B.includes(c.id) || ehInv(it) ? "Responda Sim ou Não." : itemNA(c, it) ? "Escolha Conforme, Não conforme ou Não se aplica." : "Escolha Conforme ou Não conforme.");
      if (it.tipo === "quantidade_status" && r.sit === "C" && r.qtd === "0") f.push("Quantidade zero não pode ser Conforme. Se está faltando, marque Não conforme e descreva.");
      if (r.sit === "N" && !textoOk(r.desc)) f.push((CORES_B.includes(c.id) ? "Descreva o que está acontecendo" : "Descreva a não conformidade") + " (" + TXT_REGRA + ").");
      if (r.sit === "N" && ehFora(it) && (r.qtdOk === undefined || r.qtdOk === "")) f.push("Diga quantas estão funcionando.");
      if (r.sit === "N" && pedeQtdProb(it) && !(Number(r.qtdProb) >= 1)) f.push("Diga quantos estão com problema.");
      if (r.sit === "N" && pedeQtdProb(it) && Number(r.qtdProb) > (HER[it.id] ? herBoas(HER[it.id]) : qtdTotal(it))) f.push(HER[it.id] ? "Só " + herBoas(HER[it.id]) + " estão boas: o número com problema não pode ser maior." : "São " + qtdTotal(it) + " no total: o número com problema não pode ser maior.");
      if (r.sit === "N" && FOTO_NC && !r.foto) f.push("Bata a foto da não conformidade.");
    } else if (it.tipo === "lista") {
      if (!r.valor) f.push("Escolha uma opção.");
      if (r.valor && opcoes(it.texto_se).includes(r.valor) && !textoOk(r.desc)) f.push("Explique o motivo (" + TXT_REGRA + ").");
    } else if (it.tipo === "numero") { if (!r.valor) f.push("Falta o número."); }
    else if (it.tipo === "texto") { if (!(r.valor || "").trim()) f.push("Falta preencher."); }
    return f;
  }
  function problemasCampo(cp) { return cp.obrigatorio && !(S.cab[cp.id] || "").toString().trim() ? [cp.tipo === "lista" ? "Escolha " + cp.rotulo.toLowerCase() + "." : "Falta " + cp.rotulo.toLowerCase() + "."] : []; }
  function atualizar() { const ok = itens.filter(i => problemasItem(i).length === 0).length; prog.textContent = ok + " de " + itens.length;
    Object.keys(notasHer).forEach(id => { const h = HER[id]; notasHer[id].textContent = "📋 " + herResto(h) + " de " + h.total + " estão no bloco Itens com alterações. Confira as " + herBoas(h) + " boas."; });
    if (!resumo.hidden) conferir(true); }
  function conferir(silencioso) {
    const lista = herProblemas(hs).slice();
    campos.forEach(cp => { const f = problemasCampo(cp), b = caixas["c_" + cp.id]; b.msg.hidden = !f.length; b.msg.textContent = f.join(" "); b.card.classList.toggle("erro-item", f.length > 0); if (f.length) lista.push(cp.rotulo + ": " + f[0]); });
    itens.forEach((it, idx) => { const f = problemasItem(it), b = caixas[it.id]; b.msg.hidden = !f.length; b.msg.textContent = f.join(" "); b.card.classList.toggle("erro-item", f.length > 0); if (f.length) lista.push(String(idx + 1).padStart(2, "0") + " · " + it.nome + ": " + f[0]); });
    if (!lista.length) { resumo.hidden = true; if (silencioso !== true) telaFinal(); return; }
    resumo.replaceChildren("Antes de seguir, corrija " + (lista.length === 1 ? "este ponto:" : "estes " + lista.length + " pontos:"), el("ul", {}, lista.slice(0, 12).map(t => el("li", {}, t)), lista.length > 12 ? el("li", {}, "e mais " + (lista.length - 12) + "…") : null));
    resumo.hidden = false; if (silencioso !== true) resumo.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  const cabCards = campos.map(cp => {
    const msg = el("p", { class: "falta", hidden: true });
    const card = el("div", { class: "bloco" }, el("label", { class: "rot", for: "cab_" + cp.id }, cp.rotulo),
      campoEntrada("cab_" + cp.id, cp.tipo, cp.opcoes, S.cab[cp.id], v => { S.cab[cp.id] = v; if (cp.id === "viatura" && PEND) return telaItens(); atualizar(); }, cp.rotulo), msg);   // 0.9.20: a viatura muda as pendências
    caixas["c_" + cp.id] = { card, msg }; return card;
  });
  let blocoAtual = null; const corpo = [], titulos = [];
  itens.forEach((it, idx) => {
    if (it.bloco !== blocoAtual) { blocoAtual = it.bloco; const h = el("h2", { class: "bloco-titulo" }, it.bloco); titulos.push([h, it.bloco]); corpo.push(h); }
    const r = S.resp[it.id] = S.resp[it.id] || {};
    const card = el("div", { class: "item" + (r.sit === "C" ? " ok" : r.sit === "N" ? " nc" : r.sit === "A" ? (ehTirante(it) ? " ok" : " na") : ""), hidden: !!herOculto(it) });
    const msg = el("p", { class: "falta", hidden: true }); caixas[it.id] = { card, msg };
    const topo = el("div", { class: "item-topo" }, el("span", { class: "item-num" }, String(idx + 1).padStart(2, "0")), el("span", { class: "item-nome" }, nomeItem(it)));
    const dicaInv = ehInv(it) ? el("p", { class: "info", style: "margin:2px 0 6px" }, INV_DICA) : null;
    if (it.tipo === "quantidade_status" || it.tipo === "status") {
      const fotoNc = FOTO_NC ? el("div", { class: "foto-nc" }, el("p", { class: "info", style: "margin:0" }, "Foto da não conformidade"),
        camera(r.foto, (d, em) => { r.foto = d; r.fotoEm = em; atualizar(); })) : null;
      const desc = el("div", { class: "desc", hidden: r.sit !== "N" },
        el("label", { for: "d_" + it.id }, ehInv(it) ? "O que você encontrou? Diga onde fica e o que está acontecendo" : "Descreva a não conformidade"),
        el("textarea", { id: "d_" + it.id, placeholder: ehInv(it) ? "Ex.: parafusos da barra da porta traseira frouxos; acabamento da porta solto" : "Ex.: falta 1 unidade; peça rasgada; cilindro vazio", oninput: e => { r.desc = e.target.value; atualizar(); } }, r.desc || ""), fotoNc,
        pedeQtdProb(it) ? el("label", { for: "p_" + it.id }, HER[it.id] ? "Das boas, quantas estão com problema agora?" : "Quantos estão com problema? (são " + qtdTotal(it) + " no total)") : null,
        pedeQtdProb(it) ? el("input", { id: "p_" + it.id, inputmode: "numeric", pattern: "[0-9]*", autocomplete: "off", placeholder: "Só números", value: r.qtdProb ?? "",
          oninput: e => { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 3); r.qtdProb = e.target.value; atualizar(); } }) : null,
        ehFora(it) ? el("label", { for: "f_" + it.id }, "Quantas estão funcionando?") : null,
        ehFora(it) ? el("input", { id: "f_" + it.id, inputmode: "numeric", pattern: "[0-9]*", autocomplete: "off", placeholder: "Só números (0 se nenhuma)", value: r.qtdOk ?? "",
          oninput: e => { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 3); r.qtdOk = e.target.value; atualizar(); } }) : null);
      /* 0.9.18: marcou OK num item que estava com problema no checklist anterior → pergunta na hora */
      const pqTxt = el("p", { class: "info", style: "margin:0 0 8px" }), pqFoto = el("div", { class: "foto-nc", hidden: !r.res });
      const pqBts = RES_OP.concat([["continua", "❌ Continua com problema"]]).map(([v, t]) => el("button", { class: v === "continua" ? "nc" : "ok", type: "button", "data-v": v, "aria-pressed": String(r.res === v), onclick: () => resolver(v) }, t));
      const pq = el("div", { class: "desc pend-ant", hidden: true }, el("strong", {}, "⚠️ Pendência do checklist anterior"), pqTxt, el("div", { class: "sit pend-bts", style: "flex-wrap:wrap" }, pqBts), pqFoto);
      const nota = el("p", { class: "info", hidden: true }, "Então este item continua pendente. Já marquei para você.");
      function mostrarPend() { const pa = null;   /* 0.9.20: a pendência anterior agora fica no bloco "Itens com alterações" */ pq.hidden = !pa; if (!pa) { r.res = ""; r.fotoRes = null; return; }
        pqTxt.textContent = "No checklist anterior (" + horaLocal(pa.em) + (pa.nome ? ", " + primeiroNome(pa.nome) : "") + ") estava: " + it.nome + (pa.desc ? " – " + pa.desc : "") + ". O que aconteceu?";
        if (!pqFoto.childNodes.length) pqFoto.append(el("p", { class: "info", style: "margin:0" }, "Bata a foto do item resolvido"), camera(r.fotoRes, (d, em) => { r.fotoRes = d; r.fotoResEm = em; atualizar(); })); }
      function resolver(v) {
        if (v === "continua") { const pa = pendAnt(c, it); r.res = ""; r.fotoRes = null; pq.hidden = true; if (pa && !(r.desc || "").trim()) { r.desc = pa.desc || "continua com problema"; desc.querySelector("textarea").value = r.desc; }
          escolher("N"); nota.hidden = false; return; }
        r.res = v; pqBts.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === v))); pqFoto.hidden = false; atualizar(); }
      const tir = ehTirante(it), inv = !tir && ehInv(it), rot = tir ? ROT_TIR : inv ? ROT_INV : CORES_B.includes(c.id) ? ROT_B : SIT, passo = ehPasso(it), na3 = !passo && !inv && (itemNA(c, it) || tir);
      const botoes = (passo ? [["C", "ok"]] : inv ? [["N", "nc"], ["C", "ok"]] : [["C", "ok"], ["N", "nc"]].concat(na3 ? [["A", "na"]] : [])).map(([v, cl]) =>
        el("button", { class: cl, type: "button", "data-v": v, "aria-pressed": String(r.sit === v), onclick: () => escolher(v) }, passo ? "Feito ✔" : rot[v]));
      /* 0.9.32: rede de segurança do tirante – o Não só vale se o arreio é modelo novo, com tirante */
      const notaTir = el("p", { class: "info", hidden: true }, "Marquei Não se aplica: arreio de edição antiga, sem tirante, está certo (fica verde).");
      const pergTir = tir ? el("div", { class: "desc", hidden: true }, el("strong", {}, "Seu arreio é um modelo novo, que TEM tirante de tórax?"),
        el("div", { class: "sit", style: "margin-top:8px" },
          el("button", { class: "nc", type: "button", onclick: () => { pergTir.hidden = true; escolher("N", true); } }, "Sim, tem tirante (está com defeito)"),
          el("button", { class: "ok", type: "button", onclick: () => { pergTir.hidden = true; escolher("A"); notaTir.hidden = false; } }, "Não, é edição antiga, sem tirante"))) : null;
      function escolher(v, confirmado) {
        if (tir) { notaTir.hidden = true; if (pergTir) pergTir.hidden = true; }
        if (v === "N" && tir && !confirmado) { r.sit = ""; botoes.forEach(b => b.setAttribute("aria-pressed", "false")); card.classList.remove("ok", "nc", "na"); desc.hidden = true; pergTir.hidden = false; atualizar(); return; }
        if (v === "N" && ehSN(it)) { r.sit = ""; botoes.forEach(b => b.setAttribute("aria-pressed", "false")); card.classList.remove("ok", "nc");   // 0.9.11: SN diferente = cartão errado, não é defeito
          msg.textContent = "Este não é o Rádio " + S.numFixo + ". Toque em ‹ Trocar de checklist e escolha o cartão do rádio que está com você (confira o final do SN embaixo da bateria)."; msg.hidden = false; return; }
        r.sit = v; botoes.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === v)));
        card.classList.toggle("ok", v === "C"); card.classList.toggle("nc", v === "N"); card.classList.toggle("na", v === "A"); if (tir && v === "A") { card.classList.remove("na"); card.classList.add("ok"); }
        desc.hidden = v !== "N"; nota.hidden = true; mostrarPend(); if (v === "N") desc.querySelector("textarea").focus(); if (ehCorta(it)) aplicarCorte(); atualizar(); }
      const sit = el("div", { class: "sit" + (tir || inv ? " tir" : na3 ? " tres" : "") }, botoes);
      const linha = it.tipo === "quantidade_status"
        ? el("div", { class: "linha-resp" }, el("div", { class: "qtd" }, el("input", { id: "q_" + it.id, inputmode: "numeric", pattern: "[0-9]*", autocomplete: "off", "aria-label": "Quantidade de " + it.nome, value: r.qtd ?? "", placeholder: "Qtd",
            oninput: e => { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 4); r.qtd = e.target.value; atualizar(); } })), sit)
        : sit;
      const notaHer = HER[it.id] && !herOculto(it) ? (notasHer[it.id] = el("p", { class: "info", style: "margin:4px 0" })) : null;
      card.append(...[topo, dicaInv, notaHer, linha, pergTir, notaTir, pq, nota, desc, msg].filter(Boolean)); /* 0.9.34: sem o texto "null" */ if (r.sit === "C") mostrarPend();
    } else {
      const extra = el("div", { class: "desc", hidden: !opcoes(it.texto_se).includes(r.valor) },
        el("label", { for: "x_" + it.id }, "Explique o motivo"), el("textarea", { id: "x_" + it.id, oninput: e => { r.desc = e.target.value; atualizar(); } }, r.desc || ""));
      card.append(topo, campoEntrada("v_" + it.id, it.tipo, it.opcoes, r.valor, v => { r.valor = v; extra.hidden = !opcoes(it.texto_se).includes(v); atualizar(); }, it.nome), extra, msg);
    }
    if (ehCorta(it)) card.append(el("p", { class: "info corte-aviso", hidden: r.sit !== "N" }, "⛔ Cilindro sem pressão: o resto da inspeção foi pulado. O equipamento fica Não operacional. Siga para a foto e envio."));
    corpo.push(card);
  });
  function aplicarCorte() {   // 0.9.15
    const k = itens.findIndex(i => ehCorta(i) && (S.resp[i.id] || {}).sit === "N");
    itens.forEach((it, idx) => { const p = k >= 0 && idx > k; S.resp[it.id].pulado = p; caixas[it.id].card.hidden = p || !!herOculto(it);
      const av = caixas[it.id].card.querySelector(".corte-aviso"); if (av) av.hidden = !(idx === k); });
    titulos.forEach(([h, b]) => { h.hidden = itens.filter(i => i.bloco === b).every(i => S.resp[i.id].pulado || herOculto(i)); });
  }
  aplicarCorte();
  const aviso = el("div", { class: "aviso", hidden: true }, "Você já começou este checklist. Termine e envie antes de trocar, ou ",
    el("button", { class: "voltar", style: "display:inline;color:inherit;text-decoration:underline", onclick: telaEscolha }, "descarte e troque"), ".");
  tela(el("button", { class: "voltar", onclick: () => { if (Object.values(S.resp).some(r => r.qtd || r.sit || r.valor) || Object.keys(S.cab).length) aviso.hidden = false; else telaEscolha(); } }, "‹ Trocar de checklist"),
    aviso,
    el("div", {}, el("h1", {}, S.numFixo && NUMERADOS[c.id] ? NUMERADOS[c.id].nome(c, S.numFixo) : c.nome), el("p", { class: "sub" }, S.modo === "lacre" ? "✅ Lacres conferidos. Agora confira o que fica do lado de fora da bolsa." : (c.orientacao || ""))),
    el("div", { class: "bloco data-fixa" }, el("span", { class: "info" }, "Inspeção iniciada em"), el("strong", {}, horaCompleta(S.inicio))),
    resumo, ...cabCards, hs.length ? blocoHer(hs, atualizar) : null, ...corpo);
  barra(prog, el("button", { class: "btn btn-pri", onclick: () => conferir() }, "Ir para a foto e envio"));
  atualizar();
}

function telaFinal() {
  barra();
  const c = S.ck;
  const pin = el("input", { type: "password", id: "pin", inputmode: "numeric", autocomplete: "off", maxlength: "6", placeholder: "Sua senha de 6 números", oninput: e => { e.target.value = e.target.value.replace(/\D/g, ""); revalidar(); } });
  const decl = el("input", { type: "checkbox", id: "decl", onchange: () => revalidar() });
  const porLacre = S.modo === "lacre", pedeLacreNovo = LACRE_CKS.includes(c.id) && !porLacre;
  const DL = LACRES_DEF[c.id] || [], pendL = S.lacrePend || DL.map((d, i) => i);
  const camposNovo = pendL.map(i => el("input", { type: "text", inputmode: "numeric", autocomplete: "off", maxlength: "20", placeholder: DL.length > 1 ? rotLacre(DL[i], i) + " (número novo)" : "Número do lacre novo", value: S.lacresNovos[i] || "",
    oninput: e => { S.lacresNovos[i] = e.target.value; revalidar(); } }));
  const listaLacres = () => DL.map((d, i) => pendL.includes(i) ? (S.lacresNovos[i] || "").trim() : ((S.lacreKeep || [])[i] || "").trim());
  const erro = el("div", { class: "erro", hidden: true });
  /* Status final do equipamento: Operacional / Não operacional (Não operacional exige o motivo) */
  const motivo = el("div", { class: "desc", hidden: S.status !== "NOP" }, el("label", { for: "stm" }, "Por que não está operacional?"),
    el("textarea", { id: "stm", placeholder: "Ex.: ambulância sem combustível; cilindro de O2 vazio", oninput: e => { S.statusMotivo = e.target.value; revalidar(); } }, S.statusMotivo || ""));
  const itensF0 = porLacre ? CFG.itens.filter(i => i.checklist === c.id && ehFora(i)) : itensDoCk(c);
  /* 0.9.20: itens com alterações. Os que não estão na tela (kit por lacre, bolsa que não foi aberta) continuam herdados no envio. */
  S.her = S.her || { resp: "", it: {} };
  const HER = {}; herTodos(c).forEach(h => HER[h.it.id] = h);
  const naTelaIds = new Set(itensF0.map(i => i.id)), herFora = CFG.itens.filter(i => HER[i.id] && i.checklist === c.id && !naTelaIds.has(i.id));
  const itensF = itensF0.concat(herFora);
  const EF = {}; itensF.forEach(i => { const r = S.resp[i.id] = S.resp[i.id] || {}; EF[i.id] = HER[i.id] && (naTelaIds.has(i.id) ? !S.modo || S.modo === "item" : true) ? herEfetivo(HER[i.id], r, naTelaIds.has(i.id) && !herSozinho(HER[i.id])) : r; });
  const R = i => EF[i.id] || S.resp[i.id] || {}, ehNC = i => R(i).sit === "N";
  const textoNC = i => i.nome + ((R(i).desc || "").trim() ? " (" + R(i).desc.trim() + ")" : "") + (ehFora(i) ? " – funcionando: " + (R(i).qtdOk || "0") : "") + (pedeQtdProb(i) && R(i).qtdProb && !R(i)._her ? " – " + R(i).qtdProb + " de " + qtdTotal(i) + " com problema" : "");
  const ncDentro = porLacre ? [] : itensF.filter(i => ehNC(i) && !ehFora(i)), ncFora = itensF.filter(i => ehNC(i) && ehFora(i));
  const foraZero = ncFora.filter(i => !Number(R(i).qtdOk || 0));
  const temNC = ncDentro.length + ncFora.length > 0;
  const combBaixo = !porLacre && c.id === "AMB_VEICULO" && COMB_BAIXO(S.cab.combustivel);   // 0.9.18
  const resDesc = (i, r) => { if (r.sit !== "C" || !r.res) return ""; const pa = pendAnt(c, i); return "RESOLVIDO – " + RES_TXT[r.res] + (pa ? " (pendência de " + horaLocal(pa.em) + (pa.nome ? ", " + primeiroNome(pa.nome) : "") + ": " + (pa.desc || "sem descrição") + ")" : ""); };
  const listaNC = ncDentro.concat(ncFora).map(textoNC).concat(combBaixo ? ["Combustível abaixo de 1/2 (" + S.cab.combustivel + ")"] : []);
  const corB0 = CORES_B.includes(c.id), corA = !porLacre && CORES_A.includes(c.id), semFoto = SEM_FOTO.includes(c.id);
  /* 0.9.10: no padrão B, problema dentro da bolsa ou item de fora com 0 funcionando = vermelho automático;
     só item de fora com problema (1 ou mais funcionando) = o bombeiro escolhe amarelo ou vermelho. */
  const escolheB = ESCOLHE_B.includes(c.id);
  const foraEscolhe = corB0 && (escolheB ? temNC : ncFora.length > 0 && !ncDentro.length && !foraZero.length);
  const vermB = corB0 && !escolheB && (ncDentro.length > 0 || foraZero.length > 0);
  const corB = corB0 && !foraEscolhe && (!porLacre || vermB);
  /* 0.9.29 (Magno 10/12 19:41): Ambulância – Veículo com algum item Não conforme (ex.: óleo do motor) → "Operacional com alterações" ou "Não operacional" */
  const ambNC = !porLacre && c.id === "AMB_VEICULO" && temNC;
  const corAmarela = (corA && temNC) || foraEscolhe || combBaixo || ambNC;
  if (corB || (corA && !temNC)) { S.status = vermB ? "NOP" : "OP"; S.statusMotivo = vermB ? "Itens com NÃO: " + listaNC.join("; ") : ""; }
  const autoStatus = corB || (corA && !temNC);
  if (autoStatus) S.statusAuto = true; else if (S.statusAuto) { S.status = ""; S.statusMotivo = ""; S.statusAuto = false; }
  const bts = [["OP", "ok", corAmarela ? "Operacional com alterações" : "Operacional"], ["NOP", "nc", "Não operacional"]].map(([v, cl, t]) => el("button", { class: cl, type: "button", "data-v": v, "aria-pressed": String(S.status === v),
    onclick: () => { S.status = v; bts.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === v))); motivo.hidden = v !== "NOP"; if (v === "NOP") motivo.querySelector("textarea").focus(); revalidar(); } }, t));
  function faltas() { const f = [];
    if (!S.foto && !semFoto) f.push("Falta a foto do equipamento.");
    if (!S.status) f.push("Marque o status do equipamento: Operacional ou Não operacional.");
    else if (S.status === "NOP" && !S.statusAuto && !textoOk(S.statusMotivo)) f.push("Escreva por que o equipamento não está operacional (" + TXT_REGRA + ").");
    if (pin.value.length !== 6) f.push("Digite a sua senha de 6 números.");
    if (pedeLacreNovo && pendL.some(i => !lacreNorm(S.lacresNovos[i]))) f.push(DL.length > 1 ? "Lacre de novo e informe o número de cada lacre novo." : "Lacre a bolsa e informe o número do lacre novo.");
    if (!decl.checked) f.push("Marque a declaração de que você inspecionou pessoalmente.");
    return f; }
  function mostrar(f) { if (!f.length) { erro.hidden = true; return; } erro.replaceChildren("Antes de enviar:", el("ul", {}, f.map(t => el("li", {}, t)))); erro.hidden = false; }
  function revalidar() { if (!erro.hidden) mostrar(faltas()); }
  async function concluir() {
    const f = faltas(); if (f.length) { mostrar(f); erro.scrollIntoView({ behavior: "smooth", block: "center" }); return; }
    let fx = (CFG.funcionarios || []).find(x => x.matricula === S.matricula) || {};
    const hPin = await sha256(S.matricula + ":" + pin.value);
    if (!MODO_DEMO && hPin !== fx.h && await atualizarLista()) fx = (CFG.funcionarios || []).find(x => x.matricula === S.matricula) || {}; // v0.9.4: senha criada há pouco
    if (!MODO_DEMO) {
      if (!fx.h) { mostrar(["Você ainda não criou o seu acesso. Volte ao início e toque em \"Criar meu acesso\"."]); return; }
      if (hPin !== fx.h) { mostrar(["Senha não confere. Digite de novo. Se esqueceu a senha, peça um código novo por e-mail e toque em \"Criar meu acesso\"."]); pin.value = ""; return; }
    }
    const fim = agoraISO(), itens = itensF, campos = (CFG.campos || []).filter(x => x.checklist === c.id);
    const payload = { id: uid(), versao_app: VERSAO_APP, versao_lista: CFG.versao_lista, contrato: S.contrato, checklist_id: c.id, checklist: c.nome,
      matricula: S.matricula, nome: S.nome, turno: S.turno, escala: S.escala || "", inicio_sessao: S.inicioSessao, inicio_checklist: S.inicio, fim,
      plantao: chavePlantao(c, S.matricula, S.turno, S.inicio),
      correcao_de: S.corrige ? S.corrige.id : "", correcao_alerta: S.corrige ? S.corrige.alerta : "",
      senha_hash: hPin,
      cabecalho: campos.map(cp => ({ campo_id: cp.id, rotulo: cp.rotulo, valor: S.cab[cp.id] || "" })).concat(
        porLacre ? [{ campo_id: "modo", rotulo: "Modo", valor: "POR LACRE" }, { campo_id: "lacre", rotulo: "Lacre conferido", valor: S.lacre }].concat(
          (S.lacreInfo || {}).alerta === "AMARELO" ? [{ campo_id: "pend", rotulo: "Pendências herdadas", valor: (S.lacreInfo.ncs || []).join("; ") }] : [])
        : pedeLacreNovo ? [{ campo_id: "modo", rotulo: "Modo", valor: "ITEM POR ITEM" }, { campo_id: "lacre_novo", rotulo: DL.length > 1 ? "Lacres (novos e conferidos)" : "Lacre novo", valor: listaLacres().join(", ") }] : []),
      tem_nao_conforme: combBaixo || (porLacre ? (S.lacreInfo || {}).alerta === "AMARELO" || itens.some(i => R(i).sit === "N") : itens.some(i => R(i).sit === "N") || itens.some(i => i.tipo === "lista" && opcoes(i.texto_se).includes(R(i).valor))),
      respostas: itens.map(i => { const r = R(i);
        return { item_id: i.id, item: i.nome, bloco: i.bloco, tipo: i.tipo, quantidade: ehFora(i) && r.sit === "N" ? "funcionando: " + (r.qtdOk || "0") : r.qtd ?? "", situacao: r.pulado ? "Não feito" : r.sit ? SIT[r.sit] : (r.valor || ""), descricao: r.pulado ? "Pulado: cilindro sem pressão" : r._her ? r.desc : resDesc(i, r) || (r.desc || "").trim(), com_problema: r._her ? r._comProb : r.sit === "N" && pedeQtdProb(i) ? String(r.qtdProb || "") : "", foto: r.foto || (r.sit === "C" && r.res ? r.fotoRes || "" : ""), foto_em: r.fotoEm || (r.sit === "C" && r.res ? r.fotoResEm || "" : "") }; }).concat(combBaixo ? [{ item_id: "COMBUSTIVEL_BAIXO", item: "Combustível abaixo de 1/2", bloco: "Combustível", tipo: "status", quantidade: "", situacao: "Não conforme", descricao: "Nível: " + S.cab.combustivel, com_problema: "", foto: "", foto_em: "" }] : []),
      modo: porLacre ? "lacre" : "item", lacre: porLacre ? S.lacre : "", lacre_ncs: porLacre && (S.lacreInfo || {}).alerta === "AMARELO" ? (S.lacreInfo.ncs || []) : [],
      lacre_novo: pedeLacreNovo ? listaLacres().join(", ") : "", lacres_lista: porLacre ? (S.lacreLista || []) : pedeLacreNovo ? listaLacres() : [], num_bunker: c.id === "BUNKER" ? S.numFixo || "" : "", num_radio: c.id === "RADIO" ? S.numFixo || "" : "",
      status_final: S.status === "NOP" ? "NÃO OPERACIONAL" : "OPERACIONAL", status_motivo: S.status === "NOP" ? (S.statusMotivo || "").trim() : "",
      foto_final: { tirada_em: S.fotoEm, origem: "camera_do_app", imagem: S.foto } };
    await filaSalvar({ id: payload.id, criado_em: fim, situacao: "aguardando", checklist_id: c.id, matricula: S.matricula, nome: S.nome, turno: S.turno, plantao: payload.plantao, resumo: c.nome + " · " + S.nome,
      sit: { alerta: alertaDe(payload), motivo: payload.status_motivo, ncs: porLacre ? payload.lacre_ncs.concat(ncsDe(payload)) : ncsDe(payload), correcao_de: payload.correcao_de }, payload });
    if (LACRE_CKS.includes(c.id)) { const ll = payload.lacres_lista, al = alertaDe(payload);   // o próximo do plantão já confere com este lacre
      const hs = []; for (const x of ll) hs.push(await sha256(lacreNorm(x)));
      /* 0.9.10: o que fica fora da bolsa não passa para o próximo como pendência do lacre (é conferido toda vez) */
      const idsFora = new Set(itens.filter(ehFora).map(i => i.id));
      const ncsL = porLacre ? payload.lacre_ncs : ncsDe({ respostas: payload.respostas.filter(r => !idsFora.has(r.item_id)) });
      const alL = ncDentro.length ? al : porLacre && payload.lacre_ncs.length ? al === "VERMELHO" && ncFora.length ? "AMARELO" : al
        : S.status === "NOP" && !ncFora.length ? "VERMELHO" : "VERDE";
      const novoL = { h: await sha256(lacreJunta(ll)), hs, alerta: alL, ncs: alL === "AMARELO" ? ncsL : [], nome: S.nome, em: fim };
      await cfgSalvar("lacres", Object.assign({}, await lacresGuardados(), { [c.id]: novoL }));
      await cfgSalvar("lacres_local_pend", Object.assign({}, (await cfgLer("lacres_local_pend")) || {}, { [c.id]: novoL })); }
    await atualizarChip(); enviarFila();
    if (!MODO_DEMO && fx.prov) telaCriarSenha(payload, hPin); else telaEnviado(payload);
  }
  const voltaItens = !porLacre || itensF0.length > 0;
  tela(el("button", { class: "voltar", onclick: voltaItens ? telaItens : telaEscolha }, voltaItens ? "‹ Voltar aos itens" : "‹ Voltar"),
    el("div", {}, el("h1", {}, "Foto e envio"), el("p", { class: "sub" }, c.nome + " · " + S.nome + (porLacre ? " · por lacre: " + S.lacre : ""))),
    porLacre && !itensF0.length ? el("div", { class: "sucesso" }, (DL.length > 1 ? "✅ Lacres conferidos: iguais aos" : "✅ Lacre conferido: igual ao") + " da última inspeção.") : null,
    pedeLacreNovo ? el("div", { class: "bloco" }, el("h2", {}, DL.length > 1 ? "Lacres novos" : "Lacre novo"), el("p", { class: "info", style: "margin:0" }, (DL.length > 1 ? "Feche com lacre novo e digite o número de cada um." : "Feche a bolsa com um lacre novo e digite o número dele.") + " Sem o lacre novo, o checklist não é enviado."), ...camposNovo.map((f, k) => DL.length > 1 ? el("label", { class: "rot" }, DL[pendL[k]].r, f) : f)) : null,
    semFoto ? null : el("div", { class: "bloco" }, el("h2", {}, "Foto do equipamento completo"),
      el("p", { class: "info", style: "margin:0" }, "Bata a foto agora, aqui no app. Não dá para usar foto da galeria."),
      el("div", { class: "foto-caixa" }, camera(S.foto, (d, em) => { S.foto = d; S.fotoEm = em; revalidar(); }))),
    autoStatus ? el("div", { class: "bloco" }, el("h2", {}, "Status do equipamento"),
      el("div", { class: vermB ? "erro" : "sucesso" }, vermB ? "🔴 NÃO OPERACIONAL – " + (foraZero.length && !ncDentro.length ? "nenhuma funcionando: " : "algum item teve resposta Não: ") + listaNC.join("; ") : "🟢 OPERACIONAL – todos os itens estão certos."))
    : el("div", { class: "bloco" }, el("h2", {}, "Status do equipamento"),
      el("p", { class: "info", style: "margin:0" }, foraEscolhe ? "Com problema: " + listaNC.join("; ") + ". Por isso não pode ser Operacional. O kit pode ser usado assim?"
        : ambNC ? "Com problema: " + listaNC.join("; ") + ". Por isso não pode ser Operacional sem alterações. A ambulância pode ser usada assim?"
        : combBaixo ? "Combustível abaixo de meio tanque (" + S.cab.combustivel + "): fica como pendência. Não pode ser Operacional sem alterações. A ambulância pode ser usada assim?"
        : corA && temNC ? "Há item faltando ou com problema, por isso não pode ser Operacional. O kit pode ser usado assim?" : "Depois de conferir tudo: o equipamento está pronto para uso?"),
      el("div", { class: "sit" }, bts), motivo),
    el("div", { class: "bloco" }, el("label", { class: "rot", for: "pin" }, "Senha pessoal"), pin,
      el("label", { class: "decl", for: "decl" }, decl, el("span", {}, "Declaro que inspecionei pessoalmente estes equipamentos."))),
    erro, el("button", { class: "btn btn-pri", onclick: concluir }, "Salvar e enviar"));
}

/* Primeiro uso (ou senha provisória nova): o bombeiro cria a senha pessoal de 6 números */
function telaCriarSenha(p, hProv) {
  barra();
  const campo = ph => el("input", { type: "password", inputmode: "numeric", autocomplete: "off", maxlength: "6", placeholder: ph, oninput: e => { e.target.value = e.target.value.replace(/\D/g, ""); } });
  const a = campo("Nova senha (6 números)"), b = campo("Repita a nova senha");
  const erro = el("div", { class: "erro", hidden: true });
  const fraca = s => /^(\d)\1{5}$/.test(s) || "01234567890".includes(s) || "09876543210".includes(s);
  const ok = el("button", { class: "btn btn-pri", onclick: async () => {
    const f = [];
    if (a.value.length !== 6) f.push("A nova senha precisa ter 6 números.");
    else if (fraca(a.value)) f.push("Senha muito fácil (sequência ou números repetidos). Escolha outra.");
    if (a.value !== b.value) f.push("As duas senhas não são iguais.");
    if (f.length) { erro.replaceChildren(el("ul", {}, f.map(t => el("li", {}, t)))); erro.hidden = false; return; }
    if (!navigator.onLine) { erro.textContent = "Sem internet agora. Seu checklist já está salvo. Na próxima vez, com internet, o app pede de novo para criar a senha."; erro.hidden = false; return; }
    ok.disabled = true; ok.textContent = "Gravando…";
    const novo = await sha256(S.matricula + ":" + a.value);
    try { const r = await fetch(ENDPOINT, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ acao: "criar_senha", chave: CHAVE, matricula: S.matricula, hash_atual: hProv, novo_hash: novo }) });
      const j = await r.json().catch(() => ({}));
      if (j.ok) { const fx = CFG.funcionarios.find(x => x.matricula === S.matricula); if (fx) { fx.h = novo; fx.prov = false; } await cfgSalvar("atual", { cfg: CFG, em: cfgEm });
        return telaEnviado(p, "Senha pessoal criada. A partir de agora, use só a sua senha nova."); }
      erro.textContent = "Não foi possível gravar a senha. Tente de novo ou fale com o supervisor.";
    } catch (e) { erro.textContent = "Sem conexão com o servidor. Tente de novo."; }
    erro.hidden = false; ok.disabled = false; ok.textContent = "Criar minha senha"; } }, "Criar minha senha");
  tela(el("div", { class: "sucesso" }, "Checklist salvo."),
    el("div", {}, el("h1", {}, "Crie sua senha pessoal"), el("p", { class: "sub" }, "Você usou a senha provisória. Agora crie a sua senha de 6 números. Ela é a sua assinatura nos checklists: não passe para ninguém.")),
    el("div", { class: "bloco" }, el("label", { class: "rot" }, "Nova senha"), a, el("label", { class: "rot" }, "Repita a nova senha"), b),
    erro, ok, el("button", { class: "btn btn-sec", onclick: () => telaEnviado(p) }, "Agora não"));
}

function telaEnviado(p, aviso) {
  barra();
  const nc = p.respostas.filter(r => r.situacao === "Não conforme");
  tela(aviso ? el("div", { class: "sucesso" }, aviso) : null,
    el("div", { class: "sucesso" }, navigator.onLine || MODO_DEMO ? "Checklist salvo. Enviando agora." : "Checklist salvo no celular. Ele será enviado sozinho quando houver sinal."),
    el("div", { class: "bloco" }, el("h2", {}, p.checklist),
      el("p", { class: "info", style: "margin:0" }, p.respostas.length + " itens conferidos · ", el("strong", {}, nc.length ? nc.length + " não conforme" + (nc.length > 1 ? "s" : "") : "nenhum não conforme")),
      nc.length ? el("div", { class: "aviso" }, "Não conformes: " + nc.map(r => r.item).join(", ") + ". Se for grave, avise o supervisor por telefone também.") : null),
    el("button", { class: "btn btn-pri", onclick: () => { S.ck = null; telaEscolha(); } }, "Fazer outro checklist"),
    el("button", { class: "btn btn-sec", onclick: telaFila }, "Ver fila de envio"));
}

async function telaFila() {
  barra();
  const f = (await filaListar()).sort((a, b) => b.criado_em.localeCompare(a.criado_em));
  tela(el("button", { class: "voltar", onclick: () => CFG ? telaInicio() : telaAtivar() }, "‹ Início"),
    el("div", {}, el("h1", {}, "Fila de envio"), el("p", { class: "sub" }, "Checklists salvos neste celular.")),
    el("div", { class: "bloco" }, f.length ? f.slice(0, 40).map(r => el("div", { class: "fila-item" },
      el("span", {}, r.resumo, el("br"), el("span", { class: "info" }, horaLocal(r.criado_em)),
      r.situacao !== "enviado" && r.recusado ? el("span", { style: "display:block;color:#8A1C14;font-weight:600;font-size:13px;margin-top:2px" }, "Não aceito: " + (r.motivo || "sem motivo") + ". Continua guardado e será tentado de novo.") : null),
      el("span", { class: "tag " + (r.situacao === "enviado" ? "env" : "esp"), style: r.situacao !== "enviado" && r.recusado ? "background:#FDE2E1;color:#8A1C14" : null }, r.situacao === "enviado" ? "Enviado" : r.recusado ? "Não aceito" : "Aguardando"))) :
      el("p", { class: "info", style: "margin:0" }, "Nenhum checklist salvo ainda.")),
    el("button", { class: "btn btn-pri", onclick: async () => { await enviarFila(); telaFila(); } }, "Enviar agora"),
    el("button", { class: "btn btn-sec", onclick: () => CFG ? telaInicio() : telaAtivar() }, "‹ Voltar ao início"));   // 0.9.31 (Magno 10/12 20:15): botão grande para sair da fila sem fechar o app
}

/* ===== Início ===== */
(async function () {
  if ("serviceWorker" in navigator && location.protocol === "https:" && !MODO_DEMO) { try { navigator.serviceWorker.register("sw.js"); } catch (e) {} }
  await abrirDB(); await carregarConfig(); PEND = (await cfgLer("pend")) || null;
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}
  const instalado = (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
  if (!MODO_DEMO && (!instalado || !db)) $("#tela").before(el("div", { class: "alerta-nav" }, !db
    ? "Atenção: este navegador não está guardando os dados (aba anônima ou bloqueio). Os checklists podem se perder. Use o Checklist BG pelo ícone na tela inicial."
    : "Você está usando o Checklist BG pelo navegador. Para não perder checklists nem a ativação, instale na tela inicial (guia de instalação) e use sempre pelo ícone. Não use aba anônima."));
  if (!CFG) { $("#faixa").textContent = "App " + VERSAO_APP; telaAtivar(); }
  else { textoFaixa();
    /* 0.9.23: depois de instalar a versão nova pelo botão Atualizar, volta para a mesma tela */
    let v = null; try { v = JSON.parse(sessionStorage.getItem("cbg_volta") || "null"); sessionStorage.removeItem("cbg_volta"); } catch (e) {}
    if (v && v.contrato && CFG.contratos.some(c => c.id === v.contrato)) { S.contrato = v.contrato;
      const f = v.matricula && (CFG.funcionarios || []).find(x => x.matricula === v.matricula && x.contrato === v.contrato);
      if (f) { S.matricula = f.matricula; S.nome = f.nome; S.inicioSessao = v.inicioSessao || null; S.escala = v.escala || ""; S.escalaManual = !!v.escalaManual;
        S.turno = (CFG.turnos || []).some(t => t.id === v.turno && t.contrato === v.contrato) ? v.turno : ""; } }
    if (v && v.lista && S.matricula && S.turno && temSenha(S.matricula)) await telaEscolha(); else telaInicio(); }
  await atualizarChip(); enviarFila();
  setTimeout(() => buscarVersaoNova(true), 3000);   // 0.9.24: ao abrir
})();
