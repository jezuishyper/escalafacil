# Auditoria — EscalaFácil 5x2 (15/12/2026)
Medido: site no ar (Lighthouse 13.8, 1 execução por perfil) e telas internas em emuladores. 

**Itens 1 a 8 corrigidos e publicados em 15/12/2026** (os 7 grupos do relatório; a senha é o item 8 aqui). Também corrigida uma falha em que editar rápido durante uma gravação podia trazer de volta o estado anterior. Item 12 (imprimir/PDF) também feito. O novo design resolveu os itens 9, 10, 11, 13, 16 e 18, e o 19 menos o robots.txt. Seguem abertos 14, 15, 17 e o robots.txt. Os textos e o Lighthouse abaixo são da versão anterior.

## Crítico — a escala pode sair ilegal com "100% conforme"
1. Semanas não conversam: domingos seguidos, dias seguidos e interjornada dom→seg só olham a semana aberta e os campos manuais "Dias/Dom". Testes sem bloqueio: mulher em 4 domingos seguidos; 10 dias seguidos; 10 h entre domingo 22:00 e segunda 08:00. (`validateCandidateWeek`)
2. Gerador deixa domingo vazio: loja aberta no domingo, 10 pessoas, 0 escaladas. Completa 5 dias até sábado e para. (`generateValidWeekForEmployee`)
3. Gerador só usa o primeiro turno: não há campo para o turno da pessoa, então Tarde/Fechamento ficam sem ninguém.

## Alto — perda ou inconsistência de dados
4. "Auto-Gerar 5x2" e concluir "Reconfigurar Setup" apagam faltas e ajustes manuais da semana, sem confirmar.
5. Excluir loja/setor deixa pessoas vinculadas ao que não existe mais; excluir turno em uso troca a escala para outro turno em silêncio; excluir pessoa deixa as escalas dela no banco.
6. Feriado cadastrado depois não refaz a semana: 8 pessoas seguem escaladas no dia fechado (a conformidade cai para 20%).
7. Feriado Municipal + "Todas Cidades" não vale para nenhuma loja.
8. Não há "Esqueci minha senha".
9. Grade só por mouse: 0 de 63 células acessíveis por teclado; janelas sem role=dialog, sem foco e sem Esc.
10. Campos sem rótulo para leitor de tela (Equipe com 9 pessoas: 54; Lojas: 14).

## Médio
11. Busca do Histórico perde o foco a cada letra.
12. Sem imprimir/exportar a escala.
13. Fase da lei é manual: semanas após 16/12/2027 continuam em 42 h se ninguém trocar (leitura do código).
14. Dois aparelhos: cada gravação troca o documento todo; edição simultânea pode se perder (leitura do código).
15. Sem CSP e sem proteção contra iframe; regras do banco não validam formato nem tamanho.
16. Contraste abaixo de 4,5:1 nos textos cinza; textos menores que 12 px; na grade do celular o nome some ao rolar.
17. Limite de 1 MB: ~260 bytes por pessoa/semana (50 pessoas ≈ 80 semanas).

## Baixo
18. Tailwind via CDN bloqueia a abertura (~1,6 s no celular simulado).
19. Sem meta description, favicon e robots.txt (devolvem o HTML do app).

## Lighthouse (tela de login)
Celular: Desempenho 91, Acessibilidade 89, Práticas 100, SEO 82, LCP 2,8 s, CLS 0. Computador: 97, 88, 100, 82, LCP 1,0 s.

## Não verificado
Usuários reais (CrUX/INP), leitor de tela real, Acesso Rápido na produção, texto oficial da EC 141 no DOU.
