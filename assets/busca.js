/* SPU Normas: busca enquanto se digita, filtros e lista de resultados.

   Tudo roda no navegador, sobre o arquivo dados/normas.js, que a rotina diária grava a partir da API pública do
   MemóriaSPU (rotina/ler_memoriaspu.py). Os critérios vêm do plugin tainacan-pesquisa-avancada 2, com as mudanças
   decididas na sabatina de 17/12/2026 (PROJETO.md, "Critérios de busca"):
     - o número também se completa enquanto se digita ("96" acha 9636), com o número exato primeiro;
     - siglas e sinônimos (SIGLAS, abaixo);
     - o resumo feito por IA entra na busca com peso baixo e nunca é exibido; o cartão diz quando foi ele que achou;
     - sem busca no meio da palavra ("cessão" não traz "concessão").
   Ajustes de 17/12/2026, depois do primeiro teste do Juarez: tipo, situação, assunto, órgão e palavra-chave aceitam vários
   valores, todos do mesmo jeito: lista suspensa com caixas de marcar (a situação vem primeiro e aberta); dentro de um filtro vale
   qualquer valor, entre filtros valem todos; todo link para o MemóriaSPU abre em outra aba.
   Todo valor vindo dos dados passa por esc() antes de entrar no HTML; endereço só entra em href se for http ou https. */
(function () {
'use strict';

const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const endereco = x => typeof x === 'string' && /^https?:\/\//i.test(x) ? x : '';
const lista = x => Array.isArray(x) ? x.filter(s => typeof s === 'string' && s) : [];
const texto = x => typeof x === 'string' ? x : '';

/* ---------- texto: normalizar, quebrar, reduzir ---------- */
// Lista do plugin, mantida como estava (decisão de 17/12/2026: revisar depois, sem tirar).
const STOP = new Set(('a o as os de da do das dos e em no na nos nas um uma uns umas por para pela pelo pelas pelos com sem que ' +
  'se ao aos ou sua seu suas seus sobre entre art n no nº ate apos sob como mais outras outros dispoe da providencias').split(' '));
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/(\d)\.(?=\d{3}\b)/g, '$1')              // 9.636 -> 9636
  .replace(/[º°ª]/g, ' ');
function raiz(t) {                                   // redução leve de plural (português)
  if (/^\d+$/.test(t) || t.length < 4) return t;
  if (t.endsWith('oes') || t.endsWith('aes')) return t.slice(0, -3) + 'ao';
  if (t.endsWith('ais')) return t.slice(0, -3) + 'al';
  if (t.endsWith('eis')) return t.slice(0, -3) + 'el';
  if (t.endsWith('ois')) return t.slice(0, -3) + 'ol';
  if (t.endsWith('ns')) return t.slice(0, -2) + 'm';
  if (t.endsWith('res') || t.endsWith('zes') || t.endsWith('les')) return t.slice(0, -2);
  if (t.endsWith('s') && !t.endsWith('ss') && !t.endsWith('us') && !t.endsWith('is')) return t.slice(0, -1);
  return t;
}
const palavras = s => norm(s).split(/[^a-z0-9]+/).filter(t => t && (t.length > 1 || /\d/.test(t)));
const termos = s => palavras(s).filter(t => !STOP.has(t)).map(raiz);
const plano = s => ' ' + norm(s).replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
function distancia(a, b, max) {                      // distância de edição, com teto
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const v = Array(b.length + 1).fill(0).map((_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = v[0]; v[0] = i; let menor = v[0];
    for (let j = 1; j <= b.length; j++) {
      const tmp = v[j];
      v[j] = Math.min(v[j] + 1, v[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp; menor = Math.min(menor, v[j]);
    }
    if (menor > max) return max + 1;
  }
  return v[b.length];
}

/* ---------- siglas ----------
   Se a norma traz o nome por extenso, ela ganha a sigla no índice: buscar "CUEM" acha a norma que diz
   "concessão de uso especial para fins de moradia". Fonte: DICIONARIO-SPU.md e o vocabulário da coleção. */
const SIGLAS = {
  cuem: ['concessao de uso especial para fins de moradia'],
  cdru: ['concessao de direito real de uso'],
  rip: ['registro imobiliario patrimonial'],
  lpm: ['linha do preamar medio', 'linha de preamar medio', 'linha da preamar media'],
  lmeo: ['linha media das enchentes ordinarias'],
  reurb: ['regularizacao fundiaria urbana'],
  taus: ['termo de autorizacao de uso sustentavel'],
  spu: ['secretaria do patrimonio da uniao', 'servico do patrimonio da uniao', 'secretaria de coordenacao e governanca do patrimonio da uniao'],
  mgi: ['ministerio da gestao e da inovacao em servicos publicos', 'ministerio da gestao e inovacao em servicos publicos'],
  mpog: ['ministerio do planejamento orcamento e gestao'],
  mp: ['medida provisoria'],
  dl: ['decreto lei'],
  in: ['instrucao normativa'],
  on: ['orientacao normativa'],
  pgfn: ['procuradoria geral da fazenda nacional'],
  agu: ['advocacia geral da uniao'],
  cgu: ['controladoria geral da uniao'],
  tcu: ['tribunal de contas da uniao'],
  cde: ['comissao de destinacoes especiais'],
  comgc: ['comite de gestao do conhecimento'],
  desup: ['grupo especial de destinacao supervisionada'],
  seddm: ['secretaria especial de desestatizacao desinvestimento e mercados'],
  siapa: ['sistema integrado de administracao patrimonial'],
  spiunet: ['sistema de gerenciamento dos imoveis de uso especial da uniao'],
  lai: ['lei de acesso a informacao'],
  lgpd: ['lei geral de protecao de dados']
};
const EXPANSAO = Object.fromEntries(Object.entries(SIGLAS).map(([s, ex]) => [s, ex.map(e => ' ' + e + ' ')]));

// [campo, peso]: título, ementa, assunto, palavra-chave, sigla, tipo, órgão e, por último, o resumo da IA.
const CAMPOS = [['t', 3.0], ['e', 2.6], ['assTxt', 2.2], ['palTxt', 1.6], ['sig', 1.6], ['tipo', 1.0], ['orgTxt', 0.6], ['res', 0.7]];
const CHAVE_CAMPO = {t: 't', e: 'e', ass: 'assTxt'};
const SEP = ' > ';
const POR_PAG = 20;
const ROTULO = {tipo: 'Tipo', sit: 'Situação', num: 'Número', ass: 'Assunto', org: 'Órgão', pal: 'Palavra-chave', de: 'A partir de', ate: 'Até'};
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const dataBR = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '';

const $ = id => document.getElementById(id);
let N = [], POR_ID = new Map(), IDX = new Map(), VOCAB = [], base = [];
const E = {q: '', campo: '', tipo: [], sit: [], num: '', ass: [], org: [], pal: [], de: '', ate: '', ord: '', pag: 1};

/* ---------- índice ---------- */
function indexar(normas) {
  N = normas.filter(n => n && texto(n.t)).map(n => {
    const ass = (Array.isArray(n.ass) ? n.ass : []).map(lista).filter(c => c.length);
    const d = /^\d{4}-\d{2}-\d{2}$/.test(n.da) ? n.da : (/^\d{4}-\d{2}-\d{2}$/.test(n.dp) ? n.dp : '');
    const o = {
      id: String(n.id), u: endereco(n.u), t: n.t, e: texto(n.e), tipo: texto(n.tipo), num: texto(n.num).replace(/\D/g, ''),
      sit: texto(n.sit), org: lista(n.org), pal: lista(n.pal), ass, assP: ass.map(c => c.join(SEP)),
      da: texto(n.da), dt: n.dt === 'pdf' || n.dt === 'link' ? n.dt : '', doc: endereco(n.doc), dou: endereco(n.dou), pla: endereco(n.pla),
      rev: lista(n.rev), alt: lista(n.alt), reg: lista(n.reg), res: texto(n.res),
      revoga: [], altera: [], regulamenta: [],
      ordData: d.replace(/-/g, ''), ano: d ? +d.slice(0, 4) : null
    };
    o.assTxt = [...new Set(ass.flat())].join(' · '); o.palTxt = o.pal.join(' · '); o.orgTxt = o.org.join(' · ');
    const tudo = plano([o.t, o.e, o.assTxt, o.palTxt, o.tipo, o.orgTxt].join(' • '));
    o.sig = Object.keys(EXPANSAO).filter(s => EXPANSAO[s].some(e => tudo.includes(e))).join(' ');
    o.pf = {t: plano(o.t), e: plano(o.e), assTxt: plano(o.assTxt)};
    o.todo = tudo;
    return o;
  });
  N.forEach(n => POR_ID.set(n.id, n));
  // Relações de volta: se A foi revogada por B, B revoga A. Só entre normas publicadas.
  N.forEach(n => {
    n.rev.forEach(x => POR_ID.has(x) && POR_ID.get(x).revoga.push(n.id));
    n.alt.forEach(x => POR_ID.has(x) && POR_ID.get(x).altera.push(n.id));
    n.reg.forEach(x => POR_ID.has(x) && POR_ID.get(x).regulamenta.push(n.id));
  });
  N.forEach((n, i) => {
    for (const [k] of CAMPOS) for (const t of termos(n[k])) {
      let m = IDX.get(t); if (!m) IDX.set(t, m = new Map());
      let p = m.get(i); if (!p) m.set(i, p = {});
      p[k] = (p[k] || 0) + 1;
    }
  });
  VOCAB = [...IDX.keys()];
}
const idf = t => Math.log(1 + (N.length - IDX.get(t).size + .5) / (IDX.get(t).size + .5));
function candidatos(q, ultima) {                     // termos do índice que atendem a uma palavra da busca: [termo, fator]
  const out = [];
  const numero = /^\d+$/.test(q);
  if (IDX.has(q)) out.push([q, 1]);
  if (ultima && q.length >= 2) for (const t of VOCAB) {
    if (t === q || !t.startsWith(q)) continue;
    if (numero && /^\d+$/.test(t)) out.push([t, .6]);          // "96" -> 9636, 960...
    else if (!numero) out.push([t, .75]);                      // "afor" -> aforamento
  }
  if (!out.length && q.length >= 5 && !numero) {
    const max = q.length >= 9 ? 2 : 1;
    for (const t of VOCAB) if (t[0] === q[0] && distancia(q, t, max) <= max) out.push([t, .55]);
  }
  return out;
}

/* ---------- busca ---------- */
function buscar(txt) {
  const frases = [...txt.matchAll(/"([^"]+)"/g)].map(m => plano(m[1]).trim()).filter(Boolean);
  const qs = palavras(txt.replace(/"[^"]*"?/g, ' ')).filter(t => !STOP.has(t)).map(raiz);
  const digitando = !/\s$/.test(txt);
  const res = E.campo ? CHAVE_CAMPO[E.campo] : null;
  const pontos = new Float64Array(N.length), acertos = new Uint16Array(N.length);
  const peloResumo = new Uint8Array(N.length), achados = new Set();
  if (!qs.length && !frases.length) return {todos: true, ids: N.map((_, i) => i), pontos, achados, peloResumo, parcial: false};
  qs.forEach((q, qi) => {
    const visto = new Uint8Array(N.length), fora = new Uint8Array(N.length);
    const ultima = digitando && qi === qs.length - 1;
    for (const [t, fator] of candidatos(q, ultima)) {
      achados.add(t);
      if (SIGLAS[t]) SIGLAS[t].forEach(e => termos(e).forEach(x => achados.add(x)));
      const w = idf(t) * fator;
      for (const [i, campos] of IDX.get(t)) {
        let s = 0;
        for (const [k, peso] of CAMPOS) if (campos[k] && (!res || res === k)) {
          s += peso * campos[k] / (campos[k] + 1.2);
          if (k !== 'res') fora[i] = 1;
        }
        if (!s) continue;
        pontos[i] += w * s;
        if (!visto[i]) { visto[i] = 1; acertos[i]++; }
      }
    }
    if (!res && /^\d+$/.test(q)) N.forEach((n, i) => {
      if (!n.num) return;
      const exato = n.num === q, comeca = ultima && n.num.startsWith(q);
      if (!exato && !comeca) return;
      pontos[i] += exato ? 12 : 5; fora[i] = 1;
      if (!visto[i]) { visto[i] = 1; acertos[i]++; }
    });
    N.forEach((_, i) => { if (visto[i] && !fora[i]) peloResumo[i] = 1; });
  });
  const temFrase = i => frases.every(f => (res ? N[i].pf[res] : N[i].todo).includes(' ' + f + ' '));
  const ids = [];
  for (let i = 0; i < N.length; i++) if (acertos[i] === qs.length && temFrase(i)) ids.push(i);
  let parcial = false;
  if (!ids.length && qs.length > 1) { parcial = true; for (let i = 0; i < N.length; i++) if (acertos[i] > 0 && temFrase(i)) ids.push(i); }
  if (frases.length) ids.forEach(i => { pontos[i] += 2 * frases.length; });
  // Expressão inteira: se as palavras digitadas aparecem juntas e na mesma ordem, a norma sobe. Vale mesmo sem aspas.
  const inteira = plano(txt.replace(/"/g, ' ')).trim();
  if (inteira.includes(' ')) ids.forEach(i => {
    const junto = k => N[i].pf[k].includes(' ' + inteira + ' ');
    if ((!res || res === 't') && junto('t')) pontos[i] += 6;
    if ((!res || res === 'e') && junto('e')) pontos[i] += 6;
    if ((!res || res === 'assTxt') && junto('assTxt')) pontos[i] += 4;
  });
  // Norma revogada continua na lista, mas desce em relação às vigentes.
  ids.forEach(i => { if (/^revogad/i.test(N[i].sit)) pontos[i] *= 0.8; });
  if (parcial) ids.forEach(i => { pontos[i] *= acertos[i] / qs.length; });
  return {todos: false, ids, pontos, achados, peloResumo, parcial};
}
/* Destaque: separa as palavras no texto original e só então escapa cada pedaço. */
function destacar(txt, r) {
  if (r.todos || !r.achados.size) return esc(txt);
  return String(txt).split(/([\p{L}\p{N}][\p{L}\p{N}.]*)/u).map((p, i) =>
    i % 2 && r.achados.has(raiz(norm(p).replace(/\./g, ''))) ? '<mark>' + esc(p) + '</mark>' : esc(p)).join('');
}

/* ---------- filtros ---------- */
const sob = (caminho, sel) => caminho === sel || caminho.startsWith(sel + SEP);   // escolher a função traz o que está abaixo dela
const VALORES = {
  tipo: n => [n.tipo || 'Não informado'], sit: n => [n.sit || 'Não informada'], org: n => n.org, pal: n => n.pal,
  ass: n => { const s = new Set(); n.ass.forEach(c => c.forEach((_, i) => s.add(c.slice(0, i + 1).join(SEP)))); return [...s]; }
};
const TESTE = {
  tipo: n => !E.tipo.length || E.tipo.includes(VALORES.tipo(n)[0]),     // vários valores: vale qualquer um deles
  sit: n => !E.sit.length || E.sit.includes(VALORES.sit(n)[0]),
  num: n => !E.num || n.num === E.num,
  ass: n => !E.ass.length || E.ass.some(s => n.assP.some(p => sob(p, s))),
  org: n => !E.org.length || E.org.some(s => n.org.includes(s)),
  pal: n => !E.pal.length || E.pal.some(s => n.pal.includes(s)),
  ano: n => (!E.de || (n.ano && n.ano >= +E.de)) && (!E.ate || (n.ano && n.ano <= +E.ate))
};
const passa = (n, exceto) => Object.keys(TESTE).every(k => k === exceto || TESTE[k](n));
const nFiltros = () => ['num', 'de', 'ate'].filter(k => E[k]).length + LISTAS.reduce((s, k) => s + E[k].length, 0);
function contar(k) {                                 // quantas normas sobram para cada opção, dados a busca e os outros filtros
  const cont = new Map();
  for (const i of base) if (passa(N[i], k)) for (const v of VALORES[k](N[i])) cont.set(v, (cont.get(v) || 0) + 1);
  return cont;
}
const ORDEM_SIT = ['Vigente sem alteração', 'Vigente com alteração', 'Revogada'];
const PROCURA = {};                                    // o texto digitado dentro de cada lista suspensa
function resumoMarcas(k) {                             // o que a lista suspensa fechada mostra
  const el = $('valor-' + k); if (!el) return;
  const v = E[k];
  el.textContent = !v.length ? 'Todos' : v.length === 1 ? (k === 'ass' ? v[0].split(SEP).pop() : v[0]) : v.length + ' marcados';
}
function preencherMarcas(k) {                          // caixas de marcar, com a contagem de cada opção
  resumoMarcas(k);
  const alvo = document.querySelector('[data-marcas="' + k + '"]');
  if (!alvo || (k !== 'sit' && alvo.closest('[hidden]'))) return;   // lista fechada: desenha quando abrir
  const cont = contar(k);
  E[k].forEach(v => { if (!cont.has(v)) cont.set(v, 0); });
  if (k === 'sit') ORDEM_SIT.forEach(v => { if (!cont.has(v)) cont.set(v, 0); });
  let ops = [...cont];
  if (k === 'sit') ops.sort((a, b) => ((ORDEM_SIT.indexOf(a[0]) + 1) || 99) - ((ORDEM_SIT.indexOf(b[0]) + 1) || 99) || a[0].localeCompare(b[0], 'pt-BR'));
  else if (k === 'ass' || k === 'tipo') ops.sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'));
  else ops.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'));
  const procura = norm(PROCURA[k] || '').trim();
  if (procura) ops = ops.filter(([v]) => norm(v).includes(procura));
  const foco = document.activeElement && alvo.contains(document.activeElement) ? document.activeElement.value : null;
  const rolagem = alvo.scrollTop;
  alvo.innerHTML = ops.length ? ops.map(([v, c]) => {
    const nivel = k === 'ass' ? v.split(SEP).length - 1 : 0;
    const rot = k === 'ass' && !procura ? v.split(SEP).pop() : (k === 'ass' ? v.split(SEP).join(' › ') : v);
    return '<label class="marca-opcao"' + (nivel && !procura ? ' style="padding-left:' + (2 + nivel * 16) + 'px"' : '') +
      (k === 'ass' ? ' title="' + esc(v.split(SEP).join(' › ')) + '"' : '') + '><input type="checkbox" data-marca="' + k + '" value="' + esc(v) + '"' +
      (E[k].includes(v) ? ' checked' : '') + '><span>' + esc(rot) + '</span><span class="ct">' + c + '</span></label>';
  }).join('') : '<p class="nada">Nenhuma opção com esse texto.</p>';
  alvo.scrollTop = rolagem;
  if (foco !== null) { const el = [...alvo.querySelectorAll('input')].find(x => x.value === foco); if (el) el.focus(); }
}

/* ---------- desenho ---------- */
function render() {
  const r = buscar(E.q); base = r.ids;
  const ids = base.filter(i => passa(N[i]));
  const ord = ['rel', 'rec', 'ant', 'tit'].includes(E.ord) ? E.ord : (r.todos ? 'rec' : 'rel');
  $('ordem').value = ord;
  const porData = (a, b) => (N[b].ordData || '').localeCompare(N[a].ordData || '');
  if (ord === 'rel') ids.sort((a, b) => r.pontos[b] - r.pontos[a] || porData(a, b));
  else if (ord === 'rec') ids.sort(porData);
  else if (ord === 'ant') ids.sort((a, b) => { const A = N[a].ordData, B = N[b].ordData; return !A - !B || (A || '').localeCompare(B || ''); });
  else ids.sort((a, b) => N[a].t.localeCompare(N[b].t, 'pt-BR', {numeric: true}));

  const nf = nFiltros();
  $('total').innerHTML = '<b>' + ids.length.toLocaleString('pt-BR') + '</b> ' + (ids.length === 1 ? 'norma' : 'normas') +
    (r.todos && !nf ? ' na coleção' : ids.length === 1 ? ' encontrada' : ' encontradas');
  $('aviso').innerHTML = r.parcial && ids.length ? '<p class="aviso">Nenhuma norma tem <b>todas</b> as palavras. Estas têm <b>algumas</b>; as mais completas vêm primeiro.</p>' : '';
  $('limparBusca').hidden = !E.q;
  LISTAS.forEach(preencherMarcas);
  desenharAtivos(nf);

  if (!ids.length) {
    $('lista').innerHTML = '<div class="vazio cartao"><strong>Nenhuma norma encontrada</strong>' +
      '<p>Confira a grafia, use menos palavras ou retire algum filtro.</p>' +
      (nf ? '<button type="button" class="btn-fraco" data-limpar-tudo>Retirar os filtros</button>' : '') + '</div>';
    $('mais').hidden = true; return;
  }
  const mostra = ids.slice(0, E.pag * POR_PAG);
  $('lista').innerHTML = mostra.map(i => cartao(N[i], r, r.peloResumo[i])).join('');
  $('mais').hidden = ids.length <= mostra.length;
  $('mais').textContent = 'Mostrar mais ' + Math.min(POR_PAG, ids.length - mostra.length) + ' (faltam ' + (ids.length - mostra.length) + ')';
}
const PILULA = s => /^vigente sem/i.test(s) ? 'ok' : /^vigente com/i.test(s) ? 'atencao' : /^revogad/i.test(s) ? 'alarme' : 'neutro';
function ligadas(ids) {
  return ids.map(x => POR_ID.get(x)).filter(Boolean)
    .map(o => o.u ? '<a href="' + esc(o.u) + '" target="_blank" rel="noopener">' + esc(o.t) + '</a>' : esc(o.t)).join('<span class="sep" aria-hidden="true"> · </span>');
}
function cartao(n, r, peloResumo) {
  const titulo = destacar(n.t, r);
  const meta = n.orgTxt ? esc(n.orgTxt) : '';   // tipo e data já estão no título (Juarez, 17/12/2026); fica o órgão
  const assunto = n.ass.length ? '<div class="norma-ass"><span class="rot">Assunto</span><div>' + n.ass.map(c =>
      '<span class="caminho">' + c.map((seg, i) => '<button type="button" class="btn-texto" data-ass="' + esc(c.slice(0, i + 1).join(SEP)) +
        '" title="Filtrar por este assunto">' + destacar(seg, r) + '</button>').join('<span class="sep" aria-hidden="true"> › </span>') + '</span>'
    ).join('') + '</div></div>' : '';
  const revogadaPor = n.rev.length ? '<p class="norma-revogada"><span class="rot">Revogada por</span> ' + ligadas(n.rev) + '</p>' : '';
  const rel = [['Alterada por', n.alt], ['Regulamentada por', n.reg], ['Revoga', n.revoga], ['Altera', n.altera], ['Regulamenta', n.regulamenta]]
    .filter(([, l]) => l.length);
  const total = rel.reduce((s, [, l]) => s + l.length, 0);
  const relacoes = total ? '<details class="norma-rel"><summary>Relações com outras normas (' + total + ')</summary><dl>' +
    rel.map(([rot, l]) => '<dt>' + rot + '</dt><dd>' + ligadas(l) + '</dd>').join('') + '</dl></details>' : '';
  const links = [
    n.dt === 'pdf' && n.doc ? '<a href="' + esc(n.doc) + '" target="_blank" rel="noopener">Abrir o PDF</a>' : '',
    n.dt === 'link' && n.doc && n.doc !== n.pla && n.doc !== n.dou ? '<a href="' + esc(n.doc) + '" target="_blank" rel="noopener">Abrir o texto</a>' : '',
    n.pla ? '<a href="' + esc(n.pla) + '" target="_blank" rel="noopener">Planalto</a>' : '',
    n.dou ? '<a href="' + esc(n.dou) + '" target="_blank" rel="noopener">Diário Oficial</a>' : '',
    n.u ? '<a href="' + esc(n.u) + '" target="_blank" rel="noopener">Ficha no MemóriaSPU</a>' : ''
  ].filter(Boolean).join('');
  return '<article class="norma cartao">' +
    '<div class="norma-topo"><h3>' + (n.u ? '<a href="' + esc(n.u) + '" target="_blank" rel="noopener">' + titulo + '</a>' : titulo) + '</h3>' +
      (n.sit ? '<span class="pilula ' + PILULA(n.sit) + '">' + esc(n.sit) + '</span>' : '') + '</div>' +
    (meta ? '<p class="norma-meta">' + meta + '</p>' : '') +
    (n.e ? '<p class="norma-ementa prosa">' + destacar(n.e, r) + '</p>' : '') +
    (peloResumo ? '<p class="norma-resumo" title="O resumo foi feito por inteligência artificial e ainda não foi revisado; por isso não é exibido.">Encontrada pelo resumo da norma</p>' : '') +
    assunto + revogadaPor + relacoes +
    (links ? '<div class="norma-links">' + links + '</div>' : '') +
    '</article>';
}
function desenharAtivos(nf) {
  const it = [];
  const tag = (k, v, txt) => it.push('<span class="etiqueta">' + esc(ROTULO[k]) + ': ' + esc(txt || v) +
    '<button type="button" data-tirar="' + k + '" data-v="' + esc(v) + '" aria-label="Retirar o filtro ' + esc(ROTULO[k]) + '">&times;</button></span>');
  for (const k of ['num', 'de', 'ate']) if (E[k]) tag(k, E[k]);
  for (const k of LISTAS) for (const v of E[k]) tag(k, v, k === 'ass' ? v.split(SEP).pop() : v);
  $('ativos').innerHTML = it.join('');
  $('limparFiltros').hidden = !nf;
  $('qtdFiltros').hidden = !nf; $('qtdFiltros').textContent = nf;
}

/* ---------- listas suspensas (Tipo, Assunto, Órgão, Palavra-chave) ---------- */
function fecharSuspensos(exceto) {
  document.querySelectorAll('.suspenso').forEach(s => {
    if (s === exceto) return;
    s.querySelector('.suspenso-painel').hidden = true;
    s.querySelector('.suspenso-botao').setAttribute('aria-expanded', 'false');
  });
}
function alternarSuspenso(s) {
  const painel = s.querySelector('.suspenso-painel'), abrir = painel.hidden;
  fecharSuspensos(s);
  painel.hidden = !abrir;
  s.querySelector('.suspenso-botao').setAttribute('aria-expanded', String(abrir));
  if (abrir) { preencherMarcas(s.dataset.lista); s.querySelector('.suspenso-filtro').focus(); }
}

/* ---------- estado no endereço da página (#q=…), para o link poder ser copiado ---------- */
const LISTAS = ['tipo', 'sit', 'ass', 'org', 'pal'];   // todos os de vários valores
const ano = v => /^\d{4}$/.test(v || '') ? v : '';
function lerEndereco() {
  let h = ''; try { h = location.hash.slice(1); } catch (e) { /* sem endereço legível */ }
  const p = new URLSearchParams(h);
  E.q = p.get('q') || '';
  E.campo = ['t', 'e', 'ass'].includes(p.get('c')) ? p.get('c') : '';
  E.num = (p.get('num') || '').replace(/\D/g, '').slice(0, 12);
  E.de = ano(p.get('de')); E.ate = ano(p.get('ate'));
  for (const k of LISTAS) E[k] = (p.get(k) || '').split('|').filter(Boolean);
  E.ord = p.get('ord') || '';
}
let enderecoTimer;
function gravarEndereco() {
  const p = new URLSearchParams();
  if (E.q) p.set('q', E.q);
  if (E.campo) p.set('c', E.campo);
  for (const k of ['num', 'de', 'ate', 'ord']) if (E[k]) p.set(k, E[k]);
  for (const k of LISTAS) if (E[k].length) p.set(k, E[k].join('|'));
  clearTimeout(enderecoTimer);
  enderecoTimer = setTimeout(() => {
    try { history.replaceState(null, '', p.toString() ? '#' + p.toString() : location.pathname + location.search); } catch (e) { /* sem endereço gravável */ }
  }, 250);
}
function campos() {                                  // põe o estado nos campos da tela
  $('q').value = E.q; $('num').value = E.num; $('de').value = E.de; $('ate').value = E.ate;
  document.querySelectorAll('input[name="campo"]').forEach(c => { c.checked = c.value === E.campo; });
}

/* ---------- eventos ---------- */
function mudou() { E.pag = 1; gravarEndereco(); render(); }
function limparFiltros() { E.num = E.de = E.ate = ''; LISTAS.forEach(k => { E[k] = []; }); campos(); mudou(); }
function ligar() {
  let qTimer;
  $('q').addEventListener('input', e => { clearTimeout(qTimer); E.q = e.target.value; qTimer = setTimeout(mudou, 90); });
  $('limparBusca').addEventListener('click', () => { E.q = ''; $('q').value = ''; $('q').focus(); mudou(); });
  $('form').addEventListener('submit', e => e.preventDefault());
  $('ordem').addEventListener('change', e => { E.ord = e.target.value; mudou(); });
  $('mais').addEventListener('click', () => { E.pag++; render(); });
  document.querySelectorAll('input[name="campo"]').forEach(c => c.addEventListener('change', () => { E.campo = c.value; mudou(); }));
  document.querySelectorAll('[data-marcas]').forEach(c => c.addEventListener('change', e => {
    const m = e.target.closest('[data-marca]'); if (!m) return;
    const k = m.dataset.marca;
    E[k] = m.checked ? [...new Set([...E[k], m.value])] : E[k].filter(v => v !== m.value);
    mudou();
  }));
  $('num').addEventListener('input', e => { E.num = e.target.value.replace(/\D/g, '').slice(0, 12); mudou(); });
  $('de').addEventListener('input', e => { E.de = ano(e.target.value); mudou(); });
  $('ate').addEventListener('input', e => { E.ate = ano(e.target.value); mudou(); });
  document.querySelectorAll('.suspenso').forEach(s => {
    s.querySelector('.suspenso-botao').addEventListener('click', () => alternarSuspenso(s));
    s.querySelector('.suspenso-filtro').addEventListener('input', e => { PROCURA[s.dataset.lista] = e.target.value; preencherMarcas(s.dataset.lista); });
    s.addEventListener('keydown', e => { if (e.key === 'Escape') { fecharSuspensos(); s.querySelector('.suspenso-botao').focus(); } });
  });
  $('limparFiltros').addEventListener('click', limparFiltros);
  $('filtrosAbre').addEventListener('click', () => {
    const aberto = document.body.classList.toggle('filtros-abertos');
    $('filtrosAbre').setAttribute('aria-expanded', String(aberto));
  });
  document.addEventListener('click', e => {
    const ass = e.target.closest('[data-ass]');
    if (ass) { if (!E.ass.includes(ass.dataset.ass)) E.ass.push(ass.dataset.ass); mudou(); $('form').scrollIntoView({behavior: 'smooth', block: 'start'}); return; }
    const tirar = e.target.closest('[data-tirar]');
    if (tirar) {
      const k = tirar.dataset.tirar;
      if (LISTAS.includes(k)) E[k] = E[k].filter(v => v !== tirar.dataset.v);
      else if (['num', 'de', 'ate'].includes(k)) E[k] = '';
      campos(); mudou(); return;
    }
    if (e.target.closest('[data-limpar-tudo]')) { limparFiltros(); return; }
    if (!e.target.closest('.suspenso')) fecharSuspensos();
  });
  window.addEventListener('hashchange', () => { lerEndereco(); campos(); render(); });
  const dlg = $('ajuda');
  $('ajudaAbre').addEventListener('click', () => dlg.showModal());
  $('ajudaFecha').addEventListener('click', () => dlg.close());
}

/* ---------- rodapé: de quando são os dados, e o lembrete da Situação dos dados ---------- */
function rodape(dados, sit) {
  const quando = texto(dados.gerado_em);
  const hora = /T(\d{2}:\d{2})/.exec(quando);
  let html = 'Dados da coleção Legislação e Normativos do <a href="https://memoria-spu.gestao.gov.br/">MemóriaSPU</a>' +
    (quando ? ', lidos em ' + esc(dataBR(quando.slice(0, 10))) + (hora ? ' às ' + esc(hora[1]) : '') : '') + '.';
  const pend = sit && sit.resumos ? (sit.resumos.sem || []).length : 0;
  const aConferir = sit && Array.isArray(sit.incoerencias) ? sit.incoerencias.reduce((s, i) => s + (i.normas || []).length, 0) : 0;
  const falhou = sit && sit.falha;
  html += ' <a href="' + esc(document.body.dataset.situacao || 'situacao.html') + '" class="situacao-link' + (falhou ? ' falha' : '') + '">Situação dos dados</a>';
  const notas = [falhou ? 'a última leitura falhou' : '', pend ? pend + ' sem resumo' : '', aConferir ? aConferir + ' pontos a conferir' : ''].filter(Boolean);
  if (notas.length) html += ' <span class="lembrete">(' + esc(notas.join(' · ')) + ')</span>';
  $('fonteDados').innerHTML = html;
}

/* ---------- início ---------- */
function iniciar() {
  const dados = window.SPU_NORMAS;
  if (!dados || dados.esquema !== 1 || !Array.isArray(dados.normas)) {
    $('carregando').textContent = 'Não foi possível carregar as normas. Recarregue a página.';
    return;
  }
  indexar(dados.normas);
  ligar();
  lerEndereco(); campos();
  rodape(dados, window.SPU_SITUACAO);
  $('carregando').remove(); $('pagina').hidden = false;
  render();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
