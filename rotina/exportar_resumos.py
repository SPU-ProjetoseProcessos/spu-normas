"""Exporta os resumos de norma feitos por IA no Indexador para o SPU Normas.

Uso (rodar com python3 -I):
    python3 -I exportar_resumos.py <resumos_para_gravar.json> <normas_indexacao.csv> <saida/resumos.json>

Entradas:
- resumos_para_gravar.json: os 486 resumos de 08/12/2026, por documento_id do Indexador
  (Legislação e Normativos/Auditoria/resumos_ia_08dez2026/).
- normas_indexacao.csv: a exportação de 04/12/2026, que liga "ID no Indexador" a "ID no Memória SPU"
  (Legislação e Normativos/Exportação Demin (04dez2026)/).

Saída: para cada ficha do MemóriaSPU, as PALAVRAS do resumo, sem repetição e em ordem alfabética.
O texto do resumo não sai daqui: ele não foi revisado pela equipe, e a decisão de 17/12/2026 (Q6 da
sabatina) é buscar nele sem mostrá-lo. A lista de palavras serve à busca e não reconstitui a redação.

Decisão de 17/12/2026 (Q4): versão inicial sem banco. Por isso este arquivo é exportado à mão, quando
os resumos mudarem, e não lido do banco do Indexador pela rotina diária.
"""
import csv
import json
import re
import sys
import unicodedata
from datetime import date


def normalizar(texto):
    """Igual ao norm() da página: sem acento, minúsculas, "9.636" vira "9636", º e ª viram espaço."""
    t = unicodedata.normalize("NFD", texto or "")
    t = "".join(c for c in t if not unicodedata.combining(c)).lower()
    t = re.sub(r"(\d)\.(?=\d{3}\b)", r"\1", t)
    return re.sub(r"[º°ª]", " ", t)


def palavras(texto):
    return sorted({p for p in re.split(r"[^a-z0-9]+", normalizar(texto)) if len(p) > 1 or p.isdigit()})


def main(arq_resumos, arq_csv, arq_saida):
    with open(arq_resumos, encoding="utf-8") as f:
        pacote = json.load(f)
    with open(arq_csv, encoding="utf-8-sig") as f:
        ligacao = {l["ID no Indexador"]: l["ID no Memória SPU"].strip() for l in csv.DictReader(f)}

    termos, sem_ficha = {}, 0
    for r in pacote["resumos"]:
        item = ligacao.get(r["documento_id"], "")
        if not item.isdigit():
            sem_ficha += 1
            continue
        termos[item] = " ".join(palavras(r["resumo"]))

    saida = {
        "esquema": 1,
        "resumos_de": pacote.get("gerado_em", ""),
        "exportado_em": date.today().isoformat(),
        "observacao": "Palavras dos resumos de norma feitos por IA, não revisados pela equipe. O texto não é publicado.",
        "total": len(termos),
        "termos": termos,
    }
    with open(arq_saida, "w", encoding="utf-8") as f:
        json.dump(saida, f, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(termos)} fichas com resumo; {sem_ficha} resumos sem ficha no MemóriaSPU (ficaram de fora).")


if __name__ == "__main__":
    if len(sys.argv) != 4:
        sys.exit(__doc__)
    main(*sys.argv[1:])
