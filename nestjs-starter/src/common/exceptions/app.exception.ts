import { HttpException, HttpStatus } from '@nestjs/common';
import { ErrorCode } from '../constants/error-codes';

export class AppException extends HttpException {
  constructor(
    public readonly code: ErrorCode,
    message: string,
    status: HttpStatus,
    public readonly details?: Record<string, unknown>,
  ) {
    super({ code, message, details }, status);
  }
}

export class BadRequestAppException extends AppException {
  constructor(
    message = 'Bad request',
    code: ErrorCode = 'VALIDATION_ERROR',
    details?: Record<string, unknown>,
  ) {
    super(code, message, HttpStatus.BAD_REQUEST, details);
  }
}

export class NotFoundAppException extends AppException {
  constructor(message = 'Resource not found', details?: Record<string, unknown>) {
    super('NOT_FOUND', message, HttpStatus.NOT_FOUND, details);
  }
}

export class ConflictAppException extends AppException {
  constructor(
    message = 'Resource conflict',
    code: ErrorCode = 'CONFLICT',
    details?: Record<string, unknown>,
  ) {
    super(code, message, HttpStatus.CONFLICT, details);
  }
}

export class UnauthorizedAppException extends AppException {
  constructor(
    message = 'Unauthorized',
    code: ErrorCode = 'UNAUTHORIZED',
    details?: Record<string, unknown>,
  ) {
    super(code, message, HttpStatus.UNAUTHORIZED, details);
  }
}

export class InvalidCredentialsException extends AppException {
  constructor(message = 'Invalid credentials') {
    super('INVALID_CREDENTIALS', message, HttpStatus.UNAUTHORIZED);
  }
}

export class TooManyRequestsAppException extends AppException {
  constructor(
    message = 'Too many requests',
    code: ErrorCode = 'TOO_MANY_REQUESTS',
    details?: Record<string, unknown>,
  ) {
    super(code, message, HttpStatus.TOO_MANY_REQUESTS, details);
  }
}

export class ServiceUnavailableAppException extends AppException {
  constructor(
    message = 'Service temporarily unavailable',
    code: ErrorCode = 'SERVICE_UNAVAILABLE',
    details?: Record<string, unknown>,
  ) {
    super(code, message, HttpStatus.SERVICE_UNAVAILABLE, details);
  }
}
