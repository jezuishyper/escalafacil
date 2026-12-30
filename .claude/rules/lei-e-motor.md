---
paths:
  - "packages/motor/**"
  - "functions/src/publicar.ts"
  - "functions/src/coberturas.ts"
  - "functions/src/ferias.ts"
  - "functions/src/resumos.ts"
  - "functions/src/entrada.ts"
  - "functions/src/padroes.ts"
  - "scripts/sementes/regras.ts"
  - "scripts/sementes/feriados.ts"
---
# Módulo: lei e motor

Carrega ao abrir o motor (`packages/motor/`), as functions que validam a escala ou as sementes de regras e feriados.

## Regras de trabalho (validadas por advogado trabalhista em 16/12/2026)
| Parâmetro | 16/12/2026 a 15/12/2027 | A partir de 16/12/2027 |
|---|---|---|
| Limite semanal | 42h | 40h |
| Limite diário em 5x2 | até 8h24 | 8h |
| Divisor do salário-hora | 210 | 200 |
| Folgas por semana | 2 | 2 |
| Dias seguidos (máx.) | 6, contando a semana anterior | 6 |
| Descanso entre jornadas | 11h / 35h (1 folga) / 59h (2 folgas) | igual |
| Domingo no comércio | folga em 1 a cada 3 semanas | igual |
| Domingo para mulheres | quinzenal (sexo não informado = regra mais protetora) | igual |
| Pausas (CLT art. 71) | 15 min acima de 4h; 1h a 2h acima de 6h | igual |

Esses valores vivem na caixa **Regras** (pacotes com vigência), nunca fixos no código. Cada semana publicada guarda a versão do pacote usada.

## Motor
- **A semana vai de domingo a sábado desde 27/12/2026** (`PRIMEIRA_SEMANA_NO_DOMINGO`, `datas.ts`; pedido do Jezuis em 30/12/2026). As de antes (id até `2026-12-21`) continuam de segunda a domingo, como foram publicadas, e o domingo 27/12/2026 está nas duas. O campo `segunda` da entrada é nome histórico: hoje é o primeiro dia. **Nunca tire o dia da semana da posição**: use `diaDaSemana` (0 = segunda, a ordem da configuração da loja), `posicaoDoDomingo`, `inicioDaSemana`, `semanaVizinha`, `ehInicioDeSemana` e `nomeDoDia`/`nomeCurtoDoDia`. Testes: `testes/semana-no-domingo.test.ts` e `datas.test.ts`.
- O motor é **função pura**: mesmas entradas, mesma saída; recebe dados de **uma loja** por vez. Não acessa banco, tela nem relógio (a data de hoje entra como parâmetro). O ESLint recusa `fetch`, `window`, `document`, `localStorage`, `new Date()` sem argumento, `Date.now` e `Math.random` em `packages/motor/src/`.
- **Toda mudança no motor exige teste.** Rode só os da parte: `npm test -w packages/motor -- domingo`.
- Modo `compartilhada`: o motor recebe as horas de outras lojas em `horasExternas` (vazio no modo independente). É o mesmo motor nos dois modos.
- O servidor roda o mesmo motor para recusar publicar fora da lei (limite semanal e diário, intervalo, 11h entre jornadas) e para aprovar cobertura nas duas lojas.
- O motor tem de ser compilado antes do typecheck dos outros pacotes (`npm run build -w packages/motor`): eles importam o `dist/`.
- **A contagem começa na primeira semana publicada da loja** (`DadosDaLoja.primeiraPublicada`, aplicado em `paraEntrada`, `banco.ts`): semana vizinha de antes dela, ou qualquer uma enquanto nenhuma foi publicada (`null`), entra vazia: não conta domingo, dias seguidos nem descanso, para trás ou para a frente. A partir dela, tudo o que vem antes da semana conta, inclusive rascunho. Reabrir não zera (vale a caixa Publicações). Sem o campo (sem internet) = conta tudo. Os domingos informados à mão na Equipe e as jornadas em outra loja continuam valendo. No servidor, `lerPrimeiraPublicada` (`functions/src/entrada.ts`); ao publicar a primeira, `resumosDepoisDaPrimeira` refaz o resumo dos rascunhos seguintes. Testes: `testes/primeira-semana.test.ts`.
- **Rascunho que vem depois não conta para trás** (`paraEntrada`): na semana em que se mexe, das seguintes só entram as já publicadas um dia, inclusive as reabertas, com ou sem retrato (`DadosDaLoja.jaPublicadas`: a equipe tem a versão publicada na mão). O rascunho nunca publicado é que segue as de antes, conferido quando é aberto e ao publicar. Por isso a correção do app não muda mais a semana seguinte (`semanaSeguinte` só vem se quem chama o motor passar a semana à mão). Prova de que nada escapa: todos os pares de semanas em `testes/rascunho-da-frente.test.ts`.
- **Conta do mês** (`mes.ts`): recomeça no dia 1º. `contasDoMes` dá dias trabalhados, folgas, descansos de feriado, ausências e domingos do dia 1º até o último dia da semana (semana que atravessa a virada = dois meses, cada dia no seu). O rodízio de domingos da montagem começa por ela (`domingosNoMes`: menos domingos no mês primeiro; no empate, `semanasDesdeDomingo`). **Os limites da lei não usam esta conta**: domingos seguidos, dias seguidos e descanso são da sequência da pessoa e atravessam a virada. Testes: `testes/mes.test.ts`.
- Férias só da caixa Férias (ou do retrato da semana publicada): `comFerias` tira a marca `ferias` que vier na linha gravada antes de marcar os dias (achado 2.1 da auditoria).
- **Folguista** (`Colaborador.folguista`, vindo de `tipo: 'folguista'` no banco): autônomo, contrato por dia. `montar` não o escala (o que o gestor escalou fica) e a correção não o escala em outros dias. `validar` usa `validarFolguista` (`regras.ts`): só loja fechada/feriado fechado e o limite de horas do dia (somando outras lojas); sem 5x2, limite semanal, folgas, domingo, dias seguidos nem descanso entre jornadas. Conta no mínimo pelo setor do dia (`setorNoDia` em `contexto.ts`: `Celula.setorId` ou o setor do cadastro). Testes: `packages/motor/testes/folguista.test.ts`.
- **Mínimo do setor no dia** (`minimoDoDia` em `montagem.ts`): data especial (`ConfigLoja.datasEspeciais`) > dia da semana (`Setor.minimoPorDia`) > `minimo`. Vale nas faltas (`visao.ts`, também por turno, e `DiaDaLoja.minimos`/`dataEspecial` para a tela), na montagem e na busca (por isso também em quem cobre e no Escaleto, que usam as faltas). Na montagem, o mínimo normal zero vale 1 (como sempre); o mínimo próprio do dia vale como está (0 = o dia não precisa de ninguém), e entre os dias em que falta gente vem primeiro o de mínimo acima do normal. Sem os campos, a ordem e o resultado são os de antes: os cenários de caracterização rodam também com a configuração vazia (`testes/minimos-do-dia.test.ts`). As regras do banco não conferem item por item, então o motor ignora o que vier fora do formato (`minimoValido`: inteiro de 0 a 50; `datasEspeciaisValidas`: lista, data que existe, mínimos válidos; sigla desconhecida e setor apagado não contam) e a escala sai igual a sem o campo. Data especial em dia fechado (feriado fechado, domingo fechado) não dá falta nem escala ninguém. Semana com retrato (publicada ou reaberta) usa só as datas guardadas nele: `configComRetrato` (`banco.ts`, usada também no app e no servidor) tira as de hoje, e retrato sem o campo = nenhuma.
- **Turno só para alguns setores** (`Turno.setores`, ids, opcional): só muda o mínimo contado **por turno**, que é cobrado apenas nos turnos liberados para o setor; o mínimo por dia não olha o campo. São 3 contas, todas por `turnoAtendeSetor` (`montagem.ts`): as faltas (`visao.ts`), a montagem (`cabeNoDia`) e a busca de combinação. Sem o campo, lista vazia ou fora do formato = todos (as regras do banco não olham dentro da lista). Quem está num turno que não é do setor é montado do mesmo jeito, no turno dele: nada é apagado. O campo vai no retrato e no histórico junto com o turno (semana publicada não muda). Testes: `testes/setores-do-turno.test.ts`, com os 27 dourados.
- **Hora da pausa** (`Turno.pausaInicio`, opcional): só para mostrar. `horaDaPausa` e `trechosDoTurno` (`tempo.ts`) dão a saída e a volta (saída + `pausaMin`) quando a pausa cabe inteira no turno; fora do formato ou fora do turno = como sem o campo. As contas da lei (8h24, 42h, descanso, pausa da CLT) usam só a `pausaMin`: com e sem a hora, a validação sai igual (`testes/hora-da-pausa.test.ts`).
- **Turno do cadastro que a loja não tem** (arquivado, apagado ou vazio; na semana com retrato, fora dos turnos dela): `montar` e a correção (`buscar`) não escalam a pessoa e não inventam turno (antes iam para o primeiro turno da lista em silêncio: Santana, 20/12/2026, rascunho montado com os cadastros ainda na "Manhã" arquivada, todos no T1). No Refazer, a linha dela fica como está. `turnoDoCadastro` (`montagem.ts`) e `semTurnoDoCadastro` (`index.ts`, para o aviso da tela). Testes: `testes/turno-do-cadastro.test.ts`. Com todos os cadastros em turnos que existem, a montagem sai igual (Santana: sha256 idênticos com o motor da 7.6).
- O validador único de CPF também mora aqui (`packages/motor/src/cpf.ts`); as regras do banco repetem a mesma conta (ver o módulo das regras do banco).

## Pendências da lei
- **Férias, art. 134 da CLT:** aguardando o advogado (dúvidas 5.8, 5.9 e 5.10 em `docs/revisao-advogado.md`). Hoje o sistema não confere o início perto de feriado ou descanso (§ 3º) nem a quantidade e o tamanho dos períodos (§ 1º), e conta os dias de férias da semana da volta como dias de trabalho.
- **Feriados de PE e Gravatá (as 2 lojas da fase 1):** o PR #32 (aberto) põe na semente `pe_2027` (Data Magna 06/03) e `gravatá_2027` (Emancipação 15/03, Paixão 26/03, São João 24/06, Sant'Ana 26/07), com a fonte de cada um no comentário. A **Festa de Reis** fica comentada, aguardando o contador (11/01 ou 15/01). Corpus Christi e Carnaval são ponto facultativo em Gravatá. Caruaru entra quando houver loja lá. A loja copia os feriados só ao ser criada, pelo `cidadeId` com acento (`functions/src/lojas.ts`); o que entrar depois vai à mão na tela Loja.
