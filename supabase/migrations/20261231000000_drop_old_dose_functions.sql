-- The functions that answered Doses before the device's queue (ADR 0006). They
-- were kept for devices still running an app version from before it. Every
-- Answer now goes through answer_dose() and answer_as_needed_dose().
-- take_doses() calls set_dose_status(), so it goes first.
drop function public.take_doses(uuid[]);
drop function public.set_dose_status(uuid, public.dose_status);
drop function public.log_as_needed_dose(uuid, numeric);
