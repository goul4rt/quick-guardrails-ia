# 15. Olhos de fora: revisão e teste que não herdam o ponto cego do autor

O [doc 14](14-forca-de-teste.md) mede se a suíte verifica alguma coisa. Este trata de quem confere. O agente que escreveu o código revisa e testa o que sabe que fez, e com o histórico da sessão na mão a revisão herda as premissas da escrita: os dois concordam em estar errados. A saída não é revisar mais, é tirar contexto. Quem confere recebe **menos** do que o autor tinha.

Templates: [`auditor-de-testes.md`](../templates/.claude/agents/auditor-de-testes.md) · [`cliente-as-cegas.md`](../templates/.claude/agents/cliente-as-cegas.md) · [`mutantes.py`](../templates/scripts/mutantes.py)

> **Origem**: o fluxo de feature do bot e do painel do [doc 10](10-guardrails-alem-do-ci.md), depois de alguns meses de entregas com agentes. Tudo roda dentro da assinatura, sem serviço por token ([doc 09](09-custos.md)).

## Revisão de fora: só o diff e o objetivo

Com tudo commitado e **antes de subir o ambiente de teste**, dois subagentes em paralelo. Cada um recebe só `git diff origin/<base>...HEAD` e o objetivo da entrega em uma frase. Não recebe a conversa, o plano nem "o que eu já testei":

| Subagente | Confere | Devolve |
|---|---|---|
| Revisão de código (`code-review`, `/security-review` em mudança sensível) | O diff contra as regras do contrato ([doc 01](01-contexto-do-projeto.md)) e o objetivo | Achados por gravidade |
| [`auditor-de-testes`](../templates/.claude/agents/auditor-de-testes.md) | Cada comportamento novo contra um teste que o segura, com mutantes próprios | Achados por gravidade + `mortos/total` |

Achado grave ou médio dos dois é corrigido antes do passo seguinte; leve vai escrito no PR. A ordem importa: corrigir o código antes do teste manual sai mais barato do que descobrir no teste manual o que um leitor do diff acharia em dois minutos.

É o review duplo do [doc 06](06-fluxo-de-task.md) com uma regra a mais: **o revisor não recebe a conversa**. E o segundo papel mudou de "caçar over-engineering" para "auditar os testes", porque com o agente escrevendo código e teste é ali que mora o ciclo de auto-engano do [doc 14](14-forca-de-teste.md).

> **Gotcha**: `/security-review` recusa rodar fora de um repositório git, e subagente lançado de uma pasta que não é repo (a pasta-mãe de um workspace com vários repos) fica preso nela. Numa rodada real, seis revisores voltaram dizendo que a revisão de segurança não rodou. Rode da pasta do worktree, ou salve o diff num arquivo e passe o caminho.

## O auditor de testes

Ele não escreve teste: mapeia o diff em *comportamento* (decide, calcula, grava, apaga, nega acesso) e *fiação* (import, registro, texto, config), procura o teste que segura cada comportamento, confere a linha de base verde e roda os próprios mutantes. Commit antes é obrigatório, porque a restauração depende de uma árvore limpa.

**Mutação sem ferramenta.** Sem Stryker no projeto, a mutação no fim da mudança cabe num script curto ([`mutantes.py`](../templates/scripts/mutantes.py)): cada mutante é uma troca de texto exata, o script roda o teste mais estreito que cobre o arquivo e devolve o original ao disco sempre, num `finally`. Cinco a sete mutantes por arquivo que importa, escolhidos entre os que machucariam um usuário (a guarda invertida, o efeito colateral que some, o retorno vazio). Erro de import, de compilação ou timeout é **inconclusivo**, não morto: refaça o mutante.

O próprio script tem canário ([`test-mutantes.sh`](../scripts/test-mutantes.sh), [doc 11](11-teste-o-guardrail.md)), e ele se pagou na estreia: um mutante do mesmo tamanho, gravado no mesmo segundo, fazia o Python reaproveitar o `.pyc` do original. O mutante "sobrevivia" sem ter rodado, e o relatório acusaria um teste fraco que não era fraco. O script agora dá a cada gravação um `mtime` novo. Ferramenta de mutação que mente é pior que nenhuma, porque o sobrevivente falso manda escrever teste à toa e o morto falso esconde o buraco.

**Triagem de cada sobrevivente.** Primeiro a pergunta da equivalência: *existe alguma entrada para a qual este mutante devolve outro valor, grava outro estado ou manda outra mensagem?* Cada sobrevivente termina em exatamente um destes:

- **morto por teste novo**: com o mutante aplicado, escreva o menor teste que falha pelo motivo certo; restaure; veja passar; rode o mutante de novo e veja morrer;
- **equivalente**, com o argumento em uma linha (muitos equivalentes no mesmo arquivo sugerem código para simplificar);
- **decisão do usuário**: o comportamento certo é de produto, ou o teste seria frágil ou caro. Uma pergunta concreta.

Uma lista crua de sobreviventes, ou a oferta de "matar todos" sem a pergunta da equivalência, é relatório não triado.

Exemplo real, um diálogo de importação no painel: 7 mutantes, 6 mortos na primeira rodada. O sobrevivente era *o foco não volta ao campo depois do erro*. Não era equivalente (foco é observável) e estava sem proteção, porque nenhum teste olhava foco. Entrou `await waitFor(() => expect(input).toHaveFocus())`, e a nova rodada fechou em 7/7.

## Teste às cegas: o agente-cliente

Quem construiu a função testa o que sabe que construiu. O [`cliente-as-cegas`](../templates/.claude/agents/cliente-as-cegas.md) recebe o **texto de novidades** que o cliente leria e um objetivo em linguagem de cliente, nunca o diff. Só tem ferramentas de navegador, sem `Read`, `Grep` nem `Bash`: a lista de tools no frontmatter é a garantia de que ele está às cegas, não a instrução no prompt ([doc 04](04-guardrails-do-agente.md), o mesmo princípio do hook).

As regras que fazem dele um teste e não um passeio:

- Chega pelo menu, não por URL direta que a novidade não deu.
- Não contorna: se a interface não deixa, isso é o achado. API, console e editar a página estão fora.
- Confere onde o cliente confere (a mensagem publicada, o e-mail que chega), não na prévia.
- Faz um erro bobo de propósito (campo vazio, opção errada) e julga a mensagem de erro.
- Responde num formato fixo: `CONSEGUI | CONSEGUI COM TROPEÇO | NÃO CONSEGUI`, achados do pior ao mais leve com print, e `NÃO TESTADO:` obrigatório.

Se o texto de novidades não basta para o cliente achar a função, isso já é um achado de produto, e um que nenhum teste automático vê.

## Orçamento: uma rodada de cada

**Uma revisão de fora (código e testes, juntos) e um teste às cegas por entrega.** O ajuste que sai deles é conferido por teste automático e pelo uso do próprio autor, sem rodada nova. Sem esse teto a revisão vira loop: cada rodada acha algo leve, a entrega nunca fecha, e o custo de cada uma (minutos de máquina, cota da assinatura, atenção) se paga cada vez menos.

## O que este doc NÃO pede

- Revisor de fora em mudança de texto, tradução ou config: o fluxo pula esses passos.
- Agente-cliente em mudança sem efeito visível para o cliente.
- Trocar o teste manual do autor: o teste às cegas vem depois dele, não no lugar.

**Fonte**: fluxo de feature do bot e do painel do estudo de caso; o auditor é adaptado do agente `tdd-guardian` de [citypaul/.dotfiles](https://github.com/citypaul/.dotfiles) (MIT).
