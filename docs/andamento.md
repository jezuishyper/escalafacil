# Andamento das etapas

Histórico das etapas fechadas e pendências de produto. Saiu do `CLAUDE.md` (contexto modular): leia quando a tarefa depender do que já foi feito numa etapa. O estado do dia a dia (PRs, o que rodou no dev, pendências de operação) fica em `docs/estado-atual.md`.

**Etapa 7 — painel do admin da plataforma (fechada em 17/12/2026, tag `etapa-7`; publicada só no escalafacil-dev).** Relatório em `docs/etapa-7/relatorio.md`.
- Painel em `#/admin`: visão geral, empresas (busca e filtro), ficha (lojas e faixas, dono, uso em 8 semanas, linha do tempo) com ações (sempre com motivo e auditoria) e saúde (erros das funções em 24 h e 7 dias, pelo Cloud Monitoring). Só números: o admin não vê nome, CPF nem escala de funcionário.
- Situação da empresa em `assinaturas/{org}`, espelhada nas lojas. Preços em `functions/src/precos.json` (valores de exemplo). `functions/src/asaas.ts` é o lugar da Etapa 8.
- Duas etapas obrigatórias para o admin (aplicativo autenticador, TOTP), com 10 códigos de recuperação (página Segurança e "Perdi o celular" no login; sem códigos, `npm run admin:recuperar -w scripts`). O dev já está no Firebase Authentication com Identity Platform e TOTP ligado. **Antes do prod:** fazer o mesmo lá (não tem volta) e, depois de entrar, gerar os códigos.
- Emulador: `npm run semente:admin -w scripts` cria `admin@piloto.test` e 6 empresas de exemplo. No emulador as duas etapas são dispensadas (ele não faz TOTP).

**Etapa 6 — preparar o piloto nas 7 lojas (fechada em 17/12/2026, tag `etapa-6`; publicada no escalafacil-prod em 17/12/2026, sem sementes nem empresas; admin: o Jezuis).** Documentos em `docs/piloto/`.
- Plano, checklists, guias com prints, roteiro dos vídeos, feedback e a planilha modelo (`npm run modelo:importacao -w apps/web`).
- Acompanhamento semanal (só leitura): `npm run acompanhamento -w scripts -- --destino dev|prod --org X`.
- Produção: `scripts/producao/` (preparar, deploy, conferir). Testados no dev; o prod exige `--confirmo-producao` (e o deploy, a main com tag). `sementes/carregar.ts` e `admin.ts` também.
- Alertas de erro (e-mail) e backups ligados no dev; orçamentos de custo já existiam (dev R$ 50, prod R$ 200).
- Loja nova recebe os feriados `nacional_`, `{uf}_` e `{cidadeId}_` do ano e do seguinte, quando existem.

**Etapa 5 — PDF da escala e envio por WhatsApp (fechada em 17/12/2026, tag `etapa-5`; publicada só no escalafacil-dev).** Relatório em `docs/etapa-5/relatorio.md`.
- PDF da loja e individual gerados no servidor só da publicação (que guarda a "folha"); versão antiga marcada "substituída"; loja suspensa não gera. Download só por link assinado (15 min no app, 24 h no WhatsApp).
- Enviar: no celular, compartilhamento do aparelho com o arquivo; no computador, WhatsApp Web com o link. Tudo atrás de `Enviador` (`apps/web/src/envio/`). Cada envio fica na caixa Envios (feito pelo app, não "entregue").
- Celular do funcionário saiu do cadastro e foi para Documentos (só dono e gerente).
- Antes do prod: criar o segredo `CHAVE_LINKS_PDF` lá e mover `telefone` de colaboradores para documentos, se houver.

**Etapa 4 — app completo para o piloto (fechada em 17/12/2026, tag `etapa-4`).**
O que entrou:
- App web com todas as telas: Escala (grade por setor, Escaleto, montar, corrigir com antes e depois, publicar, reabrir), Equipe (cadastro, CPF à parte, importação CSV/XLSX), Loja (horários, turnos, setores e mínimos, feriados), Empresa (pessoas e acessos por convite, lojas, modo de equipe, grupos), Coberturas, Férias, Histórico e Painel do dono. Mobile first.
- Semana publicada guarda o retrato da configuração e não muda mais. Reabrir mantém os horários guardados; atualizar para os de hoje é um botão à parte, com prévia.
- O servidor recusa publicar acima do limite semanal ou diário, com intervalo abaixo do mínimo da lei ou sem as 11h entre jornadas.
- Coberturas: pedir, aprovar, recusar e cancelar com motivo. Quem vem cobrir conta no mínimo do setor da loja de destino.
- Férias por período, valendo em todas as semanas que ele toca.
- Mudanças recusadas por conflito ou sem internet ficam guardadas no aparelho e aparecem ao lado da versão do banco.
- Montar e refazer rodam o motor num Web Worker (`apps/web/src/escala/montagem.ts`), com "Montando a escala...", e a tela junta as gravações num desenho só. Medições em `docs/etapa-4/desempenho.md`.
- Semente do piloto (7 lojas, 300 pessoas, 15 logins): `npm run semente:piloto -w scripts` no emulador (senha `emulador123`) e `npm run semente:piloto:dev -w scripts` no escalafacil-dev, que regrava só a empresa `piloto` e sorteia uma senha por conta, mostrada só na tela.

Pendente:
- **Férias, art. 134 da CLT:** aguardando o advogado (dúvidas 5.8, 5.9 e 5.10 em `docs/revisao-advogado.md`). Hoje o sistema não confere o início perto de feriado ou descanso (§ 3º) nem a quantidade e o tamanho dos períodos (§ 1º), e conta os dias de férias da semana da volta como dias de trabalho.
- **Feriados de PE e das 2 cidades do piloto (Caruaru e Gravatá):** as sementes só têm os nacionais de 2026 e 2027. Faltam os estaduais e os municipais em `scripts/sementes/feriados.ts`.
- **Avisos de cobertura:** desde a Etapa 5 têm o botão de enviar pelo WhatsApp do próprio aparelho. Envio automático (API oficial ou e-mail) ainda não: o provedor de WhatsApp está em decisão.
- No aparelho lento simulado, "Refazer" na maior loja leva 3,9 s até a tela ficar pronta, mas sem congelar (maior travamento: 0,17 s).
