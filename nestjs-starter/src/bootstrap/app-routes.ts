/** Routes excluded from API_PREFIX — always served at root (including sub-routes in NestJS 11). */
export const ROUTES_EXCLUDED_FROM_PREFIX = [
  'health',
  'health/live',
  'health/ready',
  'docs',
] as const;

export function isHealthPath(url: string): boolean {
  const path = url.split('?')[0];
  return path === '/health' || path.startsWith('/health/');
}
