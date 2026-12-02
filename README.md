# ULTIMATE FIT APP — Update 5B.1

Aplicação privada ULTIMATE FIT com Supabase Auth, gestão de equipa e alunos, avaliações físicas modulares, Desafios integrados e PAR-Q obrigatório/versionado.

## Update 5B.1

- PAR-Q obrigatório no primeiro acesso do aluno.
- Declaração de responsabilidade com aceitação eletrónica.
- Registo imutável de respostas, utilizador, data/hora e versão.
- Sinalização de respostas positivas para revisão pela equipa.
- Consulta posterior do PAR-Q no perfil.
- A primeira avaliação só pode ser publicada depois da conclusão do PAR-Q.

Ver `docs/historico/INSTALL_UPDATE_V5B1.txt` para a ordem de instalação.

## Update 5B.2 — Perfil completo do aluno

O perfil individual passa a centralizar Avaliação Física, Objetivos, PAR-Q, Professor Principal, Plano de Treino, Plano Alimentar, Desafios e evolução das últimas cinco avaliações. Esta versão é apenas de interface/lógica e não requer migração SQL adicional.

## Update 5C — Planos de treino

A aplicação passa a usar planos e biblioteca de exercícios reais no Supabase.
Consultar `docs/historico/INSTALL_UPDATE_V5C.txt` antes de publicar.

## Organização

- `docs/HIERARQUIA_E_PERMISSOES.md` — perfis e permissões.
- `docs/historico/` — notas de instalação e resumos das versões anteriores (V4–V5D).
- `supabase/migrations/` — alterações à base de dados, por ordem.
- `tests/` — testes automáticos (`npm test`), corridos em cada PR pelo GitHub Actions.
