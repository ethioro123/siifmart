# Supabase staging retirement

SIIFMART removed its separate Supabase staging connection on 19 December 2026. The development server runs on port 3001 using the configured Supabase project. The app rejects both staging mode and the retired project URL.

The login screen uses standard account sign-in and password recovery. The staging test roster, Quick Login, and LAN device pairing were removed. The hosted Quick Login endpoint returns Gone for requests with valid JWTs.

The separate Supabase project was taken offline to cut off older clients. Historical migrations and audit records are retained.
