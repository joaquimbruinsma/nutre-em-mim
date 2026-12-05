-- SÓ SE você já configurou o backup diário (usuário de backup somente leitura).
-- Rode DEPOIS do atualizacao_4.sql. Dá ao usuário de backup permissão de LER as tabelas novas.

do $$
declare
  -- >>> TROQUE o valor abaixo pelo UID do usuário de backup (o mesmo usado no atualizacao_3.sql) <<<
  backup_uid uuid := '00000000-0000-0000-0000-000000000000';
  t text;
begin
  if backup_uid = '00000000-0000-0000-0000-000000000000' then
    raise exception 'Troque o UID na linha "backup_uid" pelo UID do usuário de backup e rode de novo.';
  end if;
  foreach t in array array['anamnese_modelo', 'anamneses', 'retornos'] loop
    execute format('drop policy if exists "backup le %s" on public.%I', t, t);
    execute format('create policy "backup le %s" on public.%I for select to authenticated using (auth.uid() = %L::uuid)', t, t, backup_uid);
  end loop;
end $$;
