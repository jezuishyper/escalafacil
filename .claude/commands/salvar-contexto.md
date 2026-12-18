---
description: Atualiza os módulos de .claude/rules/ afetados e o docs/estado-atual.md com o que mudou na sessão, faz o commit na branch atual e avisa que já pode rodar /clear.
argument-hint: "[foco opcional, ex.: coberturas, regras do banco]"
allowed-tools: Bash(git status:*), Bash(git diff:*), Bash(git log:*), Bash(git branch:*), Bash(git rev-parse:*), Bash(git add:*), Bash(git commit:*), Read, Edit, Write, Grep, Glob
---
# Salvar o contexto da sessão

Foco pedido: $ARGUMENTS
(Se vier um foco, comece por ele e dê a ele mais detalhe; o resto só se mudou de verdade.)

## 1. Ver o que mudou
- Branch atual: `git branch --show-current`. **Se for a `main`, pare**: não edite nem faça commit; diga ao Jezuis que é preciso uma branch e pergunte o nome.
- A primeira linha de `docs/estado-atual.md` é `Última atualização: <hash>`. Veja o que mudou desde esse hash:
  - `git log --oneline <hash>..HEAD`
  - `git diff --stat <hash>..HEAD`
  - `git status` e `git diff`: o que ainda não tem commit.
- Junte com o que aconteceu na conversa e não está no git: o que rodou no dev ou no prod, PRs abertos ou juntados, decisões do Jezuis, pendências novas ou resolvidas.

## 2. Atualizar só o que foi afetado
- **Módulos de `.claude/rules/`:** só os da parte que mudou. Use o `paths:` de cada um e a tabela de módulos do `CLAUDE.md`.
  - Troque o que ficou velho, em vez de acrescentar ao lado. Apague o que deixou de valer.
  - Não repita o que já está em outro módulo ou no `CLAUDE.md`: aponte para lá.
  - Mantenha o `paths:` certo. Arquivo novo de uma parte entra no `paths` dela; parte nova = módulo novo com `paths` e uma linha na tabela de módulos do `CLAUDE.md`.
  - Caixa nova ou mudada: mapa compacto do `CLAUDE.md`, `.claude/rules/caixas.md` e `packages/tipos/src/index.ts` juntos.
- **`docs/estado-atual.md`, sempre.** É o único arquivo de estado. Atualize:
  - a primeira linha: `Última atualização: <hash>`, com o hash de `git rev-parse --short HEAD` antes do commit deste comando;
  - os ambientes (`main`, dev, prod), os PRs juntados e as pendências, em ordem;
  - as pendências resolvidas, que saem da lista.
- **Decisões novas** vão para a tabela de Decisões do `docs/estado-atual.md`, com data, motivo e fonte (PR, hash de commit ou doc). Sem fonte, escreva `[A confirmar]`.
- Escreva só o que existe de fato. Nunca ponha chave, senha, token, CPF ou telefone.
- Não mexa nas regras de trabalho do `CLAUDE.md` (GitHub, deploy, segredos): elas só mudam quando o Jezuis pede.

## 3. Commit e resumo
- Faça `git add` só dos arquivos de contexto que você mudou: `CLAUDE.md`, `.claude/rules/`, `docs/estado-atual.md`.
- Faça um commit na branch atual, com a mensagem `contexto: <o que mudou>` e o Co-Authored-By de costume.
- Nunca faça commit na `main` e nunca pule os hooks. Este comando não envia a branch nem abra ou junta PR.
- Responda com um resumo de **até 5 linhas**: quais arquivos mudaram e por quê, o hash do commit, e o aviso de que **já pode rodar `/clear`**.
