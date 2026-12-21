---
paths:
  - "apps/web/**"
---
# Módulo: app web (`apps/web/`)

Carrega ao abrir qualquer arquivo do app. Vite + TypeScript, sem framework; telas portadas do legado.

## Visual e telas
Manter a identidade do legado: cores `--pine #063729`, `--pine2 #0E4636`, `--lime #8EEB5B`, `--off #DDF8CB`, `--bg #F6F8F6`, `--line #DDE5E0`, `--warn #FFE6D1`, `--warnInk #5E2503`; fontes Plus Jakarta Sans (texto) e Urbanist 800 (títulos); logo de barras do legado.
- Mobile first. Toda tela com estados vazio, carregando, erro e sucesso. Textos simples, sem jargão.
- O Escaleto **explica**; quem decide se algo está certo é o motor. A IA (fase 2) nunca grava sozinha.
- App web com todas as telas: Escala (grade por setor, Escaleto, montar, corrigir com antes e depois, publicar, reabrir), Equipe (cadastro, CPF à parte, importação CSV/XLSX), Loja (horários, turnos, setores e mínimos, feriados), Empresa (pessoas e acessos por convite, lojas, modo de equipe, grupos), Coberturas, Férias, Histórico e Painel do dono. Mobile first.
- Tela Loja: cada turno tem um **código** curto próprio (até 3 letras ou números, único na loja), separado do nome: sugerido pelo nome enquanto não é editado e conferido antes de salvar (`src/loja/codigo-turno.ts`). Aparece nos quadradinhos da escala e a importação acha o turno primeiro pelo código, depois pelo nome; texto que serve para dois turnos recusa a linha (`acharTurno` em `src/equipe/importacao.ts`). Embaixo de cada turno, "Saída para a pausa (opcional)" e "Volta da pausa" (`src/loja/hora-da-pausa.ts`): grava a saída em `pausaInicio`; a volta acerta a `pausaMin`; saída vazia tira o campo; o Salvar recusa pausa fora do turno. Com a hora, a Escala (legendas, celular, painel do dia, mensagem), a Equipe e a prévia de atualizar mostram "09:36 às 13:00 e 15:00 às 20:00" (`horarioDoTurno`); a importação da aba Loja não traz a hora da pausa e mantém a que o turno reconhecido já tinha. O horário de funcionamento tem "Mesmo horário todos os dias", que preenche os dias abertos (`src/loja/horario-loja.ts`); os dados continuam os 7 dias de `dias`.
- **Importar configuração** (tela Loja, dono e supervisor): a aba "Loja" da planilha traz horário (linha "Todos os dias" + Segunda a Domingo, coluna Fechado), de 1 a 4 turnos (Código, Nome, Entrada, Saída, Pausa (min)) e setores (Setor, Mínimo, Tipo de mínimo); parte que não vier fica como está. Confere antes (códigos únicos, limite diário da fase e pausa da CLT pelo `conferirTurno` do motor, horas válidas), mostra a prévia (novo, alterado, igual, arquivado, volta; setor sai, fica ou muda) e só grava ao confirmar, pelo mesmo `configParaSalvar` do "Salvar mudanças". Turno é reconhecido pelo código e depois pelo nome (também entre os arquivados, que voltam com o mesmo id); turno fora da planilha vai para os arquivados; setor fora da planilha sai só se ninguém estiver nele (não há setor arquivado: com pessoas, fica). Tudo em `src/loja/importar-config.ts`.
- **Mínimos em dias atípicos** (tela Loja, `src/loja/minimos-do-dia.ts`): em cada setor, "Mínimo por dia da semana" (7 campos, em branco = o mínimo; sem nenhum, o campo `minimoPorDia` sai) e a seção "Datas especiais" (data, nome, mínimo por setor; em branco = regra normal; apagar com confirmação; até 60; sem nenhuma, o campo `datasEspeciais` sai). A importação da aba Loja lê as colunas Seg a Dom na parte SETORES (coluna ausente = o dia fica como está) e a parte DATAS ESPECIAIS (Data | Nome | Setor | Mínimo, uma linha por data e setor; com a parte, ela é a lista inteira; sem ela, ficam como estão). A Escala mostra o nome da data no cabeçalho do dia e o mínimo que muda ao lado do setor; o Escaleto (`explicarFaltas`, com os `dias` do motor) diz na falta o mínimo do dia e o nome da data especial. Nas datas, o nome do setor vem inteiro (lista: nome à esquerda, campo à direita; quebra a linha, nunca reticências). Datas fora do formato no banco: `datasDaConfig` as trata como nenhuma.
- **Planilha modelo** (`src/equipe/modelo-planilha.ts`): uma planilha com as abas Loja (já com a configuração da loja), Equipe e Como preencher; "Baixar modelo (XLSX)" na importação da Equipe. Na aba Equipe, Setor e Turno são listas que apontam para as faixas da aba Loja (`POSICOES`) e Sexo é M/F; a biblioteca não grava listas, então `arquivoDoModelo` abre o zip e põe as `dataValidations` no XML da aba. `docs/piloto/modelo-importacao.xlsx` é a versão em branco (`npm run modelo:importacao -w apps/web`, que roda os .ts com `scripts/resolver-ts.mjs`).
- **Folguista** (Equipe: campo Tipo; planilha: coluna Tipo, vazia = fica como está, pessoa nova = fixa): grupo "Folguistas (Extra)" na Equipe, na grade da Escala e no PDF; dia sem escala mostra "—" (não é folga). Sugestões para uma falta em `src/escala/quem-cobre.ts`, em ordem: equipe fixa do setor (direto, depois trocando a folga), outra loja do grupo (modo compartilhada, link para Coberturas) e por último os folguistas (primeiro quem prefere o setor), escalados só no dia da falta com o `setorId` da falta.
- Faixa de cima da Escala: o primeiro item do Escaleto e o resto pelo `eMais` (`src/escaleto/escaleto.ts`), que diz o que são: "e mais 3 faltas", "e mais 1 problema", "e mais 2 faltas e 1 problema".
- Dia fechado sem ninguém e sem falta: coluna estreita na grade do computador, com o nome do feriado e "fechada" à mostra (quebra com hífen; nunca escondido). No celular, o dia mostra "Natal. Loja fechada.".
- Semana publicada guarda o retrato da configuração e não muda mais. Reabrir mantém os horários guardados (e as datas especiais guardadas: `configComRetrato` do motor); "Atualizar para a configuração de hoje" é um botão à parte (traz turnos, horários, mínimos e datas especiais), com prévia (`oQueMudou` em `src/escala/atualizacao.ts`, que lista também o mínimo por dia da semana e as datas especiais da semana).

## Gravações do app
- O app só grava o que as regras deixam o navegador gravar (ver o mapa no `CLAUDE.md`); o resto vai por função do servidor (`src/dados/funcoes.ts`).
- **Nunca espalhar o documento lido numa gravação** (`...doc`): montar o objeto campo por campo, com a lista que as regras aceitam. As funções `observar*` devolvem o documento com o `id` junto (e o banco pode ter campos antigos), e o banco recusa qualquer campo fora da lista. Onde:
  - Cadastro, Editar e Desligar: `src/equipe/cadastro.ts` (`cadastroParaGravar`, lista `CAMPOS_DO_CADASTRO`).
  - Atualizar pela planilha: `src/equipe/importacao.ts` (`cadastroAtualizado`).
  - Configuração da loja: `src/loja/salvar-config.ts` (`configParaGravar`, lista `CAMPOS_DA_CONFIG`); `salvarConfig` (`src/dados/lojas.ts`) sempre passa por ela.
  - Trava de compilação: a lista com `Exclude` (como no cadastro) e, ao montar, `TodosOsCampos<T>` + `semVazios` (`src/dados/campos.ts`), que obriga a escrever cada campo do tipo. Campo novo no tipo = não compila até entrar na montagem, na lista e nas regras. Os testes conferem as listas com `firestore.rules`.
- Caminho de edição novo = teste novo em `tests/regras/app-edicoes.test.ts` (função da tela + documento lido do banco + regras de verdade; com um campo a mais no banco, tem de gravar sem erro). Ao ler pela conexão do teste, espere a leitura que já traz o que o teste gravou: a primeira pode vir do cache do teste anterior. `testes/emulador.ts` dá a conexão do app com o emulador para esses testes.
- Linhas da semana gravam por pessoa com `versao` = vista + 1 (`src/dados/escala.ts`).
- Mudanças recusadas por conflito ou sem internet ficam guardadas no aparelho e aparecem ao lado da versão do banco.

## Desenho da tela e digitação
- `redesenhar` (`src/app/nucleo.ts`) não troca mais o `innerHTML`: `atualizarTela` (`src/app/dom.ts`) aproveita os elementos que já estão na tela e muda só atributos, textos e filhos que mudaram. O campo em foco nunca tem o valor reescrito nem é movido (mover tira o foco). Assim o cursor fica onde a pessoa deixou, também nos campos de hora e de número, que não deixam devolver o cursor (bug do piloto de 20/12/2026: "1015" virava "05:00" e "95" virava "59").
- Tecla digitada (`input` num `data-mudar`): a tela atualiza o estado, mas o desenho espera a pessoa sair do campo (`change` ou `focusout`). Validação, sugestão do código do turno e a barra "Há mudanças não salvas" aparecem ao sair do campo. Campo que precisa redesenhar a cada tecla (busca) leva `data-ao-vivo`.
- Teste: `src/app/digitacao.test.ts` (jsdom) digita tecla por tecla. Tela nova com campo: siga `data-mudar` com `id` único em cada campo; nada de `innerHTML` fora do núcleo e da janela de confirmação.

## Escala e desempenho
- Firestore com cache offline (`persistentLocalCache`): a escala abre sem internet e as mudanças sobem quando a conexão volta.
- Montar e refazer rodam o motor num Web Worker (`apps/web/src/escala/montagem.ts`), com "Montando a escala...", e a tela junta as gravações num desenho só. Medições em `docs/etapa-4/desempenho.md`.
- No aparelho lento simulado, "Refazer" na maior loja leva 3,9 s até a tela ficar pronta, mas sem congelar (maior travamento: 0,17 s).

## Envio
- Enviar: no celular, compartilhamento do aparelho com o arquivo; no computador, WhatsApp Web com o link. Tudo atrás de `Enviador` (`apps/web/src/envio/`). Cada envio fica na caixa Envios (feito pelo app, não "entregue").

## Conexão e testes
- `src/dados/firebase.ts`: nenhuma chave no código. No ar, a configuração vem de `/__/firebase/init.json` (Hosting); na máquina (`npm run dev`), o app usa os emuladores com o projeto `demo-escalafacil`.
- Testes do app: `npm test -w apps/web` (vitest, funções puras e, com `// @vitest-environment jsdom`, o núcleo da tela em `src/app/digitacao.test.ts`; sem emulador).
