-- First-party featured recommendations. Missing consent is off.
create table public.feed_personalization_consent (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null,
  decided_at timestamptz not null default now()
);
alter table public.feed_personalization_consent enable row level security;
revoke all on public.feed_personalization_consent from public, anon, authenticated;
grant select, insert, update on public.feed_personalization_consent to service_role;

-- Editorial selection only. No ad IDs, advertisers or paid inventory.
create table public.featured_mints (
  mint_id uuid primary key references public.mints(content_id) on delete cascade,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null default (now() + interval '14 days'),
  check (ends_at > starts_at)
);
alter table public.featured_mints enable row level security;
revoke all on public.featured_mints from public, anon, authenticated;
grant select, insert, update, delete on public.featured_mints to service_role;

-- No existing account is opted in. Preserve deliberate "Not interested" choices.
delete from public.feed_preferences where reason is null;
update public.feed_preferences set weight = 0 where reason is not null and weight <> 0;

-- Serialize a positive write with revocation. Old app versions also fail closed.
create function public.guard_featured_preference()
returns trigger language plpgsql set search_path = pg_catalog, public as $$
declare opted_at timestamptz;
begin
  if new.reason is not null then
    new.weight := 0;
    return new;
  end if;
  select decided_at into opted_at from public.feed_personalization_consent
    where user_id = new.user_id and enabled for share;
  if not found or new.updated_at < opted_at or new.updated_at < now() - interval '30 days'
    or cardinality(new.topics) = 0 or not (new.topics <@ array['arts','sports','food','career','volunteering','outdoors','technology','study']::text[])
    then return null; end if;
  return new;
end;
$$;
revoke all on function public.guard_featured_preference() from public, anon, authenticated;
create trigger only_opted_in_featured_preferences
before insert or update on public.feed_preferences
for each row execute function public.guard_featured_preference();

grant delete on public.feed_preferences to service_role;
create function public.set_feed_personalization(p_actor uuid, p_enabled boolean)
returns void language plpgsql set search_path = pg_catalog, public as $$
begin
  if p_actor is null or p_enabled is null then raise exception 'Invalid consent' using errcode = '22023'; end if;
  insert into public.feed_personalization_consent(user_id, enabled) values (p_actor, p_enabled)
    on conflict (user_id) do update set enabled = excluded.enabled,
      decided_at = case when feed_personalization_consent.enabled <> excluded.enabled then now()
                        else feed_personalization_consent.decided_at end;
  if not p_enabled then
    delete from public.feed_preferences where user_id = p_actor and reason is null;
  end if;
end;
$$;
revoke all on function public.set_feed_personalization(uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_feed_personalization(uuid, boolean) to service_role;

create index feed_preferences_passive_expiry on public.feed_preferences(updated_at) where reason is null;
create function public.prune_featured_preferences()
returns void language sql set search_path = pg_catalog, public as $$
  delete from public.feed_preferences where reason is null and updated_at < now() - interval '30 days';
$$;
revoke all on function public.prune_featured_preferences() from public, anon, authenticated;
grant execute on function public.prune_featured_preferences() to service_role;


-- Lock consent before touching a preference row, in the same order as revoke.
create function public.write_featured_preference(
  p_actor uuid, p_mint uuid, p_author uuid, p_topics text[], p_weight real, p_observed timestamptz)
returns void language plpgsql set search_path = pg_catalog, public as $$
declare opted_at timestamptz;
begin
  select decided_at into opted_at from public.feed_personalization_consent
    where user_id = p_actor and enabled for share;
  if not found or p_observed is null or p_observed < opted_at
    or p_observed < now() - interval '30 days' or p_observed > now()
    or p_actor = p_author or p_topics is null or p_weight is null or not (p_weight > 0 and p_weight <= 4)
    then return; end if;
  insert into public.feed_preferences(user_id,mint_id,author_id,topics,weight,reason,updated_at)
    values (p_actor,p_mint,p_author,p_topics,p_weight,null,p_observed)
  on conflict (user_id,mint_id) do update set
    topics = excluded.topics, weight = greatest(feed_preferences.weight, excluded.weight),
    updated_at = excluded.updated_at
  where feed_preferences.reason is null and feed_preferences.updated_at < excluded.updated_at;
end;
$$;
revoke all on function public.write_featured_preference(uuid,uuid,uuid,text[],real,timestamptz) from public, anon, authenticated;
grant execute on function public.write_featured_preference(uuid,uuid,uuid,text[],real,timestamptz) to service_role;
