# Falta de memória do `gerarResumoDaLinha` (17/12/2026)

Commits `f2f8bc3` e `fbf6c25` na branch `etapa-7`. Publicado só no escalafacil-dev. Nada no prod.

## Causa
- O resumo é **da loja e da semana**, mas o gatilho roda **a cada linha** gravada. Cada execução lê a loja inteira: todas as pessoas e 12 semanas de linhas (8 antes e 3 depois, para o motor conferir domingos e dias seguidos). Depois roda o motor na loja toda. Isso dá cerca de 4 MiB por execução.
- Montar, refazer ou a semente gravam a equipe toda de uma vez. Por isso, uma gravação de 60 linhas virava 60 cálculos iguais da mesma loja.
- A função rodava com **80 execuções ao mesmo tempo** numa instância de **256 MiB**. Na semente do piloto foram cerca de 4.800 execuções em 3 minutos, e 676 estouraram a memória. As novas tentativas automáticas acabaram fazendo cada resumo, então nenhum ficou errado.
- A leitura de cada execução não era grande demais. Pedir ao banco só os dias da linha baixou pouco (de +62 MiB para +54 MiB com 10 execuções juntas), então não entrou. O excesso era a **mesma leitura repetida centenas de vezes, 80 de uma vez**.

## Correção
1. O resumo agora guarda `lidoEm`: a hora do banco em que o cálculo começou a ler. Um gatilho cuja mudança é anterior a essa hora já está coberto e **não recalcula**: lê 3 documentos e para.
2. Na gravação, um cálculo mais velho que termina depois **não troca** um mais novo. Antes isso podia acontecer, porque eram 80 cálculos correndo juntos.
3. O gatilho das linhas roda **um por vez em cada instância** (continua o máximo de 10 instâncias).
4. **A memória continua em 256 MiB.** Não foi preciso aumentar.

Caixa Resumos: campo novo `lidoEm` no tipo e na tabela do `CLAUDE.md`. Testes novos em `functions/testes/funcoes.test.ts`:
- 80 gatilhos da mesma gravação: só 1 cálculo;
- linha gravada depois do cálculo: recalcula e mostra a mudança;
- cálculo mais velho não apaga o mais novo.

## Antes e depois

| | Antes | Depois |
|---|---|---|
| Memória com 80 juntas na mesma instância (emulador, maior loja, 62 pessoas) | +309 MiB (passa de 256 MiB) | não acontece: uma por vez em cada instância |
| 300 gatilhos de uma gravação (emulador, 10 instâncias) | 300 cálculos da loja inteira | 10 cálculos e 290 pulados; o processo todo +87 MiB (≈ 9 MiB por instância) |
| **Dev**, 232 linhas regravadas em 5 lojas, um lote por loja | — | 232 gatilhos em 4 s, em 10 instâncias: 15 cálculos, 217 pulados, **0 erros** |
| Erros de memória no dev | 676 em 24 h | 0 |

## Testes pedidos
1. **Planilha de 80 pessoas no emulador** (`emulador-importou-80.jpg`): a importação pelo app entrou no Supermercado Salgado sem erro (80 novas, 0 com erro, a loja foi de 50 para 130 ativos). Depois, "Refazer escala" da semana de 28/12 (`emulador-escala-130.jpg`) gravou as linhas de uma vez: 120 gatilhos, 3 cálculos, 117 pulados e nenhuma falha. O resumo deixado pelo gatilho ficou igual a um cálculo novo para as 130 pessoas.
   Importar só cadastra pessoas e não grava linhas. Quem dispara o gatilho é montar ou refazer a escala, por isso o teste fez as duas coisas.
2. **As 300 pessoas da semente no dev:** comparei o resumo guardado com um cálculo novo, pessoa por pessoa, nas 3 semanas com escala (14/12, 21/12 e 28/12). Antes da correção: **832 de 832** pessoas-semana certas, nenhum resumo faltando. Depois da correção e do teste de carga: de novo 832 de 832. Não foi preciso recalcular nenhum. As semanas de 16/11 a 07/12 são anteriores às regras da 5x2 e não têm resumo, de propósito.
3. **Prod:** não foi tocado.

## Observação
O teste de carga no dev aumentou a `versao` das linhas da semana de 28/12, que está em rascunho, nas 5 lojas que têm essa semana. Os dias não mudaram.
