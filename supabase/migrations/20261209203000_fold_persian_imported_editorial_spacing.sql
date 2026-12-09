create or replace function public.normalize_imported_editorial_copy(
  p_title text, p_body text, p_keep_title boolean default false, p_keep_body boolean default false
) returns table(clean_title text, clean_body text)
language plpgsql immutable security invoker set search_path to ''
as $rule$
declare
  format_marks constant text := U&'\061C\200B\200D\200E\200F\202A\202B\202C\202D\202E\2066\2067\2068\2069\FEFF';
  previous_key text := '';
  previous_joined text := '';
  key_title text; key_line text; key_first text;
  joined_title text; joined_line text; joined_first text;
  line text; first_line text; folded text;
  rebuilt text := ''; rest text; sentence text; sentence_rest text;
  eol int; pending_blank boolean := false;
begin
  clean_title := btrim(coalesce(p_title,''));
  clean_body := btrim(coalesce(p_body,''));
  if clean_body='' then return next; return; end if;
  if not p_keep_body then
    foreach line in array regexp_split_to_array(replace(clean_body,chr(13),''),chr(10)) loop
      -- Match a half-space against either an ordinary space or a joined word.
      -- Preserve ordinary word boundaries, spelling, and punctuation in output.
      folded := translate(line,format_marks,'');
      key_line := btrim(regexp_replace(folded,U&'[[:space:]\200C]+',' ','g'));
      joined_line := btrim(regexp_replace(replace(folded,chr(8204),''),'[[:space:]]+',' ','g'));
      if key_line='' then pending_blank := rebuilt<>''; continue; end if;
      if length(joined_line)>=24 and (key_line=previous_key or joined_line=previous_joined) then continue; end if;
      if rebuilt<>'' then rebuilt:=rebuilt||case when pending_blank then E'\n\n' else E'\n' end; end if;
      rebuilt:=rebuilt||btrim(line);
      previous_key:=key_line; previous_joined:=joined_line; pending_blank:=false;
    end loop;
    if rebuilt<>'' then clean_body:=rebuilt; end if;
  end if;
  if p_keep_title or p_keep_body or clean_title='' then return next; return; end if;
  eol:=strpos(clean_body,chr(10));
  first_line:=case when eol>0 then left(clean_body,eol-1) else clean_body end;
  rest:=case when eol>0 then ltrim(substr(clean_body,eol+1),E' \t\n\r') else '' end;
  folded := translate(clean_title,format_marks,'');
  key_title := btrim(regexp_replace(folded,U&'[[:space:]\200C]+',' ','g'));
  joined_title := btrim(regexp_replace(replace(folded,chr(8204),''),'[[:space:]]+',' ','g'));
  folded := translate(first_line,format_marks,'');
  key_first := btrim(regexp_replace(folded,U&'[[:space:]\200C]+',' ','g'));
  joined_first := btrim(regexp_replace(replace(folded,chr(8204),''),'[[:space:]]+',' ','g'));
  if length(joined_title)>=12 and (key_title=key_first or joined_title=joined_first) and rest~'[[:alnum:]]' then
    clean_body:=rest;
  elsif length(joined_title)>=32 and (
    length(key_first)>length(key_title) and left(key_first,length(key_title))=key_title
    or length(joined_first)>length(joined_title) and left(joined_first,length(joined_title))=joined_title
  ) then
    -- Promote the full opening sentence if substantive text follows it.
    sentence:=substring(first_line from '^(.{18,150}?[.!؟?])(?:[[:space:]]|$)');
    if sentence is not null then
      sentence_rest:=ltrim(substr(clean_body,length(sentence)+1),E' \t\n\r');
      if sentence_rest~'[[:alnum:]]' then
        clean_title:=rtrim(sentence,'.');
        clean_body:=sentence_rest;
      end if;
    end if;
  end if;
  return next;
end;
$rule$;
