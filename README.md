# KRİPTO RADAR

Android-first crypto market analysis application. Analysis only; no exchange order execution.

Planned modules: all major exchanges, TRY/USDT, spot/futures, 1m/5m/10m/15m/1h/4h/1d, four independent strategies (Scalping, Daily, Swing, Early Opportunity), explainable indicator scoring, risk bands, alerts, watchlists, real and virtual portfolios, whale activity, backtesting and AI assistant.

Stack: Expo + React Native, Supabase Postgres/Auth/Edge Functions, GitHub Actions CI.

Setup: copy `.env.example` to `.env`, set the Supabase URL and publishable/anon key, run `npm install` then `npx expo start`. For a preview APK, sign in with `eas login` and run `eas build --platform android --profile preview`. For a Play Store bundle, use `eas build --platform android --profile production`. The repository CI exports the Android JavaScript bundle; it does not create a signed APK by itself.

Never put a service-role key in the mobile app. Stale data must never be labeled live. Missing timeframes must be shown as unavailable, not fabricated.
