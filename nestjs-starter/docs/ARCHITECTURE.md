# API architecture

## Request lifecycle

`main.ts` loads the environment before module registration. `src/config/env.schema.ts` validates flags and dependencies. `configureApp` installs Helmet, cookie parsing, CORS, the optional prefix, validation and Swagger. Tests reuse this bootstrap.

`AppModule` provides the throttler, logging, response transformation and global exception handling. With auth enabled, JWT and role guards also run globally. Mark public handlers with `@Public()`. Add `@Roles('admin')` to restrict an authenticated handler. Auth-dependent domain modules should refuse to start when auth is off.

| Contract | Result |
| --- | --- |
| Success | `{ success: true, data }` |
| Pagination | Return `{ items, meta }` in a controller. The interceptor emits `{ success: true, data: items, meta }` |
| Failure | `{ success: false, error: { code, message, details? } }` |
| Liveness | `/health` and `/health/live` avoid database and Redis calls |
| Readiness | `/health/ready` runs checks registered via `HealthIndicatorRegistry` for enabled services |

Use `PaginationQueryDto` and `buildPaginationMeta` for lists. Define machine-readable errors in `common/constants/error-codes.ts`. Keep domain controllers, services and DTOs under `src/modules/<feature>`. Register optional adapters in `src/config/features.config.ts`. See [configuration](ENABLE_FEATURES.md).

## Sessions and workers

- PostgreSQL stores a hash for each opaque refresh token. Rotation and revocation lock the same user row inside a transaction. The family identifier groups successive tokens from one sign-in. Reuse outside the grace period revokes that family.
- A short-lived encrypted Redis result lets replicas respond consistently to an immediate retry. Redis also supplies shared throttling. Keep secrets identical within one deployment.
- `worker.ts` starts a Nest application context without an HTTP listener. API-only producers share a bounded Redis client. Workers use separate connections. Scheduler registration uses a stable job ID.
- The storage service offers `put`, `exists` and `delete`. Applications own resource authorization, upload size limits, object keys and retention rules.
