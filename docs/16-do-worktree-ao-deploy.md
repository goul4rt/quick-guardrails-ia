# 16. Do worktree ao deploy: isolamento, ambiente descartável e o depois do merge

O gate ([doc 02](02-gate-de-ci.md)) cobre o meio do caminho: do PR aberto ao merge. Este doc cobre as pontas que ficam fora dele, onde as perdas reais do estudo de caso aconteceram: antes do commit (sessões pisando no mesmo checkout, agente testando contra o banco errado) e depois do merge (deploy "verde" que não estava no ar, erro novo que ninguém foi olhar).

> **Origem**: o mesmo ecossistema bot + painel do [doc 10](10-guardrails-alem-do-ci.md), com várias sessões e agentes trabalhando em paralelo. Cada regra abaixo tem um incidente atrás.

## Um worktree por tarefa, nunca `git stash`

Num dia de trabalho normal, o checkout principal do bot trocou de branch e recebeu dois commits **durante** uma sessão, vindos de outra sessão no mesmo diretório. Um desses commits engoliu arquivos novos que estavam soltos na árvore e não eram dele. `git stash pop`, o reflexo para "guardar e voltar", tem a versão silenciosa do mesmo problema: traz de volta um stash antigo sem relação com o trabalho atual.

A regra que ficou no contrato dos dois repos: **todo trabalho num worktree** (`<repo>/.worktrees/<nome>`), nunca no checkout principal, e **nunca `git stash`**. Ela inverte uma recomendação anterior deste guideline ("sem worktrees paralelos, isolamento pela partição de tickets"), que valia enquanto havia uma sessão por vez.

O custo do worktree é o `node_modules`, e as armadilhas estão em volta dele:

- **Clone em vez de install** quando o lockfile é igual ao de uma pasta que já tem as dependências: `cp -cR` no APFS (macOS), `cp -R --reflink=auto` em btrfs/xfs. Os blocos são divididos com a origem, e o worktree quase não ocupa disco nem tempo.
- **`node_modules` que é symlink**: `cp -R` copia o link, e o `generate` do ORM passa a escrever no client compartilhado de outro worktree. Rode `readlink` antes e copie do alvo real.
- **Worktree velho polui o gate**: lint, typecheck e test runner que varrem o repo inteiro pegam `.worktrees/`. Ponha a pasta no `.gitignore` e no ignore de cada ferramenta.
- **A sessão num worktree também lê o `.claude/skills` do checkout principal.** Skill velha ou estranha aparecendo é sinal de checkout principal desatualizado.
- **Limpeza só apaga o que está salvo**: o script de limpeza remove só o worktree cujo branch já está no remoto (`git branch -r --contains <ponta>`), e roda em modo de simulação por padrão.

O hook do [doc 04](04-guardrails-do-agente.md) pode ganhar `git stash` na lista de padrões, se o time quiser a regra no nível 1 em vez do contrato.

## Ambiente de teste descartável, num comando

Em projeto de uma pessoa é comum o `.env` local apontar para produção. Aí "rodar local para testar" é testar em produção. A saída é um script com dois verbos:

- **`up`** sobe banco e cache descartáveis em portas próprias, a aplicação com credenciais de uma conta de teste, e imprime onde abrir;
- **`down`** derruba tudo e apaga o que pesa (containers, build). Roda **sempre** no fim, inclusive quando o teste falhou.

A receita manual equivalente tinha uns quinze passos, e cada sessão reaprendia as mesmas armadilhas. Com o script, as armadilhas viram código.

Três regras de uso que vieram de incidente:

- **Banco só o de teste.** Com o ambiente de teste fora do ar, um agente rodou um `EXPLAIN` com tabela temporária (`BEGIN … ROLLBACK`) no Postgres de *outro projeto* da mesma máquina. Não sobrou nada, mas era o banco de outro projeto, usado sem perguntar. Fora do ar, o relatório diz "não verificado" e quem coordena confere; nunca outro container.
- **SQL e chave de cache escritos por agente nunca rodaram** até rodarem no ambiente de teste. Subagente que não toca banco entrega query plausível, e plausível não é testado.
- **O custo está em volta, não no navegador.** Teste de verdade abre o navegador e clica, e isso não se troca por script. O que se corta é o desperdício: build de produção em vez de dev server quando o teste passa por muitas páginas; regressão em lote (centenas de registros exportados) por script, com o navegador numa amostra por formato; subir só na hora e derrubar logo.

## Vários agentes na mesma entrega

Paralelismo de agentes funciona com as regras do [doc 10](10-guardrails-alem-do-ci.md) (dono do contrato, ordem contrato → provedor → consumidor) e mais estas, todas de entregas reais:

- **Contrato fechado antes de paralelizar.** O agente que precisar mudá-lo para e avisa, em vez de ajustar do lado dele.
- **O pedido a cada agente leva o caso de uso de cada decisão e a lista de segurança do projeto** (ex.: "toda rota que grava permissão confere todas as permissões que ficam na config", "log sem texto escrito por usuário", "dado novo de usuário com retenção definida"). O agente não tem o contexto da conversa em que essas regras nasceram.
- **Trava para comando pesado.** Cinco agentes em paralelo, cada um rodando typecheck e suíte de testes ao mesmo tempo, levaram a carga da máquina a 200 em 10 núcleos e a memória livre a 90 MB. Resolveu uma trava única, dita no pedido de cada agente desde o início: `lockf -t 3600 <trava> <comando>` no macOS, `flock <trava> <comando>` no Linux (as duas soltam a trava se o processo morrer). Suíte inteira uma vez por agente, no fim.
- **Dois branches no mesmo módulo: empilhe**, em vez de resolver o conflito na junção.
- **Junção** só depois do aviso de fim do agente, e com a ponta do branch ancestral da integração (`git merge-base --is-ancestor <branch> HEAD`). A cada junção, typecheck e a suíte da área: conflito que o git não acusa aparece aí.
- **Verde vale para a ponta em que rodou.** Entrou commit depois, rode de novo.
- **PR empilhado no GitHub**: depois do merge do PR de baixo, o GitHub reescreve os commits do de cima (mesma árvore, outro sha), e o merge pelo sha antigo falha com "head branch was modified", parecendo outra sessão mexendo no branch. Confira `git diff <sha antigo> <sha novo>` vazio e mescle com o sha novo.

## "Está no ar" só com o deploy conferido

Run verde do workflow de deploy não prova o que está rodando. No estudo de caso, um verificador pós-deploy julgava o deploy do bot 30 minutos depois, contando exceções no projeto de analytics, e revertia sozinho se o número subisse. O filtro não separava a origem do erro: foi escrito quando só o bot mandava exceções. Quando o painel passou a mandar exceções para o mesmo projeto, o verificador reverteu **dois deploys bons no mesmo dia**, por erros do painel. O run do deploy ficou verde nos dois casos, e o servidor ficou num commit antigo.

Duas regras saíram daí:

- **Confira o commit no servidor** (`git rev-parse HEAD` lá, ou o endpoint de versão da aplicação) e o log do verificador antes de dizer "está no ar". É o "verifica pelo run, não pelo YAML" do [CHECKLIST](../CHECKLIST.md) levado até o fim da linha.
- **Rollback automático é guardrail e precisa de canário** ([doc 11](11-teste-o-guardrail.md)): um caso que deve reprovar (erro do próprio serviço) e um que deve passar (erro de outro serviço no mesmo projeto de telemetria).

E um caso vizinho: com o Actions sem billing, job "not started" não é erro de código. Nada a corrigir no repo; o deploy sai pelo caminho manual documentado até a cota voltar ([doc 09](09-custos.md)).

## Olhar depois: uma a duas horas após o deploy

Um passo fixo do fluxo, não uma ação de quando alguém reclama: uma a duas horas depois do deploy, analytics e logs **filtrados pela área mexida**. Erro novo ali é da entrega até prova em contrário. A janela é curta de propósito: longe o bastante para ter tráfego real, perto o bastante para o contexto da mudança ainda estar na cabeça (e no worktree).

## Arquivo fora do git não tem desfazer

`jq '…' f > f.tmp ; mv f.tmp f`: o `jq` falhou, o `;` rodou o `mv` mesmo assim, e a config local do agente (fora do git, umas 30 permissões acumuladas em meses) virou um arquivo vazio. A única cópia era de meses antes.

Em arquivo não versionado: cópia para o scratchpad antes; gravar em temporário, validar e só então mover, com `&&`. Melhor ainda: ler e gravar no mesmo script, que não escreve nada se a leitura falhar.

**Fonte**: incidentes e regras do bot e do painel do estudo de caso, registrados no contrato dos dois repos e na memória do agente; a regra do [doc 10](10-guardrails-alem-do-ci.md) ("memória que falha duas vezes sobe de nível") levou a maioria deles do nível 6 ao 4.
