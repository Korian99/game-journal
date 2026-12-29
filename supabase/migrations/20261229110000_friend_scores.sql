-- Amigos: "Sus reseñas similares" compares a friend's score with their other
-- games. One read brings the scored games of every friend that shows you their
-- reviews, the latest review first. It leaves out Por qué and the comments,
-- which have their own switch.
create function public.read_friend_scores()
returns jsonb language sql stable security definer set search_path='' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'friendId', p.owner_id, 'title', g.data->'title', 'cover', g.data->'cover', 'rating', p.data->'rating')
    order by p.reviewed_at desc nulls last, p.updated_at desc, p.id), '[]'::jsonb)
  from public.friendships f
  join public.members m on m.id = f.member_id and m.active
  join public.playthroughs p on p.owner_id = f.member_id and p.deleted_at is null
    and jsonb_typeof(p.data->'rating') = 'number'
  join public.games g on g.id = p.game_id
  where f.friend_id = (select auth.uid()) and private.is_member() and f.show_reviews
$$;
revoke all on function public.read_friend_scores() from public, anon;
grant execute on function public.read_friend_scores() to authenticated;
