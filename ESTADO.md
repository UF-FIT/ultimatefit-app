# ESTADO DA APP — ULTIMATE FIT

> Ficheiro de contexto para cada conversa nova com o Claude. **Ler no início, atualizar sempre que algo é publicado.**
> Última atualização: 30 dez 2026 (Agenda, semana: presenças por registar a amarelo)

## 1. Essencial

| | |
|---|---|
| App | https://app.ultimatefit.pt (também responde em desafios.ultimatefit.pt e atividades.ultimatefit.pt) |
| Repositório | UF-FIT/ultimatefit-app (branch `main` = produção) |
| Supabase | projeto `puxxsvyquenxlvvvirka` (RLS + RPCs SECURITY DEFINER + edge functions) |
| Vercel | equipa `ultimate-fits-projects`, projeto `ultimatefit-app` (preview por branch, **mesma BD de produção**) |
| Stack | React + Vite (SPA), Supabase, Resend (emails), Zapier (automações) |
| Dono | Rui Marques (admin). Co-proprietário: Manuel Gonzalez |

**Regras:** não mexer no site institucional ultimatefit.pt · manter plano gratuito e app leve · automações no Zapier · português de Portugal · na dúvida, perguntar antes.

## 2. Fluxo de trabalho

1. Vídeo/print do Rui → feedback honesto.
2. Design → 3 propostas (JPG lado a lado) → Rui escolhe.
3. Implementar num branch → enviar link de partilha da Vercel (`get_access_to_vercel_url`).
4. Só fazer merge quando o Rui disser **"publica"** (PR squash via `gh api`).
5. Confirmar que o deployment de produção tem o alias `app.ultimatefit.pt`.
6. Atualizar este ficheiro.

Notas técnicas:
- Testes: `npm test` (46 testes). Verificação rápida de sintaxe: esbuild no ficheiro alterado.
- Há "enhancers" antigos que mexem no DOM (`src/lib/*Enhancer*`). Ex.: `mobileNavigationLayoutEnhancer.js` monta a barra de baixo a partir dos botões da sidebar. Evitar que o React redesenhe zonas alteradas por eles (causa erros "The object can not be found here").
- **Arranque rápido (15 dez 2026)**: bundle inicial ~0,9 MB. jsPDF (`lib/assessmentPdf`), recharts (só via `components/charts/LazyLineChart`) e qrcode são carregados à parte: não importar estas bibliotecas diretamente em ecrãs. Fotos assinadas em lote (`createSignedUrls`). Cache local (`uf-view:auth-profile`, `uf-view:app-data:<id>`, `uf-view:runtime`): ao reabrir, a app mostra os dados guardados e atualiza em segundo plano. Enhancers usam `getSession()` (local), não `getUser()` (rede).
- Os estilos globais de botões inflacionam botões novos → usar `html body .classe ...!important` quando necessário.
- Separadores sublinhados têm um estilo único em `src/styles/underline-tabs.css` (modelo: Alunos · Ativos/Pedidos/Inativos). Cápsulas amarelas = filtros (estilo próprio).

## 3. Perfis

- **Admin / Gestão** (Rui, Manuel): Gestão (finanças), Backoffice, Comunicações com totais do estúdio. Na área Alunos veem **só os seus alunos** (mais os alunos sem professor), como qualquer professor.
- **Regra (PR #91)**: cada professor vê só os seus alunos e só os pedidos de adesão dirigidos a si (`pending_join_requests` filtra por `current_trainer_id()`). Não há opção "ver todos".
- **Professor**: os seus alunos, agenda, planos, avaliações, pagamentos.
- **Aluno**: Hoje, Treino, Avaliações*, Nutrição*, Desafios, Agenda*, Pagamentos* (*conforme permissões por aluno).
- **"Ver como aluno"**: a equipa vê a app como o aluno, só consulta (grava em sessionStorage e recarrega). O bloqueio de gravações é por defeito: só passam as RPCs de leitura listadas em `src/lib/viewAs.js` (`READ_RPCS` ou prefixos get_/can_/is_/has_/list_/my_). Uma RPC de leitura nova tem de ser lá acrescentada. "Iniciar treino" abre uma pré-visualização local que não grava nada.

Detalhe em `docs/HIERARQUIA_E_PERMISSOES.md`.

## 4. O que existe (resumo por área)

**Professor / equipa**
- Dashboard: 4 indicadores em frases curtas, 2×2 sem ícones ("9 sessões hoje", "32 sessões esta semana", "17 de 23 pagaram", "31 alunos ativos"). Hoje mostra só as próximas 3 sessões por fazer (feitas e mais tarde atrás de "ver todas"). **Precisa de atenção** em mosaicos por tipo com contagem (pagamentos, avaliações, sem avaliação inicial, sem treino, packs, conquistas); toque abre a lista numa janela ao centro (faixa com a cor do tipo, X, e botão Ver pagamentos/avaliações/alunos/packs). Pedidos de adesão e presenças por registar ficam em linha. Sem "Próximos dias" nem gráfico de receita (opção A de 5, 16 dez 2026).
- Alunos: lista (Ativos / Pedidos / Inativos), código/QR de adesão ao estúdio. Ficha do aluno com separadores **Resumo · Treino · Avaliações · Ficha**, "Dar treino" (modo treinador) e "Ver como aluno". Resumo tem o cartão **Assiduidade** (PR #110, opção B): anel do mês (presenças/previstas, faltas a vermelho), faltas do mês, % de presença em 6 meses e barras por mês. Previstas = marcações da Agenda (presente + faltou + por registar + por vir); a cor só conta aulas já passadas. Dados via RPC `pt_attendance_summary` (RLS). **Não** aparece na lista de Alunos (decisão do Rui).
- Permissões por aluno: Agenda, Pagamentos, Nutrição (desligada por defeito), preferência de avaliação (Prevista / Não pretende realizar / Não aplicável).
- Agenda: cabeçalho compacto (+), vista Dia em lista, vista Semana em grelha (com hoje ao centro; no computador, 7 dias sem scroll lateral, máx. 1400 px ao centro; a partir das 06:00; nomes sempre numa só linha: duos com primeiros nomes, apelido só se o primeiro nome se repetir, `eventNameOptions` em `lib/agenda.js`); copiar semana. **Registo de presenças na semana (PR #120, opção B de 3)**: amarelo cheio = já começou e falta registar alguém (tocar abre a sessão); apagado com ✓/✕ por aluno = registado; cinzento = por acontecer; riscado = cancelada; botão "N por registar" abre o primeiro em falta. As cores já não indicam o tipo de sessão (`sessionRegisterState` e `registerMarks` em `lib/agenda.js`). Cada sessão com pack mostra o número da aula ("Personal Training · 2 de 10"), por ordem de data: contam presenças, faltas descontadas e aulas por registar; canceladas e faltas sem desconto não têm número; acima do total = "pack esgotado" (`numberPackSessions` em `lib/agenda.js`).
- Tipos de sessão: **Personal Training**, **PT Duo** (exatamente 2), **Group Training** (3+), Avaliação, Treino online.
- Planos de treino (editor por passos). **Ecrã do plano (PR #111, opção A de 3)**: barra fixa em baixo com Editar e Publicar plano, interruptor dos alongamentos automáticos abaixo do título, restantes ações no menu "…" (inclui "Passar a rascunho"). Editar um plano publicado guarda-o como publicado. Com um só treino, os exercícios aparecem logo. Publicar/alongamentos usam `updateWorkoutPlanSettings` (não recria os treinos, ao contrário de `save_workout_plan`). Estilos em `styles/plan-viewer-actions.css`. Biblioteca de exercícios (por grupo muscular).
- Avaliações físicas + PAR-Q obrigatório e versionado. Ficha do aluno › Avaliações mostra a **próxima avaliação**: inicial até 7 dias após o registo; depois, prevista aos 60 dias da última e limite aos 90 (em breve 45 · recomendada 60 · em atraso 90). Lógica em `nextAssessmentForecast` (`src/lib/assessmentAlerts.js`). O formulário de avaliação mostra a idade à data da avaliação ao lado da data.
- Pagamentos: separadores **Por receber / Pagos / Packs**; mensalidades (com suspensão), PT Duo. Em Pagos, o total do mês divide-se em mensalidades e packs. **Packs** (`components/Packs.jsx`, link direto `/pagamentos?ver=packs`): recebido no mês, valor a renovar, grupos A terminar (≤2) / Por renovar / Em curso + Terminados; contagem feitas/total; toque → Renovar / Gerir duo. Cada pack já é um registo em `student_payments` (kind `package`): nunca somar outra vez.
- Desafios: criação, ranking, registos diários.
- Pilates (alunos em `studio_group_members`, mensalidades em `studio_group_charges`), Nutrição. "Marcar pago" marca só como pago (sem método nem quem recebeu).
- Gestão (finanças): separadores Mês / Movimentos / Relatórios.
- Backoffice em mosaicos: Manutenção, Professores (lista compacta), Comunicações (campanhas de email), Ecrãs.
- **Ecrãs (televisões do estúdio)**: Backoffice › Ecrãs (só admins) cria um ecrã por televisão, carrega vídeos/imagens (máx. 50 MB por ficheiro), define ordem, segundos por imagem e posição (horizontal/vertical). Cada box Android abre `app.ultimatefit.pt/tv/<código>` no Fully Kiosk Browser. Página da televisão: `public/tv.html` (JavaScript simples, sem React, para boxes antigas) + `public/tv-sw.js` (arranque sem internet). Pergunta a lista a cada 60 s pela RPC pública `signage_feed(código)`; cada ficheiro é descarregado uma só vez e guardado na box (plano gratuito: 5 GB de tráfego/mês). Tabelas `signage_*`, bucket público `signage-media`, migração `20261228160000_studio_screens.sql`.

**Aluno**
- Barra de baixo: até 5 secções ficam todas visíveis; mais de 5 → 4 + "Menu" ao centro com as restantes. Avaliações saem da barra se a preferência for "não pretende"/"não aplicável".
- Hoje: próxima sessão, treino do dia ("Começar"), desafio, cartão de Consistência (X/7 + calendário do mês com 🔥).
- Treino (**PR #108**, opção 1 de 3): semana em quadrados (amarelo = feito, contorno = dia escolhido), "N treinos esta semana", cartão "Hoje · quarta, 16 dez" com "Começar treino" (sugere o treino a seguir ao último feito, rotação 1→2→3→1), lista "O teu plano" (Feito/Próximo/Ainda não feito), Meu progresso com treinos/horas/kg do mês; sem plano = cartão pequeno. Estilos em `styles/training-compact.css`. **Execução (PR #103, revisto no #112 — opção B)**: mapa de bolinhas no topo para ir a qualquer exercício e marcá-lo por qualquer ordem (saltados podem ser retomados); cada série tem botão "Concluído"; o exercício só fecha com "Concluir exercício (x/y)" (sem fecho automático); o descanso entre exercícios mostra o próximo exercício, séries, carga, último treino e vídeo; no fim, antes do resumo, no máximo 3 alongamentos dos exercícios feitos (`MAX_SESSION_STRETCHES`, nenhum se o plano tiver os alongamentos desligados).
- Agenda: vista Semana em lista por defeito, resumo do pack (3/8). Packs: "3/8 aulas feitas", próxima aula, packs anteriores recolhidos.
- Pagamentos: estado do mês ("Pago", "Por pagar", "Em atraso" ou "Tudo regularizado"), atrasos, próximo pagamento, anteriores.
- Desafios: entrar no desafio → Registar / Ranking / Dias.

## 5. Decisões já tomadas (não reverter sem perguntar)

- "Aula de grupo" com 2 pessoas passou a **PT Duo**; Group Training é só para 3+.
- "Treino Personalizado" chama-se **Personal Training**.
- Secção "Avisos" (app_notices) foi eliminada da interface.
- Secção **Leads** eliminada da app (PR #92). As manifestações de interesse ficam só na folha Google "Manifestações de interesse".
- Nutrição desligada por defeito para todos os alunos.
- Alunos com preferência "não pretende realizar" não veem nada de avaliações; o professor não vê o cartão "Avaliações físicas" (exceto se já houver avaliações).

- **Acesso dos alunos (PR #105)**: emails de convite/recuperação trazem botão + código de 6 dígitos (`{{ .Token }}`). Ecrã `/repor-palavra-passe` permite entrar com email + código; Login › Esqueci-me tem "Já tenho o código". Reenvios bloqueados 60 s (`lib/authEmailCooldown.js`); erro 429 do Supabase traduzido. Cada email novo anula o anterior. Ao reenviar na ficha aparece confirmação rápida ao centro (visto verde, 3 s, `lib/successHud.js`, opção C escolhida pelo Rui). Modelos em `supabase/email-templates/` (aplicar no painel Authentication → Emails).

- **Aviso de versão nova (PR #116, opção 2 de 3)**: faixa amarela no topo, sem ×, com "Atualizar". `lib/updateBanner.js` compara os ficheiros `/assets/` do index.html publicado com os carregados, ao voltar à app e de 15 em 15 min. Fica por baixo das janelas e do treino em curso. Nos links de teste da Vercel, `?ver-aviso=1` mostra a faixa.
- Loading (arranque `index.html` + `AppLoadingScreen`): símbolo U + anel amarelo, fundo preto, sem foto (escolha do Rui, 15 dez 2026).

## 6. Pendente / em pausa

**Em pausa (só retomar quando o Rui pedir)**
- **MB WAY**: branch `mbway` (não publicado). Edge function `mbway` e migração `20261208233000_mbway_payments.sql` já aplicadas na BD. Cada professor recebe à parte.
- **Faturas para alunos**.

**Do lado do Rui (por fazer)**
- Aprovar a eliminação da tabela `app_notices` (dizer "apaga a tabela").
- Decidir se apaga a tabela `studio_leads` (68 leads importadas da folha; nada escreve nela).
- Apagar o bucket de storage `community-media`.
- Remover o domínio `atividades.ultimatefit.pt` da Vercel.

- **Vídeos Vimeo** não abrem na app ("Desculpe… configurações de privacidade"): o Rui tem de autorizar o domínio `app.ultimatefit.pt` nas definições de embed do Vimeo (até 216 exercícios). 177 exercícios sem vídeo.

**Ideias sugeridas, não pedidas**
- Ranking dos desafios por consistência, ou esconder os números dos outros alunos.

## 7. Histórico recente (PRs)

| PR | Alteração |
|---|---|
| #120 | Agenda (semana): treinos por registar a amarelo cheio, registados apagados com ✓/✕, botão "N por registar" (opção B de 3) |
| #119 | Agenda (semana): grelha a partir das 06:00 sem horas cortadas, nomes numa só linha ajustados ao espaço |
| #118 | Agenda no computador: 7 dias visíveis sem scroll lateral (máx. 1400 px), nomes completos em duas linhas |
| #117 | Packs saem da Agenda e passam para Pagamentos (separador, opção A de 3); número da aula do pack em cada sessão da Agenda |
| #116 | Faixa amarela no topo quando há uma versão nova da app (opção 2 de 3) |
| #115 | Agenda no computador: #114 revertido (o Rui experimentou e não gostou) |
| #114 | Agenda no computador: semana do menu à margem direita, horas até ao fundo do ecrã, letras maiores |
| #112 | Treino opção B: mapa de exercícios por qualquer ordem, "Concluído" por série sem fecho automático, máx. 3 alongamentos |
| #111 | Plano de treino (professor): Editar e Publicar sempre à vista, interruptor dos alongamentos no plano, menu "…" (opção A de 3) |
| #110 | Assiduidade na ficha do aluno (anel do mês + 6 meses), só na ficha; RPC `pt_attendance_summary` |
| #108 | Meu treino do aluno: treino de hoje em destaque, semana em quadrados amarelos, plano em lista, resumo do mês (opção 1 de 3) |
| #103 | Treino: atividade conclui-se sozinha, próximo exercício + carga no descanso, alongamentos dos músculos trabalhados no fim |
| #107 | Dashboard: indicadores do topo em frases curtas (opção 2 de 5, sem ícones) |
| #104 | Dashboard: janela dos alertas ao centro com faixa colorida e atalho para a secção (opção 2) |
| #102 | Dashboard: lista de cada mosaico abre em janela pop-up (bottom sheet) |
| #101 | Dashboard alinhado com a proposta A: indicadores numa linha, só as próximas 3 sessões |
| #100 | Correção do #99: dashboard não abria (variável usada antes de declarada) |
| #99 | Dashboard do professor: alertas em mosaicos por categoria, sessões feitas recolhidas, sem Próximos dias/Receita |
| #109 | Retirado "quem recebeu" e Acerto de contas do Pilates (PR #98 revertido; Manuel não concordou). Coluna `received_by` apagada |
| #98 | Pilates: registar como pagou e quem recebeu (Rui/Manuel/caixa); Gestão › Mês com Acerto de contas entre sócios |
| #96 | Ecrã de loading: símbolo U com anel amarelo a rodar (opção 1 de 5), sem foto; anel contínuo entre arranque e app; saída sem "fantasma" do logótipo |
| #95 | Nova/Editar avaliação: idade do aluno à data da avaliação ao lado da data (para a balança de bioimpedância) |
| #94 | Ficha do aluno: data prevista da próxima avaliação (60 dias, limite 90) |
| #92 | Secção Leads removida da app (tabela `studio_leads` mantida até decisão) |
| #91 | Alunos: cada professor vê só os seus alunos e pedidos; removido "Alunos visíveis" |
| #90 | Packs: lista compacta por aluno, contagem 3/8 (aulas feitas), grupos por urgência; vista do aluno |
| #89 | Ver como aluno: treino em pré-visualização (sem gravar), bloqueio de escritas por defeito, erros de treino sem falsos "sem ligação" |
| #87 | Ver como aluno: sem ecrã de erro ao entrar/sair |
| #86 | Barra do aluno: 5 lugares, Menu alinhado, sem Avaliações quando não pretende |
| #85 | Separadores sublinhados com um só estilo |
| #83–84 | Perfil do aluno: sem "Avaliar"/cartão quando não pretende avaliação |
| #82 | Meu progresso: redesign (opção A + boneco novo) |
| #81 | Pagamentos do aluno: "Tudo regularizado" |
| #80 | Barra do aluno: todas as secções quando cabem |
| #79 | Agenda: cabeçalho compacto, lista, Semana do aluno |
| #78 | Designações Personal Training / PT Duo / Group Training |
| #77 | Hoje do aluno (opção B) |
| #76 | Menu do aluno ao centro + Nutrição por aluno |
| #71–75 | Ficha do aluno com separadores; Desafios do aluno |
| #67–70 | Backoffice em mosaicos; Dashboard com % pagamentos; resumo de pagamentos |
