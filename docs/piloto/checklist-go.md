# Checklist antes da primeira loja usar

Legenda: ✅ pronto · ⏳ depende de você (Jezuis) · 🔧 eu faço quando você mandar

## Sistema

| | Item | Situação |
|---|---|---|
| ✅ | App completo: escala, equipe, loja, férias, coberturas, histórico, painel do dono | Etapas 4 e 5, testado no escalafacil-dev |
| ✅ | PDF da escala e envio pelo WhatsApp | Etapa 5 |
| ✅ | Planilha modelo da equipe | [modelo-importacao.xlsx](modelo-importacao.xlsx) |
| ✅ | Guias do gerente e do dono, roteiro dos vídeos | Nesta pasta |
| ✅ | Scripts de produção testados no dev (preparar, publicar, conferir) | Ver [checklist-producao.md](checklist-producao.md) |
| ⏳ | Alertas de erro e de custo | O script está pronto, mas precisa do seu login no Google Cloud (`gcloud auth login`), do e-mail que recebe os alertas e da conta de faturamento |
| 🔧 | Publicar no escalafacil-prod | Só quando você disser "pode publicar" |

## Regras e lei

| | Item | Situação |
|---|---|---|
| ✅ | Regras validadas pelo advogado em 16/12/2026: 42h e 8h24 até 15/12/2027, 40h e 8h depois, domingos, descanso e pausas | No sistema |
| ⏳ | **Respostas do advogado sobre férias (CLT, art. 134):** dúvidas 5.8, 5.9 e 5.10 em `docs/revisao-advogado.md` | Hoje o sistema não confere o dia de início das férias nem a divisão em períodos. Dá para começar o piloto assim, mas o supervisor confere as férias à mão |
| ⏳ | Semana da virada de 13 a 19/12/2027 (dúvida 5.1) | Pode esperar: só vale em dezembro de 2027 |

## Feriados

| | Item | Situação |
|---|---|---|
| ✅ | Nacionais de 2026 e 2027 | No sistema |
| ⏳ | **Estaduais de Pernambuco** (2026 e 2027) | Mande a lista oficial: data, nome e se a loja abre ou fecha |
| ⏳ | **Municipais de Caruaru e de Gravatá** (2026 e 2027) | Lista das prefeituras: data, nome e se a loja abre ou fecha. Conferir também Carnaval, Sexta-feira da Paixão e Corpus Christi, que não são feriados nacionais por lei |
| 🔧 | Cadastrar os feriados estaduais e municipais | Assim que você mandar as listas: entram na semente, e cada loja nova já nasce com eles. Lojas que já existirem recebem na tela Loja |

## Empresa e pessoas

| | Item | Situação |
|---|---|---|
| ⏳ | Dados da empresa: nome, CNPJ (raiz), nome e e-mail do dono | Para o cadastro |
| ⏳ | Dados de cada loja: nome, cidade, CNPJ, horário de cada dia, turnos, setores e mínimo de pessoas por setor | Uma conversa de uns 30 minutos por loja com o supervisor |
| ⏳ | Modo de equipe: "independentes" (cada pessoa só na sua loja) ou "compartilhada" (cobre lojas do mesmo grupo) | Sugestão para o piloto: independentes |
| ⏳ | Lista de logins: nome, e-mail e papel de cada um (dono, supervisor, gerente, só consulta) e as lojas de cada um | O convite cria a conta e o Firebase manda para o e-mail da pessoa o link de criar a senha (**vale 1 hora**: combine para ela abrir logo; vencido, ela usa "Esqueci a senha"). Ao entrar, ela aceita o convite |
| 🔧 | Criar empresa, lojas e logins no sistema | No mesmo dia do "pode publicar" |
| ⏳ | Planilha da equipe preenchida por loja (modelo nesta pasta) | Cada gerente preenche. Celular e CPF são opcionais |
| ⏳ | Autorização dos funcionários para receber a escala pelo WhatsApp | O gerente marca no cadastro de cada pessoa. Combine com o RH como guardar essa autorização (LGPD) |
| 🔧 | Importar a equipe de cada loja | O gerente faz, com ajuda na primeira vez |

## Teste no celular do gerente (com cada gerente da fase 1)

| | Item | Situação |
|---|---|---|
| ⏳ | Entrar pelo celular dele e salvar o site na tela inicial | 5 min |
| ⏳ | Ver a equipe importada e conferir 3 pessoas | 5 min |
| ⏳ | Montar uma semana de teste, corrigir um problema e publicar | 20 min |
| ⏳ | Enviar o PDF para o seu WhatsApp e abrir | 5 min |
| ⏳ | Marcar e cancelar férias de teste | 5 min |
| ⏳ | Mostrar como relatar um problema ([feedback.md](feedback.md)) | 5 min |

## Antes de cada loja nova

- [ ] Loja cadastrada com horários, turnos, setores, mínimos e feriados
- [ ] Logins do gerente e do supervisor funcionando
- [ ] Equipe importada e conferida
- [ ] Teste no celular do gerente feito
- [ ] Escala antiga combinada como plano B por 2 semanas
