import { ApiError } from '@/common/errors/api-error';
import type { ApiResponse } from '@/common/types/api.types';

export function unwrapApiResponse<T>(payload: ApiResponse<T>): T {
  if (payload.success) {
    return payload.data;
  }
  throw new ApiError(payload.error);
}

export function isApiEnvelope(value: unknown): value is ApiResponse<unknown> {
  if (!value || typeof value !== 'object' || !('success' in value)) return false;
  if (value.success === true) return 'data' in value;
  if (value.success !== false || !('error' in value)) return false;
  const error = value.error;
  return (
    !!error &&
    typeof error === 'object' &&
    'code' in error &&
    typeof error.code === 'string' &&
    'message' in error &&
    typeof error.message === 'string'
  );
}

/** Preserve pagination metadata from Nest's array envelope. */
export function unwrapHttpResponse(payload: ApiResponse<unknown>): unknown {
  const data = unwrapApiResponse(payload);
  if (payload.success && Array.isArray(data) && payload.meta) {
    const meta = payload.meta;
    if (['page', 'pageSize', 'total', 'totalPages'].every((key) => Number.isInteger(meta[key]))) {
      return { items: data, meta };
    }
  }
  return data;
}
