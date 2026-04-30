create table if not exists public.receipt_extraction_cache (
  image_hash text primary key,
  prompt_version text not null,
  model text,
  extraction jsonb not null,
  item_count integer not null default 0,
  store_name text,
  purchase_date date,
  confidence numeric(4,3),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_used_at timestamptz
);

create index if not exists receipt_extraction_cache_updated_at_idx
on public.receipt_extraction_cache(updated_at desc);

alter table public.receipt_extraction_cache enable row level security;
