do $migration$
declare
  v_job record;
  v_old text := 'details->>''state'' in (''studio_async_queued'',''studio_async_waiting'',''studio_async_dispatching'')';
  v_new text := 'details->>''state'' in (''studio_async_queued'',''studio_async_waiting'',''studio_async_dispatching'',''studio_bed_queued'',''studio_bed_waiting'',''studio_bed_verified'')';
  v_command text;
begin
  select jobid, schedule, command, database, username, active
    into v_job
    from cron.job
   where jobname = 'radin-studio-async-every-minute';

  if not found then
    raise exception 'radin_studio_scheduler_missing';
  end if;

  if position(v_new in v_job.command) > 0 then
    return;
  end if;

  if position(v_old in v_job.command) = 0 then
    raise exception 'radin_studio_scheduler_filter_unrecognized';
  end if;

  v_command := replace(v_job.command, v_old, v_new);
  if v_command = v_job.command then
    raise exception 'radin_studio_scheduler_filter_not_updated';
  end if;

  perform cron.alter_job(v_job.jobid, command => v_command);
end
$migration$;
