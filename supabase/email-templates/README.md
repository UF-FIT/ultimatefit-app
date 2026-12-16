# Modelos de email

No Supabase, abrir **Authentication → Emails → Templates**.

- Em **Invite user**, usar o conteúdo de `invite.html`.
- Em **Reset password**, usar o conteúdo de `recovery.html`.

Os botões usam `{{ .TokenHash }}` (validado na app em `/repor-palavra-passe` ou `/definir-palavra-passe`)
e o email inclui também o código `{{ .Token }}`, que o aluno pode escrever na app
("Esqueci-me → Já tenho o código"). Cada email novo anula o botão e o código dos anteriores.
