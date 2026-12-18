## Frente 4 – Escaleto

Pergunta: o que o Escaleto diz sobre a escala é fiel ao motor e ao pacote de regras da semana? Ele promete mais do que o sistema confere, mostra ou manda dado que não devia, ou grava alguma coisa sem o gerente confirmar?

Seção escrita à parte (`docs/auditoria-pre-prod/frente-4.md`) porque as frentes 3, 4 e 6 rodam ao mesmo tempo; entra no `relatorio.md` quando as frentes forem juntadas. Mesma regra e mesma escala de gravidade do topo do relatório. Só leitura: nada foi corrigido nem publicado.

**Onde o Escaleto vive:** só no navegador, em `apps/web/src/escaleto/escaleto.ts` (funções puras: `explicarProblemas`, `explicarFaltas`, `avisosDaSemana`, `textoParaPublicar`), chamado pela tela da Escala (`apps/web/src/telas/escala.ts:108-113`, painel em `:574-592`, faixa em `:604-616`). Os textos de cada regra vêm do motor (`packages/motor/src/regras.ts`, a mensagem com os números; `packages/motor/src/problemas.ts`, a explicação e a base legal). A correção sugerida é `sugerirCorrecao` do motor (`packages/motor/src/index.ts:75`). **Não há IA nem chamada externa:** o arquivo do Escaleto só importa o motor e os tipos, e nenhuma função do servidor monta texto do Escaleto. A IA é da fase 2.

**Resumo:** nenhum achado crítico nem alto; 4 baixos (4.1 a 4.4). Tudo o que o Escaleto mostra sai do resultado do motor e o acompanha regra por regra, com a mesma gravidade e os números do pacote da semana (42h e 8h24 até 15/12/2027; 40h e 8h a partir da semana de 13/12/2027, a mais restritiva). Ele não mostra dado de outra loja, CPF nem telefone, e não grava nada sozinho. Os achados são todos de **texto que afirma mais do que foi conferido**: o Escaleto diz "dentro da regra" quando a conferência do aparelho ficou incompleta (4.1) ou quando a correção ainda deixa bloqueio (4.2), a janela de publicar diz que "o servidor confere tudo" (4.3), e a explicação de quatro regras tem números escritos no texto (4.4). Nenhum deles deixa publicar fora da lei: o servidor confere de novo e recusa. Mas todos vão contra a promessa decidida (o sistema **auxilia e avisa**, quem decide é a empresa).

### Testes desta frente
- `apps/web/src/escaleto/auditoria-escaleto.test.ts`: 24 testes (vitest, funções puras, sem emulador). Usam o motor de verdade (`validarSemana`, `sugerirCorrecao`) e as funções do Escaleto e de `apps/web/src/escala/externas.ts`.

Como nas outras frentes, os blocos **ACHADO** passam hoje porque mostram o que não devia acontecer, e devem ser invertidos quando a correção entrar. Os blocos **OK** conferem o que já funciona e que nenhum teste antigo cobria.

Como rodar só estes testes (o motor precisa estar compilado):
```
npm run build -w packages/motor
npm test -w apps/web -- auditoria-escaleto
```
Resultado em 18/12/2026: 24 de 24 passando. Os tipos do app (`npx tsc -p apps/web/tsconfig.json --noEmit`) e o lint do arquivo (`npx eslint apps/web/src/escaleto/auditoria-escaleto.test.ts`) também passam.

### Achados

#### 4.1 · Baixo · No modo compartilhada, o Escaleto diz que a semana está dentro da regra quando o aparelho não tem como conferir tudo
- **Onde:** `apps/web/src/escala/externas.ts:6-13` (o app recebe das outras lojas só os minutos de cada dia, sem horário); `packages/motor/src/regras.ts:312` (o descanso entre jornadas só conta a jornada de fora que tem horário); `apps/web/src/telas/escala.ts:977` (sem internet, as horas de fora viram `{}`); `apps/web/src/telas/escala.ts:583`, `:590` e `:610` (com a lista vazia, a tela escreve "Tudo certo por aqui", "Semana dentro da regra e com todos os mínimos cobertos." e "Semana pronta. Todos os dias cobertos e dentro da regra."); `apps/web/src/escaleto/escaleto.ts:65` (a janela de publicar diz "A semana está dentro da regra").
- **O que acontece:** dois casos.
  - **Caminho comum.** A Ana tem cobertura aprovada na loja2 na segunda, até as 23h, e entra aqui na terça às 7h. O motor do servidor, que tem o horário, bloqueia ("Só 8h de descanso entre Seg e Ter. O mínimo é 11h."). O mesmo motor no aparelho, que só tem os minutos, não aponta nada: o Escaleto fica vazio e a tela mostra o quadro verde "dentro da regra". A janela de publicar também diz "A semana está dentro da regra", porque as horas de fora foram lidas (`semExternas` é falso). Só ao publicar o servidor recusa. Há um aviso, mas fechado: "Equipe compartilhada: como as horas contam" (`escala.ts:653`).
  - **Sem internet.** Quando a busca das horas de fora falha, a tela segue com `{}`. A Ana tem 5 dias aqui e o sábado na loja2: o motor com as horas de fora aponta "Ficaria só 1 folga"; sem elas, o Escaleto fica vazio. A janela de publicar trata esse caso (não diz "dentro da regra") e a tela mostra um aviso amarelo, mas a faixa verde e o painel do Escaleto, logo abaixo, continuam dizendo "dentro da regra".
- **Por que é baixo:** não vaza dado e não deixa publicar fora da lei, porque o servidor confere com o horário e recusa. Mas o Escaleto diz que está certo quando o motor com todos os dados aponta problema, que é o que esta frente procurava, e no modo compartilhada isso acontece em toda cobertura com pouco descanso, sem nenhuma condição especial. O gerente vê verde, publica e recebe a recusa.
- **Teste:** `auditoria-escaleto.test.ts`, bloco "ACHADO 4.1" (3 testes: o servidor bloqueia, o aparelho fica vazio, e o caso sem internet).
- **Correção sugerida:** a função `horasEmOutrasLojas` passa a mandar, além dos minutos, o começo e o fim de cada jornada de fora (sem loja nem nome: o necessário para o motor conferir o descanso). Enquanto isso não entrar, a tela não diz "dentro da regra" no modo compartilhada quando há jornada de fora sem horário, nem quando `semExternas` é verdadeiro: troca por "Não achei problema nas regras que confiro aqui. O descanso entre lojas o servidor confere ao publicar." `textoParaPublicar` passa a receber "conferência completa" em vez de só `semExternas`.

#### 4.2 · Baixo · "Corrigir" diz que a mudança deixa a semana dentro da regra, e a semana corrigida continua bloqueada
- **Onde:** `apps/web/src/telas/escala.ts:687` (texto fixo da janela: "Esta é a mudança que deixa a semana dentro da regra."), `:684` (a lista "O que fica resolvido" leva todos os problemas da pessoa que não são do turno); `packages/motor/src/montagem.ts:205-209` (a correção para quando a semana fica `valido5x2`, que não conta os problemas do turno).
- **O que acontece:** a Ana tem como turno padrão um de 8h48 e está em 6 dias. O Escaleto mostra "Ficaria só 1 folga" e "Seriam 52h48 na semana", com o botão "Corrigir a semana de Ana". A janela diz que a mudança deixa a semana dentro da regra e lista o limite da semana em "O que fica resolvido". Depois de aplicar, a semana tem 5 dias e **continua com 2 bloqueios**: o turno passa de 8h24 por dia e a semana fica com 44h. O limite da semana, que estava em "resolvido", continua lá, agora como problema do turno.
- **Por que é baixo:** não grava nada sem o ok do gerente, o Publicar continua travado (na tela e no servidor) e o Escaleto mostra os dois bloqueios que sobraram, com o botão "Revisar o turno". Mas a janela promete o que o motor não fez.
- **Teste:** `auditoria-escaleto.test.ts`, bloco "ACHADO 4.2".
- **Correção sugerida:** a tela roda `validarSemana` com a semana corrigida antes de abrir a janela. O texto e a lista "O que fica resolvido" saem dessa conferência: se ainda sobrar bloqueio, a janela diz "Isto resolve as folgas desta semana. Ainda falta ajustar o turno em Loja." e mostra o que sobra.

#### 4.3 · Baixo · Textos que afirmam mais do que o sistema confere ("dentro da regra", "dentro da lei", "o servidor confere tudo")
- **Onde e o quê:** ver a tabela "Textos de promessa" abaixo. Os do Escaleto estão em `apps/web/src/escaleto/escaleto.ts:64-65` e `apps/web/src/telas/escala.ts:583`, `:590`, `:610`, `:652`, `:678` e `:687`.
- **O que acontece:** quando o motor do aparelho não acha nada, o Escaleto diz que a semana "está dentro da regra". Quando não conseguiu ler as horas de outras lojas, diz que "o servidor confere tudo e recusa se algo passar do limite". O servidor não confere tudo: férias pelo art. 134 da CLT e feriados estaduais e municipais (PE, Caruaru e Gravatá) ainda não entram (`docs/estado-atual.md`, pendência 8), e os achados 2.1 e 2.2 da frente 2 mostram o servidor publicando semana fora da 5x2. Fora do Escaleto, a tela de entrada diz "A escala da semana pronta, dentro da lei." e o guia do dono diz que "Tudo certo" é "publicada e dentro da lei".
- **Por que é baixo:** nenhum texto usa "garante" nem "certifica" (procurei no app, nas functions, nos modelos de PDF e nos documentos do piloto). Mas "dentro da lei", "dentro da regra" e "confere tudo" afirmam um resultado, e a promessa decidida é que o sistema auxilia e avisa, e quem decide é a empresa. O risco é de expectativa e de discussão com o cliente numa fiscalização, não de dado.
- **Teste:** `auditoria-escaleto.test.ts`, bloco "ACHADO 4.3" (prova os dois textos de `textoParaPublicar`). Os textos da tela, do guia e do roteiro estão listados pela busca, com linha, na tabela abaixo.
- **Correção sugerida:** trocar a afirmação pelo que de fato foi feito, em todos os lugares da tabela. Por exemplo: "Não achei nada fora das regras que eu confiro." (painel e faixa), "Nenhum problema encontrado nas regras que o EscalaFácil confere. Confira férias e feriados da sua cidade." (janela de publicar), "O servidor confere de novo ao publicar." (no lugar de "confere tudo"), "A escala da semana montada com as regras da 5x2." (entrada). Pôr uma linha fixa no painel do Escaleto: "Eu aviso o que achei. Quem decide é a empresa." E rever o guia do dono, o roteiro dos vídeos e o plano do piloto no mesmo sentido.

#### 4.4 · Baixo · A explicação de quatro regras tem números escritos no texto, que não acompanham o pacote de regras
- **Onde:** `packages/motor/src/problemas.ts:25` (regime 5x2: "cada semana tem 2 folgas"), `:45` (pausa máxima: "maior que 2h"), `:65` (descanso: "11h, ou 35h com 1 folga no meio, ou 59h com 2 folgas"); `packages/motor/src/regras.ts:254` (domingo da mulher: "A lei dá às mulheres folga em domingos alternados.", que vale só para `domingosSeguidos.mulher = 1`).
- **O que acontece:** o título de cada item sai da mensagem do motor, com os números do pacote da semana; a explicação logo abaixo é um texto fixo. Com um pacote de descanso de 12h, o título diz "O mínimo é 12h." e a explicação continua dizendo "11h, ou 35h...". O mesmo com a pausa máxima de 3h ("o máximo é 3h" no título, "maior que 2h" na explicação), com 2 domingos seguidos permitidos para mulheres ("domingos alternados") e com 1 folga por semana ("cada semana tem 2 folgas").
- **Por que é baixo:** hoje os dois pacotes da caixa Regras (42h e 40h) têm 11h/35h/59h, 2 folgas, 2h de pausa e 1 domingo seguido para mulheres, então nenhum texto está errado hoje. Fica errado no dia em que entrar um pacote com outros números (uma convenção coletiva, por exemplo). Os números que mudam entre as fases (42h/40h e 8h24/8h) já vêm do pacote em todos os textos.
- **Teste:** `auditoria-escaleto.test.ts`, bloco "ACHADO 4.4" (4 testes, um por texto).
- **Correção sugerida:** `paraProblema` recebe o pacote da semana e monta a explicação com os números dele (ou a ficha vira uma função do pacote), e o texto do domingo da mulher sai de `p.domingosSeguidos.mulher` ("folga em domingos alternados" só quando é 1; senão "O máximo é N."). Um teste com um pacote de números trocados, como o deste bloco, fecha a porta.

### Textos de promessa
Nenhum texto diz "garante" ou "certifica". Estes afirmam um resultado (achado 4.3):

| Onde | Texto | Quando aparece |
|---|---|---|
| `apps/web/src/escaleto/escaleto.ts:65` | "A semana está dentro da regra e com os mínimos cobertos." | Janela de publicar, sem ponto de atenção |
| `apps/web/src/escaleto/escaleto.ts:64` | "O servidor confere tudo e recusa se algo passar do limite." | Janela de publicar, sem as horas de outras lojas |
| `apps/web/src/telas/escala.ts:652` | "o servidor confere tudo ao publicar." | Aviso amarelo, sem as horas de outras lojas |
| `apps/web/src/telas/escala.ts:583` | "Tudo certo por aqui" | Subtítulo do Escaleto, sem itens |
| `apps/web/src/telas/escala.ts:590` | "Semana dentro da regra e com todos os mínimos cobertos." | Painel do Escaleto, sem itens |
| `apps/web/src/telas/escala.ts:610` | "Semana pronta. Todos os dias cobertos e dentro da regra." | Faixa verde da semana |
| `apps/web/src/telas/escala.ts:687` | "Esta é a mudança que deixa a semana dentro da regra." | Janela de Corrigir (ver 4.2) |
| `apps/web/src/telas/escala.ts:678` | "Não achei uma semana dentro da regra para ..." | Corrigir sem solução (aceitável: diz o que não achou) |
| `apps/web/src/telas/entrar.ts:24` | "A escala da semana pronta, dentro da lei." | Tela de entrada, para todos |
| `apps/web/src/telas/painel-dono.ts:48` e `:56` | "tudo certo" / "Tudo certo" | Painel do dono, loja publicada sem problema |
| `docs/piloto/guia-dono.md:17` | "Tudo certo": a semana está publicada e dentro da lei. | Guia do dono |
| `docs/piloto/roteiro-videos.md:32` | "Se aparecer um quadro verde, está tudo certo." | Roteiro dos vídeos |
| `docs/piloto/plano-piloto.md:3` | "... publicando a escala da semana no EscalaFácil, dentro da lei ..." | Objetivo do piloto (documento interno) |

### Suspeitas não confirmadas (sem teste que reproduza)
1. **Um item por pessoa e regra esconde o segundo dia.** `explicarProblemas` (`escaleto.ts:39`) junta os problemas de uma pessoa pela regra: se a Ana tem descanso curto na terça e na sexta, o Escaleto e a janela "Corrija antes de publicar" (`escala.ts:718`) mostram só o primeiro dia. O painel da pessoa mostra todos (`escala.ts:523`). É de desenho (o comentário diz "um item por pessoa e regra"), mas o gerente pode achar que é um dia só. Não escrevi teste; um "e mais 1 dia" no título resolve.
2. **Pessoa sem nome vira "Uma pessoa", e o botão vira "Corrigir a semana de Uma".** O teste OK mostra o título com "Uma pessoa"; o rótulo do botão pega a primeira palavra (`escaleto.ts:52`). Não achei caminho real em que o nome falte: os nomes vêm da mesma equipe que o motor confere. Com nome vazio (`""`), o título começaria com ": ". Não testei se as regras do banco aceitam nome vazio.
3. **Semanas com feriado estadual ou municipal.** Sem os feriados de PE, Caruaru e Gravatá na caixa Feriados, o motor conta essas semanas como semanas sem feriado, e o Escaleto diz "dentro da regra" com a conta de folgas que a lei talvez não aceite. É a pendência 8 do estado, não do Escaleto; reforça o 4.3.
4. **Mínimo do setor com cobertura.** O app passa ao motor quem vem cobrir (`escala.ts:86`) e o servidor não (frente 2, suspeita 4). Como falta de gente é só alerta, a diferença muda o que o Escaleto avisa, não o que o servidor recusa. Não testei.

### Conferido e ok
- **Fiel ao motor, regra por regra** (bloco OK, 7 testes): domingo da mulher (quinzenal), do homem no comércio (3º seguido) e sem sexo informado (regra mais protetora, com "Informe o sexo em Equipe"); dias seguidos contando a semana anterior; descanso de 11h e de 35h com 1 folga; pausa curta e longa abaixo do mínimo (bloqueiam) e acima de 2h (alerta); 6 dias na semana, semana acima de 42h e turno acima de 8h24. Para cada problema do motor há um item com a mesma gravidade, a mesma base legal e a mensagem do motor no título. Nenhum problema some, e o que é do turno aparece uma vez só, com "Revisar o turno".
- **Números do pacote** (bloco OK, 3 testes): na semana de 13/12/2027 (que tem dias nas duas fases e usa a mais restritiva) e de 20/12/2027, os títulos falam em 40h e 8h, e nunca em 42h ou 8h24; o mesmo turno de 8h24 passa na semana de 06/12/2027. O aviso "perto do limite" usa o pacote da semana (40h de 40h). Com um pacote inventado, o título acompanha o pacote. A mensagem de publicada (`escala.ts:728`) também sai do pacote.
- **"Dentro da regra" só sem problema:** `textoParaPublicar` não diz "dentro da regra" com ponto de atenção nem sem as horas de fora; a tela só abre essa janela sem bloqueio (`escala.ts:713-722`). O teste antigo `escaleto.test.ts` ("janela de publicar") já cobria parte disso.
- **Dados:** o Escaleto usa só a entrada do motor da loja aberta e os nomes da equipe dela. No modo compartilhada, o app recebe das outras lojas só os minutos por dia, sem loja, horário nem nome (`externas.ts`; teste OK): nenhum item mostra loja, CPF, celular ou telefone. Nada sai do aparelho: o arquivo do Escaleto só importa o motor e os tipos, sem rede, banco ou `localStorage` (teste OK).
- **Gravação:** as funções do Escaleto só devolvem texto e o tipo da ação (`corrigir`, `revisar-turnos`, `cobrir`, `publicar`); quem executa é a tela, sempre com um toque do gerente (`escala.ts:1033-1041`). "Corrigir" mostra o antes e o depois desta semana e, se mudar, da seguinte, e só grava em "Aplicar a correção" (`escala.ts:672-707`). `sugerirCorrecao` não altera a entrada que recebe (teste OK), e não mexe na semana seguinte publicada (teste antigo `packages/motor/testes/semana-congelada.test.ts:79`). "Publicar" abre a janela de confirmação. "Ver quem pode cobrir" só abre o painel; ali, cada "Escalar ..." grava com um toque, que é a escolha do próprio gerente, com o antes e o depois na tela.
- **Texto:** títulos com o nome da pessoa, do turno, do setor e do feriado, nunca o id; nada de nome de regra, código de feriado (`OPEN_COMP`) ou campo cru (teste OK). A base legal fica fechada em "Base legal". Os dias aparecem por extenso ou abreviados (Seg, Ter).

### Não conferido nesta frente
- A tela da Escala desenhada de verdade (o painel e a faixa são funções internas de `telas/escala.ts`, sem teste de navegador): os textos dela estão provados pelas funções que os alimentam e pelas linhas citadas.
- O texto do PDF e da mensagem para o WhatsApp (`escala.ts:594-602`): não é o Escaleto; fica para a frente do PDF, se houver.
- A explicação de cada regra lida por um advogado: aqui só conferi que o texto bate com o motor e com o pacote, não se a frase está juridicamente certa.
- A IA da fase 2, que ainda não existe: quando entrar, vale a mesma conferência (o que vai na chamada, e que ela nunca grava sozinha).
