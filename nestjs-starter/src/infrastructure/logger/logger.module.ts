import { Global, Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import { ENV_CONFIG } from '@/config/config.constants';
import { EnvConfig } from '@/config/env.schema';
import { REQUEST_ID_HEADER } from '@/common/constants/http.constants';

@Global()
@Module({
  imports: [
    LoggerModule.forRootAsync({
      inject: [ENV_CONFIG],
      useFactory: (env: EnvConfig) => ({
        pinoHttp: {
          level:
            env.NODE_ENV === 'test' ? 'silent' : env.NODE_ENV === 'production' ? 'info' : 'debug',
          transport:
            env.NODE_ENV === 'development'
              ? {
                  target: 'pino-pretty',
                  options: {
                    singleLine: true,
                    colorize: true,
                  },
                }
              : undefined,
          autoLogging: false,
          serializers: {
            req: (req: { id: string; method: string }) => ({ id: req.id, method: req.method }),
          },
          redact: {
            paths: [
              'req.headers.authorization',
              'req.headers.cookie',
              'res.headers["set-cookie"]',
              'req.body.password',
              'req.body.refreshToken',
              'req.body.idToken',
            ],
            censor: '[REDACTED]',
          },
          genReqId: (req, res) => {
            const header = req.headers[REQUEST_ID_HEADER] ?? req.headers['x-request-id'];
            const existing = Array.isArray(header) ? header[0] : header;
            const requestId = existing ?? crypto.randomUUID();
            res.setHeader(REQUEST_ID_HEADER, requestId);
            return requestId;
          },
        },
      }),
    }),
  ],
  exports: [LoggerModule],
})
export class AppLoggerModule {}
