alter table public.pantry_lots
add column if not exists receipt_item_id uuid references public.receipt_items(id) on delete set null;

drop index if exists public.pantry_lots_receipt_item_id_unique_idx;

create unique index if not exists pantry_lots_receipt_item_id_unique_idx
on public.pantry_lots(receipt_item_id);

insert into storage.buckets (id, name, public)
values ('receipts', 'receipts', false)
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'users can upload own receipt files'
  ) then
    create policy "users can upload own receipt files"
    on storage.objects
    for insert
    to authenticated
    with check (
      bucket_id = 'receipts'
      and auth.uid() is not null
      and (storage.foldername(name))[1] = auth.uid()::text
    );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'users can view own receipt files'
  ) then
    create policy "users can view own receipt files"
    on storage.objects
    for select
    to authenticated
    using (
      bucket_id = 'receipts'
      and auth.uid() is not null
      and (storage.foldername(name))[1] = auth.uid()::text
    );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'users can update own receipt files'
  ) then
    create policy "users can update own receipt files"
    on storage.objects
    for update
    to authenticated
    using (
      bucket_id = 'receipts'
      and auth.uid() is not null
      and (storage.foldername(name))[1] = auth.uid()::text
    );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'users can delete own receipt files'
  ) then
    create policy "users can delete own receipt files"
    on storage.objects
    for delete
    to authenticated
    using (
      bucket_id = 'receipts'
      and auth.uid() is not null
      and (storage.foldername(name))[1] = auth.uid()::text
    );
  end if;
end $$;
