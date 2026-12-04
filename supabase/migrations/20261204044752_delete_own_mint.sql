-- Owner-only removal of a Mint, with retryable cleanup for its own media.
-- Keep the tombstone for moderation and retry safety; existing reads only serve active content.
create function public.delete_own_mint(p_actor uuid, p_post uuid)
returns boolean
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  old_status public.social_content_status;
begin
  select content.status into old_status
  from public.social_content content
  join public.mints mint on mint.content_id = content.id
  where content.id = p_post and content.kind = 'mint' and content.author_id = p_actor
  for update of content;
  if not found then return false; end if;
  if old_status = 'deleted' then return true; end if;
  if old_status <> 'active' then return false; end if;

  update public.social_content
  set status = 'deleted', updated_at = now()
  where id = p_post and author_id = p_actor;

  insert into public.media_cleanup_jobs (content_id, bucket_id, storage_path, due_at)
  select distinct p_post, 'mint-media', paths.path, now()
  from public.content_media media
  cross join lateral (values (media.storage_path), (media.thumbnail_storage_path)) paths(path)
  where media.content_id = p_post and split_part(paths.path, '/', 1) = p_actor::text
    and not exists (
      select 1 from public.content_media other
      join public.social_content source on source.id = other.content_id
      where other.content_id <> p_post and source.status = 'active'
        and (other.storage_path = paths.path or other.thumbnail_storage_path = paths.path)
    )
  on conflict (bucket_id, storage_path) do update
    set content_id = excluded.content_id, due_at = least(media_cleanup_jobs.due_at, excluded.due_at)
    where media_cleanup_jobs.content_id is null;
  return true;
end;
$$;
revoke all on function public.delete_own_mint(uuid, uuid) from public, anon, authenticated;
grant execute on function public.delete_own_mint(uuid, uuid) to service_role;

-- Keep deleted Mint tombstones out of direct client reads as well as API feeds.
create policy "Deleted Mints are hidden from clients"
on public.social_content as restrictive for select to authenticated
using (kind <> 'mint' or status <> 'deleted');
