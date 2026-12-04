-- Preserve every source row, including repeated village names, in workbook/PDF order.
alter table public.villages drop constraint if exists villages_janpad_id_normalized_name_key;
alter table public.villages add column if not exists source_order bigint;
create index if not exists villages_source_order_idx on public.villages(source_order);
