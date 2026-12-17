# Legislação e normativos – MemóriaSPU (protótipo)

Protótipo de como ficaria a busca nas normas da coleção **Legislação e normativos** como parte do
[MemóriaSPU](https://memoria-spu.gestao.gov.br/), no visual do próprio site: a página inicial
(`index.html`), a página da coleção com busca enquanto se digita, filtros e relações entre normas
(`legislacao.html`) e a situação dos dados (`situacao.html`).

Página: https://spu-projetoseprocessos.github.io/spu-normas/

O repositório se chamava SPU Normas; o nome saiu da interface em 17/12/2026.

## Como funciona

- Uma rotina diária (`.github/workflows/rotina.yml`, às 6h de Brasília) lê a API pública do MemóriaSPU com
  `rotina/ler_memoriaspu.py` e grava `dados/normas.json` e `dados/situacao.json` (com os `.js` gêmeos, que a
  página usa). Só entra o que o MemóriaSPU mostra a qualquer visitante.
- A página roda inteira no navegador, sem servidor e sem banco de dados.
- A busca também usa as palavras de um resumo de cada norma feito por inteligência artificial, ainda não
  revisado (`dados/resumos.json`, exportado à mão com `rotina/exportar_resumos.py`). O texto do resumo não é
  publicado.
- A página **Situação dos dados** mostra as normas sem resumo e os campos que se contradizem no MemóriaSPU.
  Quando isso muda, a rotina abre um aviso (issue) neste repositório.

## Rodar a leitura à mão

```
python3 -I rotina/ler_memoriaspu.py dados
```

Ou pelo botão **Run workflow** na aba Actions.

---

Desenvolvido por CGGES — Escritório de Processos · Secretaria do Patrimônio da União
