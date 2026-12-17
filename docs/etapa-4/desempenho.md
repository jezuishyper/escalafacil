# Tempo do motor no navegador (16/12/2026)

Medido no Chrome, com a semente do piloto (7 lojas, 300 pessoas), chamando o motor com os dados lidos pelo app. "Aparelho lento" é o mesmo computador com o processador reduzido 4 vezes pelo Chrome: uma estimativa de celular simples, não um celular de verdade.

| Operação do motor, na maior loja (62 pessoas) | Computador | Aparelho lento |
|---|---|---|
| Conferir a semana inteira | 25 ms | 124 ms |
| Montar a semana do zero | 275 ms | **1,45 s** |
| Refazer mantendo o que foi mudado à mão | 224 ms | 1,02 s |
| Corrigir uma pessoa (caso comum, a mais demorada) | 8 ms | 74 ms |
| Corrigir uma pessoa (semanas sorteadas, a mais demorada) | 31 ms | 208 ms |
| Corrigir uma pessoa quando nenhuma combinação fecha | 141 ms | não medido |
| Montar as 7 lojas em sequência (300 pessoas; não existe essa ação no app) | 1,1 s | 6,4 s |

No computador, o motor fica abaixo de 1 segundo em todas as lojas. No aparelho lento, só montar passa de 1 segundo, em 3 das 7 lojas (50 pessoas ou mais). Quase todo o tempo de montar (0,19 de 0,22 s no computador) vai em testar as regras de cada pessoa, dia por dia (`novasOcorrencias`, chamada por `tentar`, em `packages/motor/src/montagem.ts`).

O cenário de testes `correcao-sorteada-30`, que leva cerca de 5 s, roda centenas de operações seguidas. Não corresponde a um toque na tela.

## O que passou de 1 segundo: "Refazer a escala", na tela

Do toque até a tela pronta, na maior loja: **1,4 a 1,8 s no computador e 11 s no aparelho lento**.

Causa (perfil do Chrome, uma execução de 1,36 s que mudou 32 pessoas):

- 0,22 s: o motor montando a semana.
- **1,06 s: a tela inteira redesenhada 32 vezes, uma por pessoa alterada.** Cada gravação guarda a mudança no aparelho (`Caderno.guardar`, em `apps/web/src/escala/guardadas.ts`), o caderno avisa a tela e ela se redesenha na hora, antes de gravar a próxima pessoa.

O tempo cresce com o número de pessoas alteradas. Nada foi otimizado.

Correção sugerida: redesenhar uma vez só, depois de gravar todas. Pela medição, "Refazer" cairia para perto de 0,3 s no computador e para algo entre 1 e 2 s no aparelho lento, que aí seria o próprio motor. É uma estimativa, a confirmar medindo de novo.

## Depois da correção (17/12/2026)

O que mudou:

- A tela junta os avisos de gravação que chegam juntos num desenho só (`redesenharLogo`, em `apps/web/src/app/nucleo.ts`) e não se redesenha quando o que aparece não mudou.
- O motor monta a semana fora da tela principal, num Web Worker (`apps/web/src/escala/montagem.ts`). Enquanto calcula, a tela mostra "Montando a escala..." e continua respondendo ao toque. Vale para "Montar escala" e "Refazer escala", que são o mesmo botão. Se o navegador não abrir o worker, monta na própria tela, como antes.
- Se a semana mudar durante o cálculo (outra pessoa gravou), monta de novo com os dados novos. Nada é gravado em cima do que o cálculo não viu.

Medição: maior loja (62 pessoas), semana de 21/12 em rascunho, "Refazer escala" com o gerente. Emulador reiniciado com a semente do piloto limpa e navegador zerado antes de cada medição, uma medição por coluna. App em modo de desenvolvimento (`npm run dev`), como na medição anterior.

| "Refazer escala", na maior loja | Antes, computador | Depois, computador | Antes, aparelho lento | Depois, aparelho lento |
|---|---|---|---|---|
| Do toque até a última mudança na tela (inclui o banco confirmar cada gravação) | 12,0 s | 1,6 s | 16,9 s | 3,9 s |
| Maior tempo com a tela congelada | 1,5 s | 0,08 s | **6,4 s** | **0,17 s** |
| Tempo congelado somado | 1,9 s | 0,14 s | 11,6 s | 1,4 s |
| Pior demora para a tela responder a um toque | 1,6 s | 0,08 s | 6,5 s | 0,39 s |
| Vezes que a tela inteira foi redesenhada | 121 | 12 | 41 | 10 |

No aparelho lento, o tempo total continua acima de 1 segundo (3,9 s), porque o motor leva perto de 1,5 s para montar e o banco confirma pessoa por pessoa. Mas a tela não congela mais: o maior travamento caiu de 6,4 s para 0,17 s, e durante o cálculo aparece "Montando a escala...".
