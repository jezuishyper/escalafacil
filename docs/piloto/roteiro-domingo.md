# Roteiro do domingo, 20/12/2026: empresa, lojas e equipes do piloto

Tudo aqui mexe no **escalafacil-prod** (`escalafacil-prod-83fed`). Nada foi feito ainda: este roteiro foi escrito em 18/12/2026 a partir do código (painel do admin, `criarEmpresa`, `criarLoja`, tela Loja, importação), sem tocar no prod.

**Como ler:**
- **Quem:**
  - 🔑 **Jezuis** = só você (painel do admin com o código do celular, telas do app, console);
  - 👤 **Dono** = a pessoa do e-mail do dono. Só ela cria a senha dela e aceita o convite. Depois disso, as telas da empresa (Lojas, Loja, Equipe, Pessoas) abrem na conta dela: ela entra e você opera ao lado, porque o admin da plataforma não é membro da empresa e não vê nada dentro dela;
  - 🤖 **Claude, com o seu ok** = um comando que o Claude roda depois que você disser "pode" naquele passo;
  - 🤖 **Claude (só leitura)** = conferência no banco, sem gravar nada. Nas conferências o Claude só **conta** (pessoas, setores, turnos, feriados); não lista nome, CPF nem telefone.
- **Volta:** ✅ desfaz fácil · ⚠️ desfaz em parte ou com trabalho · ❌ não tem volta.
- Comandos no **Git Bash**, na pasta do projeto (`C:\Users\jezui\Documents\escalafacil`), na `main` atualizada.
- **Dados pessoais:** as planilhas de importação ficam em `C:\Users\jezui\Documents\piloto-importacao`, **fora do repositório**. Não mande por grupo de WhatsApp. Este roteiro não tem nome, CPF nem telefone de ninguém.
- Se um passo der errado, **pare** e veja "Se der errado" no passo e no fim. Não pule para o próximo.

**Tempo:** cerca de 2h (uns 30 minutos por loja nos passos 3 e 4).

## Como o sistema faz (lido no código, 18/12/2026)

1. **O painel do admin cria, de uma vez, a empresa, a primeira loja e o convite do dono** (`criarEmpresa`, `functions/src/empresa.ts`). A **segunda loja só o dono cria**, em **Empresa > Lojas** (`criarLoja` exige o papel `dono`), depois de aceitar o convite. Por isso o passo 1 já cria o **Santana**, e a **Panini** entra no passo 2.
2. **A loja copia os feriados só quando é criada**, pela cidade e pela UF digitadas (`gravarLojaNova`, `functions/src/lojas.ts`): procura `nacional_`, `pe_` e `{cidade em minúsculas}_` de 2026 e de 2027. A cidade tem de ser **"Gravatá", com acento**, e a UF **"PE"**. Com "Gravata", a loja nasce sem os municipais. Feriado gravado na semente depois disso não chega à loja.
3. **Loja nova nasce com o padrão** (`configInicial`, `functions/src/padroes.ts`): de segunda a sábado das 08:00 às 20:00, domingo fechado; turnos **Manhã** (M, 08:00–17:24) e **Tarde** (T, 10:36–20:00), com 60 minutos de pausa; um setor **Geral**, com mínimo 1. O passo 3 troca tudo isso.
4. **O código do turno é a 1ª letra do nome**, e a tela recusa dois turnos com a mesma letra ("Dois turnos começam com a mesma letra"). A pausa vai de 0 a 180 minutos.
5. **O segmento** (comércio ou serviços) muda o limite de domingos seguidos dos homens (`maxDomingosSeguidos`, `packages/motor/src/regras.ts`), e **não há tela para mudar depois**.
6. **O link do convite vale 1 hora.** Vencido, a pessoa usa "Esqueci a senha" na tela de entrar.
7. **A importação compara setor e turno sem acento e sem maiúsculas** ("Salao" acha "Salão"). Com mais de um setor na loja, setor em branco é recusado. Turno em branco entra no 1º turno da loja. Sexo em branco passa, e o motor usa a regra que mais protege.

## Resumo

| # | Passo | Quem | Volta |
|---|---|---|---|
| 0 | Antes: Festa de Reis (PR e semente, só se o contador respondeu), planilhas preenchidas, decisões e o dono disponível | 🔑 Jezuis · 🤖 Claude, com o seu ok | ✅ |
| 1 | Empresa, loja Santana e convite do dono, pelo painel do admin; teste da senha mínima de 10 | 🔑 Jezuis · 👤 Dono (senha) | ⚠️ |
| 2 | Dono aceita o convite e cria a Panini; feriados das 2 lojas | 👤 Dono, com 🔑 Jezuis · 🤖 Claude (leitura) | ⚠️ |
| 3 | Horários, turnos e setores das 2 lojas | 👤 Dono, com 🔑 Jezuis · 🤖 Claude (leitura) | ✅ |
| 4 | Importar as equipes pela tela Equipe, com a prévia | 👤 Dono, com 🔑 Jezuis · 🤖 Claude (leitura) | ⚠️ |
| 5 | Convidar os gerentes (domingo ou no treino de segunda) | 👤 Dono, com 🔑 Jezuis | ✅ |
| 6 | Acompanhamento e estado | 🤖 Claude (leitura) e PR | ✅ |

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
**Se rodou a semente depois de criar as lojas:** o Reis não chega a elas. Entra à mão na tela Loja das duas.

**0.4 Planilhas preenchidas · 🔑 Jezuis.** Em `C:\Users\jezui\Documents\piloto-importacao`, a aba **"O que preencher"** de cada arquivo diz linha por linha o que falta. Sem isto, o passo 4 para:
- **sexo** de todos (M ou F);
- **nomes:** o entregador sem nome, as duas "NOVATA", os dois com o mesmo nome no Santana, o nome com "*TERCA" na Panini e o apelido de um dos açougueiros;
- **horistas da Panini:** setor (um dos 8 do passo 3) ou tirar as 2 linhas. Sem setor, a importação recusa as duas. O sistema monta 5x2 para todos, então decidir se horista entra;
- **horário do turno de 08:36 do Santana:** a escala não tem a saída. A sugestão é 19:00, com as mesmas 8h24 e 2h de intervalo dos outros;
- **horário da Panini:** a escala só tem a entrada, 14:00. Faltam a saída, o intervalo e o horário de abrir e fechar a loja em cada dia.

**0.5 Decisões · 🔑 Jezuis, com o dono:**
- **nome da empresa** (o que aparece no app; até 120 letras) e o **CNPJ raiz** (8 dígitos, opcional);
- **nome e e-mail do dono** real;
- **segmento:** **Comércio** no Santana. Na Panini, por ser delicatessen e bistrô, confirmar com o contador se é comércio ou serviços. **Não muda depois** (item 5 de "Como o sistema faz");
- **mínimo de pessoas por setor.** Cuidado com os setores de 1 pessoa só: Gerência, Recebimento e Entrega no Santana; Gerência, Chapa e Catraca na Panini. Com mínimo 1, o sistema avisa falta em todo dia de folga dessa pessoa. A sugestão é mínimo 0 nesses setores, a não ser que alguém de outro setor cubra;
- **feriados da 1ª semana:** a semana do piloto (21/12) tem o **Natal** (sexta, 25/12), e a de 28/12 tem o **Ano-Novo** (sexta, 01/01). Os feriados nascem como "loja fechada". Se alguma loja abre, isso muda no passo 3.

**0.6 Combinar com o dono · 🔑 Jezuis.** Ele precisa estar junto (ou em chamada) do passo 1 ao 4: com o e-mail aberto para o link, que vale 1 hora e costuma cair no spam, e para entrar na conta dele nos passos 2 a 5.

**0.7 Ter à mão:** o celular com o aplicativo autenticador (para entrar no painel do admin).

## 1. Empresa, loja Santana e convite do dono · 🔑 Jezuis · 👤 Dono · Volta: ⚠️

**1a. Cadastrar (🔑 Jezuis).** O formulário só aparece no computador.
1. Abra `https://escalafacil-prod-83fed.web.app/#/admin`, entre com a senha e o código do autenticador.
2. **Empresas** → **Cadastrar empresa** (`#/admin/cadastrar`) e preencha:

   | Campo | O que pôr |
   |---|---|
   | Nome da empresa | o do passo 0.5 |
   | CNPJ (raiz, 8 dígitos) | o do passo 0.5, ou em branco |
   | Nome da loja | **Supermercados Santana Loja 01** |
   | Cidade | **Gravatá** (com acento) |
   | UF | **PE** |
   | Segmento | **Comércio** |
   | Nome do dono | o do passo 0.5 |
   | E-mail do dono | o do passo 0.5 (confira letra por letra) |

3. **Criar empresa.** A tela confirma: "O convite foi para …".

**Conferir:**
- 🔑 no painel: **1 empresa**, situação **teste**, 1 loja;
- 🤖 Claude (só leitura):
  - 1 empresa em `orgs`, com 1 loja e 1 membro com papel `dono`, `ativo: false` e `convitePendente`;
  - `assinaturas/{org}` em `teste`;
  - no Auth, a conta do dono criada e ainda sem o e-mail confirmado;
  - 1 registro "criou a empresa" na auditoria.

  O Claude anota o **id da empresa**, que serve ao passo 6.

**1b. Senha do dono: o 1º teste da senha mínima de 10 no prod (👤 Dono).**
1. O e-mail chega com o assunto **"Redefinir a senha do app EscalaFácil"**, remetente `noreply@escalafacil-prod-83fed.firebaseapp.com`. Olhe o **spam** e marque "Não é spam". O texto fala em "redefinir a senha": é o convite mesmo.
2. Abra o link **dentro de 1 hora**.
3. **Teste:** digite primeiro uma senha de **9** caracteres. Ela tem de ser **recusada**, com a mensagem "A senha precisa ter pelo menos 10 caracteres".
4. Depois, a senha de verdade, com **10 ou mais**: "Senha alterada". Só o dono digita e guarda essa senha.

**Conferir** (🤖 Claude, só leitura): a conta do dono passa a ter o e-mail confirmado.

**Se der errado:**
- **Cidade, UF, segmento ou nome da loja errados:** nada foi importado ainda, então o mais limpo é apagar e criar de novo. O Claude, com o seu ok, roda o `remover-empresa`: primeiro a simulação, depois `--aplicar --confirmo-producao --confirmo-id <org>`, como no passo 2 do `roteiro-prod-sabado.md`. Isso apaga a empresa, a loja, a assinatura e a conta do dono no Auth. Depois, refaça o 1a.
- **E-mail do dono errado:** o mesmo caminho acima (o "Reenviar convite" manda para o mesmo e-mail).
- **O e-mail não chegou:** olhe o spam. Depois, no painel: ficha da empresa → **Reenviar convite do dono**.
- **Link vencido:** ficha → **Reenviar convite do dono**, ou "Esqueci a senha" na tela de entrar.
- **A senha de 9 foi aceita:** pare. A política de senha não está valendo. O Claude confere `passwordPolicyConfig`, lendo só esse campo (`fields=passwordPolicyConfig`). A senha que entrou precisa ser trocada por uma de 10 ou mais.
- **A senha de 10 foi recusada:** desligar a política de senha (passo 4 do `roteiro-prod-sabado.md`) e avisar o Claude.

**Volta: ⚠️.** O `remover-empresa` desfaz tudo, mas a conta do Auth do dono vai junto: convite novo e senha nova.

## 2. Dono aceita o convite, cria a Panini e as 2 lojas recebem os feriados · 👤 Dono, com 🔑 Jezuis · Volta: ⚠️

**2a. Aceitar (👤 Dono).** Ele entra em `https://escalafacil-prod-83fed.web.app` com o e-mail e a senha dele. O app mostra o convite da empresa: **Aceitar**.
**Conferir:** o app abre na empresa e mostra a loja Santana. Por leitura (🤖 Claude), o membro do dono passa a ter `ativo: true` e não tem mais `convitePendente`.

**2b. Criar a Panini (👤 Dono).** **Empresa** → **Lojas** → **Nova loja**:
- Nome: **Panini Delicatessen & Bistrô**;
- Cidade: **Gravatá** (com acento); UF: **PE**;
- Segmento: o decidido no passo 0.5.

**Conferir:** Empresa > Lojas mostra **2 lojas**.

**2c. Feriados das 2 lojas.**
1. **Tela Loja, parte dos feriados** de cada loja (🔑 com o dono). Cada uma tem de ter **23** feriados, ou **24** com o Reis:
   - 9 nacionais de 2026 (`nacional_2026`);
   - 9 nacionais de 2027 (`nacional_2027`);
   - 1 estadual, a Data Magna, em 06/03/2027 (`pe_2027`);
   - 4 municipais (`gravatá_2027`): Emancipação, 15/03; Paixão, 26/03; São João, 24/06; Sant'Ana, 26/07/2027;
   - e a Festa de Reis, se entrou no passo 0.3.
2. 🤖 Claude (só leitura) conta por abrangência em `orgs/{org}/lojas/{loja}/config/atual`, lendo só o campo `feriados` (`mask.fieldPaths=feriados`): 18 nacionais, 1 estadual e 4 (ou 5) municipais em cada loja.
3. **Regra de cada feriado** (fechada, aberta contando ou dia normal): ajustar com o dono, sobretudo **Natal, 25/12**, e **Ano-Novo, 01/01**. Salvar.

**Se der errado:**
- **A Panini ficou sem os municipais** (cidade sem acento): não precisa apagar nada. Inclua à mão na tela Loja os 4 municipais (e o estadual, se faltar), com as datas acima.
- **Nome da Panini errado:** não há tela para renomear a loja. Avise o Claude: corrigir o nome é uma gravação do servidor, a combinar à parte.
- **O convite não aparece ao entrar:** confira se ele entrou com o mesmo e-mail do convite. Aceitar exige o e-mail confirmado, o que acontece ao criar a senha pelo link.

**Volta: ⚠️.** A loja não se apaga pela tela. Os feriados mudam à mão na tela Loja (✅).

## 3. Horários, turnos e setores das 2 lojas · 👤 Dono, com 🔑 Jezuis · Volta: ✅

Na **tela Loja** de cada loja (só o dono e o supervisor mudam). Ao fim, **Salvar**. A tela confere antes e diz o que falta.

**Santana (Supermercados Santana Loja 01)**
- **Horários:** de segunda a sábado, 07:00 às 20:00; **domingo fechado**, porque na escala todos folgam no domingo. Confirmar com o dono.
- **Turnos:** apagar **Manhã** e **Tarde**, do padrão, e criar os 4 abaixo. Os nomes têm letras iniciais diferentes (A, C, I, F) e são os da coluna "Turno" da planilha:

  | Turno | Início | Fim | Pausa | Na planilha |
  |---|---|---|---|---|
  | Abertura | 07:00 | 17:24 | 120 min (11:00–13:00) | 7 pessoas (com o entregador) |
  | Comercial | 08:00 | 18:24 | 120 min (12:00–14:00) | 7 pessoas |
  | Intermediário | 08:36 | **a confirmar** (sugestão 19:00) | 120 min | 1 pessoa |
  | Fechamento | 09:36 | 20:00 | 120 min (13:00–15:00) | 8 pessoas (com a gerência) |

- **Setores (9):** Gerência (1), Caixa (4), Entrega (1), Atendimento (5), Recebimento (1), Balcão (2), Açougue (2), Administrativo (4: financeiro e auxiliares) e Fiscal (3). Apagar o **Geral**. Mínimos: os do passo 0.5.

**Panini (Panini Delicatessen & Bistrô)**
- **Horários:** os 7 dias abertos (a Panini monta de segunda a domingo a partir da semana de 28/12), com abertura e fechamento a confirmar (passo 0.4).
- **Turnos:** **aproveitar o Tarde** que já existe (código T): início **14:00**, fim e pausa a confirmar (passo 0.4). Apagar o **Manhã**. Assim, quem vier com o turno em branco entra no Tarde.
- **Setores (8):** Gerência (1), Caixa (2), Self (4), Chapa (1), Catraca (1), Salão (5), Balcão (2) e Cozinha (4), mais as horistas, se entrarem. Apagar o **Geral**. Mínimos: os do passo 0.5.

Os números entre parênteses são as pessoas de cada setor nas planilhas. Eles são os que o passo 4 confere.

**Conferir** (🤖 Claude, só leitura, em `config/atual` de cada loja, lendo só `dias`, `turnos` e `setores`):
- Santana com 4 turnos de códigos A, C, I e F e 9 setores, sem o Geral;
- Panini com 1 turno T às 14:00 e 8 setores, sem o Geral;
- os nomes batem com as planilhas.

**Se der errado:**
- "Dois turnos começam com a mesma letra": troque o nome de um deles e corrija a coluna "Turno" da planilha igual.
- "Pausa entre 0 e 180 minutos": a pausa é em minutos (120, e não 2).

**Volta: ✅.** A tela Loja muda de novo. O turno apagado vai para os arquivados, e as semanas já publicadas guardam o retrato.

## 4. Importar as equipes · 👤 Dono, com 🔑 Jezuis · Volta: ⚠️

Faça do seu computador, onde estão as planilhas, com o dono entrado no app. Ao terminar, **saia da conta dele**.

1. Escolha a loja → **Equipe** → **Importar planilha** → escolha o arquivo da loja:
   - Santana: `importacao-santana-loja-01.xlsx`;
   - Panini: `importacao-panini-gravata.xlsx`.
2. **Prévia** (nada é gravado ainda). Ela mostra quantas pessoas são **novas**, quantas **com mudança** e quantas **já cadastradas, sem mudança**, e as linhas com problema pelo número da linha da planilha.

   | Loja | Linhas | O que a prévia tem de mostrar |
   |---|---|---|
   | Santana | 23 | **23 novas**, nenhuma linha com problema |
   | Panini | 22 | **22 novas** (ou 20, se as horistas saíram), nenhuma linha com problema |

   Conferido localmente em 18/12/2026, com os setores e turnos do passo 3, nas planilhas ainda sem os amarelos preenchidos:
   - Santana: só a **linha 7** era recusada (falta o nome);
   - Panini: só as **linhas 22 e 23** eram recusadas (falta o setor);
   - sem o turno Intermediário, a **linha 6** do Santana também cai.
3. Tem linha com problema? Feche, corrija a planilha e escolha o arquivo de novo.
4. **Gravar.**

**Conferir:**
- 🔑 a lista da Equipe mostra **23** pessoas no Santana e **22** (ou 20) na Panini;
- 🤖 Claude (só leitura) conta, em cada loja, os colaboradores ativos por setor e por turno (os números do passo 3) e quantos estão sem sexo (tem de dar **0**). Não lista nomes.

**Se der errado:**
- **Pessoa que não devia entrar:** desligue na tela Equipe.
- **Dado errado** (setor, turno, sexo): corrija na planilha e importe de novo. A importação reconhece quem já entrou (pelo CPF; sem CPF, por nome e função) e mostra "com mudança", sem cadastrar duas vezes. **Cuidado:** mudar o nome **e** a função da mesma pessoa de uma vez faz ela entrar como nova. Mude um dos dois pela tela Equipe.
- **A prévia pergunta quem é a pessoa:** só acontece se já houver duas pessoas cadastradas com o mesmo nome e função. Escolha na prévia, ou "nova".

**Volta: ⚠️.** Não há "desfazer importação": quem entrou por engano é desligado, um por um.

## 5. Convidar os gerentes · 👤 Dono, com 🔑 Jezuis · Volta: ✅

O link vale **1 hora**. Convide só quando o gerente puder abrir o e-mail **na hora**.

- **Sugestão: no treino de segunda**, com cada gerente do lado, o celular na mão e o e-mail aberto. A mensagem pronta está em `docs/piloto/mensagens-whatsapp.md`.
- **No domingo,** só se o gerente estiver disponível na hora.

**Como (👤 Dono):** **Empresa** → **Pessoas e acessos** → **Convidar pessoa**, com nome, e-mail, papel **Gerente** e a loja dele.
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

1. **Acompanhamento** (só lê), com o id da empresa anotado no passo 1:
   ```
   cd scripts && node acompanhamento/acompanhamento.ts --destino prod --org <id da empresa> --semana 2026-12-21
   ```
   **Conferir:** roda sem erro e lista as **2 lojas** como "não montada", o esperado antes da 1ª semana.
2. **Estado:** `/salvar-contexto` numa branch nova, com:
   - o id da empresa e das 2 lojas;
   - os números conferidos (feriados, turnos, setores e pessoas por loja);
   - se o Reis entrou;
   - o resultado do teste da senha;
   - o que ficou para depois (convites dos gerentes, horário da Panini, horistas, mínimos).

   PR para você juntar.

---

## Se der errado

| Situação | O que fazer |
|---|---|
| Empresa criada com dado errado, antes de importar | `remover-empresa` (simulação, depois `--aplicar`), com o seu ok, e criar de novo (passo 1) |
| Loja sem os feriados de Gravatá | Incluir à mão na tela Loja (datas no passo 2c) |
| Rodou a semente do Reis depois de criar as lojas | Incluir o Reis à mão na tela Loja das 2 lojas |
| Senha de 9 aceita, ou de 10 recusada | Parar; o Claude confere só `passwordPolicyConfig` (passo 1b) |
| Convite do dono ou do gerente vencido | Dono: ficha da empresa → Reenviar convite do dono. Gerente: "Esqueci a senha" |
| Importação recusa linhas | Corrigir a planilha pela linha que a prévia diz e escolher de novo; nada é gravado antes de "Gravar" |
| Pessoa importada por engano | Desligar na tela Equipe |
| Painel do admin não abre | `roteiro-prod-sabado.md`, passos 3 e 8; sem o celular, `npm run admin:recuperar -w scripts` |
| Erro de servidor em qualquer tela | Anotar a mensagem e a hora; o Claude olha o Error Reporting do prod (só leitura) |
