-- Saves the caller's notes only while the stored text is still the one the
-- caller started from, and returns the text stored after the call. When it is
-- not new_content, the notes had changed elsewhere and nothing was written.
-- Without expected the save is not checked, for app pages opened before it existed.
create function public.save_notebook(new_content text, expected text default null)
returns text language plpgsql security invoker set search_path = '' as $$
declare stored text;
begin
  insert into public.notebooks as notes (owner_id, content)
  values (auth.uid(), new_content)
  on conflict (owner_id) do update set content = excluded.content
    where expected is null or notes.content in (expected, excluded.content)
  returning notes.content into stored;
  if not found then
    select notes.content into stored from public.notebooks notes where notes.owner_id = auth.uid();
  end if;
  return stored;
end;
$$;

revoke all on function public.save_notebook(text, text) from public, anon;
grant execute on function public.save_notebook(text, text) to authenticated;
