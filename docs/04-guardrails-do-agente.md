# 04. Guardrails do agente: restrição no harness, não no prompt

Pedir no prompt "nunca dê force push" é probabilístico: funciona até o dia em que não funciona. Hook de `PreToolUse` é **determinístico**: o comando é bloqueado antes de executar, sempre, independente do que o modelo "decidiu".

Templates: [`settings.json`](../templates/.claude/settings.json) · [`block-dangerous-git.sh`](../templates/.claude/hooks/block-dangerous-git.sh) · [`eslint-fix-edited.sh`](../templates/.claude/hooks/eslint-fix-edited.sh) · [`a11y-lint.mjs`](../templates/scripts/a11y-lint.mjs)

## Guardrails de time, não individuais

O `.claude/settings.json` e os hooks são **versionados no repo**. Todo dev (e todo agente) que clona herda os mesmos guardrails; não é configuração pessoal de quem "lembrou de instalar". O mesmo arquivo declara os plugins habilitados (`enabledPlugins`), fechando o pacote de onboarding.

## `PreToolUse`: bloquear git destrutivo

O hook recebe o comando Bash como JSON no stdin, compara com uma lista de padrões e, ao casar, sai com **código 2** + mensagem no stderr. O Claude Code cancela a execução e o agente vê o motivo.

Padrões bloqueados no template:

| Padrão | Protege contra |
|---|---|
| `push --force` / `push -f` / `--force-with-lease` | Reescrever histórico remoto |
| `reset --hard` | Descartar commits/estado local |
| `clean -f` / `-fd` | Apagar arquivos não rastreados |
| `branch -D` | Deletar branch não mergeada |
| `checkout .` / `restore .` | Descartar mudanças não commitadas |

**Decisão de calibragem: push total ou só force?** Duas variantes legítimas:

- **Bloquear todo `git push`** (variante do repo de origem): push vira ação exclusivamente humana. Máxima segurança; o agente prepara, o humano publica.
- **Bloquear só push forçado** (variante do template): o agente pode publicar branch de trabalho, mas nunca reescrever histórico. Menos fricção em fluxo com PRs.

A escolha depende de quanto o fluxo do time depende do agente abrir PRs sozinho. Note que `git checkout <branch>` (troca de branch) **não** é afetado: o padrão exige o `.` literal.

**A mensagem de bloqueio é parte do guardrail.** O stderr do `exit 2` é injetado de volta no modelo, e é o que decide entre o agente se corrigir ou entrar em loop tentando variações. Mensagem boa nomeia **o que casou** e **o que fazer** (o template inclui o padrão e o comando); "bloqueado" seco só informa que a porta está fechada, sem dizer onde fica a outra porta. A mesma regra vale para qualquer gate que o agente consome: diagnóstico reparável, não veredito binário.

**Fail-open por dentro, fail-closed na regra.** Erro *interno* do hook (`jq` ausente, JSON inesperado) sai 0, porque guardrail quebrado não pode brickar o agente inteiro. Mas regra **casada** nunca é pulável: não existe flag de bypass no hook. Quem garante que os dois lados continuam verdadeiros é o canário ([doc 11](11-teste-o-guardrail.md)): must-pass pega o hook que passou a gritar à toa; must-block com exit code estrito pega o hook que quebrou e "passa" tudo.

## Além do git: baixar-e-executar

A mesma mecânica de hook serve para a segunda família de comandos destrutivos: código remoto executado sem revisão. A regra óbvia (`curl | bash`) é a que menos importa. O que pega são as variantes que um matcher ingênuo deixa passar (padrões observados em política pública de guardrail de agente, reimplementáveis em poucas linhas de regex):

| Padrão | Exemplo que escapa do `curl \| bash` |
|---|---|
| Fetch remoto por substituição | `bash -c "$(curl -s https://...)"` |
| Download-depois-executa | `curl -o x.sh https://... && chmod +x x.sh && ./x.sh` |
| Execução ofuscada | `echo <base64> \| base64 -d \| sh` |

Duas ressalvas antes de adotar. Primeiro, calibre para o seu fluxo: instalador legítimo via curl é rotina em muitos setups, e a variante `require_approval` (avisar e pedir confirmação) pode caber melhor que bloqueio seco. Segundo, **extraia as ideias e escreva o seu hook auditável**: instalar um plugin de guardrail de terceiro, pouco auditado, que intercepta todo Bash/Read/Edit/Write, é ele próprio o risco de supply chain que ele diz mitigar.

## O que o hook não é: fronteira de segurança

Hook de harness é proteção determinística contra **acidente**: o agente confuso, o padrão perigoso no caminho feliz. Não é proteção contra **adversário**, porque roda no mesmo processo que o agente controla, e um prompt injection bem-sucedido pode simplesmente compor o comando de um jeito que o regex não casa. As superfícies que o hook não cobre valem nomear: a *definição* de uma tool MCP e os arquivos de memória/`CLAUDE.md` são input não-confiável (tool poisoning e memory poisoning, instrução maliciosa persistida onde o agente lê toda sessão). Quem precisa de fronteira real contra adversário precisa de contenção **fora do controle do agente**: sandbox, allowlist de rede, credencial de menor privilégio. O hook é a primeira camada, barata e sempre presente, não a última.

## `PostToolUse`: auto-fix de lint no arquivo editado

O segundo hook roda ESLint `--fix` **só no arquivo que acabou de ser editado** (`Edit|Write`). As propriedades que fazem dele um bom hook valem como checklist para qualquer hook de `PostToolUse`:

1. **Rápido**: um arquivo, nunca o projeto inteiro.
2. **Nunca bloqueia**: `exit 0` sempre; o que o `--fix` não resolve fica para o gate.
3. **Silencioso**: output descartado, para não poluir o contexto do agente.
4. **Degrada bem**: sem `jq`, sem o arquivo (deletado/renomeado), fora de `.ts/.tsx`, sai quieto. `--no-install`: usa o ESLint do projeto, nunca baixa nada.
5. **Se um dia reportar algo, que seja no stderr**: stdout de hook vai para o debug log; **só o stderr chega ao agente**. Um hook de gate que imprime as violações em stdout entrega o alarme sem o diagnóstico, e o agente sabe que falhou sem saber o quê.

## Quando o hook do agente vira pre-commit: lint só nas linhas do commit

O verificador de acessibilidade do painel do estudo de caso nasceu como `PostToolUse`: a cada edição de `.jsx`/`.tsx`, rodava o `eslint-plugin-jsx-a11y` e devolvia ao modelo só os erros das linhas mudadas. Uma semana depois virou **pre-commit** ([template](../templates/scripts/a11y-lint.mjs)), por dois motivos que valem para qualquer checagem que *barra* em vez de *corrigir*:

- **Pega também quem não é o agente.** Edição feita no editor, por outra ferramenta ou por um humano passa pelo commit; pelo `PostToolUse`, não.
- **Roda uma vez por commit, não a cada edição.** Mais leve, e o agente recebe a lista inteira num ponto em que faz sentido corrigir, em vez de um alarme a cada arquivo meio escrito.

O `PostToolUse` continua certo para o que **corrige** sozinho e nunca barra (o `--fix` acima). O que barra vai para o git, onde vale para humano e agente.

Três decisões do template que valem para qualquer gate novo num repo com dívida:

1. **Só as linhas que o commit muda.** Problema antigo do arquivo não barra, então o gate liga hoje, sem o PR de zerar a dívida do [doc 02](02-gate-de-ci.md). É o mesmo recorte da cobertura no diff do [doc 14](14-forca-de-teste.md), e cada arquivo tocado fica um pouco melhor.
2. **Ferramenta fora do projeto, com versões pinadas.** O ESLint e o plugin ficam num cache em `~/.cache`, instalados uma vez nas versões do script. O gate de acessibilidade não quebra quando o lint do framework quebra num upgrade (no estudo de caso, o do painel estava quebrado desde uma major do framework), e não entra no `package.json` de ninguém.
3. **Falha da instalação avisa alto e deixa passar.** Sem rede, o commit sai com "acessibilidade NÃO conferida neste commit" no terminal: limite visível, não silencioso ([doc 10](10-guardrails-alem-do-ci.md)).

E a regra que acompanha no contrato: **silenciar a ferramenta não conta como correção.** `aria-label` genérico, `aria-hidden` para esconder e `eslint-disable` passam no gate e pioram a página. É a cláusula anti-cosmética do [doc 01](01-contexto-do-projeto.md) com os nomes das válvulas desta ferramenta. Nenhuma ferramenta prova conformidade com WCAG: teclado e leitor de tela continuam sendo teste humano.

## Limitação conhecida: falso positivo por substring

O matching é **substring ingênua sobre o comando inteiro**: não parseia se é de fato uma invocação de git. Caso real: um `git commit` foi bloqueado porque a **mensagem do commit** citava "reset --hard" como texto descritivo (documentação de... guardrails).

Trade-offs de conviver com isso:

- É o lado certo do erro: falso positivo custa uma reformulação; falso negativo custa histórico perdido.
- Contorno simples: não citar os padrões literais em mensagens de commit/heredocs (parafrasear).
- A alternativa (parsear shell de verdade) não paga o custo: o hook deixaria de ser 25 linhas auditáveis de bash.

O ponto meta: **todo guardrail simples tem falsos positivos; documente-os em vez de sofisticar o guardrail.**

**Fonte**: entrega E5 do estudo de caso ([doc 07](07-licoes-aprendidas.md)) + calibragem da variante force-only num segundo ecossistema (bot + painel web).
