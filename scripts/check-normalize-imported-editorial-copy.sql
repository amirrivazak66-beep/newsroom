begin;
do $seal_test$
declare rid uuid; r jsonb; again jsonb;
begin
 insert into public.news_items(title,source_url,source_type,original_summary)
 values('گزارش تولید منطقه از رشد بازار در سال جاری خبر می‌دهد و جزئیات',
        'https://publication-test.invalid/synthetic-caption-normalization', 'instagram',
        'گزارش تولید منطقه از رشد بازار در سال جاری خبر می‌دهد و جزئیات بیشتری منتشر شده است.'||E'\n\n'||'تولید از ۲٫۴ به ۳٫۲ رسیده است.'||E'\n'||'تولید از ۲٫۴ به ۳٫۲ رسیده است.')
 returning id into rid;
 r:=public.seal_editorial_version(rid); 
 again:=public.seal_editorial_version(rid);
 if r is distinct from again then raise exception 'sealing is not stable';end if;
 if r#>>'{payload,title}' <> 'گزارش تولید منطقه از رشد بازار در سال جاری خبر می‌دهد و جزئیات بیشتری منتشر شده است' then raise exception 'seal did not use normalized headline';end if;
 if r#>>'{payload,body}' <> 'تولید از ۲٫۴ به ۳٫۲ رسیده است.' then raise exception 'seal did not use normalized body';end if;
 if (select published or scheduled_at is not null from public.news_items where id=rid) then raise exception 'undesired output state';end if;
end
$seal_test$;
do $manual_copy_test$
declare r record;
begin
 select * into r from public.normalize_imported_editorial_copy('گزارش رشد تولید در ماه گذشته','گزارش رشد تولید در ماه گذشته',true,true);
 if r.clean_title<>'گزارش رشد تولید در ماه گذشته' or r.clean_body<>'گزارش رشد تولید در ماه گذشته' then raise exception 'manual copy changed'; end if;
 select * into r from public.normalize_imported_editorial_copy('گزارش تازه صنعتی','دادهٔ تولید از ۲٫۴ به ۳٫۲ رسیده است.'||E'\n'||'دادهٔ تولید از ۲٫۴ به ۳٫۴ رسیده است.');
 if position('۳٫۲' in r.clean_body)=0 or position('۳٫۴' in r.clean_body)=0 then raise exception 'different figures were deduplicated'; end if;
end
$manual_copy_test$;
rollback;
