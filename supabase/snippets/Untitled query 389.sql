insert into storage.buckets (id, name, public)
values ('receipts', 'receipts', false)
on conflict (id) do nothing;

create policy "users can upload own receipt files"
on storage.objects
for insert
to authenticated
with check (
  bucket_id = 'receipts'
  and auth.uid() is not null
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "users can view own receipt files"
on storage.objects
for select
to authenticated
using (
  bucket_id = 'receipts'
  and auth.uid() is not null
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "users can update own receipt files"
on storage.objects
for update
to authenticated
using (
  bucket_id = 'receipts'
  and auth.uid() is not null
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "users can delete own receipt files"
on storage.objects
for delete
to authenticated
using (
  bucket_id = 'receipts'
  and auth.uid() is not null
  and (storage.foldername(name))[1] = auth.uid()::text
);