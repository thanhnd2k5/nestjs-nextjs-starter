# Architecture

## Layer overview

```
src/
├── config/           # Env validation (Zod), feature flags
├── common/           # API types, errors, route constants, session cookie
├── infrastructure/   # i18n, providers, theme CSS variables
├── lib/              # API client (Axios), proxy handler
├── stores/           # Zustand stores (auth)
├── features/
│   ├── app/          # Home meta, API health (always on)
│   └── _optional/    # Auth, offline — toggled via env
└── app/              # Next.js App Router pages
```

## Data and routing

The App Router uses next-intl with vi and en locales. src/proxy.ts handles locale routing and redirects based on the auth_session hint. The API enforces authorization on protected resources. TanStack Query stores server data. Zustand keeps the access token in memory.

- Browser calls use Axios, credentials and x-client-type web. API responses unwrap to data, or to { items, meta } for paginated arrays.
- Hydration and eligible 401 responses share an in-flight refresh per browser context. REFRESH_RACE is retried once. A definitive failure clears local auth state. The server stores the refresh token in an HttpOnly cookie named refresh_token_v2.
- Prefer a same-site HTTPS deployment. If the backend handles /api/auth, preserve that path at the ingress so the cookie reaches refresh and logout. Allow the exact web origin on the server. Review CSRF protection and browser cookie restrictions before enabling cross-site cookies.
- Public settings are read at build time. See [feature configuration](ENABLE_FEATURES.md) for the development proxy and optional offline store.

## Adding domain features

1. Create `src/features/your-feature/`
2. Add pages under `src/app/[locale]/your-feature/`
3. Add routes to `common/constants/routes.ts` (`PUBLIC_ROUTES` / `PROTECTED_ROUTES`)
4. Extend `ErrorCodes` for domain-specific error mapping
5. Extend `PROXY_ALLOWED_PATH_PREFIXES` if using API proxy in dev

## Conventions

| File | Purpose |
|------|---------|
| `common/types/api.types.ts` | API envelope types |
| `common/constants/error-codes.ts` | Error codes (sync with backend) |
| `common/constants/routes.ts` | Route paths + public/protected lists |
| `common/constants/proxy.ts` | API proxy path allowlist |
| `common/auth/session-cookie.ts` | Routing hint cookie helpers |
| `lib/api-client.ts` | HTTP client — extend via hooks, don't fork |
| `lib/api-auth.ts` | Refresh retry rules (testable) |
| `lib/api-response.ts` | API envelope unwrap (testable) |
| `config/env.schema.ts` | Add new env vars here with validation |

## Do not modify (extend instead)

- `lib/api-client.ts` — add domain API functions in `features/*/api.ts`
- `proxy.ts` — add routes via `common/constants/routes.ts`
- `config/env.schema.ts` — add env vars with Zod validation

Domain errors map to user-facing messages via `messages/*.json` `errors` namespace.
