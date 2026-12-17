"""Rotina diária do SPU Normas: lê a coleção Legislação e Normativos do MemóriaSPU e grava os dados da página.

Uso (rodar com python3 -I):
    python3 -I ler_memoriaspu.py <pasta dados/>

Lê <pasta>/resumos.json (exportado à mão por exportar_resumos.py) e grava, na mesma pasta:
- normas.json e normas.js: as normas publicadas, no formato da página (o .js é o mesmo dado, para a
  página abrir também direto do disco, sem servidor);
- situacao.json e situacao.js: a "Situação dos dados": quando leu, normas sem resumo, dado incoerente
  no MemóriaSPU, falha na leitura.

Decisões de 17/12/2026 (sabatina, ver PROJETO.md): arquivo gerado por rotina diária (Q1), sem banco (Q4),
lembrete na ferramenta e aviso por e-mail quando algo muda (Q8).

Cuidados:
- Só lê a API pública, como visitante anônimo: a página mostra só o que o MemóriaSPU mostra a qualquer um.
- Poucos pedidos, espaçados, e só a endereços que existem: o MemóriaSPU (plugin Defender) bloqueia por
  minutos o endereço de rede que pede muitos arquivos inexistentes.
- Se a leitura falha ou vem incompleta, os dados anteriores ficam; só a situação registra a falha.
- Sem biblioteca externa: roda em qualquer Python 3.9+, inclusive na rotina do GitHub.
"""
import gzip
import hashlib
import html
import json
import os
import re
import sys
import time
import urllib.request
from datetime import datetime, timedelta, timezone

API = "https://memoria-spu.gestao.gov.br/wp-json/tainacan/v2/collection/382621/items"
POR_PAGINA = 96  # o máximo que a API entrega por pedido
PAUSA = 1.5      # segundos entre pedidos
AGENTE = "SPU-Normas/1.0 (rotina diaria de leitura da colecao publica)"
BRASILIA = timezone(timedelta(hours=-3))

# Números dos metadados na coleção 382621 (conferidos em 17/12/2026). Por número, não por nome: o nome
# muda (o Assunto virou "Assunto (Funções finalísticas)" em dezembro) e o número não.
META = {
    "tipo": 382677, "num": 385085, "sit": 382692, "pal": 13, "ass": 442178,
    "da": 441698, "dp": 441701, "dv": 441704, "pla": 441714, "dou": 441711,
    "org": 382664, "rev": 385122, "reg": 441766, "alt": 441773,
}


def pedir(paged):
    qs = (f"?perpage={POR_PAGINA}&paged={paged}&orderby=date&order=ASC"
          "&fetch_only=title,description,url,document,document_as_html,document_type"
          "&fetch_only_meta=" + ",".join(str(v) for v in META.values()))
    req = urllib.request.Request(API + qs, headers={"User-Agent": AGENTE, "Accept-Encoding": "gzip"})
    with urllib.request.urlopen(req, timeout=60) as r:
        corpo = r.read()
        if r.headers.get("Content-Encoding") == "gzip":
            corpo = gzip.decompress(corpo)
        return json.loads(corpo), int(r.headers.get("X-WP-Total", "0"))


def texto(v):
    """Texto limpo: sem marcação HTML, entidades resolvidas, espaços simples."""
    v = html.unescape(re.sub(r"<[^>]+>", " ", str(v or "")))
    return re.sub(r"\s+", " ", v).strip()


def endereco(v):
    v = str(v or "").strip()
    return v if re.match(r"^https?://", v, re.I) else ""


def termos_tax(m):
    """Valores de uma taxonomia: lista de nomes."""
    v = m.get("value") if m else None
    v = v if isinstance(v, list) else ([v] if v else [])
    return [texto(t.get("name")) for t in v if isinstance(t, dict) and t.get("name")]


def caminhos(m):
    """Assunto com a hierarquia: lista de caminhos, cada um uma lista de níveis."""
    v = m.get("value") if m else None
    v = v if isinstance(v, list) else ([v] if v else [])
    saida = []
    for t in v:
        if not isinstance(t, dict) or not t.get("name"):
            continue
        acima = [texto(p) for p in str(t.get("hierarchy_path") or "").split(">") if texto(p)]
        saida.append(acima + [texto(t["name"])])
    return saida


def ligacoes(m):
    v = m.get("value") if m else None
    v = v if isinstance(v, list) else ([v] if v else [])
    return [str(x) for x in v if str(x).isdigit()]


def documento(ficha):
    """(tipo, endereço) do documento da ficha: pdf anexado, link externo, ou nada."""
    if ficha.get("document_type") == "url":
        u = endereco(ficha.get("document"))
        return ("link", u) if u else ("", "")
    if ficha.get("document_type") == "attachment":
        achado = re.search(r'src="(https?://[^"]+\.pdf)"', ficha.get("document_as_html") or "", re.I)
        return ("pdf", html.unescape(achado.group(1))) if achado else ("", "")
    return ("", "")


def montar(fichas, resumos):
    normas = {}
    for f in fichas:
        md = {int(m.get("id", 0)): m for m in (f.get("metadata") or {}).values() if isinstance(m, dict)}
        g = lambda k: md.get(META[k])
        val = lambda k: (g(k) or {}).get("value")
        data = lambda k: val(k) if re.match(r"^\d{4}-\d{2}-\d{2}$", str(val(k) or "")) else ""
        dt, doc = documento(f)
        i = str(f["id"])
        normas[i] = {
            "id": i, "u": endereco(f.get("url")), "t": texto(f.get("title")), "e": texto(f.get("description")),
            "tipo": (termos_tax(g("tipo")) or [""])[0], "num": re.sub(r"\D", "", str(val("num") or "")),
            "sit": (termos_tax(g("sit")) or [""])[0], "org": termos_tax(g("org")), "pal": termos_tax(g("pal")),
            "ass": caminhos(g("ass")), "da": data("da"), "dp": data("dp"), "dv": data("dv"),
            "dou": endereco(val("dou")), "pla": endereco(val("pla")), "dt": dt, "doc": doc,
            "rev": ligacoes(g("rev")), "alt": ligacoes(g("alt")), "reg": ligacoes(g("reg")),
            "res": resumos.get(i, ""),
        }
    # Relação com ficha que não está publicada não aparece; fica contada na situação.
    soltas = []
    for n in normas.values():
        for k in ("rev", "alt", "reg"):
            fora = [x for x in n[k] if x not in normas]
            soltas += [{"id": n["id"], "t": n["t"], "campo": k, "para": x} for x in fora]
            n[k] = [x for x in n[k] if x in normas]
    return sorted(normas.values(), key=lambda n: (n["da"] or n["dp"], n["t"]), reverse=True), soltas


def conferir(normas, soltas, resumos_info):
    """Os avisos da página Situação dos dados."""
    curto = lambda n: {"id": n["id"], "t": n["t"], "u": n["u"]}
    sem_resumo = [curto(n) for n in normas if not n["res"]]
    rev_sem = [curto(n) for n in normas if n["sit"].lower().startswith("revogad") and not n["rev"]]
    rev_com = [curto(n) for n in normas if n["rev"] and not n["sit"].lower().startswith("revogad")]
    alt_sem = [curto(n) for n in normas if n["sit"].lower() == "vigente com alteração" and not n["alt"]]
    alt_com = [curto(n) for n in normas if n["alt"] and n["sit"].lower() == "vigente sem alteração"]
    sem_doc = [curto(n) for n in normas if not n["doc"]]
    return {
        "resumos": {"de": resumos_info.get("resumos_de", ""), "exportados_em": resumos_info.get("exportado_em", ""),
                    "com": len(normas) - len(sem_resumo), "sem": sem_resumo},
        "incoerencias": [
            {"chave": "revogada_sem_revogadora", "titulo": "Marcadas como revogadas, sem a norma que revogou (“Revogada por” vazio)", "normas": rev_sem},
            {"chave": "revogadora_sem_revogada", "titulo": "Com “Revogada por” preenchido, mas a situação não é “Revogada”", "normas": rev_com},
            {"chave": "alterada_sem_alteradora", "titulo": "Marcadas como “Vigente com alteração”, sem a norma que alterou (“Alterado por” vazio)", "normas": alt_sem},
            {"chave": "alteradora_sem_alterada", "titulo": "Com “Alterado por” preenchido, mas marcadas como “Vigente sem alteração”", "normas": alt_com},
            {"chave": "relacao_fora", "titulo": "Relação com uma ficha que não está publicada (a relação não aparece na busca)", "normas": soltas},
            {"chave": "sem_documento", "titulo": "Sem PDF nem link para o texto da norma", "normas": sem_doc},
        ],
    }


def gravar(pasta, nome, dado, variavel):
    """Grava .json e .js juntos, por arquivo temporário e troca: quem lê nunca pega pela metade."""
    corpo = json.dumps(dado, ensure_ascii=False, separators=(",", ":"))
    for ext, conteudo in (("json", corpo), ("js", f"window.{variavel}={corpo};\n")):
        destino = os.path.join(pasta, f"{nome}.{ext}")
        with open(destino + ".tmp", "w", encoding="utf-8") as f:
            f.write(conteudo)
        os.replace(destino + ".tmp", destino)


def assinatura(situacao):
    """Resumo do que importa nos avisos, para saber se algo mudou desde a leitura anterior."""
    chave = {"falha": bool(situacao.get("falha")), "sem_resumo": sorted(n["id"] for n in situacao["resumos"]["sem"]),
             "inc": {i["chave"]: sorted(str(n["id"]) + str(n.get("para", "")) for n in i["normas"]) for i in situacao["incoerencias"]}}
    return hashlib.sha256(json.dumps(chave, sort_keys=True).encode()).hexdigest()[:16]


def main(pasta):
    agora = datetime.now(BRASILIA).isoformat(timespec="minutes")
    with open(os.path.join(pasta, "resumos.json"), encoding="utf-8") as f:
        resumos_info = json.load(f)
    anterior = {}
    try:
        with open(os.path.join(pasta, "situacao.json"), encoding="utf-8") as f:
            anterior = json.load(f)
    except (OSError, ValueError):
        pass

    try:
        fichas, total, pagina = [], None, 1
        while True:
            dados, total = pedir(pagina)
            itens = dados.get("items", []) if isinstance(dados, dict) else []
            fichas += itens
            if len(itens) < POR_PAGINA or len(fichas) >= total:
                break
            pagina += 1
            time.sleep(PAUSA)
        if not total or len({f["id"] for f in fichas}) != total:
            raise RuntimeError(f"leitura incompleta: {len(fichas)} fichas de {total}")
        if anterior.get("total") and total < 0.8 * anterior["total"]:
            raise RuntimeError(f"a coleção caiu de {anterior['total']} para {total} normas; dados anteriores mantidos até alguém conferir")
    except Exception as erro:  # noqa: BLE001 - qualquer falha mantém os dados anteriores
        situacao = dict(anterior) if anterior else {"resumos": {"sem": []}, "incoerencias": []}
        situacao["falha"] = {"em": agora, "erro": str(erro)[:300]}
        situacao["assinatura"] = assinatura(situacao)
        gravar(pasta, "situacao", situacao, "SPU_SITUACAO")
        sinalizar(situacao, anterior)
        print("FALHA:", erro)
        return 1

    normas, soltas = montar(fichas, resumos_info.get("termos", {}))
    situacao = {"esquema": 1, "lido_em": agora, "total": len(normas), "falha": None}
    situacao.update(conferir(normas, soltas, resumos_info))
    situacao["assinatura"] = assinatura(situacao)
    gravar(pasta, "normas", {"esquema": 1, "gerado_em": agora, "fonte": API.split("/wp-json")[0], "total": len(normas), "normas": normas}, "SPU_NORMAS")
    gravar(pasta, "situacao", situacao, "SPU_SITUACAO")
    sinalizar(situacao, anterior)
    print(f"{len(normas)} normas; {situacao['resumos']['com']} com resumo; " +
          "; ".join(f"{len(i['normas'])} {i['chave']}" for i in situacao["incoerencias"]))
    return 0


def sinalizar(situacao, anterior):
    """Na rotina do GitHub, diz se os avisos mudaram: é o que decide abrir o aviso por e-mail."""
    mudou = situacao["assinatura"] != anterior.get("assinatura")
    saida = os.environ.get("GITHUB_OUTPUT")
    if saida:
        with open(saida, "a", encoding="utf-8") as f:
            f.write(f"avisos_mudaram={'sim' if mudou else 'nao'}\n")
    print("Avisos mudaram desde a leitura anterior:", "sim" if mudou else "não")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    sys.exit(main(sys.argv[1]))
