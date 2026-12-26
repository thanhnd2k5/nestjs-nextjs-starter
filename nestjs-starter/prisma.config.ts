import 'dotenv/config';
import { defineConfig } from 'prisma/config';

/**
 * Prisma 7 configuration.
 * - Uses DIRECT_URL when provided and non-empty (recommended when runtime uses a connection
 *   pooler such as Neon, Supabase, RDS Proxy, or PgBouncer).
 * - Falls back to DATABASE_URL for plain PostgreSQL deployments.
 * - Avoids throwing when DATABASE_URL is unset so `prisma generate` works during CI/image builds.
 */
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    url: process.env.DIRECT_URL?.trim() || process.env.DATABASE_URL?.trim() || '',
  },
});
