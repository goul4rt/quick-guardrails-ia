#!/usr/bin/env python3
"""Mutação manual, sem ferramenta: o teste do teste no fim da mudança (docs 14 e 15).

Aplica cada mutante (uma troca de texto exata) no arquivo, roda o comando de teste
e diz se algum teste ficou vermelho. O original volta ao disco sempre, mesmo com erro
ou Ctrl-C.

Uso:
  python3 mutantes.py <arquivo> <mutantes.json> -- <comando de teste...>

mutantes.json é uma lista de [nome, trecho original, trecho mutado]:
  [["guarda invertida", "if (!ok)", "if (ok)"],
   ["sucesso não fecha o diálogo", "setOpen(false);", ""]]

Saída: KILLED, SURVIVED ou ?? (trecho não aparece exatamente uma vez) por mutante,
e `mortos/total`. Sai 0 só se todos morreram; 1 se algum sobreviveu ou não aplicou.

Rode com a árvore limpa (`git status --porcelain` vazio): a restauração usa o que
estava no disco, e o commit é a sua segunda rede. Guarde este script e o JSON fora
do repo (scratchpad), e rode com `python3 -I`.

KILLED só vale quando o teste caiu numa asserção. Erro de import, de compilação ou
timeout é inconclusivo: confira a última linha impressa e refaça o mutante.
"""
import json
import os
import subprocess
import sys
import time


def main(argv):
    if "--" not in argv or argv.index("--") != 3:
        print("uso: mutantes.py <arquivo> <mutantes.json> -- <comando de teste...>", file=sys.stderr)
        return 2
    alvo, lista = argv[1], argv[2]
    comando = argv[4:]
    mutantes = json.load(open(lista, encoding="utf-8"))
    original = open(alvo, encoding="utf-8").read()

    base = subprocess.run(comando, capture_output=True, text=True)
    if base.returncode != 0:
        print("linha de base vermelha: o comando de teste falha sem mutante nenhum", file=sys.stderr)
        print(ultima_linha(base), file=sys.stderr)
        return 2

    # Cada gravação ganha um mtime novo, 1 s depois da anterior. Sem isso, um mutante do
    # mesmo tamanho gravado no mesmo segundo engana cache por (mtime, tamanho): o .pyc do
    # Python roda o código antigo e o mutante "sobrevive" sem ter sido executado.
    relogio = [max(time.time(), os.stat(alvo).st_mtime)]

    def grava(texto):
        with open(alvo, "w", encoding="utf-8") as f:
            f.write(texto)
        relogio[0] += 1
        os.utime(alvo, (relogio[0], relogio[0]))

    mortos = 0
    try:
        for nome, de, para in mutantes:
            if original.count(de) != 1:
                print(f"??       {nome}: trecho não aparece exatamente uma vez")
                continue
            grava(original.replace(de, para))
            r = subprocess.run(comando, capture_output=True, text=True)
            if r.returncode != 0:
                mortos += 1
                print(f"KILLED   {nome}  ({ultima_linha(r)})")
            else:
                print(f"SURVIVED {nome}")
    finally:
        grava(original)

    print(f"{alvo}: {mortos}/{len(mutantes)}")
    return 0 if mortos == len(mutantes) else 1


def ultima_linha(r):
    linhas = [l for l in (r.stdout + r.stderr).splitlines() if l.strip()]
    return linhas[-1][:120] if linhas else "sem saída"


if __name__ == "__main__":
    sys.exit(main(sys.argv))
