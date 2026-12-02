# Backup diário do Nutre em Mim

Este repositório **privado** roda todos os dias um script que:
1. entra no Supabase com um usuário de backup **somente leitura**;
2. lê pacientes, avaliações, planos, alimentos próprios e perfil;
3. criptografa tudo com a senha de backup (AES-256) e guarda o arquivo `backup-AAAA-MM-DD.nembak` por 90 dias, em *Actions → execução → Artifacts*;
4. registra a data na tabela `backup_status` (a página **Backup** do sistema mostra essa data). Essa leitura e essa gravação diárias também contam como atividade no banco, o que ajuda a evitar a pausa do plano gratuito do Supabase.

> **Este repositório precisa ser Privado.** Nunca coloque arquivos `.nembak` em um repositório público.

## Arquivos
```
backup.cjs                      (o script)
backup-core.js                  (criptografia e leitura das tabelas)
.github/workflows/backup.yml    (agenda: todo dia às 06:00 de Brasília)
```

## Como configurar
1. **Usuário de backup no Supabase:** *Authentication → Users → Add user → Create new user*. Use um e-mail (pode ser `seuemail+backup@gmail.com`), uma senha forte e marque **Auto Confirm User**. Copie o **UID** do usuário.
2. **SQL:** abra `atualizacao_3.sql`, troque o UID na linha `backup_uid` e rode no **SQL Editor**.
3. **Repositório:** no GitHub, *New repository*, nome `nutre-em-mim-backup`, marque **Private**.
   - *Add file → Upload files*: envie `backup.cjs`, `backup-core.js` e este `README.md`.
   - *Add file → Create new file*: no nome digite `.github/workflows/backup.yml` (as barras criam as pastas), cole o conteúdo do arquivo e confirme.
4. **Secrets:** *Settings → Secrets and variables → Actions → New repository secret*. Crie estes cinco:

| Nome | Valor |
|---|---|
| `SUPABASE_URL` | a Project URL (a mesma do `config.js`) |
| `SUPABASE_ANON_KEY` | a chave `anon` (a mesma do `config.js`) |
| `BACKUP_EMAIL` | o e-mail do usuário de backup |
| `BACKUP_SENHA_LOGIN` | a senha do usuário de backup |
| `BACKUP_SENHA_CRIPTO` | a senha que protege os arquivos de backup (**anote em lugar seguro**: sem ela os backups não abrem) |

5. **Teste:** aba **Actions → Backup diário → Run workflow**. Em cerca de 1 minuto deve ficar verde. Abra a execução, desça até **Artifacts** e baixe o arquivo. Depois abra a página **Backup** do sistema: ela deve mostrar a data do último backup.

## Se der erro
O texto do erro aparece na execução (aba Actions). Os mais comuns:
- `Login ... erro 400`: e-mail ou senha do usuário de backup errados, ou o usuário não foi marcado como confirmado.
- `Nenhum registro foi lido`: o SQL do passo 2 não foi rodado, ou o UID está errado.
- `faltam estas configurações (secrets)`: algum dos cinco secrets não foi criado.

O GitHub avisa por e-mail quando uma execução agendada falha. A página **Backup** do sistema também avisa quando o último backup tem mais de 2 dias.

## Restaurar
Na página **Backup** do sistema, em *Restaurar um backup*: escolha o arquivo `.nembak` (baixado de *Artifacts*), digite a senha de backup e confirme. Nada é apagado: registros com o mesmo identificador são atualizados e os que faltam são recriados.

**Se o projeto do Supabase for perdido:** crie um projeto novo, rode os arquivos SQL do sistema na ordem (`schema.sql`, `avaliacoes.sql`, `plano_alimentar.sql`, `atualizacao_2.sql`, `atualizacao_3.sql`), crie de novo o usuário da nutricionista, troque a URL e a chave no `config.js` do site e use a página Backup para restaurar.

## Cuidados
- Ative a **verificação em duas etapas** na conta do GitHub: quem entrar nela consegue mexer nos secrets.
- Os arquivos ficam 90 dias nos Artifacts. Uma vez por mês, baixe um e guarde no Google Drive para ter uma cópia mais antiga.
- O backup guarda os dados das tabelas. Não guarda a senha da nutricionista (ela fica no Supabase) nem os arquivos do site (que estão no repositório do site).
