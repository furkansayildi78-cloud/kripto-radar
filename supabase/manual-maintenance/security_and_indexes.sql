-- KRIPTO RADAR database security and performance maintenance
-- Run this script in Supabase Dashboard > SQL Editor using an owner-level session.

ALTER VIEW public.market_candles_multi_tf SET (security_invoker = true);
ALTER VIEW public.market_signals SET (security_invoker = true);
ALTER VIEW public.market_momentum_latest SET (security_invoker = true);
ALTER VIEW public.market_momentum SET (security_invoker = true);

REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.claim_market_history_jobs(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_market_history_jobs(integer) TO service_role;

CREATE INDEX IF NOT EXISTS idx_alert_rules_market_id ON public.alert_rules(market_id);
CREATE INDEX IF NOT EXISTS idx_alert_rules_user_id ON public.alert_rules(user_id);
CREATE INDEX IF NOT EXISTS idx_portfolio_transactions_market_id ON public.portfolio_transactions(market_id);
CREATE INDEX IF NOT EXISTS idx_portfolio_transactions_portfolio_id ON public.portfolio_transactions(portfolio_id);
CREATE INDEX IF NOT EXISTS idx_portfolios_user_id ON public.portfolios(user_id);
CREATE INDEX IF NOT EXISTS idx_watchlist_items_market_id ON public.watchlist_items(market_id);
CREATE INDEX IF NOT EXISTS idx_watchlists_user_id ON public.watchlists(user_id);
CREATE INDEX IF NOT EXISTS idx_market_history_sync_status_updated ON public.market_history_sync(status, updated_at);

-- Keep market_candles_real_unique; the duplicate index is redundant.
DROP INDEX IF EXISTS public.idx_market_candles_real_unique;
