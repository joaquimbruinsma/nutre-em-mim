-- Rode este arquivo no "SQL Editor" do Supabase.
-- 1) Permite guardar fatores de atividade com 3 casas (1,375 e 1,725) e o bloco do gasto energético.
-- 2) Cria a tabela do perfil profissional (nome, contato e logo usados no cabeçalho da impressão).

alter table public.avaliacoes alter column fator_atividade type numeric(4,3);
alter table public.avaliacoes add column if not exists gasto jsonb;

create table if not exists public.perfil_profissional (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null unique default auth.uid() references auth.users(id) on delete cascade,
  nome          text,
  especialidade text,
  crn           text,
  telefone      text,
  email         text,
  logo          text,
  atualizado_em timestamptz not null default now()
);

alter table public.perfil_profissional enable row level security;

drop policy if exists "ver proprio perfil" on public.perfil_profissional;
drop policy if exists "criar proprio perfil" on public.perfil_profissional;
drop policy if exists "editar proprio perfil" on public.perfil_profissional;
drop policy if exists "excluir proprio perfil" on public.perfil_profissional;

create policy "ver proprio perfil" on public.perfil_profissional
  for select to authenticated using (user_id = auth.uid());
create policy "criar proprio perfil" on public.perfil_profissional
  for insert to authenticated with check (user_id = auth.uid());
create policy "editar proprio perfil" on public.perfil_profissional
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "excluir proprio perfil" on public.perfil_profissional
  for delete to authenticated using (user_id = auth.uid());

grant select, insert, update, delete on public.perfil_profissional to authenticated;
