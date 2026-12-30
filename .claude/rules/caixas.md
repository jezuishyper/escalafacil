---
paths:
  - "firestore.rules"
  - "storage.rules"
  - "firestore.indexes.json"
  - "packages/tipos/**"
  - "functions/src/**"
  - "apps/web/src/dados/**"
  - "apps/web/src/telas/**"
  - "apps/web/src/equipe/**"
  - "apps/web/src/loja/**"
  - "scripts/**"
  - "tests/regras/**"
---
# Módulo: caixas do banco (mapa completo)

Carrega ao abrir as regras do banco, os tipos, as functions, a camada de dados e as telas do app, os scripts ou os testes das regras. O mapa compacto (caixa, caminho, quem escreve e arquivos) está no `CLAUDE.md`; aqui está também o que cada caixa guarda.

Prefixos: E = `orgs/{org}`, L = `orgs/{org}/lojas/{loja}`.

| Caixa | Caminho | Guarda | Escreve | Arquivos |
|---|---|---|---|---|
| Empresa | E | nome (o dono troca por `renomear`), cnpjRaiz, modoEquipe, convitesDoDia (dia e quantos, para o limite de 30 convites por dia, 6.4) | servidor | `functions/src/empresa.ts` · `apps/web/src/telas/empresa.ts` |
| Pessoas e acessos | E/members/{uid} | uid, nome, email, papel, lojas[], turnosPorLoja (opcional, só do gerente: loja → ids dos turnos dele; loja sem a chave = loja inteira; lista vazia = nenhum), ativo, convitePendente (nomeEmpresa, convidadoPor, em: o convite que a pessoa ainda não aceitou; sem acesso até ela aceitar com a conta dela) | servidor | `functions/src/membros.ts` · `telas/empresa-pessoas.ts` |
| Grupos de lojas | E/grupos/{grupo} | nome, lojas[] | dono | `telas/empresa-grupos.ts` |
| Jornadas | E/jornadas/{lojaBase_colab_semana} | colaboradorId, lojaBase, semana, minutosPorLoja e dias da pessoa em outras lojas (só o dono lê direto; o app recebe só os totais por `horasEmOutrasLojas`). A loja base entra na chave porque o id do colaborador só é único dentro da loja (achado 1.2); jornadas na chave antiga `{colab_semana}` vão para a nova com `scripts/manutencao/migrar-jornadas.ts` | servidor | `functions/src/coberturas.ts` · `functions/src/entrada.ts` (`idDaJornada`) |
| Coberturas | E/coberturas/{id} | pedido, aprovação, dia, turno (nome e horário), setor (em que conta no mínimo da loja de destino), nome e função de quem vem, lojaBase, nomeLojaBase, lojaDestino, nomeLojaDestino, status, motivo, cancelamento | servidor | `functions/src/coberturas.ts` · `telas/coberturas.ts` |
| Disponibilidade | E/disponibilidade/{loja_semana} | nome, função, horas livres | servidor | `functions/src/coberturas.ts` |
| Consultas de CPF | E/consultasCpf/{uid} | dia e quantos: consultas do dia de quem usa a `conferirCpf`, para o limite de 100 por pessoa, empresa e dia. Sem CPF. Ninguém lê pelo app | servidor | `functions/src/conferir-documento.ts` |
| Auditoria | E/auditoria/{id} | quem, o quê, quando, loja | servidor | `functions/src/auditoria.ts` · `telas/historico.ts` |
| Loja | L | nome (o dono troca por `renomear`), cidade, cidadeId, uf, segmento, cnpj, fuso, assinatura{status,plano}, turnosComGerente (opcional: turnos que têm gerente de turno ativo; o servidor refaz ao mudar um acesso ou aceitar um convite) | servidor | `functions/src/lojas.ts` · `telas/loja.ts` |
| Configuração | L/config/atual | dias (horários), turnos (cada um com `pausaInicio` opcional: hora da saída para a pausa, só para mostrar; e `setores` opcional: ids dos setores que trabalham no turno, sem o campo = todos), modo, setores (mínimos; `minimoPorDia` opcional por setor, ex.: { sab: 3, ter: 0 }), feriados (regra de cada um), turnosArquivados, pacoteRegras, anteciparFase40h, convencao, historico[], datasEspeciais (opcional, até 60: data, nome e o mínimo de cada setor no dia; não muda feriado nem horário). Sem os campos novos, tudo como antes | dono | `telas/loja.ts` · `apps/web/src/loja/salvar-config.ts` · `apps/web/src/loja/minimos-do-dia.ts` |
| Colaboradores | L/colaboradores/{colab} | nome, funcao, setor, turnoPadrao, sexo, consentimentoWhatsApp, ativo, historicoLojas[], diasSeguidosAntes, domingosSeguidosAntes, semanaDoHistorico, tipo (`fixa` ou `folguista`; sem o campo = fixa). Folguista: setor e turno são os preferidos e podem ficar vazios | gerente (o de turno, só o turno dele), supervisor (sem mudar a autorização de WhatsApp), dono | `telas/equipe.ts` · `apps/web/src/equipe/cadastro.ts` (o que a tela grava: lista explícita, a mesma das regras) |
| Documentos | L/documentos/{colab} | cpf e telefone (só números, os dois opcionais) — só dono e gerente da loja leem (o gerente de turno, só os das pessoas do turno dele, um por um). CPF, se vier, válido: validador único em `packages/motor/src/cpf.ts` (tela e importação) e a mesma conta nas regras do banco | gerente, dono | `telas/equipe.ts` · `apps/web/src/equipe/importacao.ts` · `packages/motor/src/cpf.ts` · `firestore.rules` |
| Férias | L/ferias/{id} | colaboradorId, inicio, fim, criadaPor | servidor | `functions/src/ferias.ts` · `packages/motor/src/ferias.ts` · `apps/web/src/telas/ferias.ts` |
| Semanas | L/semanas/{semana} | status (rascunho/publicada; `convertida` = rascunho antigo, de segunda a domingo, já levado para a semana de domingo pelo script `semanas-no-domingo`: ninguém lê nem grava), versao, pacoteUsado, publicadaPor, criadaEm e criadaPor (hora do servidor, ao criar o rascunho), retrato (turnos, dias, modo, setores, feriados, as datas especiais da semana (só se a loja tem o campo; retrato sem o campo = nenhuma, e não as de hoje) e férias como estavam ao publicar; reabrir mantém, sem as férias, e `atualizarHorarios` apaga) | gerente (rascunho), servidor (publicar) | `telas/escala.ts` · `functions/src/publicar.ts` |
| Linhas da semana | L/semanas/{semana}/linhas/{colab} | dias[7] (cada dia: tipo, turnoId, manual e, para o folguista, setorId = setor em que trabalha no dia), ausencias, versao, atualizadoPor | gerente, só em rascunho | `telas/escala.ts` · `packages/motor` |
| Turnos prontos | L/semanas/{semana}/turnosProntos/{turno} | por, porNome, em (hora do servidor), versaoDaSemana, linhas (id da pessoa → versão da linha dela quando marcou; 0 = sem linha). Vale enquanto a versão da semana e as linhas do turno forem as mesmas: quem confere é o app. Marcar ou cancelar férias apaga a marca dos turnos da pessoa | gerente (o de turno, só o turno dele), supervisor, dono, só em rascunho; servidor (férias) | `telas/escala.ts` · `apps/web/src/escala/turno-pronto.ts` · `apps/web/src/escala/gerente-de-turno.ts` · `functions/src/ferias.ts` · `firestore.rules` |
| Publicações | L/publicacoes/{id} | retrato fechado (linhas e config), folha (nomes, ausências, quem vem cobrir, regra e quem publicou, como estavam ao publicar; sem CPF nem telefone), hash, pacote, pdf (status, caminhos, substituidaPor) | servidor | `functions/src/publicar.ts` · `functions/src/folha.ts` · `functions/src/pdf.ts` |
| Resumos | L/resumos/{semana} | horas, alertas, coberturas, status, lidoEm (hora do banco em que o cálculo leu a loja: gatilho de mudança anterior não recalcula, e um cálculo mais velho não troca um mais novo) | servidor | `functions/src/resumos.ts` · `telas/painel-dono.ts` |
| PDFs | Storage: E/lojas/{loja}/pdf/{semana}/v{versao}/ (loja.pdf e pessoas/{colab}.pdf) | PDF da loja e por colaborador, gerados da publicação; versão antiga marcada "substituída"; loja suspensa não gera. Ninguém lê direto do Storage: download só por link assinado (`/pdf/<token>`, HMAC com a chave `CHAVE_LINKS_PDF` do Secret Manager; vale 15 min no app e 24 h no WhatsApp) | servidor | `functions/src/pdf.ts` · `functions/src/modelos/` · `functions/src/links.ts` · `storage.rules` |
| Links dos PDFs | linksPdf/{id} | o que cada link de PDF abre: org, loja, semana, versão, colaboradorId (sem ele, o PDF da loja), nomeArquivo, pedidoPor (uid de quem pediu), para (app ou whatsapp), criadoEm, expiraEm. O link leva só o id, assinado com HMAC; ao abrir, o servidor confere a validade e se quem pediu ainda é membro ativo com acesso à loja (achado 1.4). Ninguém lê pelo navegador | servidor | `functions/src/links.ts` · `firestore.rules` |
| Envios | L/envios/{id} | quem enviou (uid e nome), quando, tipo (loja, individual, cobertura), canal (compartilhar, whatsapp-web), semana, versão, publicacaoId, colaboradorId, coberturaId, assunto. Registra que o envio foi feito pelo app, não que a mensagem chegou | servidor | `functions/src/envios.ts` · `apps/web/src/envio/` |
| Regras | regras/{pacote} | parâmetros e vigência | admin | `scripts/sementes/regras.ts` · `packages/motor/src/pacote.ts` |
| Convenções | convencoes/{id} | ajustes revisados de convenção coletiva | admin | `telas/admin.ts` |
| Feriados | feriados/{cidade_ano} | feriados nacionais, estaduais, municipais | admin | `scripts/sementes/feriados.ts` |
| Assinaturas | assinaturas/{org} | status da empresa (teste, ativa, atrasada, suspensa, cancelada, isenta), plano, entrouEm, testeAte, desconto (percentual, ate, motivo), historico[] de status (de, para, quando, quem, origem admin/asaas/sistema, motivo), asaas{} (Etapa 8). O status vai para `assinatura.status` de cada loja (atrasada e isenta = ativa). Ninguém lê pelo navegador | servidor | `functions/src/assinaturas.ts` · `functions/src/precos.json` · `functions/src/admin.ts` |
| Recuperação do admin | admins/{uid} | hash dos 10 códigos de recuperação das duas etapas (e quando cada um foi usado; nunca o código), geradosEm, tentativas da conta (falhas e desde: 30 erradas seguram a conta por 1 h), porOrigem (hash curto do IP → falhas e desde: 5 erradas seguram só aquela origem, 6.3; o IP não fica gravado), historico[] (gerou-codigos, usou-codigo, script com motivo). Ninguém lê pelo navegador | servidor (e o script) | `functions/src/recuperacao.ts` · `scripts/admin-recuperar.ts` · `apps/web/src/telas/admin-seguranca.ts` |
| Eventos de pagamento | webhookEvents/{id} | eventos do Asaas processados | servidor | `functions/src/asaas.ts` (fase 2) |

`{semana}` = data do primeiro dia da semana em ISO: o domingo (`2026-12-27`), de domingo a sábado, desde 27/12/2026; até a de `2026-12-21`, a segunda-feira. Os tipos de cada caixa ficam em `packages/tipos/src/index.ts`. Se criar ou mudar uma caixa, **atualize esta tabela, o mapa compacto do `CLAUDE.md` e os tipos no mesmo commit**.
