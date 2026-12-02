-- Rode este arquivo no "SQL Editor" do Supabase, DEPOIS de criar o usuário de backup (veja o LEIA-ME).
-- 1) Tabela com a data do último backup automático.
-- 2) Regras para o usuário de backup poder LER (somente ler) as tabelas do sistema.

-- ---------- 1) Status do backup ----------
create table if not exists public.backup_status (
  user_id       uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  ultimo_backup timestamptz not null default now(),
  registros     integer,
  detalhe       text
);

alter table public.backup_status enable row level security;

drop policy if exists "ver status do backup" on public.backup_status;
drop policy if exists "gravar status do backup" on public.backup_status;
drop policy if exists "atualizar status do backup" on public.backup_status;

create policy "ver status do backup" on public.backup_status
  for select to authenticated using (true);
create policy "gravar status do backup" on public.backup_status
  for insert to authenticated with check (user_id = auth.uid());
create policy "atualizar status do backup" on public.backup_status
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update on public.backup_status to authenticated;

-- ---------- 2) Leitura pelo usuário de backup ----------
do $$
declare
  -- >>> TROQUE o valor abaixo pelo UID do usuário de backup (Authentication > Users, coluna UID) <<<
  backup_uid uuid := 'ae9cbe9d-2ffa-41b1-ab12-9a7e6bac4dc0';
  t text;
begin
  if backup_uid = 'ae9cbe9d-2ffa-41b1-ab12-9a7e6bac4dc0' then
    raise exception 'Troque o UID na linha "backup_uid" pelo UID do usuário de backup e rode de novo.';
  end if;
  foreach t in array array['pacientes', 'alimentos_proprios', 'perfil_profissional', 'avaliacoes', 'planos'] loop
    execute format('drop policy if exists "backup le %s" on public.%I', t, t);
    execute format('create policy "backup le %s" on public.%I for select to authenticated using (auth.uid() = %L::uuid)', t, t, backup_uid);
  end loop;
end $$;
