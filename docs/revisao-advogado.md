# EscalaFácil 5x2 — textos do motor para revisão jurídica

Data: 16/12/2026. Fonte: `packages/motor/src/problemas.ts`, `packages/motor/src/regras.ts` e `packages/motor/src/pacote.ts`.

Este documento reúne **tudo o que o sistema diz ao gestor** quando confere uma escala: a mensagem de cada problema, a explicação e a base legal citada. Peço ao advogado que confira três coisas em cada item:

1. A regra está certa?
2. A mensagem e a explicação estão corretas e claras para um gerente de loja?
3. A base legal citada é a correta?

Na seção 5 estão as dúvidas que precisam de decisão.

Como ler: o que está entre `{chaves}` é preenchido pelo sistema (ex.: `{horas}` vira "42h40").

**Gravidade:**
- **bloqueia**: a semana não pode ser publicada.
- **alerta**: aparece na tela, mas não impede a publicação.

---

## 1. Parâmetros da lei usados pelo sistema

Os números abaixo não estão escritos no programa: ficam num "pacote de regras" com data de início, para poderem mudar sem mexer no código.

| Parâmetro | De 16/12/2026 a 15/12/2027 | A partir de 16/12/2027 |
|---|---|---|
| Limite semanal | 42h | 40h |
| Limite diário em 5x2 | 8h24 | 8h |
| Divisor do salário-hora | 210 | 200 |
| Folgas por semana | 2 | 2 |
| Dias seguidos (máximo), contando a semana anterior e a seguinte | 6 | 6 |
| Descanso entre jornadas | 11h; 35h com 1 folga no meio; 59h com 2 folgas no meio | igual |
| Domingos seguidos — homem no comércio | 2 (folga em 1 a cada 3 domingos) | igual |
| Domingos seguidos — homem em serviços | 3 | igual |
| Domingos seguidos — mulher | 1 (folga em domingos alternados) | igual |
| Domingos seguidos — sexo não informado | 1 (regra mais protetora) | igual |
| Pausa mínima | 15 min acima de 4h de trabalho; 1h acima de 6h | igual |
| Pausa máxima sem acordo coletivo | 2h | igual |

---

## 2. Problemas da semana de uma pessoa

### 2.1 Loja fechada no dia
- **Quando:** a pessoa está escalada num dia em que a loja não abre.
- **Gravidade:** bloqueia.
- **Mensagem:** `A loja não abre na {segunda|terça|quarta|quinta|sexta}.` ou `A loja não abre no {sábado|domingo}.`
- **Explicação:** A pessoa está escalada num dia em que a loja não abre.
- **Base legal citada:** Horário de funcionamento da loja (regra de cadastro, não de lei).

### 2.2 Feriado com a loja fechada
- **Quando:** a pessoa está escalada num feriado em que a loja fecha.
- **Gravidade:** bloqueia.
- **Mensagem:** `A loja fecha no feriado de {dd/mm} ({nome do feriado}).`
- **Explicação:** A loja fecha neste feriado, então ninguém pode ser escalado.
- **Base legal citada:** Feriados cadastrados para a cidade da loja.

### 2.3 Feriado com a loja aberta (só aviso, não é problema)
- **Quando:** a pessoa trabalha num feriado em que a loja abre "contando como feriado".
- **Aviso:** `{Dia da semana}: Feriado "{nome}" (adicional/compensação 100%).`
- **Base legal:** nenhuma citada na tela. **Sugestão a confirmar:** Lei 605/1949, art. 9º.

### 2.4 Rodízio de domingos
- **Quando:** trabalhar neste domingo daria mais domingos seguidos do que o permitido.
- **Gravidade:** bloqueia.
- **Mensagem (mulher):** `Seriam {n} domingos seguidos. A lei dá às mulheres folga em domingos alternados.`
- **Mensagem (homem):** `Seriam {n} domingos seguidos. O máximo é {2 no comércio | 3 em serviços}.`
- **Mensagem (sexo não informado):** `Seriam {n} domingos seguidos. Informe o sexo em Equipe, porque a regra muda.`
- **Explicação:** No comércio, o descanso precisa cair no domingo de tempos em tempos. Para mulheres, a folga no domingo é quinzenal. Sem o sexo informado, vale a regra mais protetora.
- **Base legal citada:** Lei 10.101/2000, art. 6º; CLT, art. 386.

### 2.5 Folgas de menos na 5x2
- **Quando:** a semana tem mais dias de trabalho do que a 5x2 permite.
- **Gravidade:** bloqueia.
- **Mensagem:** `{Ficaria só 1 folga | Ficaria sem folga} na semana. {resumo da semana}`
- **Resumo da semana:**
  - sem feriado: `Na escala 5x2 são {n} dias de trabalho e {m} folgas.`
  - com feriado: `Na semana com feriado são {n} dias de trabalho, o feriado e {m} folgas.`
- **Explicação:** Na escala 5x2, cada semana tem 2 folgas. O feriado é um direito à parte e não conta como folga.
- **Base legal citada:** EC 141/2026; Portaria MTE 2.041/2026, art. 4º.

### 2.6 Dias de trabalho de menos
- **Quando:** a semana tem menos dias de trabalho do que a 5x2 pede.
- **Gravidade:** bloqueia.
- **Mensagem:** `Seriam {n} folgas na semana. {resumo da semana, como no item 2.5}`
- **Explicação:** A pessoa ficou com menos dias de trabalho do que a escala 5x2 pede.
- **Base legal citada:** EC 141/2026; Portaria MTE 2.041/2026, art. 4º.
- **Observação:** quando a pessoa já vem de vários dias seguidos da semana anterior, o sistema baixa esse mínimo para não passar de 6 dias seguidos.

### 2.7 Limite semanal
- **Quando:** a soma das horas da semana passa do limite (42h ou 40h).
- **Gravidade:** bloqueia. Vira **alerta** quando o excesso vem só de um turno cadastrado acima do limite diário; nesse caso o gestor corrige o turno (ver dúvida 5.6).
- **Mensagem:** `Seriam {horas} na semana. O máximo é {42h|40h}.`
- **Explicação:** A soma das horas da semana passa do limite. No modo de equipe compartilhada, as horas em outras lojas também contam.
- **Base legal citada:** EC 141/2026.

### 2.8 Dias seguidos
- **Quando:** a pessoa trabalharia mais de 6 dias seguidos, contando a semana anterior e a seguinte.
- **Gravidade:** bloqueia.
- **Mensagem:** `Seriam {n} dias seguidos de trabalho. O máximo é 6.`
- **Explicação:** A pessoa trabalharia mais dias seguidos do que o permitido, contando a semana anterior e a seguinte.
- **Base legal citada:** EC 141/2026; CLT, art. 67.

### 2.9 Descanso entre jornadas
- **Quando:** o intervalo entre o fim de uma jornada e o começo da seguinte é menor que o mínimo.
- **Gravidade:** bloqueia.
- **Mensagem:** `Só {horas} de descanso entre {Dia} e {Dia}{, com 1 folga no meio | , com 2 folgas no meio}. O mínimo é {11h|35h|59h}.`
- **Explicação:** Entre o fim de uma jornada e o começo da outra precisa haver o descanso mínimo: 11h, ou 35h com 1 folga no meio, ou 59h com 2 folgas.
- **Base legal citada:** CLT, arts. 66 e 67.

---

## 3. Problemas do turno cadastrado (alerta, não bloqueia)

Estes avisos dizem respeito ao turno que o gestor cadastrou, não à montagem da semana. O sistema avisa, mas não muda o turno sozinho.

### 3.1 Turno acima do limite diário
- **Mensagem:** `O turno {nome} tem {horas} de trabalho. O limite é {8h24|8h} por dia.`
- **Explicação:** O turno cadastrado passa do limite de trabalho por dia. Ajuste o horário do turno.
- **Base legal citada:** EC 141/2026.

### 3.2 Pausa menor que a mínima
- **Mensagem (acima de 6h):** `O turno {nome} tem {horas} de trabalho e {n} min de pausa. Acima de 6h, a pausa mínima é de 1h.`
- **Mensagem (de 4h a 6h):** `O turno {nome} tem {horas} de trabalho e {n} min de pausa. Acima de 4h, a pausa mínima é de 15 min.`
- **Explicação:** O turno cadastrado tem pausa menor que a mínima para as horas de trabalho dele.
- **Base legal citada:** CLT, art. 71.

### 3.3 Pausa maior que 2h
- **Mensagem:** `O turno {nome} tem {n} min de pausa. Sem acordo coletivo, o máximo é 2h.`
- **Explicação:** O turno cadastrado tem pausa maior que 2h, o que só vale com acordo coletivo.
- **Base legal citada:** CLT, art. 71.

---

## 4. Equipe compartilhada entre lojas

Quando a empresa usa o modo "equipe compartilhada", a pessoa pode trabalhar em mais de uma loja do grupo. **A regra é da pessoa, não da loja.** O que ela trabalha nas outras lojas conta para:

- o limite semanal (as horas somam);
- os dias seguidos;
- o descanso entre jornadas;
- as 2 folgas da 5x2 (um dia em outra loja tira uma folga);
- o rodízio de domingos, inclusive a folga quinzenal das mulheres.

---

## 5. Dúvidas para decidir

### 5.1 Semana da virada (13 a 19/12/2027)
A semana de segunda 13/12/2027 a domingo 19/12/2027 tem 3 dias na fase de 42h (13, 14 e 15) e 4 dias na fase de 40h (16 a 19).

**O que o sistema faz hoje:** aplica a fase **mais restritiva (40h e 8h por dia) na semana inteira**, inclusive na segunda e na terça. O sistema antigo fazia o mesmo.

**Outras leituras possíveis:**
- (a) 40h na semana inteira (atual).
- (b) 42h na semana inteira, porque ela começou na fase antiga.
- (c) Limite proporcional, por exemplo 3/7 de 42h mais 4/7 de 40h ≈ 40h51; e 8h24 por dia até 15/12 e 8h a partir de 16/12.

**Pergunta:** qual leitura vale? Vale a mesma lógica para qualquer mudança futura de lei no meio de uma semana?

### 5.2 Sexo não informado
Quando o sexo não está no cadastro, o sistema usa a regra das mulheres (folga em domingos alternados), por ser a mais protetora. Está correto?

### 5.3 Homem em serviços: 3 domingos seguidos
O sistema permite até 3 domingos seguidos para homens fora do comércio. Qual é a base legal desse número? Ele está correto?

### 5.4 Feriado não conta como folga
Na semana com feriado em que a loja abre "contando como feriado" e a pessoa não trabalha, o feriado é um descanso à parte. Ele não substitui uma das 2 folgas da 5x2. Está correto?

### 5.5 Descanso de 35h e 59h
O sistema exige 35h de descanso quando há 1 folga entre duas jornadas e 59h quando há 2 folgas (11h + 24h por folga). Está correto?

### 5.6 Excesso semanal causado só pelo turno
Se o turno cadastrado passa do limite diário (ex.: turno de 9h), o excesso semanal que vem só disso é mostrado como **alerta**, e não como bloqueio. A ideia é que o gestor corrija o turno, e não a montagem. Isso é aceitável, ou a semana deveria ser bloqueada?

### 5.7 Feriado aberto com adicional de 100%
O aviso diz "adicional/compensação 100%". Está correto? A base é a Lei 605/1949, art. 9º?

### 5.8 Bases legais citadas
Confirmar todas as citações das seções 2 e 3, em especial:
- EC 141/2026 e Portaria MTE 2.041/2026, art. 4º;
- Lei 10.101/2000, art. 6º;
- CLT, arts. 66, 67, 71 e 386.
