-- TPHAT ALPHA STORE schema
-- Run this entire file once in Supabase SQL Editor.
-- Do NOT expose the service_role key in the browser.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 100),
  description text not null default '',
  category text not null default 'other' check (category in ('account','item','other')),
  price bigint not null check (price >= 1000),
  image_url text,
  stock_count integer not null default 0 check (stock_count >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.product_stock (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  delivery_data text not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists product_stock_available_idx on public.product_stock(product_id, created_at) where used_at is null;

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  product_id uuid references public.products(id) on delete set null,
  product_name text not null,
  amount bigint not null check (amount >= 0),
  status text not null default 'completed' check (status in ('completed','cancelled')),
  delivery_data text not null,
  created_at timestamptz not null default now()
);
create index if not exists orders_user_created_idx on public.orders(user_id, created_at desc);

create table if not exists public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete restrict,
  amount bigint not null check (amount <> 0),
  transaction_type text not null check (transaction_type in ('topup','purchase','refund','adjustment')),
  reference_id uuid,
  note text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists wallet_user_created_idx on public.wallet_transactions(user_id, created_at desc);

-- Create a profile whenever a user signs up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles(id, email) values (new.id, new.email)
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Keep profiles private; users cannot change their own admin flag.
alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.product_stock enable row level security;
alter table public.orders enable row level security;
alter table public.wallet_transactions enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles for select to authenticated using (id = auth.uid());

drop policy if exists "products_read_active" on public.products;
create policy "products_read_active" on public.products for select to anon, authenticated using (active = true);

-- No client policies on product_stock: delivery inventory is server-side only.
-- Users can only view their own orders and ledger entries.
drop policy if exists "orders_select_own" on public.orders;
create policy "orders_select_own" on public.orders for select to authenticated using (user_id = auth.uid());

drop policy if exists "wallet_select_own" on public.wallet_transactions;
create policy "wallet_select_own" on public.wallet_transactions for select to authenticated using (user_id = auth.uid());

-- Purchase runs atomically: lock one stock item, verify wallet balance, debit, then deliver.
create or replace function public.purchase_product(p_product_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_product public.products%rowtype;
  v_stock public.product_stock%rowtype;
  v_balance bigint;
  v_order_id uuid;
begin
  if v_user_id is null then
    raise exception 'Bạn cần đăng nhập trước.';
  end if;

  select * into v_product
  from public.products
  where id = p_product_id and active = true
  for update;

  if not found then
    raise exception 'Sản phẩm không tồn tại hoặc đã ngừng bán.';
  end if;

  -- Serialize purchases for this user so two simultaneous orders cannot overspend.
  perform 1 from public.profiles where id = v_user_id for update;

  select coalesce(sum(amount), 0) into v_balance
  from public.wallet_transactions
  where user_id = v_user_id;

  if v_balance < v_product.price then
    raise exception 'Số dư không đủ.';
  end if;

  select * into v_stock
  from public.product_stock
  where product_id = p_product_id and used_at is null
  order by created_at asc
  limit 1
  for update skip locked;

  if not found then
    raise exception 'Sản phẩm đã hết hàng.';
  end if;

  update public.product_stock set used_at = now() where id = v_stock.id;
  update public.products set stock_count = greatest(stock_count - 1, 0) where id = p_product_id;

  insert into public.orders(user_id, product_id, product_name, amount, status, delivery_data)
  values (v_user_id, v_product.id, v_product.name, v_product.price, 'completed', v_stock.delivery_data)
  returning id into v_order_id;

  insert into public.wallet_transactions(user_id, amount, transaction_type, reference_id, note)
  values (v_user_id, -v_product.price, 'purchase', v_order_id, 'Mua: ' || v_product.name);

  return jsonb_build_object(
    'order_id', v_order_id,
    'product_name', v_product.name,
    'amount', v_product.price,
    'delivery_data', v_stock.delivery_data
  );
end;
$$;

revoke all on function public.purchase_product(uuid) from public;
grant execute on function public.purchase_product(uuid) to authenticated;

-- New tables are not writable from the browser. Server endpoints use service_role
-- after verifying the signed-in user and admin flag.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
revoke all on public.products from anon, authenticated;
grant select on public.products to anon, authenticated;
revoke all on public.product_stock from anon, authenticated;
revoke all on public.orders from anon, authenticated;
grant select on public.orders to authenticated;
revoke all on public.wallet_transactions from anon, authenticated;
grant select on public.wallet_transactions to authenticated;

-- After signing up your own account, promote it to admin from SQL Editor:
-- update public.profiles set is_admin = true where email = 'YOUR_EMAIL';
