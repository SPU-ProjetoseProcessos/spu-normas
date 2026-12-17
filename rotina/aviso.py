"""Texto do aviso que a rotina do GitHub abre quando a Situação dos dados muda (decisão Q8, 17/12/2026).

Uso (rodar com python3 -I):
    python3 -I aviso.py <dados/situacao.json> <endereço da página publicada>

Imprime o corpo do aviso, em Markdown. O GitHub manda o aviso por e-mail a quem acompanha o repositório.
"""
import json
import sys


def main(arquivo, endereco):
    with open(arquivo, encoding="utf-8") as f:
        s = json.load(f)
    linhas = []
    if s.get("falha"):
        linhas += [f"**A leitura do MemóriaSPU falhou** em {s['falha'].get('em', '?')}: {s['falha'].get('erro', '')}",
                   "", "A busca continua com os dados da última leitura que deu certo.", ""]
    r = s.get("resumos", {})
    sem = len(r.get("sem", []))
    linhas += [f"- Última leitura completa: {s.get('lido_em', '?')}, com {s.get('total', '?')} normas.",
               f"- Normas sem resumo: {sem}" + (" (gerar no Indexador e exportar com `rotina/exportar_resumos.py`)" if sem else "")]
    for i in s.get("incoerencias", []):
        if i.get("normas"):
            linhas.append(f"- {i['titulo']}: {len(i['normas'])}")
    linhas += ["", f"Detalhe, com a lista das normas: {endereco.rstrip('/')}/situacao.html",
               "", "Aviso aberto pela rotina diária do SPU Normas porque algo mudou desde a leitura anterior. Pode fechar depois de ler."]
    print("\n".join(linhas))


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(*sys.argv[1:])
