---
paths:
  - "apps/web/**"
---
# Módulo: app web (`apps/web/`)

Carrega ao abrir qualquer arquivo do app. Vite + TypeScript, sem framework; telas portadas do legado.

## Visual e telas
Manter a identidade do legado: cores `--pine #063729`, `--pine2 #0E4636`, `--lime #8EEB5B`, `--off #DDF8CB`, `--bg #F6F8F6`, `--line #DDE5E0`, `--warn #FFE6D1`, `--warnInk #5E2503`; fontes Plus Jakarta Sans (texto) e Urbanist 800 (títulos); logo de barras do legado.
- **Realce "Quadro de turno"** (`src/realce.css`, carregado depois do `estilo.css` em `main.ts`): só cores, tipografia, bordas, sombras e toque, por cima do `estilo.css`; mexer no visual é lá, sem mudar posições. Fundo `#E9EFEB` com cartões brancos de sombra dura (`--papel`); Lima nas folgas, no item ativo, no dia de hoje, nas etiquetas "Publicada" e no Publicar quando pode (nunca texto Lima sobre claro); Alerta `#FFCFA8` com barra lateral grossa no que impede publicar; Feriado `#9CCBF0`; Broto `#E4F9D6`; setores em faixa de Pinho. Contraste mínimo de 4,5:1 (o menor medido é 5,5:1) e alvos de 44 px. A animação dos dias (classe `acende` no quadro) está pronta e desligada: a tela é redesenhada a cada mudança, então a marca tem de vir do app, uma vez por semana aberta. No fim do arquivo ficam os ajustes do celular da auditoria de 18/12 (botões das janelas presos no pé, `.two` em uma coluna até 520 px, dias com 44 px que rolam de lado com fonte grande, topo e menu compactos em telas baixas e na horizontal).
- Mobile first. Toda tela com estados vazio, carregando, erro e sucesso. Textos simples, sem jargão.
- O Escaleto **explica**; quem decide se algo está certo é o motor. A IA (fase 2) nunca grava sozinha.
- App web com todas as telas: Escala (grade por setor, Escaleto, montar, corrigir com antes e depois, publicar, reabrir), Equipe (cadastro, CPF à parte, importação CSV/XLSX), Loja (horários, turnos, setores e mínimos, feriados), Empresa (pessoas e acessos por convite, lojas, modo de equipe, grupos), Coberturas, Férias, Histórico e Painel do dono. Mobile first.
- Semana publicada guarda o retrato da configuração e não muda mais. Reabrir mantém os horários guardados; atualizar para os de hoje é um botão à parte, com prévia.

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

## Escala e desempenho
- Firestore com cache offline (`persistentLocalCache`): a escala abre sem internet e as mudanças sobem quando a conexão volta.
- Montar e refazer rodam o motor num Web Worker (`apps/web/src/escala/montagem.ts`), com "Montando a escala...", e a tela junta as gravações num desenho só. Medições em `docs/etapa-4/desempenho.md`.
- No aparelho lento simulado, "Refazer" na maior loja leva 3,9 s até a tela ficar pronta, mas sem congelar (maior travamento: 0,17 s).

## Envio
- Enviar: no celular, compartilhamento do aparelho com o arquivo; no computador, WhatsApp Web com o link. Tudo atrás de `Enviador` (`apps/web/src/envio/`). Cada envio fica na caixa Envios (feito pelo app, não "entregue").

## Conexão e testes
- `src/dados/firebase.ts`: nenhuma chave no código. No ar, a configuração vem de `/__/firebase/init.json` (Hosting); na máquina (`npm run dev`), o app usa os emuladores com o projeto `demo-escalafacil`.
- Testes do app: `npm test -w apps/web` (vitest, só funções puras, sem emulador).
