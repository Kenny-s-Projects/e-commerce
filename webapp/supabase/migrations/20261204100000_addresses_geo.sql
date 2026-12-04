-- Adresses enregistrées des clients : le point de la carte (épingle) en plus du texte.
-- Les commandes gardent le leur dans orders.address_snapshot (jsonb : lat, lng, place_id, source…), sans migration.

alter table public.addresses
  add column if not exists lat         numeric(9, 6),
  add column if not exists lng         numeric(9, 6),
  add column if not exists place_id    text,        -- identifiant Google du lieu (si choisi dans les suggestions)
  add column if not exists source      text,        -- suggestion | carte | gps
  add column if not exists updated_at  timestamptz not null default now();

do $$ begin
  alter table public.addresses add constraint addresses_point_complete check ((lat is null) = (lng is null));
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.addresses add constraint addresses_source_valid check (source is null or source in ('suggestion', 'carte', 'gps'));
exception when duplicate_object then null; end $$;

create index if not exists addresses_profile_idx on public.addresses (profile_id, is_default desc, updated_at desc);
