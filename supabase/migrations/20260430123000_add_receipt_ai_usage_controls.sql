alter table public.receipts
add column if not exists image_hash text;

create index if not exists receipts_user_image_hash_idx
on public.receipts(user_id, image_hash)
where image_hash is not null;

alter table public.receipt_items
add column if not exists category text,
add column if not exists storage_type public.storage_type,
add column if not exists freshness_state public.freshness_state,
add column if not exists ai_confidence numeric(4,3);
