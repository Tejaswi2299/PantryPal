create extension if not exists "pgcrypto";

create type public.freshness_state as enum (
  'fresh',
  'expiring_soon',
  'needs_review'
);

create type public.storage_type as enum (
  'shelf',
  'refrigerated',
  'frozen'
);

create type public.source_type as enum (
  'receipt',
  'store_sync',
  'manual'
);

create type public.sync_status as enum (
  'pending',
  'running',
  'success',
  'failed'
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique,
  full_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.products_reference (
  id uuid primary key default gen_random_uuid(),
  canonical_name text not null,
  category text,
  default_storage_type public.storage_type,
  freshness_min_days integer,
  freshness_max_days integer,
  placement_notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index products_reference_canonical_name_idx
  on public.products_reference (lower(canonical_name));

create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  source_store text,
  image_path text,
  ocr_text text,
  purchase_date date,
  total_amount numeric(10,2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index receipts_user_id_idx on public.receipts(user_id);
create index receipts_purchase_date_idx on public.receipts(purchase_date);

create table public.receipt_items (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references public.receipts(id) on delete cascade,
  raw_name text not null,
  normalized_name text,
  quantity numeric(10,2),
  unit text,
  line_price numeric(10,2),
  matched_product_id uuid references public.products_reference(id) on delete set null,
  created_at timestamptz not null default now()
);

create index receipt_items_receipt_id_idx on public.receipt_items(receipt_id);
create index receipt_items_matched_product_id_idx on public.receipt_items(matched_product_id);

create table public.pantry_lots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid references public.products_reference(id) on delete set null,
  display_name text not null,
  source_type public.source_type not null,
  source_store text,
  receipt_id uuid references public.receipts(id) on delete set null,
  purchased_at date,
  quantity_original numeric(10,2),
  quantity_unit text,
  estimated_remaining_pct numeric(5,2) default 100.00,
  freshness_state public.freshness_state not null default 'fresh',
  storage_type public.storage_type,
  review_reason text,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index pantry_lots_user_id_idx on public.pantry_lots(user_id);
create index pantry_lots_freshness_state_idx on public.pantry_lots(freshness_state);
create index pantry_lots_storage_type_idx on public.pantry_lots(storage_type);
create index pantry_lots_purchased_at_idx on public.pantry_lots(purchased_at);

create table public.store_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  store_name text not null,
  login_identifier text,
  consent_accepted_at timestamptz,
  last_sync_at timestamptz,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index store_connections_user_store_idx
  on public.store_connections(user_id, lower(store_name));

create table public.sync_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  store_connection_id uuid references public.store_connections(id) on delete cascade,
  status public.sync_status not null default 'pending',
  started_at timestamptz,
  finished_at timestamptz,
  result_summary text,
  error_message text,
  created_at timestamptz not null default now()
);

create index sync_jobs_user_id_idx on public.sync_jobs(user_id);
create index sync_jobs_store_connection_id_idx on public.sync_jobs(store_connection_id);
create index sync_jobs_status_idx on public.sync_jobs(status);

alter table public.profiles enable row level security;
alter table public.receipts enable row level security;
alter table public.receipt_items enable row level security;
alter table public.pantry_lots enable row level security;
alter table public.store_connections enable row level security;
alter table public.sync_jobs enable row level security;
alter table public.products_reference enable row level security;

create policy "users can view own profile"
on public.profiles
for select
using (auth.uid() = id);

create policy "users can insert own profile"
on public.profiles
for insert
with check (auth.uid() = id);

create policy "users can update own profile"
on public.profiles
for update
using (auth.uid() = id);

create policy "users can manage own receipts"
on public.receipts
for all
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "users can manage own pantry lots"
on public.pantry_lots
for all
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "users can manage own store connections"
on public.store_connections
for all
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "users can manage own sync jobs"
on public.sync_jobs
for all
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

create policy "users can view own receipt items"
on public.receipt_items
for select
using (
  exists (
    select 1
    from public.receipts r
    where r.id = receipt_id
      and r.user_id = auth.uid()
  )
);

create policy "users can insert own receipt items"
on public.receipt_items
for insert
with check (
  exists (
    select 1
    from public.receipts r
    where r.id = receipt_id
      and r.user_id = auth.uid()
  )
);

create policy "users can update own receipt items"
on public.receipt_items
for update
using (
  exists (
    select 1
    from public.receipts r
    where r.id = receipt_id
      and r.user_id = auth.uid()
  )
);

create policy "users can delete own receipt items"
on public.receipt_items
for delete
using (
  exists (
    select 1
    from public.receipts r
    where r.id = receipt_id
      and r.user_id = auth.uid()
  )
);

create policy "authenticated users can read products reference"
on public.products_reference
for select
to authenticated
using (true);