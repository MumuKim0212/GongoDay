create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

create extension if not exists pg_net with schema extensions;

do $do$
declare
  -- The only line to change for another environment.
  app_url constant text := 'https://gongoday.vercel.app';
  job record;
begin
  for job in
    select * from (values
      ('gongoday-sync-youth', '0,20,40 * * * *', '/api/sync',    '{"source":"youth"}'),
      ('gongoday-sync-gov24', '1,21,41 * * * *', '/api/sync',    '{"source":"gov24"}'),
      ('gongoday-notify',     '5,25,45 * * * *', '/api/notify',  '{}'),
      ('gongoday-cleanup',    '0 3 * * *',       '/api/cleanup', '{}')
    ) as t(name, schedule, path, body)
  loop
    perform cron.schedule(job.name, job.schedule, format($sql$
      select net.http_post(
        url := %L,
        headers := jsonb_build_object(
          'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'gongoday_cron_secret'),
          'Content-Type', 'application/json'
        ),
        body := %L::jsonb,
        timeout_milliseconds := 90000
      );
    $sql$, app_url || job.path, job.body));
  end loop;
end
$do$;
