create extension if not exists pg_net;

select cron.schedule('gongoday-sync-youth', '0,20,40 * * * *', $$
  select net.http_post(
    url := 'https://gongoday.vercel.app/api/sync',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'gongoday_cron_secret'),
      'Content-Type', 'application/json'
    ),
    body := '{"source":"youth"}'::jsonb,
    timeout_milliseconds := 90000
  );
$$);

select cron.schedule('gongoday-sync-gov24', '1,21,41 * * * *', $$
  select net.http_post(
    url := 'https://gongoday.vercel.app/api/sync',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'gongoday_cron_secret'),
      'Content-Type', 'application/json'
    ),
    body := '{"source":"gov24"}'::jsonb,
    timeout_milliseconds := 90000
  );
$$);

select cron.schedule('gongoday-notify', '5,25,45 * * * *', $$
  select net.http_post(
    url := 'https://gongoday.vercel.app/api/notify',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'gongoday_cron_secret')
    ),
    timeout_milliseconds := 90000
  );
$$);

select cron.schedule('gongoday-cleanup', '0 3 * * *', $$
  select net.http_post(
    url := 'https://gongoday.vercel.app/api/cleanup',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'gongoday_cron_secret')
    ),
    timeout_milliseconds := 90000
  );
$$);
