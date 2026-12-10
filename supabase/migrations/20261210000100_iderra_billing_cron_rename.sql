-- Rename the subscription billing cron job to the iDerra name on databases
-- that already scheduled it under the previous brand. Idempotent.
begin;
do $$ begin
 if exists(select 1 from pg_extension where extname='pg_cron') then
  perform cron.unschedule(jobid) from cron.job where jobname in ('hyderra-subscription-billing','iderra-subscription-billing');
  perform cron.schedule('iderra-subscription-billing','15 1 * * *','select private.process_subscription_billing(current_date);');
 end if;
end $$;
commit;
