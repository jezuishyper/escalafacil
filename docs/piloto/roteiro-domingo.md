# Roteiro do domingo, 20/12/2026: as duas empresas do piloto, lojas e equipes

Tudo aqui mexe no **escalafacil-prod** (`escalafacil-prod-83fed`). Nada foi feito ainda. O roteiro foi escrito em 18/12/2026 a partir do código e refeito no mesmo dia para **duas empresas, uma por CNPJ** (decisão do Jezuis). O cadastro do mesmo dono em duas empresas foi ensaiado no escalafacil-dev em 18/12/2026.

**Como ler:**
- **Quem:**
  - 🔑 **Jezuis** = só você (painel do admin com o código do celular, telas do app, console);
  - 👤 **Dono** = a pessoa do e-mail do dono, **presente no domingo**. Só ela cria a senha dela e aceita os convites. As telas das empresas (Lojas, Loja, Equipe, Pessoas) abrem na conta dela: ela entra e você opera ao lado, porque o admin da plataforma não é membro de empresa nenhuma e não vê nada dentro delas;
  - 🤖 **Claude, com o seu ok** = um comando que o Claude roda depois que você disser "pode" naquele passo;
  - 🤖 **Claude (só leitura)** = conferência no banco, sem gravar nada. Nas conferências o Claude só **conta** (pessoas, setores, turnos, feriados); não lista nome, CPF nem telefone.
- **Volta:** ✅ desfaz fácil · ⚠️ desfaz em parte ou com trabalho · ❌ não tem volta.
- Comandos no **Git Bash**, na pasta do projeto (`C:\Users\jezui\Documents\escalafacil`), na `main` atualizada.
- **Dados pessoais:** as planilhas de importação ficam em `C:\Users\jezui\Documents\piloto-importacao`, **fora do repositório**. Não mande por grupo de WhatsApp. Este roteiro não tem nome, CPF nem telefone de nenhuma pessoa.
- Se um passo der errado, **pare** e veja "Se der errado" no passo e no fim. Não pule para o próximo.

**Tempo:** cerca de 2h (uns 30 minutos por loja nos passos 3 e 4).

## As duas empresas

| | Empresa 1 | Empresa 2 |
|---|---|---|
| Nome da empresa | **Supermercados Santana** | **Panini Delicatessen & Bistrô** |
| CNPJ raiz (vai no painel) | **06093562** | **45762174** |
| Loja | **Santana Loja 01** | **Panini Gravatá** |
| CNPJ da loja | **06.093.562/0001-03** (matriz) | **45.762.174/0002-00** (filial; a matriz, 0001, deve ser a Panini de Caruaru) |
| Cidade / UF | **Gravatá** (com acento) / **PE** | **Gravatá** (com acento) / **PE** |
| Segmento | **Comércio** | **a confirmar** (ver o passo 0.5) |
| Atividade principal | — | 56.11-2-01, Restaurantes e similares |
| Dono | o mesmo e-mail nas duas | o mesmo e-mail nas duas |

## Como o sistema faz (lido no código, 18/12/2026)

1. **O painel do admin cria, de uma vez, a empresa, a primeira loja e o convite do dono** (`criarEmpresa`, `functions/src/empresa.ts:17-38`). No domingo, as **duas** empresas saem do painel, cada uma com a sua loja. O dono não precisa criar loja.
2. **O mesmo e-mail nas duas empresas usa a mesma conta**, com um uid só (`contaPorEmail`, `functions/src/comum.ts:73-85`).
   - **Enquanto o e-mail não estiver confirmado**, cada cadastro manda um e-mail com um link de criar a senha. O dono usa **o mais novo**.
   - **Com o e-mail já confirmado** (depois que ele criou a senha), o cadastro seguinte **não manda e-mail** (`comum.ts:80`). O convite novo só aparece quando ele **sair e entrar de novo**, porque o app lê as empresas e os convites ao entrar (`apps/web/src/main.ts:162-165`).
   - Por isso: **criar as duas empresas antes de o dono criar a senha.**
   - Ensaiado no dev em 18/12/2026: 2 e-mails, um uid. O teste está em `functions/testes/duas-empresas.test.ts`.
3. **Com duas empresas, o app abre a tela "Escolha a empresa"** (`apps/web/src/telas/inicio.ts:90-104`, `main.ts:78-81`). Dentro de uma empresa, o menu da conta (o círculo com as iniciais, no alto) tem **"Trocar de empresa"** (`apps/web/src/app/moldura.ts:78` e `:110`). Cada empresa tem a sua equipe, escalas, documentos, assinatura e auditoria. Nada passa de uma para a outra, nem cobertura (`functions/testes/duas-empresas.test.ts` e `tests/regras/duas-empresas.test.ts`).
4. **CNPJ: o sistema guarda só a raiz, na empresa.**
   - O campo do painel guarda os 8 primeiros números, mesmo que se digite o CNPJ inteiro (`functions/src/empresa.ts:20`).
   - A loja tem um campo de CNPJ completo, de 14 números (`functions/src/lojas.ts:26` e `:43`), que a tela Loja mostra quando existe (`apps/web/src/telas/loja.ts:196`). Mas **nem o painel nem a tela "Nova loja" mandam esse campo** (`apps/web/src/telas/admin.ts:47`, `apps/web/src/telas/empresa.ts:85`): ele fica vazio.
   - Os CNPJs completos ficam registrados aqui e no `docs/estado-atual.md`.
5. **A loja copia os feriados só quando é criada**, pela cidade e pela UF digitadas (`gravarLojaNova`, `functions/src/lojas.ts:35-47`). Ela procura `nacional_`, `pe_` e `{cidade em minúsculas}_` de 2026 e de 2027. A cidade tem de ser **"Gravatá", com acento**, e a UF **"PE"**. Com "Gravata", a loja nasce sem os municipais. Feriado gravado na semente depois disso não chega à loja.
6. **Loja nova nasce com o padrão** (`configInicial`, `functions/src/padroes.ts`): de segunda a sábado das 08:00 às 20:00, domingo fechado; turnos **Manhã** (M, 08:00–17:24) e **Tarde** (T, 10:36–20:00), com 60 minutos de pausa; um setor **Geral**, com mínimo 1. O passo 3 troca tudo isso.
7. **O código do turno é a 1ª letra do nome**, e a tela recusa dois turnos com a mesma letra. A pausa vai de 0 a 180 minutos.
8. **O segmento só tem duas opções, Comércio e Serviços**, e não há tela para mudar depois. Ele só muda o limite de **domingos seguidos dos homens** (`maxDomingosSeguidos`, `packages/motor/src/regras.ts:38-42`). Os valores são do pacote `2026-12` (`scripts/sementes/regras.ts:12`):

   | Quem | Comércio | Serviços |
   |---|---|---|
   | Homem | até **2** domingos seguidos (folga em 1 a cada 3) | até **3** domingos seguidos (folga em 1 a cada 4) |
   | Mulher | até **1** (domingo sim, domingo não) | até **1** |
   | Sexo não informado | até **1** (a regra que mais protege) | até **1** |

   Não há opção "restaurante".
9. **O link do convite vale 1 hora.** Vencido, a pessoa usa "Esqueci a senha" na tela de entrar.
10. **A importação compara setor e turno sem acento e sem maiúsculas.** Com mais de um setor na loja, setor em branco é recusado. Turno em branco entra no 1º turno da loja. Sexo em branco passa, e o motor usa a regra que mais protege.

## Resumo

| # | Passo | Quem | Volta |
|---|---|---|---|
| 0 | Antes: Festa de Reis (PR e semente, só se o contador respondeu), planilhas preenchidas, segmento da Panini e decisões | 🔑 Jezuis · 🤖 Claude, com o seu ok | ✅ |
| 1 | As duas empresas pelo painel do admin, uma depois da outra, com o mesmo e-mail do dono | 🔑 Jezuis · 🤖 Claude (leitura) | ⚠️ |
| 2 | Senha do dono (teste da senha mínima de 10), aceite dos dois convites e feriados das 2 lojas | 👤 Dono, com 🔑 Jezuis · 🤖 Claude (leitura) | ⚠️ |
| 3 | Horários, turnos e setores de cada loja | 👤 Dono, com 🔑 Jezuis · 🤖 Claude (leitura) | ✅ |
| 4 | Importar as equipes pela tela Equipe, com a prévia | 👤 Dono, com 🔑 Jezuis · 🤖 Claude (leitura) | ⚠️ |
| 5 | Convidar os gerentes, cada um na empresa dele (domingo ou no treino de segunda) | 👤 Dono, com 🔑 Jezuis | ✅ |
| 6 | Acompanhamento das duas empresas e estado | 🤖 Claude (leitura) e PR | ✅ |

---

## 0. Antes de começar

**0.1 Logins · 🔑 Jezuis.** Para as leituras do Claude e a semente. Se algum comando disser que o login venceu:
```
firebase login --reauth
gcloud auth login
gcloud auth application-default login
```
Conferir: `firebase login:list` e `gcloud auth list` mostram a sua conta como ativa.

**0.2 `main` atualizada · 🔑 Jezuis:** `git checkout main && git pull --ff-only`.

**0.3 Festa de Reis · 🤖 Claude, com o seu ok · Volta: ✅. Só se o contador respondeu (11/01 ou 15/01).**
1. O Claude abre um PR curto (branch `feriados-reis-2027`). Em `scripts/sementes/feriados.ts`, descomenta a linha do dia certo (linha 59 para 11/01, linha 60 para 15/01), apaga a outra e o aviso "AGUARDANDO O CONTADOR". Em `scripts/sementes/sementes.test.ts:58` ("a Festa de Reis fica fora até o contador responder"), passa a conferir o dia certo. Roda `npm test -w scripts` e o CI.
2. 🔑 Você junta o PR no GitHub ("Create a merge commit"). Depois `git checkout main && git pull --ff-only`.
3. 🤖 Claude roda a semente, **antes do passo 1**:
   ```
   cd scripts && node sementes/carregar.ts --destino prod --confirmo-producao
   ```
   **Conferir:**
   - a saída diz `2 pacotes de regras, 4 listas de feriados`;
   - por leitura, `feriados/gravatá_2027` tem **5** itens, com a Festa de Reis no dia certo.

   **Volta:** rodar de novo regrava, e é seguro repetir.

**Se o contador não respondeu:** siga. As lojas nascem sem o Reis, e ele entra à mão na tela **Loja**, **nas duas lojas**, até quarta, 06/01/2027 (antes de montar a semana de 11/01).

**0.4 Planilhas preenchidas · 🔑 Jezuis.** Em `C:\Users\jezui\Documents\piloto-importacao`, a aba **"O que preencher"** de cada arquivo diz linha por linha o que falta. Sem isto, o passo 4 para:
- **sexo** de todos (M ou F);
- **nomes:** o entregador sem nome, as duas "NOVATA", os dois com o mesmo nome no Santana, o nome com "*TERCA" na Panini e o apelido de um dos açougueiros;
- **horistas da Panini:** setor (um dos 8 do passo 3) ou tirar as 2 linhas. Sem setor, a importação recusa as duas. O sistema monta 5x2 para todos, então decidir se horista entra;
- **horário do turno de 08:36 do Santana:** a escala não tem a saída. A sugestão é 19:00, com as mesmas 8h24 e 2h de intervalo dos outros;
- **horário da Panini:** a escala só tem a entrada, 14:00. Faltam a saída, o intervalo e o horário de abrir e fechar a loja em cada dia.

**0.5 Segmento da Panini · 🔑 Jezuis, com o contador · a confirmar.** O painel **pede o segmento para criar a empresa**, e ele não muda depois (item 8 de "Como o sistema faz"). A Panini é filial, com atividade principal 56.11-2-01 (Restaurantes e similares).
- **Se estiver confirmado até domingo:** criar a Panini no passo 1b com o segmento confirmado.
- **Se não estiver:** no domingo, crie **só o Santana**. A Panini entra quando o contador responder, antes de quarta, 23/12, para dar tempo de montar a semana de 28/12, a primeira dela.
  - Nesse caso, o dono já terá o e-mail confirmado: o cadastro da Panini **não manda e-mail**. Ele sai, entra de novo e aceita o convite (item 2 de "Como o sistema faz").

**0.6 Decisões · 🔑 Jezuis, com o dono:**
- **e-mail do dono** (o mesmo nas duas empresas) e o **nome** dele;
- **mínimo de pessoas por setor.** Cuidado com os setores de 1 pessoa só: Gerência, Recebimento e Entrega no Santana; Gerência, Chapa e Catraca na Panini. Com mínimo 1, o sistema avisa falta em todo dia de folga dessa pessoa. A sugestão é mínimo 0 nesses setores;
- **feriados da 1ª semana:** a semana do piloto (21/12) tem o **Natal** (sexta, 25/12), e a de 28/12 tem o **Ano-Novo** (sexta, 01/01). Os feriados nascem como "loja fechada". Se alguma loja abre, isso muda no passo 2.

**0.7 Ter à mão:**
- o celular com o aplicativo autenticador (para o painel do admin);
- o dono do lado, com o celular e o e-mail abertos. O link vale 1 hora e costuma cair no spam.

## 1. As duas empresas pelo painel do admin · 🔑 Jezuis · Volta: ⚠️

Uma logo depois da outra, **antes de o dono abrir o link**. O formulário só aparece no computador.

1. Abra `https://escalafacil-prod-83fed.web.app/#/admin`, entre com a senha e o código do autenticador.
2. **Empresas** → **Cadastrar empresa** (`#/admin/cadastrar`).

**1a. Supermercados Santana:**

| Campo | O que pôr |
|---|---|
| Nome da empresa | **Supermercados Santana** |
| CNPJ (raiz, 8 dígitos) | **06093562** |
| Nome da loja | **Santana Loja 01** |
| Cidade | **Gravatá** (com acento) |
| UF | **PE** |
| Segmento | **Comércio** |
| Nome do dono | o do passo 0.6 |
| E-mail do dono | o do passo 0.6 (confira letra por letra) |

**Criar empresa.** A tela confirma: "O convite foi para …".

**1b. Panini Delicatessen & Bistrô** (só com o segmento confirmado; ver o passo 0.5). **Cadastrar empresa** de novo:

| Campo | O que pôr |
|---|---|
| Nome da empresa | **Panini Delicatessen & Bistrô** |
| CNPJ (raiz, 8 dígitos) | **45762174** |
| Nome da loja | **Panini Gravatá** |
| Cidade | **Gravatá** (com acento) |
| UF | **PE** |
| Segmento | o confirmado no passo 0.5 |
| Nome do dono | o mesmo do 1a |
| E-mail do dono | **o mesmo do 1a** |

**Conferir:**
- 🔑 no painel: **2 empresas**, as duas em **teste**, com 1 loja cada;
- 🤖 Claude (só leitura):
  - 2 empresas em `orgs`, com o CNPJ raiz certo e 1 loja cada (nome, Gravatá/`gravatá`, PE, segmento);
  - em cada uma, 1 membro `dono` com o **mesmo uid**, `ativo: false` e `convitePendente`;
  - `assinaturas` das duas em `teste`;
  - no Auth, 1 conta do dono, ainda sem o e-mail confirmado;
  - 1 registro "criou a empresa" na auditoria de cada uma.

  O Claude anota os **ids das duas empresas e das duas lojas**, que servem aos passos 2 e 6.

**Se der errado:**
- **Nome, CNPJ, cidade, UF ou segmento errados numa empresa:** não há tela para corrigir. Como nada foi importado ainda, apague só essa empresa: o Claude, com o seu ok, roda o `remover-empresa` (simulação, depois `--aplicar --confirmo-producao --confirmo-id <org>`). A conta do dono **fica**, porque ele é membro da outra empresa (`scripts/manutencao/remover-empresa.ts:3-4`). Depois, cadastre de novo.
- **E-mail do dono errado:** o mesmo caminho, nas empresas com o e-mail errado.

**Volta: ⚠️.** O `remover-empresa` desfaz cada empresa. A conta do Auth do dono só é apagada junto com a última empresa dele.

## 2. Senha do dono, os dois convites e os feriados · 👤 Dono, com 🔑 Jezuis · Volta: ⚠️

**2a. Senha: o 1º teste da senha mínima de 10 no prod (👤 Dono).**
1. Chegam **dois e-mails** (um por empresa), com o assunto **"Redefinir a senha do app EscalaFácil"**, remetente `noreply@escalafacil-prod-83fed.firebaseapp.com`. Olhe o **spam** e marque "Não é spam". O texto fala em "redefinir a senha": é o convite mesmo.
2. Abra o link do e-mail **mais novo**, dentro de 1 hora.
3. **Teste:** digite primeiro uma senha de **9** caracteres. Ela tem de ser **recusada**, com a mensagem "A senha precisa ter pelo menos 10 caracteres".
4. Depois, a senha de verdade, com **10 ou mais**: "Senha alterada". Só o dono digita e guarda essa senha.

**2b. Aceitar os dois convites (👤 Dono).** Ele entra em `https://escalafacil-prod-83fed.web.app` e vê os **2 convites**, um de cada empresa: **Aceitar** nos dois.

**Conferir:**
- o app mostra **"Escolha a empresa"** com as duas;
- dentro de uma, o menu da conta (as iniciais, no alto) tem **"Trocar de empresa"**;
- 🤖 Claude (só leitura): a conta com o e-mail confirmado; o dono com `ativo: true` e sem `convitePendente` nas **duas** empresas.

**2c. Feriados das 2 lojas.**
1. **Tela Loja, parte dos feriados**, em cada empresa (troque pelo menu da conta). Cada loja tem de ter **23** feriados, ou **24** com o Reis:
   - 9 nacionais de 2026 (`nacional_2026`);
   - 9 nacionais de 2027 (`nacional_2027`);
   - 1 estadual, a Data Magna, em 06/03/2027 (`pe_2027`);
   - 4 municipais (`gravatá_2027`): Emancipação, 15/03; Paixão, 26/03; São João, 24/06; Sant'Ana, 26/07/2027;
   - e a Festa de Reis, se entrou no passo 0.3.
2. 🤖 Claude (só leitura) conta por abrangência em `orgs/{org}/lojas/{loja}/config/atual`, lendo só o campo `feriados`: 18 nacionais, 1 estadual e 4 (ou 5) municipais em cada loja.
3. **Regra de cada feriado** (fechada, aberta contando ou dia normal): ajustar com o dono, sobretudo **Natal, 25/12**, e **Ano-Novo, 01/01**. Salvar.

**Se der errado:**
- **Só 1 convite aparece:** o dono sai e entra de novo. Se continuar 1, o Claude confere por leitura os dois membros.
- **O e-mail não chegou:** olhe o spam. Depois, no painel: ficha da empresa → **Reenviar convite do dono**.
- **Link vencido:** ficha → **Reenviar convite do dono**, ou "Esqueci a senha" na tela de entrar.
- **A senha de 9 foi aceita:** pare. A política de senha não está valendo. O Claude confere `passwordPolicyConfig`, lendo só esse campo (`fields=passwordPolicyConfig`). A senha que entrou precisa ser trocada por uma de 10 ou mais.
- **A senha de 10 foi recusada:** desligar a política de senha (passo 4 do `roteiro-prod-sabado.md`) e avisar o Claude.
- **Loja sem os municipais** (cidade sem acento): inclua à mão na tela Loja, com as datas acima. Ou, como nada foi importado, apague e recadastre só essa empresa (passo 1).

**Volta: ⚠️.** Os feriados mudam à mão na tela Loja (✅). Aceitar o convite não se desfaz pela tela, mas o dono pode ser tirado pelo `remover-empresa`.

## 3. Horários, turnos e setores de cada loja · 👤 Dono, com 🔑 Jezuis · Volta: ✅

Na **tela Loja** de cada empresa (troque pelo menu da conta). Ao fim, **Salvar**. A tela confere antes e diz o que falta.

**Supermercados Santana → Santana Loja 01**
- **Horários:** de segunda a sábado, 07:00 às 20:00; **domingo fechado**, porque na escala todos folgam no domingo. Confirmar com o dono.
- **Turnos:** apagar **Manhã** e **Tarde**, do padrão, e criar os 4 abaixo. Os nomes têm letras iniciais diferentes (A, C, I, F) e são os da coluna "Turno" da planilha:

  | Turno | Início | Fim | Pausa | Na planilha |
  |---|---|---|---|---|
  | Abertura | 07:00 | 17:24 | 120 min (11:00–13:00) | 7 pessoas (com o entregador) |
  | Comercial | 08:00 | 18:24 | 120 min (12:00–14:00) | 7 pessoas |
  | Intermediário | 08:36 | **a confirmar** (sugestão 19:00) | 120 min | 1 pessoa |
  | Fechamento | 09:36 | 20:00 | 120 min (13:00–15:00) | 8 pessoas (com a gerência) |

- **Setores (9):** Gerência (1), Caixa (4), Entrega (1), Atendimento (5), Recebimento (1), Balcão (2), Açougue (2), Administrativo (4: financeiro e auxiliares) e Fiscal (3). Apagar o **Geral**. Mínimos: os do passo 0.6.

**Panini Delicatessen & Bistrô → Panini Gravatá**
- **Horários:** os 7 dias abertos (a Panini monta de segunda a domingo a partir da semana de 28/12), com abertura e fechamento a confirmar (passo 0.4).
- **Turnos:** **aproveitar o Tarde** que já existe (código T): início **14:00**, fim e pausa a confirmar (passo 0.4). Apagar o **Manhã**. Assim, quem vier com o turno em branco entra no Tarde.
- **Setores (8):** Gerência (1), Caixa (2), Self (4), Chapa (1), Catraca (1), Salão (5), Balcão (2) e Cozinha (4), mais as horistas, se entrarem. Apagar o **Geral**. Mínimos: os do passo 0.6.

Os números entre parênteses são as pessoas de cada setor nas planilhas. Eles são os que o passo 4 confere.

**Conferir** (🤖 Claude, só leitura, em `config/atual` de cada loja, lendo só `dias`, `turnos` e `setores`):
- Santana com 4 turnos de códigos A, C, I e F e 9 setores, sem o Geral;
- Panini com 1 turno T às 14:00 e 8 setores, sem o Geral;
- os nomes batem com as planilhas.

**Se der errado:**
- "Dois turnos começam com a mesma letra": troque o nome de um deles e corrija a coluna "Turno" da planilha igual.
- "Pausa entre 0 e 180 minutos": a pausa é em minutos (120, e não 2).

**Volta: ✅.** A tela Loja muda de novo. O turno apagado vai para os arquivados.

## 4. Importar as equipes · 👤 Dono, com 🔑 Jezuis · Volta: ⚠️

Faça do seu computador, onde estão as planilhas, com o dono entrado no app. Ao terminar, **saia da conta dele**. **Confira no alto da tela que está na empresa certa** antes de importar (troque pelo menu da conta).

1. Na empresa certa → **Equipe** → **Importar planilha** → escolha o arquivo:
   - Supermercados Santana: `importacao-santana-loja-01.xlsx`;
   - Panini Delicatessen & Bistrô: `importacao-panini-gravata.xlsx`.
2. **Prévia** (nada é gravado ainda). Ela mostra quantas pessoas são **novas**, quantas **com mudança** e quantas **já cadastradas, sem mudança**, e as linhas com problema pelo número da linha da planilha.

   | Loja | Linhas | O que a prévia tem de mostrar |
   |---|---|---|
   | Santana Loja 01 | 23 | **23 novas**, nenhuma linha com problema |
   | Panini Gravatá | 22 | **22 novas** (ou 20, se as horistas saíram), nenhuma linha com problema |

   Conferido localmente em 18/12/2026, com os setores e turnos do passo 3, nas planilhas ainda sem os amarelos preenchidos:
   - Santana: só a **linha 7** era recusada (falta o nome);
   - Panini: só as **linhas 22 e 23** eram recusadas (falta o setor);
   - sem o turno Intermediário, a **linha 6** do Santana também cai.
3. Tem linha com problema? Feche, corrija a planilha e escolha o arquivo de novo.
4. **Gravar.**

**Conferir:**
- 🔑 a lista da Equipe mostra **23** pessoas no Santana e **22** (ou 20) na Panini, e nenhuma da outra empresa;
- 🤖 Claude (só leitura) conta, em cada loja, os colaboradores ativos por setor e por turno (os números do passo 3) e quantos estão sem sexo (tem de dar **0**). Não lista nomes.

**Se der errado:**
- **Importou na empresa errada:** pare. Desligue as pessoas na tela Equipe dessa empresa e importe na certa. Ou, se nada mais foi feito, o Claude apaga e recria só essa empresa (passo 1).
- **Pessoa que não devia entrar:** desligue na tela Equipe.
- **Dado errado** (setor, turno, sexo): corrija na planilha e importe de novo. A importação reconhece quem já entrou (pelo CPF; sem CPF, por nome e função) e mostra "com mudança", sem cadastrar duas vezes. **Cuidado:** mudar o nome **e** a função da mesma pessoa de uma vez faz ela entrar como nova. Mude um dos dois pela tela Equipe.

**Volta: ⚠️.** Não há "desfazer importação": quem entrou por engano é desligado, um por um.

## 5. Convidar os gerentes · 👤 Dono, com 🔑 Jezuis · Volta: ✅

O link vale **1 hora**. Convide só quando o gerente puder abrir o e-mail **na hora**.

- **Sugestão: no treino de segunda**, com cada gerente do lado, o celular na mão e o e-mail aberto. A mensagem pronta está em `docs/piloto/mensagens-whatsapp.md`.
- **No domingo,** só se o gerente estiver disponível na hora.

**Como (👤 Dono):** **na empresa do gerente** → **Empresa** → **Pessoas e acessos** → **Convidar pessoa**, com nome, e-mail, papel **Gerente** e a loja dele.
- O gerente do Santana é convidado na empresa Supermercados Santana, e o da Panini na Panini Delicatessen & Bistrô. Cada um só vê a empresa em que foi convidado.

Ao gerente, diga três coisas:
- o e-mail cai no **spam** ("Não é spam") e fala em "redefinir a senha", mas é o convite;
- senha com **pelo menos 10 letras ou números**;
- ao entrar, tocar em **Aceitar**.

**Conferir:** na lista, "Convite pendente" até ele aceitar; depois a marca some.

**Se der errado:**
- Link vencido: "Esqueci a senha" na tela de entrar.
- E-mail ou loja errados: **Alterar**, ou **Cancelar convite** e convidar de novo.

**Volta: ✅.** Cancelar o convite ou mudar o acesso.

## 6. Acompanhamento e estado · 🤖 Claude · Volta: ✅

1. **Acompanhamento** (só lê), uma vez por empresa, com os ids anotados no passo 1:
   ```
   cd scripts && node acompanhamento/acompanhamento.ts --destino prod --org <id do Santana> --semana 2026-12-21
   cd scripts && node acompanhamento/acompanhamento.ts --destino prod --org <id da Panini> --semana 2026-12-21
   ```
   **Conferir:** os dois rodam sem erro e listam a loja de cada empresa como "não montada", o esperado antes da 1ª semana.
2. **Estado:** `/salvar-contexto` numa branch nova, com:
   - os ids das 2 empresas e das 2 lojas;
   - os números conferidos (feriados, turnos, setores e pessoas por loja);
   - se o Reis entrou e o segmento da Panini;
   - o resultado do teste da senha;
   - o que ficou para depois (convites dos gerentes, horário da Panini, horistas, mínimos).

   PR para você juntar.

---

## Se der errado

| Situação | O que fazer |
|---|---|
| Empresa criada com dado errado, antes de importar | `remover-empresa` só dela (simulação, depois `--aplicar`), com o seu ok, e cadastrar de novo (passo 1). A conta do dono fica, se ele for membro da outra |
| Loja sem os feriados de Gravatá | Incluir à mão na tela Loja (datas no passo 2c) |
| Rodou a semente do Reis depois de criar as lojas | Incluir o Reis à mão na tela Loja das 2 lojas |
| Senha de 9 aceita, ou de 10 recusada | Parar; o Claude confere só `passwordPolicyConfig` (passo 2a) |
| Só 1 dos 2 convites aparece | Sair e entrar de novo; o Claude confere os membros por leitura |
| Convite do dono ou do gerente vencido | Dono: ficha da empresa → Reenviar convite do dono. Gerente: "Esqueci a senha" |
| Importação recusa linhas | Corrigir a planilha pela linha que a prévia diz e escolher de novo; nada é gravado antes de "Gravar" |
| Importou na empresa errada | Desligar na tela Equipe e importar na certa (passo 4) |
| Painel do admin não abre | `roteiro-prod-sabado.md`, passos 3 e 8; sem o celular, `npm run admin:recuperar -w scripts` |
| Erro de servidor em qualquer tela | Anotar a mensagem e a hora; o Claude olha o Error Reporting do prod (só leitura) |
