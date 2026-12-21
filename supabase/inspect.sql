-- Inspeção SOMENTE LEITURA do banco Supabase (não altera nada).
-- Rode no SQL Editor e copie o resultado (uma célula com um JSON).
-- Traz só ESTRUTURA e contagens: nenhum dado de cliente, e-mail ou senha.

with
tbls as (
  select c.oid, n.nspname as schema, c.relname as name, c.relkind,
         c.relrowsecurity as rls, c.relforcerowsecurity as rls_forced
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm')
),
cols as (
  select table_name,
         jsonb_agg(jsonb_build_object(
           'col', column_name,
           'type', case when data_type = 'USER-DEFINED' then udt_name
                        when data_type = 'ARRAY' then udt_name
                        else data_type end,
           'null', is_nullable = 'YES',
           'default', column_default
         ) order by ordinal_position) as columns
  from information_schema.columns
  where table_schema = 'public'
  group by table_name
),
cons as (
  select conrelid, jsonb_agg(jsonb_build_object(
           'name', conname, 'def', pg_get_constraintdef(oid)) order by conname) as constraints
  from pg_constraint
  where connamespace = 'public'::regnamespace and conrelid <> 0
  group by conrelid
),
idx as (
  select tablename, jsonb_agg(indexdef order by indexname) as indexes
  from pg_indexes where schemaname = 'public'
  group by tablename
),
counts as (
  select relname, n_live_tup from pg_stat_user_tables where schemaname = 'public'
),
grants as (
  select table_name, jsonb_agg(distinct grantee || ':' || privilege_type) as grants
  from information_schema.role_table_grants
  where table_schema = 'public' and grantee in ('anon', 'authenticated')
  group by table_name
)
select jsonb_pretty(jsonb_build_object(

  'postgres_version', current_setting('server_version'),

  'extensions', (select jsonb_agg(extname || ' ' || extversion order by extname) from pg_extension),

  'tables', (
    select jsonb_agg(jsonb_build_object(
      'name', t.name,
      'kind', case t.relkind when 'r' then 'table' when 'p' then 'partitioned'
                             when 'v' then 'view' when 'm' then 'matview' end,
      'rls', t.rls,
      'rows_approx', ct.n_live_tup,
      'columns', cl.columns,
      'constraints', cn.constraints,
      'indexes', ix.indexes,
      'grants_anon_auth', g.grants,
      'view_def', case when t.relkind in ('v', 'm') then pg_get_viewdef(t.oid) end
    ) order by t.name)
    from tbls t
    left join cols cl on cl.table_name = t.name
    left join cons cn on cn.conrelid = t.oid
    left join idx ix on ix.tablename = t.name
    left join counts ct on ct.relname = t.name
    left join grants g on g.table_name = t.name
  ),

  'enums', (
    select jsonb_agg(jsonb_build_object('name', t.typname,
             'values', (select jsonb_agg(e.enumlabel order by e.enumsortorder)
                        from pg_enum e where e.enumtypid = t.oid)))
    from pg_type t where t.typnamespace = 'public'::regnamespace and t.typtype = 'e'
  ),

  'policies', (
    select jsonb_agg(jsonb_build_object(
      'schema', schemaname, 'table', tablename, 'name', policyname,
      'cmd', cmd, 'roles', roles, 'permissive', permissive,
      'using', qual, 'check', with_check
    ) order by schemaname, tablename, policyname)
    from pg_policies where schemaname in ('public', 'storage')
  ),

  'functions', (
    select jsonb_agg(jsonb_build_object(
      'name', p.proname,
      'args', pg_get_function_identity_arguments(p.oid),
      'returns', pg_get_function_result(p.oid),
      'security_definer', p.prosecdef,
      'definition', pg_get_functiondef(p.oid)
    ) order by p.proname)
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prokind in ('f', 'p')
  ),

  'triggers', (
    select jsonb_agg(jsonb_build_object(
      'table', c.relnamespace::regnamespace::text || '.' || c.relname,
      'name', tg.tgname,
      'def', pg_get_triggerdef(tg.oid)
    ) order by c.relname, tg.tgname)
    from pg_trigger tg
    join pg_class c on c.oid = tg.tgrelid
    where not tg.tgisinternal
      and c.relnamespace in ('public'::regnamespace, 'auth'::regnamespace, 'storage'::regnamespace)
      and tg.tgname not like 'RI_%'
  ),

  'storage_buckets', (
    select jsonb_agg(jsonb_build_object(
      'id', id, 'public', public, 'file_size_limit', file_size_limit,
      'allowed_mime_types', allowed_mime_types,
      'objects', (select count(*) from storage.objects o where o.bucket_id = b.id)
    ) order by id)
    from storage.buckets b
  ),

  'auth', jsonb_build_object(
    'users', (select count(*) from auth.users),
    'providers', (select jsonb_agg(distinct provider) from auth.identities)
  ),

  'other_schemas', (
    select jsonb_agg(nspname order by nspname) from pg_namespace
    where nspname not like 'pg\_%' and nspname not in (
      'information_schema', 'public', 'auth', 'storage', 'extensions', 'graphql',
      'graphql_public', 'realtime', 'supabase_functions', 'supabase_migrations',
      'vault', 'pgsodium', 'pgsodium_masks', 'net', 'cron', 'pgbouncer', '_realtime',
      '_analytics', 'net'
    )
  )

)) as inspect;
