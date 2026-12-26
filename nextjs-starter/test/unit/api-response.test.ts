import { describe, expect, it } from 'vitest';
import { ApiError } from '@/common/errors/api-error';
import { ErrorCodes } from '@/common/constants/error-codes';
import { isApiEnvelope, unwrapApiResponse, unwrapHttpResponse } from '@/lib/api-response';

describe('api-response', () => {
  it('unwraps success envelope', () => {
    const data = unwrapApiResponse({
      success: true,
      data: { id: '1', name: 'test' },
    });
    expect(data).toEqual({ id: '1', name: 'test' });
  });

  it('throws ApiError on error envelope', () => {
    expect(() =>
      unwrapApiResponse({
        success: false,
        error: { code: ErrorCodes.NOT_FOUND, message: 'Not found' },
      }),
    ).toThrow(ApiError);
  });

  it('keeps pagination metadata and leaves plain arrays alone', () => {
    const meta = { page: 1, pageSize: 20, total: 1, totalPages: 1 };
    expect(unwrapHttpResponse({ success: true, data: ['a'], meta })).toEqual({
      items: ['a'],
      meta,
    });
    expect(unwrapHttpResponse({ success: true, data: ['a'] })).toEqual(['a']);
  });

  it('detects API envelope shape', () => {
    expect(isApiEnvelope({ success: true, data: {} })).toBe(true);
    expect(isApiEnvelope({ foo: 'bar' })).toBe(false);
    expect(isApiEnvelope({ success: 'true' })).toBe(false);
    expect(isApiEnvelope({ success: false })).toBe(false);
    expect(isApiEnvelope(null)).toBe(false);
  });
});
