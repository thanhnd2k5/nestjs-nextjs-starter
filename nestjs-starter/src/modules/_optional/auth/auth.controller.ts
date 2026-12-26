import {
  Body,
  Controller,
  Get,
  Inject,
  Post,
  NotFoundException,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CookieOptions, Request, Response } from 'express';
import { Public } from '@/common/decorators/public.decorator';
import { CurrentUser } from '@/common/decorators/current-user.decorator';
import { UnauthorizedAppException } from '@/common/exceptions/app.exception';
import { AuthenticatedUser } from '@/common/types/authenticated-user';
import { ThrottleGuestAuth } from '@/infrastructure/throttler/throttle.decorators';
import { CLIENT_TYPE_HEADER, ENV_CONFIG, REFRESH_TOKEN_COOKIE } from '@/config/config.constants';
import { EnvConfig } from '@/config/env.schema';
import { AuthService } from './auth.service';
import { AuthRequestMeta, AuthTokenPair } from './auth.types';
import {
  AuthTokensDto,
  GoogleAuthDto,
  GuestAuthDto,
  LoginDto,
  LogoutDto,
  RefreshTokenDto,
  RegisterDto,
  UserProfileDto,
} from './dto/auth.dto';

/**
 * AuthController relies on the global `JwtAuthGuard` registered as `APP_GUARD` in AuthModule.
 * Public endpoints explicitly opt out with `@Public()`, avoiding duplicate guard execution.
 */
@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    @Inject(ENV_CONFIG) private readonly env: EnvConfig,
  ) {}

  @Public()
  @Post('register')
  @ApiOperation({ summary: 'Register with email and password' })
  async register(
    @Body() dto: RegisterDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthTokensDto> {
    const result = await this.authService.register(dto, this.extractMeta(req, dto.deviceId));
    return this.respondWithTokens(req, res, result);
  }

  @Public()
  @Post('login')
  @ApiOperation({ summary: 'Sign in with email and password' })
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthTokensDto> {
    const result = await this.authService.login(dto, this.extractMeta(req, dto.deviceId));
    return this.respondWithTokens(req, res, result);
  }

  @Public()
  @ThrottleGuestAuth()
  @Post('guest')
  @ApiOperation({ summary: 'Create anonymous guest session (rate-limited)' })
  async guest(
    @Body() dto: GuestAuthDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthTokensDto> {
    if (!this.env.FEATURE_GUEST) throw new NotFoundException();
    const result = await this.authService.createGuest(dto, this.extractMeta(req, dto.deviceId));
    return this.respondWithTokens(req, res, result);
  }

  @Public()
  @Post('google')
  @ApiOperation({ summary: 'Verify Google ID token and sign in' })
  async google(
    @Body() dto: GoogleAuthDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthTokensDto> {
    const result = await this.authService.signInWithGoogle(
      dto.idToken,
      this.extractMeta(req, dto.deviceId),
    );
    return this.respondWithTokens(req, res, result);
  }

  @ApiBearerAuth()
  @Post('link-google')
  @ApiOperation({ summary: 'Link Google to the authenticated account' })
  async linkGoogle(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: GoogleAuthDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthTokensDto> {
    const result = await this.authService.linkGoogleAccount(
      user.id,
      dto.idToken,
      this.extractMeta(req, dto.deviceId),
    );
    return this.respondWithTokens(req, res, result);
  }

  @Public()
  @Post('refresh')
  @ApiOperation({
    summary: 'Rotate refresh token (supports JSON body for mobile and httpOnly cookie for web)',
  })
  async refresh(
    @Body() dto: RefreshTokenDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthTokensDto> {
    const bodyToken = dto?.refreshToken;
    const cookieToken = req.cookies?.[REFRESH_TOKEN_COOKIE] as string | undefined;
    const token = bodyToken ?? cookieToken;
    if (!token) {
      throw new UnauthorizedAppException('Refresh token missing');
    }

    const cameFromCookie = !bodyToken && Boolean(cookieToken);
    const result = await this.authService.refresh(token, this.extractMeta(req, dto?.deviceId));
    return this.respondWithTokens(req, res, result, cameFromCookie);
  }

  @Public()
  @Post('logout')
  @ApiOperation({ summary: 'Revoke current session and clear refresh cookie' })
  async logout(
    @Body() dto: LogoutDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ loggedOut: boolean }> {
    const token = dto?.refreshToken ?? (req.cookies?.[REFRESH_TOKEN_COOKIE] as string | undefined);
    await this.authService.logout(token);
    res.clearCookie(REFRESH_TOKEN_COOKIE, this.cookieOptions());
    return { loggedOut: true };
  }

  @ApiBearerAuth()
  @Post('logout-all')
  @ApiOperation({ summary: 'Revoke all active sessions for current user' })
  async logoutAll(
    @CurrentUser() user: AuthenticatedUser,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ loggedOut: boolean }> {
    await this.authService.logoutAll(user.id);
    res.clearCookie(REFRESH_TOKEN_COOKIE, this.cookieOptions());
    return { loggedOut: true };
  }

  private respondWithTokens(
    req: Request,
    res: Response,
    result: AuthTokenPair,
    cameFromCookie = false,
  ): AuthTokensDto {
    const clientType = String(req.headers[CLIENT_TYPE_HEADER] ?? '').toLowerCase();
    const mobile = clientType === 'mobile' && !cameFromCookie;
    if (!mobile) this.setRefreshCookie(res, result.refreshToken);
    res.setHeader('Cache-Control', 'no-store');

    return {
      accessToken: result.accessToken,
      ...(mobile ? { refreshToken: result.refreshToken } : {}),
      user: result.user,
    };
  }

  private extractMeta(req: Request, deviceId?: string): AuthRequestMeta {
    return {
      deviceId: deviceId ?? null,
      userAgent: req.headers['user-agent'] ?? null,
      ip: req.ip ?? null,
    };
  }

  private setRefreshCookie(res: Response, token: string): void {
    res.cookie(REFRESH_TOKEN_COOKIE, token, this.cookieOptions());
  }

  private cookiePath(): string {
    const prefix = this.env.API_PREFIX.replace(/^\/+|\/+$/g, '');
    return prefix ? `/${prefix}/auth` : '/auth';
  }

  private cookieOptions(): CookieOptions {
    const sameSite = this.env.COOKIE_SAMESITE;
    const isProd = this.env.NODE_ENV === 'production';
    return {
      httpOnly: true,
      secure: isProd || sameSite === 'none',
      sameSite,
      path: this.cookiePath(),
      maxAge: this.authService.getRefreshMaxAgeMs(),
    };
  }
}

@ApiTags('users')
@Controller('users')
@ApiBearerAuth()
export class UsersController {
  constructor(private readonly authService: AuthService) {}

  @Get('me')
  @ApiOperation({ summary: 'Get authenticated user profile' })
  async me(@CurrentUser() user: AuthenticatedUser): Promise<UserProfileDto> {
    const profile = await this.authService.getProfile(user.id);
    if (!profile) {
      throw new UnauthorizedException();
    }
    return profile;
  }
}
