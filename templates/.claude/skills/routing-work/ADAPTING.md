# Como adaptar esta skill ao seu projeto

Este arquivo NÃO é carregado pelo agente: é o guia de quem copia o template. Depois de adaptar, o que roda é só o `SKILL.md`. Apague este arquivo da sua cópia se quiser.

## O que cada placeholder ⟨...⟩ vira

| Placeholder | Troque por | Exemplo (instância de origem: bot + painel web) |
|---|---|---|
| `⟨seus repos⟩` (na description) | Os nomes reais dos repos cobertos; é o que faz a skill disparar sozinha | "the Acme repos (acme-bot or acme-web / front-end)" |
| `⟨skill de debugging sistemático⟩` | A skill do seu pack, ou instrução inline se não tiver pack | `mattpocock-skills:diagnosing-bugs`; instrução inline se for trivial |
| `⟨brainstorm curto⟩` / `⟨stress-test da decisão⟩` | Suas skills de alinhamento e de questionamento adversarial | inline ("3 abordagens + trade-offs") → `mattpocock-skills:grilling` |
| `⟨review de código⟩` / `⟨auditor de testes⟩` / `⟨review⟩` | Os dois papéis da revisão de fora, o mesmo nome em todas as menções (doc 15 do guideline) | `code-review` (eixos Standards+Spec) + o agente `auditor-de-testes` do template |
| `⟨proibições do seu contexto⟩` | O que o SEU fluxo proíbe, com o porquê | "Nunca no checkout principal nem `git stash`: duas sessões no mesmo diretório trocaram o branch uma da outra e um commit engoliu arquivos alheios; todo trabalho em `.worktrees/<nome>`" (a versão anterior deste exemplo dizia o contrário, e o incidente a inverteu) |
| `⟨repo A/B⟩` + `⟨comandos do gate⟩` | O comando de "verde" real de cada repo, honesto | bot: `npm run lint` + `lang:check` + testes escopados vs master (~20 falhas pré-existentes); front: `tsc --noEmit` + `test:run` + `next build` |

## Regras de adaptação (a parte que importa)

0. **Confira se a skill vai disparar antes de adaptar.** Se as skills que os tiers citam só rodam digitadas pelo humano (`/comando`), o modelo não as invoca e o roteamento vira texto morto. Foi o que tirou esta skill da instância de origem: a sequência de feature foi para o `CLAUDE.md` da pasta-mãe, que toda sessão lê (doc 10 do guideline, "Quando a skill de roteamento não paga"). Se for o seu caso, use a tabela de tiers como seção do contrato em vez de skill.
1. **Não tem pack de skills? Não invente referência.** Onde o placeholder pede uma skill que você não tem, escreva a instrução inline ("liste 3 abordagens e os trade-offs antes de codar") ou corte a etapa. Skill que referencia skill inexistente quebra em runtime.
2. **Critérios de tier são observáveis, não subjetivos.** Ao mexer nos tiers, mantenha o teste "outra pessoa classificaria igual?". "1 arquivo, sem lógica nova" passa; "mudança simples" não.
3. **O desempate T2/T3 é a linha mais valiosa** ("se amanhã outra sessão precisar continuar, é T3"). Adapte o resto, preserve essa.
4. **Dono do contrato = quem define o dado.** Com 2+ repos, escolha UM como dono de schema/API e nunca relativize a regra 4, porque é ela que impede migração conflitante e deploy fora de ordem.
5. **Vocabulário do tracker**: se suas skills falam papéis canônicos (`needs-triage`, `ready-for-agent`, ...), mantenha um `triage-labels.md` no repo mapeando papel para label real, em vez de editar cada skill.
6. **Governança**: a skill vive **em todos os repos cobertos**, idêntica. Mudou? Muda em todos no mesmo dia, e só mude quando um caso real falhar no fluxo atual (a mesma regra de "teste falhando" de código).

## Por que a skill é assim (decisões de forma)

- **Model-invoked** (tem `description` com os gatilhos): ela precisa disparar sozinha no início de qualquer task. Se dependesse de você lembrar de invocá-la, seria guardrail de memória, não de processo.
- **Corpo todo referência, sem passos**: roteamento é consulta (classifique, siga a linha da tabela), não sequência. Tabelas flat são a forma certa.
- **"Cerimônia"** é a palavra-âncora da skill: todo o comportamento deriva de "cerimônia escala com o tamanho do trabalho". Se reescrever, preserve uma âncora equivalente.
- **A tabela de erros comuns é viva**: cada erro de roteamento que acontecer de verdade no seu time vira uma linha nela, o changelog dos seus modos de falha.
