# Modelos de email

No Supabase, abrir **Authentication → Emails → Templates**.

- Em **Invite user**, usar o conteúdo de `invite.html`.
- Em **Reset password**, usar o conteúdo de `recovery.html`.

Os botões usam `{{ .TokenHash }}` (validado na app em `/repor-palavra-passe` ou `/definir-palavra-passe`)
e o email inclui também o código `{{ .Token }}`, que o aluno pode escrever na app
("Esqueci-me → Já tenho o código"). Cada email novo anula o botão e o código dos anteriores.

**Atenção (21 dez 2026):** os modelos em uso no Supabase são versões com o design completo
(fundo escuro, logótipo, contactos), mais ricas do que os ficheiros desta pasta. A fonte de verdade
é o painel do Supabase. Ambos ("Reset password" e "Invite user") já têm o bloco do código
`{{ .Token }}` e `&email={{ .Email }}` no link do botão.
