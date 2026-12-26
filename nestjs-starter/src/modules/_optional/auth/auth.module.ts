import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { RolesGuard } from '@/common/guards/roles.guard';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ENV_CONFIG } from '@/config/config.constants';
import { EnvConfig } from '@/config/env.schema';
import { AuthSessionService } from './auth-session.service';
import { AuthController, UsersController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtExpiresIn } from './auth.types';
import { GoogleOAuthService } from './google-oauth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { JwtStrategy } from './jwt.strategy';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      inject: [ENV_CONFIG],
      useFactory: (env: EnvConfig) => ({
        secret: env.JWT_ACCESS_SECRET!,
        signOptions: {
          expiresIn: env.JWT_ACCESS_EXPIRES_IN as JwtExpiresIn,
        },
      }),
    }),
  ],
  controllers: [AuthController, UsersController],
  providers: [
    AuthService,
    AuthSessionService,
    GoogleOAuthService,
    JwtStrategy,
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
  exports: [AuthService, AuthSessionService, GoogleOAuthService],
})
export class AuthModule {}
