---
paths:
  - "firestore.rules"
  - "storage.rules"
  - "firestore.indexes.json"
  - "tests/regras/**"
---
# Módulo: regras do banco (Firestore e Storage)

Carrega ao abrir `firestore.rules`, `storage.rules`, os índices ou os testes em `tests/regras/`.

## Acesso
- Regras do banco **negam tudo por padrão**. Acesso a loja = membro ativo com papel `dono` ou loja na lista.
- Papéis e listas de lojas **só o servidor grava**. Plano, status de assinatura, papéis, publicações, resumos, jornadas, coberturas e auditoria também.
- Uma loja com assinatura suspensa (ou cancelada) fica só em leitura (`lojaAtiva`); as outras seguem normais.
- Documentos (CPF e celular): só o dono e o gerente da loja leem e gravam. O supervisor e o papel leitura leem o cadastro, mas não o CPF nem o celular. O gerente de turno grava só os documentos das pessoas do turno dele, e **lê só os delas**, um por um (`allow get` com `leDocumentoDoMeuTurno`); a lista e a busca por CPF (`allow list`) são só do dono e do gerente da loja inteira. CPF repetido: função `conferirCpf`.
- Configuração: só o dono grava. Equipe: gerente, dono e supervisor (que não muda `consentimentoWhatsApp`).
- **Gerente de turno** (`turnosDoGerente`: `null` = loja inteira): cadastro só com o turno de antes e o de depois sendo dele (`pessoaDoMeuTurno`); linha só de pessoa do turno dele ou de folguista sem turno preferido, e cada dia que muda tem de ficar em turno dele ou, para pessoa dele, sem turno (`linhaDoMeuTurno`). O app faz a mesma conta em `apps/web/src/escala/gerente-de-turno.ts` (`possoGravar`); `gerente-de-turno.test.ts` confere as duas caso a caso. Mudou uma, mude a outra.
- `turnosPorLoja` e `turnosComGerente`: só o servidor grava. Turno pronto: só em rascunho, com o próprio nome, a hora do servidor e a versão atual da semana.
- Colaborador não se apaga (`allow delete: if false`): desligar = `ativo: false`, para manter o histórico.
- Semana: o navegador só cria e mexe em rascunho; publicar e reabrir só o servidor. Linha da semana grava com `versao` = vista + 1 (a regra só aceita se ninguém gravou antes).
- Storage: ninguém lê PDF direto; download só por link assinado da função `baixarPdf`.

## Campos aceitos (`keys().hasOnly`)
- Cada caixa que o navegador grava tem a lista de campos aceitos na regra. O app monta o objeto com a mesma lista, campo por campo, e **nunca espalha o documento lido** (`...doc`): o que vem da leitura traz o `id` e pode trazer outros campos, e um campo a mais faz o banco recusar a gravação inteira.
- Cadastro do colaborador: a lista de `colaboradorValido` é a mesma de `CAMPOS_DO_CADASTRO` em `apps/web/src/equipe/cadastro.ts`; um teste em `tests/regras/app-edicoes.test.ts` confere as duas. Mudou uma, mude a outra no mesmo commit.

## CPF nas regras
- A conta é a mesma de `packages/motor/src/cpf.ts` (as regras não importam código): só os 11 números, não pode ser uma das 10 sequências repetidas e os dígitos verificadores têm de bater. CPF é opcional (sem o campo, passa).
- As regras usam RE2: não há retrorreferência (`\1`), por isso as 10 sequências vão uma por uma. `s[0]`, `s[1:3]`, `int()` e `%` funcionam; `split('')` não.
- Um teste confere que regras e motor dão a mesma resposta em CPFs sorteados.

## Limite de contas
O Firestore recusa o pedido que passa de 1000 expressões. O pior caso (loja com 20 turnos, folguista sem turno, 7 dias mudados) deixa 89 sobrando em 29/12/2026. `gerente-de-turno-limite.test.ts` falha se a folga cair abaixo de 60: ao mexer em `linhaValida`, `celulaValida` ou nas funções do gerente de turno, rode-o. Contas repetidas por dia são as mais caras.

## Testes
- **Toda mudança nas regras do banco exige teste no emulador**: `npm test -w tests/regras` (sobe o emulador do Firestore e do Storage).
- `regras.test.ts` e `conflito.test.ts`: acesso por papel e loja, com `@firebase/rules-unit-testing` (`ambiente.ts` semeia duas empresas).
- `app-edicoes.test.ts`: os caminhos de edição do app (editar e desligar pessoa, escala, cobertura, loja) com a função real da tela, o documento lido do banco e as regras de verdade; as chamadas ao servidor rodam o código real das functions. Caminho de edição novo no app = teste novo aqui.
- `gerente-de-turno.test.ts`: um teste por caso da etapa C (gerente de turno, supervisor na Equipe, turno pronto).
- `duas-empresas.test.ts`: uma conta **ativa** em duas empresas (o dono de duas empresas, uma por CNPJ). A consulta do login acha as duas; o papel e a lista de lojas de uma empresa não valem na outra, nem com lojas de mesmo id; desligado ou com convite pendente numa empresa não vê nada dela.
- `auditoria-isolamento.test.ts` (frente 1) e `auditoria-gravacoes.test.ts` (frente 2): achados da auditoria antes do prod. Os blocos "ACHADO" passam hoje porque mostram o acesso ou a gravação errada; ao corrigir, inverta-os. Relatório em `docs/auditoria-pre-prod/relatorio.md`.
- O dia da linha aceita só `tipo`, `turnoId`, `manual` (booleano) e `setorId` (texto até 60: setor do dia do folguista): a marca `ferias` não entra (achado 2.1, PR #11; o servidor também tira a marca).
- Colaborador: `tipo` só `fixa` ou `folguista` (sem o campo, fixa).
- Configuração: `datasEspeciais` opcional, lista de até 60. As regras não percorrem itens de lista (como nos setores): o mínimo de 0 a 50, por dia da semana e por data, é conferido pelo app e pela importação. `minimoPorDia` fica dentro de cada setor (a lista `setores` já era até 50).
- PR #19:
  - Disponibilidade fechada ao navegador (1.3).
  - Cadastro com tipo e tamanho de cada campo; na configuração, `pacoteRegras` só muda pelo servidor, e a antecipação, os feriados e o histórico têm o tipo conferido (2.3).
  - Documento só de quem está na equipe (`existsAfter`, vale no mesmo lote); semana só com o id do dia em que ela começa (`semanaValida`: domingo desde 27/12/2026; antes, segunda; `segundaValida` ficou só para o `semanaDoHistorico`); `pacoteUsado` vazio no rascunho (2.6).
- Ainda vale:
  - a linha não confere se a pessoa existe e está ativa (por desenho: o servidor recusa ao publicar, achado 2.2);
  - o conteúdo de cada turno e dia da configuração não é conferido (as regras não fazem laço).
- Nos testes, nenhum CPF válido escrito no código: calcule com `digitosVerificadoresCpf` (`cpfDeTeste` em `ambiente.ts`).
