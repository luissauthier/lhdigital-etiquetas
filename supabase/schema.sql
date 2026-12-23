-- Etiquetas escolares — schema Supabase (multi-loja). Rode no SQL Editor do projeto.
-- Pode rodar de novo a cada atualização (idempotente).
--
-- Modelo:
--   tenants  = lojas (lhdigital, centergraf, …): domínio, marca, WhatsApp, Pix e preços
--   admins   = usuários do painel: is_super (vê tudo e gerencia usuários) ou lojas em tenant_ids,
--              com permissões can_orders / can_settings / can_partners (Admin → Usuários)
--   partners = papelarias/livrarias, cada uma ligada a uma loja, com preço próprio opcional
--              (vazio = usa o preço da loja). O acesso é ligado pelo e-mail do usuário no Auth.
--              partners.code = link do parceiro para os clientes dele (?parceiro=code)
--   orders   = pedidos, sempre ligados a uma loja (e opcionalmente a um parceiro)
--
-- Preços e Pix NÃO são públicos: visitante só lê a marca, por store_info() e partner_info().

create extension if not exists "pgcrypto";

/* ---------------- Tabelas ---------------- */

create table if not exists public.tenants (
  id text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  name text not null,
  domains text[] not null default '{}',
  active boolean not null default true,
  logo_url text,
  theme jsonb not null default '{}'::jsonb,
  whatsapp_number text not null default '',
  pix_key text not null default '',
  price_mix_cents integer not null default 0 check (price_mix_cents >= 0),
  price_p_cents integer not null default 0 check (price_p_cents >= 0),
  price_g_cents integer not null default 0 check (price_g_cents >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.tenants (id, name, whatsapp_number) values
  ('lhdigital', 'lhdigital', '5551993745430'),
  ('centergraf', 'Centergraf', '5551993745430')
on conflict (id) do nothing;

create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins
  add column if not exists tenant_id text references public.tenants (id) on delete cascade;
alter table public.admins add column if not exists name text not null default '';
alter table public.admins add column if not exists email text;
alter table public.admins add column if not exists active boolean not null default true;
alter table public.admins add column if not exists is_super boolean;
alter table public.admins add column if not exists tenant_ids text[] not null default '{}';
alter table public.admins add column if not exists can_orders boolean not null default true;
alter table public.admins add column if not exists can_settings boolean not null default true;
alter table public.admins add column if not exists can_partners boolean not null default true;
-- Migração do modelo antigo (tenant_id nulo = super-admin). Só pega linhas ainda não migradas.
update public.admins
   set is_super = (tenant_id is null),
       tenant_ids = case when tenant_id is null then '{}'::text[] else array[tenant_id] end
 where is_super is null;
alter table public.admins alter column is_super set default false;
alter table public.admins alter column is_super set not null;
update public.admins a set email = lower(u.email) from auth.users u where u.id = a.user_id and a.email is null;

create table if not exists public.partners (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users (id) on delete set null,
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.partners
  add column if not exists tenant_id text not null default 'lhdigital' references public.tenants (id);
alter table public.partners add column if not exists email text;
alter table public.partners add column if not exists price_mix_cents integer check (price_mix_cents >= 0);
alter table public.partners add column if not exists price_p_cents integer check (price_p_cents >= 0);
alter table public.partners add column if not exists price_g_cents integer check (price_g_cents >= 0);
alter table public.partners add column if not exists whatsapp text not null default '';
alter table public.partners add column if not exists code text;
create unique index if not exists partners_code_key on public.partners (code);
create unique index if not exists partners_email_key on public.partners (lower(email));
create index if not exists partners_tenant_idx on public.partners (tenant_id);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  status text not null default 'aberto'
    check (status in ('aberto','produzindo','entregue','pago','cancelado')),
  customer_name text,
  texto_p text not null default '',
  texto_g text not null default '',
  cartela text not null default '',
  cor text not null default '',
  personagem_id text,
  personagem_nome text,
  image_path text,
  amount_cents integer not null default 0,
  partner_id uuid references public.partners (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.orders
  add column if not exists tenant_id text not null default 'lhdigital' references public.tenants (id);

-- aguardando = veio pelo link do parceiro e ainda não foi liberado por ele: não produz nem entra no saldo
alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check
  check (status in ('aguardando','aberto','produzindo','entregue','pago','cancelado'));
alter table public.orders add column if not exists customer_whatsapp text;
-- site = cliente direto da loja | link = cliente pelo link do parceiro | parceiro = parceiro logado
alter table public.orders add column if not exists origin text not null default 'site'
  check (origin in ('site', 'link', 'parceiro'));

create index if not exists orders_status_idx on public.orders (status);
create index if not exists orders_partner_idx on public.orders (partner_id);
create index if not exists orders_tenant_idx on public.orders (tenant_id);
create index if not exists orders_created_idx on public.orders (created_at desc);

-- Versão anterior deste schema (configuração única) — substituída por tenants
drop table if exists public.settings;

alter table public.tenants enable row level security;
alter table public.admins enable row level security;
alter table public.partners enable row level security;
alter table public.orders enable row level security;

/* ---------------- Helpers ---------------- */

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid() and a.active);
$$;

create or replace function public.is_super_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid() and a.active and a.is_super);
$$;

-- O usuário logado tem a permissão perm ('orders' | 'settings' | 'partners') na loja t?
create or replace function public.admin_can(t text, perm text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.admins a
    where a.user_id = auth.uid() and a.active
      and (a.is_super or (
        t = any (a.tenant_ids)
        and case perm
              when 'orders' then a.can_orders
              when 'settings' then a.can_settings
              when 'partners' then a.can_partners
              else false
            end))
  );
$$;

-- Configurar a loja t (preços, Pix, marca)
create or replace function public.admin_manages(t text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.admin_can(t, 'settings');
$$;

-- Ver/produzir pedidos da loja t.
-- Pedidos da lhdigital NÃO aparecem para a gráfica: o super-admin baixa o PDF e envia manualmente.
create or replace function public.admin_sees(t text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.admin_can(t, 'orders');
$$;

create or replace function public.my_partner_id()
returns uuid language sql stable security definer set search_path = public as $$
  select p.id from public.partners p where p.user_id = auth.uid() and p.active limit 1;
$$;

-- Usuário do painel com qualquer acesso à loja t
create or replace function public.admin_member(t text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.admins a
    where a.user_id = auth.uid() and a.active and (a.is_super or t = any (a.tenant_ids))
  );
$$;

create or replace function public.my_partner_tenant()
returns text language sql stable security definer set search_path = public as $$
  select p.tenant_id from public.partners p where p.user_id = auth.uid() and p.active limit 1;
$$;

/* ---------------- Dados públicos do site ---------------- */

-- Só a marca da loja. Preço e Pix ficam de fora de propósito.
create or replace function public.store_info(p_id text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', t.id, 'name', t.name, 'logo_url', t.logo_url,
                            'theme', t.theme, 'whatsapp_number', t.whatsapp_number)
  from public.tenants t where t.id = p_id and t.active;
$$;

-- Dados do link do parceiro (?parceiro=code)
create or replace function public.partner_info(p_code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('code', p.code, 'name', p.name, 'whatsapp', p.whatsapp,
                            'tenant_id', p.tenant_id)
  from public.partners p join public.tenants t on t.id = p.tenant_id and t.active
  where p.code = lower(p_code) and p.active;
$$;

-- Código do link: vem do nome ("Papelaria São José" → papelaria-sao-jose) e não muda depois
create or replace function public.partners_set_code()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_base text;
  v_code text;
  n integer := 1;
begin
  if new.code is not null then
    return new;
  end if;
  v_base := translate(lower(new.name), 'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn');
  v_base := trim(both '-' from left(trim(both '-' from regexp_replace(v_base, '[^a-z0-9]+', '-', 'g')), 40));
  if length(v_base) < 2 then
    v_base := 'parceiro';
  end if;
  v_code := v_base;
  while exists (select 1 from public.partners where code = v_code) loop
    n := n + 1;
    v_code := v_base || '-' || n;
  end loop;
  new.code := v_code;
  return new;
end;
$$;
drop trigger if exists partners_set_code on public.partners;
create trigger partners_set_code before insert or update on public.partners
  for each row execute function public.partners_set_code();
update public.partners set code = null where code is null; -- gera o código dos já cadastrados

/* ---------------- Policies ---------------- */

-- Lojas (com preço e Pix): só quem é do painel dela ou parceiro dela
drop policy if exists tenants_select on public.tenants;
create policy tenants_select on public.tenants
  for select to authenticated
  using (public.admin_member(id) or id = public.my_partner_tenant());

drop policy if exists tenants_update on public.tenants;
create policy tenants_update on public.tenants
  for update to authenticated
  using (public.admin_manages(id))
  with check (public.admin_manages(id));

drop policy if exists tenants_insert on public.tenants;
create policy tenants_insert on public.tenants
  for insert to authenticated
  with check (public.is_super_admin());

-- Só o super-admin pode trocar domains / active (admin de loja edita preços, Pix, marca)
create or replace function public.tenants_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.is_super_admin() and auth.uid() is not null then
    new.domains := old.domains;
    new.active := old.active;
  end if;
  -- Faixa: lista de 2 a 5 cores #rrggbb (vai direto no CSS do site)
  if new.theme ? 'strip' and (
       jsonb_typeof(new.theme->'strip') <> 'array'
       or jsonb_array_length(new.theme->'strip') not between 2 and 5
       or exists (select 1 from jsonb_array_elements(new.theme->'strip') c
                  where jsonb_typeof(c) <> 'string' or (c #>> '{}') !~ '^#[0-9a-fA-F]{6}$')) then
    raise exception 'Cores da faixa inválidas';
  end if;
  if new.logo_url is not null and new.logo_url !~ '^(https://|assets/)' then
    raise exception 'Endereço do logo inválido';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists tenants_guard on public.tenants;
create trigger tenants_guard before update on public.tenants
  for each row execute function public.tenants_guard();

-- Admins
drop policy if exists admins_select_self on public.admins;
create policy admins_select_self on public.admins
  for select to authenticated
  using (user_id = auth.uid() or public.is_super_admin());

-- Partners
drop policy if exists partners_select on public.partners;
create policy partners_select on public.partners
  for select to authenticated
  using (user_id = auth.uid()
    or public.admin_can(tenant_id, 'partners')
    or public.admin_can(tenant_id, 'orders')); -- quem produz precisa saber de qual parceiro é o pedido

-- Orders: sem insert direto. Pedidos entram só pela função create_order (abaixo),
-- que valida os campos e define loja, preço, status, nº e parceiro no servidor.
drop policy if exists orders_insert_public on public.orders;

drop policy if exists orders_select on public.orders;
create policy orders_select on public.orders
  for select to authenticated
  using (
    public.admin_sees(tenant_id)
    or partner_id = public.my_partner_id()
  );

drop policy if exists orders_update_admin on public.orders;
create policy orders_update_admin on public.orders
  for update to authenticated
  using (public.admin_sees(tenant_id))
  with check (public.admin_sees(tenant_id));

/* ---------------- Permissões de tabela ----------------
   O Supabase dá ALL para anon/authenticated por padrão; o RLS barra, mas tiramos o que nunca é
   usado pelo site (defesa extra). anon não lê tabela nenhuma: marca vem de store_info() /
   partner_info() e pedidos entram pela função create_order. */

revoke all on public.tenants, public.admins, public.partners, public.orders from anon;

revoke truncate, references, trigger, delete on public.tenants, public.admins, public.partners, public.orders from authenticated;
revoke insert, update on public.admins, public.partners from authenticated;
revoke insert on public.orders from authenticated;

/* ---------------- Storage ---------------- */

-- Bucket PRIVADO. Qualquer um envia (só em uploads/, até 5 MB, só imagem);
-- só lê quem pode ver o pedido daquela imagem (gera URL assinada para montar o PDF).
create or replace function public.can_read_upload(p_path text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.orders o
    where o.image_path = p_path and public.admin_sees(o.tenant_id)
  );
$$;
create index if not exists orders_image_idx on public.orders (image_path) where image_path is not null;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('order-uploads', 'order-uploads', false, 5242880, array['image/png','image/jpeg','image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists order_uploads_insert on storage.objects;
create policy order_uploads_insert on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'order-uploads' and name like 'uploads/%');

drop policy if exists order_uploads_select on storage.objects;
create policy order_uploads_select on storage.objects
  for select to authenticated
  using (bucket_id = 'order-uploads' and public.can_read_upload(name));

-- Bucket PÚBLICO de marca (logos das lojas). Qualquer um vê (é o logo do site);
-- só o admin da loja envia/troca/apaga, e só dentro da pasta da loja: <loja>/arquivo.
-- Sem SVG (pode carregar script); até 1 MB.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('brand-assets', 'brand-assets', true, 1048576, array['image/png','image/jpeg','image/webp'])
on conflict (id) do update
  set public = true,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists brand_assets_insert on storage.objects;
create policy brand_assets_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'brand-assets' and public.admin_manages(split_part(name, '/', 1)));

drop policy if exists brand_assets_update on storage.objects;
create policy brand_assets_update on storage.objects
  for update to authenticated
  using (bucket_id = 'brand-assets' and public.admin_manages(split_part(name, '/', 1)));

drop policy if exists brand_assets_delete on storage.objects;
create policy brand_assets_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'brand-assets' and public.admin_manages(split_part(name, '/', 1)));

/* ---------------- Criação de pedido ---------------- */

-- Cliente direto, cliente pelo link de um parceiro, ou parceiro logado. Com parceiro, a loja é a dele.
-- O preço (do parceiro ou da loja) fica gravado no pedido, mas não é devolvido ao site.
drop function if exists public.create_order(text, text, text, text, text, text, text, text, text);
drop function if exists public.create_order(text, text, text, text, text, text, text, text);

create or replace function public.create_order(
  p_tenant text,
  p_customer_name text,
  p_texto_p text,
  p_texto_g text,
  p_cartela text,
  p_cor text,
  p_personagem_id text,
  p_personagem_nome text,
  p_image_path text,
  p_customer_whatsapp text default null,
  p_partner_code text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_partner uuid := public.my_partner_id();
  v_origin text := 'site';
  v_whats text := regexp_replace(coalesce(p_customer_whatsapp, ''), '\D', '', 'g');
  v_tenant text;
  t public.tenants%rowtype;
  v_price integer;
  v_num text;
  v_id uuid;
  v_tries integer := 0;
begin
  if v_partner is not null then
    v_origin := 'parceiro';
  elsif p_partner_code is not null then
    select p.id into v_partner from public.partners p where p.code = lower(p_partner_code) and p.active;
    if v_partner is not null then
      v_origin := 'link';
    end if;
  end if;

  if v_partner is not null then
    select p.tenant_id into v_tenant from public.partners p where p.id = v_partner;
  else
    v_tenant := p_tenant;
  end if;

  select * into t from public.tenants where id = v_tenant and active;
  if not found then
    raise exception 'Loja inválida';
  end if;

  if coalesce(trim(p_customer_name), '') = '' then
    raise exception 'Informe o nome do cliente';
  end if;
  if v_whats !~ '^55[1-9][0-9]{9,10}$' then
    raise exception 'Informe um WhatsApp válido, com DDD';
  end if;
  if coalesce(trim(p_texto_p), '') = '' or coalesce(trim(p_texto_g), '') = '' then
    raise exception 'Informe o nome que vai na etiqueta';
  end if;
  if coalesce(p_cartela, '') not in ('A3 MIX', 'A3 P', 'A3 G') then
    raise exception 'Cartela inválida';
  end if;
  if coalesce(p_cor, '') !~ '^#[0-9A-Fa-f]{6}$' then
    raise exception 'Cor inválida';
  end if;
  if length(coalesce(p_texto_p, '')) > 60 or length(coalesce(p_texto_g, '')) > 80
     or length(coalesce(p_customer_name, '')) > 80
     or length(coalesce(p_personagem_id, '')) > 60
     or length(coalesce(p_personagem_nome, '')) > 200 then
    raise exception 'Texto muito longo';
  end if;
  if p_image_path is not null
     and p_image_path !~ '^uploads/[0-9a-f-]{36}\.(png|jpg|jpeg|webp)$' then
    raise exception 'Imagem inválida';
  end if;

  v_price := case p_cartela
               when 'A3 MIX' then t.price_mix_cents
               when 'A3 P' then t.price_p_cents
               else t.price_g_cents
             end;

  -- Parceiro com preço próprio
  if v_partner is not null then
    select coalesce(case p_cartela
                      when 'A3 MIX' then p.price_mix_cents
                      when 'A3 P' then p.price_p_cents
                      else p.price_g_cents
                    end, v_price)
      into v_price
      from public.partners p where p.id = v_partner;
  end if;

  loop
    v_num := 'LH' || to_char(now() at time zone 'America/Sao_Paulo', 'YYMMDD')
             || '-' || (floor(random() * 9000) + 1000)::int::text;
    begin
      insert into public.orders (
        order_number, status, customer_name, customer_whatsapp, origin, texto_p, texto_g, cartela, cor,
        personagem_id, personagem_nome, image_path, amount_cents, partner_id, tenant_id
      ) values (
        v_num, case when v_origin = 'link' then 'aguardando' else 'aberto' end, trim(p_customer_name), v_whats, v_origin, trim(p_texto_p),
        trim(p_texto_g), p_cartela, p_cor, p_personagem_id,
        coalesce(p_personagem_nome, ''), p_image_path, coalesce(v_price, 0),
        v_partner, t.id
      ) returning id into v_id;
      exit;
    exception when unique_violation then
      v_tries := v_tries + 1;
      if v_tries > 8 then raise; end if;
    end;
  end loop;

  return jsonb_build_object(
    'id', v_id,
    'order_number', v_num,
    'tenant_id', t.id
  );
end;
$$;

revoke all on function public.create_order(text, text, text, text, text, text, text, text, text, text, text) from public;
grant execute on function public.create_order(text, text, text, text, text, text, text, text, text, text, text) to anon, authenticated;

/* ---------------- Parceiros ---------------- */

-- Admin cadastra/edita parceiro da sua loja. Se já existir usuário no Auth com o e-mail
-- (e confirmado), o acesso é ligado na hora; senão, quando o usuário for criado.
-- Parceiro libera (vai para produção e entra no saldo) ou cancela um pedido que veio pelo link dele.
-- Só vale enquanto está aguardando; depois disso, só a loja mexe no status.
create or replace function public.partner_decide_order(p_id uuid, p_approve boolean)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_partner uuid := public.my_partner_id();
  v_status text := case when p_approve then 'aberto' else 'cancelado' end;
begin
  if v_partner is null then
    raise exception 'Entre de novo como parceiro';
  end if;
  if p_approve is null then
    raise exception 'Escolha liberar ou cancelar';
  end if;
  update public.orders set status = v_status, updated_at = now()
  where id = p_id and partner_id = v_partner and status = 'aguardando';
  if not found then
    raise exception 'Este pedido não está mais aguardando você';
  end if;
  return v_status;
end;
$$;
revoke all on function public.partner_decide_order(uuid, boolean) from public, anon;
grant execute on function public.partner_decide_order(uuid, boolean) to authenticated;

drop function if exists public.admin_save_partner(uuid, text, text, text, boolean, integer, integer, integer);
create or replace function public.admin_save_partner(
  p_id uuid,
  p_tenant text,
  p_name text,
  p_email text,
  p_active boolean,
  p_price_mix_cents integer,
  p_price_p_cents integer,
  p_price_g_cents integer,
  p_whatsapp text default ''
) returns public.partners
language plpgsql security definer set search_path = public as $$
declare
  v_old public.partners%rowtype;
  v_user uuid;
  v_row public.partners%rowtype;
  v_email text := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_whats text := regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g');
begin
  if not public.admin_can(p_tenant, 'partners') then
    raise exception 'Sem permissão para esta loja';
  end if;
  if coalesce(trim(p_name), '') = '' then
    raise exception 'Informe o nome do parceiro';
  end if;
  if v_whats <> '' and v_whats !~ '^55[1-9][0-9]{9,10}$' then
    raise exception 'WhatsApp do parceiro inválido (use DDD + número)';
  end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'E-mail inválido';
  end if;
  if coalesce(p_price_mix_cents, 0) < 0 or coalesce(p_price_p_cents, 0) < 0 or coalesce(p_price_g_cents, 0) < 0 then
    raise exception 'Preço inválido';
  end if;

  select u.id into v_user from auth.users u
   where v_email is not null and lower(u.email) = v_email and u.email_confirmed_at is not null;

  if v_user is not null and exists (select 1 from public.admins a where a.user_id = v_user) then
    raise exception 'Este e-mail é de um admin';
  end if;

  if p_id is null then
    insert into public.partners (tenant_id, name, email, active, user_id,
                                 price_mix_cents, price_p_cents, price_g_cents, whatsapp)
    values (p_tenant, trim(p_name), v_email, coalesce(p_active, true), v_user,
            p_price_mix_cents, p_price_p_cents, p_price_g_cents, v_whats)
    returning * into v_row;
  else
    select * into v_old from public.partners where id = p_id;
    if not found or not public.admin_can(v_old.tenant_id, 'partners') then
      raise exception 'Parceiro não encontrado';
    end if;
    update public.partners set
      tenant_id = p_tenant,
      name = trim(p_name),
      email = v_email,
      active = coalesce(p_active, true),
      -- mesmo e-mail: mantém o acesso; e-mail novo: liga ao usuário dele (se existir)
      user_id = case when v_email is not distinct from lower(v_old.email) then coalesce(v_old.user_id, v_user)
                     when v_user is not null then v_user
                     when v_old.email is null then v_old.user_id
                     else null end,
      price_mix_cents = p_price_mix_cents,
      price_p_cents = p_price_p_cents,
      price_g_cents = p_price_g_cents,
      whatsapp = v_whats
    where id = p_id
    returning * into v_row;
  end if;
  return v_row;
end;
$$;

revoke all on function public.admin_save_partner(uuid, text, text, text, boolean, integer, integer, integer, text) from public, anon;
grant execute on function public.admin_save_partner(uuid, text, text, text, boolean, integer, integer, integer, text) to authenticated;

-- Liga o usuário do Auth ao parceiro pelo e-mail, só depois de o e-mail estar confirmado
create or replace function public.link_partner_by_email()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.email_confirmed_at is not null then
    update public.partners p
       set user_id = new.id
     where p.user_id is null
       and p.email is not null
       and lower(p.email) = lower(new.email);
  end if;
  return new;
end;
$$;

drop trigger if exists link_partner_on_user on auth.users;
create trigger link_partner_on_user
  after insert or update of email_confirmed_at on auth.users
  for each row execute function public.link_partner_by_email();

/* ---------------- Usuários do painel ---------------- */

-- Super-admin define lojas e permissões. O login (e-mail/senha) é criado antes, pela
-- Edge Function "usuarios" (supabase/functions/usuarios).
create or replace function public.admin_save_user(
  p_user_id uuid,
  p_email text,
  p_name text,
  p_active boolean,
  p_is_super boolean,
  p_tenant_ids text[],
  p_can_orders boolean,
  p_can_settings boolean,
  p_can_partners boolean
) returns public.admins
language plpgsql security definer set search_path = public as $$
declare
  v_user uuid := p_user_id;
  v_email text;
  v_super boolean := coalesce(p_is_super, false);
  v_active boolean := coalesce(p_active, true);
  v_tenants text[];
  v_row public.admins%rowtype;
begin
  if not public.is_super_admin() then
    raise exception 'Só o administrador geral gerencia usuários';
  end if;

  if v_user is null then
    select u.id into v_user from auth.users u
     where lower(u.email) = lower(trim(coalesce(p_email, ''))) and u.email_confirmed_at is not null;
  end if;
  select lower(u.email) into v_email from auth.users u where u.id = v_user;
  if v_email is null then
    raise exception 'Login não encontrado para este e-mail';
  end if;
  if exists (select 1 from public.partners p where p.user_id = v_user) then
    raise exception 'Este e-mail é de um parceiro';
  end if;
  if v_user = auth.uid() and not (v_super and v_active) then
    raise exception 'Você não pode tirar o seu próprio acesso de administrador geral';
  end if;

  select coalesce(array_agg(t.id order by t.id), '{}') into v_tenants
    from public.tenants t where t.id = any (coalesce(p_tenant_ids, '{}'));
  if v_super then
    v_tenants := '{}';
  else
    if cardinality(v_tenants) = 0 then
      raise exception 'Escolha pelo menos uma loja';
    end if;
    if not (coalesce(p_can_orders, false) or coalesce(p_can_settings, false) or coalesce(p_can_partners, false)) then
      raise exception 'Escolha pelo menos uma permissão';
    end if;
  end if;

  insert into public.admins as a
    (user_id, tenant_id, email, name, active, is_super, tenant_ids, can_orders, can_settings, can_partners)
  values
    (v_user, v_tenants[1], v_email, trim(coalesce(p_name, '')), v_active, v_super, v_tenants,
     v_super or coalesce(p_can_orders, false),
     v_super or coalesce(p_can_settings, false),
     v_super or coalesce(p_can_partners, false))
  on conflict (user_id) do update set
    tenant_id = excluded.tenant_id, email = excluded.email, name = excluded.name,
    active = excluded.active, is_super = excluded.is_super, tenant_ids = excluded.tenant_ids,
    can_orders = excluded.can_orders, can_settings = excluded.can_settings,
    can_partners = excluded.can_partners
  returning * into v_row;
  return v_row;
end;
$$;

revoke all on function public.admin_save_user(uuid, text, text, boolean, boolean, text[], boolean, boolean, boolean) from public, anon;
grant execute on function public.admin_save_user(uuid, text, text, boolean, boolean, text[], boolean, boolean, boolean) to authenticated;

/* ---------------- Primeira instalação ----------------

-- Só o PRIMEIRO administrador geral é feito por aqui (depois, use Admin → Usuários).
-- Crie o login em Authentication → Users → Add user ("Auto Confirm User") e rode:
insert into public.admins (user_id, email, is_super)
select id, lower(email), true from auth.users where email = 'SEU-EMAIL-AQUI'
on conflict (user_id) do update set is_super = true, active = true;

-- Domínios de cada loja (o site também resolve pelo js/config.js):
update public.tenants set domains = '{etiquetas.lhdigital.com.br}' where id = 'lhdigital';
*/
