CREATE INDEX IF NOT EXISTS businesses_owner_user_id_idx ON public.businesses (owner_user_id);
CREATE INDEX IF NOT EXISTS expenses_business_id_idx ON public.expenses (business_id);
CREATE INDEX IF NOT EXISTS payments_subscription_id_idx ON public.payments (subscription_id);
CREATE INDEX IF NOT EXISTS subscriptions_plan_id_idx ON public.subscriptions (plan_id);
