alter table public.pantry_lots
add column if not exists receipt_item_id uuid references public.receipt_items(id) on delete set null;

create unique index if not exists pantry_lots_receipt_item_id_unique_idx
on public.pantry_lots(receipt_item_id)
where receipt_item_id is not null;