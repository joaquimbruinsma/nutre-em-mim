-- Rode este arquivo no "SQL Editor" do Supabase.
-- Cria as tabelas de: modelo de anamnese, anamneses dos pacientes e agenda de retornos.

-- ---------- Modelo de anamnese (uma linha por usuária, com a lista de perguntas) ----------
create table if not exists public.anamnese_modelo (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null unique default auth.uid() references auth.users(id) on delete cascade,
  perguntas     jsonb not null default '[]'::jsonb,
  atualizado_em timestamptz not null default now()
);

alter table public.anamnese_modelo enable row level security;
drop policy if exists "ver proprio modelo" on public.anamnese_modelo;
drop policy if exists "criar proprio modelo" on public.anamnese_modelo;
drop policy if exists "editar proprio modelo" on public.anamnese_modelo;
drop policy if exists "excluir proprio modelo" on public.anamnese_modelo;
create policy "ver proprio modelo" on public.anamnese_modelo for select to authenticated using (user_id = auth.uid());
create policy "criar proprio modelo" on public.anamnese_modelo for insert to authenticated with check (user_id = auth.uid());
create policy "editar proprio modelo" on public.anamnese_modelo for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "excluir proprio modelo" on public.anamnese_modelo for delete to authenticated using (user_id = auth.uid());
grant select, insert, update, delete on public.anamnese_modelo to authenticated;

-- ---------- Anamneses dos pacientes ----------
create table if not exists public.anamneses (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  paciente_id    uuid not null references public.pacientes(id) on delete cascade,
  data_anamnese  date not null default current_date,
  titulo         text,
  respostas      jsonb not null default '[]'::jsonb,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);
create index if not exists anamneses_paciente_idx on public.anamneses (paciente_id, data_anamnese desc);

alter table public.anamneses enable row level security;
drop policy if exists "ver proprias anamneses" on public.anamneses;
drop policy if exists "criar proprias anamneses" on public.anamneses;
drop policy if exists "editar proprias anamneses" on public.anamneses;
drop policy if exists "excluir proprias anamneses" on public.anamneses;
create policy "ver proprias anamneses" on public.anamneses for select to authenticated using (user_id = auth.uid());
create policy "criar proprias anamneses" on public.anamneses for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.pacientes p where p.id = paciente_id and p.user_id = auth.uid()));
create policy "editar proprias anamneses" on public.anamneses for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.pacientes p where p.id = paciente_id and p.user_id = auth.uid()));
create policy "excluir proprias anamneses" on public.anamneses for delete to authenticated using (user_id = auth.uid());
grant select, insert, update, delete on public.anamneses to authenticated;

-- ---------- Agenda de retornos ----------
create table if not exists public.retornos (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users(id) on delete cascade,
  paciente_id    uuid not null references public.pacientes(id) on delete cascade,
  inicio         timestamptz not null,
  tipo           text not null default 'Retorno',
  status         text not null default 'agendado' check (status in ('agendado', 'realizado', 'faltou', 'cancelado')),
  observacao     text,
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now()
);
create index if not exists retornos_inicio_idx on public.retornos (inicio);
create index if not exists retornos_paciente_idx on public.retornos (paciente_id, inicio desc);

alter table public.retornos enable row level security;
drop policy if exists "ver proprios retornos" on public.retornos;
drop policy if exists "criar proprios retornos" on public.retornos;
drop policy if exists "editar proprios retornos" on public.retornos;
drop policy if exists "excluir proprios retornos" on public.retornos;
create policy "ver proprios retornos" on public.retornos for select to authenticated using (user_id = auth.uid());
create policy "criar proprios retornos" on public.retornos for insert to authenticated
  with check (user_id = auth.uid() and exists (select 1 from public.pacientes p where p.id = paciente_id and p.user_id = auth.uid()));
create policy "editar proprios retornos" on public.retornos for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.pacientes p where p.id = paciente_id and p.user_id = auth.uid()));
create policy "excluir proprios retornos" on public.retornos for delete to authenticated using (user_id = auth.uid());
grant select, insert, update, delete on public.retornos to authenticated;
