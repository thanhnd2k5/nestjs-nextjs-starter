import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateBy,
} from 'class-validator';
import { AuthenticatedUserRole } from '@/common/types/authenticated-user';

export class RegisterDto {
  @ApiProperty({ example: 'user@example.com' })
  @IsEmail()
  email!: string;

  @ApiProperty({ minLength: 8 })
  @IsString()
  @MinLength(8)
  @ValidateBy({
    name: 'passwordByteLimit',
    validator: {
      validate: (value: unknown) => typeof value === 'string' && Buffer.byteLength(value) <= 72,
      defaultMessage: () => 'Password cannot exceed 72 UTF-8 bytes',
    },
  })
  password!: string;

  @ApiPropertyOptional({ example: 'Minh Nguyen' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @ApiPropertyOptional({ description: 'Stable client device identifier' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  deviceId?: string;
}

export class LoginDto {
  @ApiProperty({ example: 'user@example.com' })
  @IsEmail()
  email!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(128)
  password!: string;

  @ApiPropertyOptional({ description: 'Stable client device identifier' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  deviceId?: string;
}

export class GuestAuthDto {
  @ApiPropertyOptional({ description: 'Stable client device identifier' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  deviceId?: string;

  @ApiPropertyOptional({ example: 'Guest' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  name?: string;
}

export class GoogleAuthDto {
  @ApiProperty({ description: 'Google OAuth ID token from client SDK' })
  @IsString()
  @MinLength(20)
  idToken!: string;

  @ApiPropertyOptional({ description: 'Stable client device identifier' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  deviceId?: string;
}

export class RefreshTokenDto {
  @ApiPropertyOptional({
    description: 'Opaque refresh token for mobile clients (optional when httpOnly cookie is sent)',
  })
  @IsOptional()
  @IsString()
  @MinLength(16)
  @MaxLength(512)
  refreshToken?: string;

  @ApiPropertyOptional({ description: 'Stable client device identifier' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  deviceId?: string;
}

export class LogoutDto {
  @ApiPropertyOptional({
    description: 'Opaque refresh token to revoke (optional when httpOnly cookie is sent)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(512)
  refreshToken?: string;
}

export class AuthUserSummaryDto {
  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiPropertyOptional({ nullable: true })
  email!: string | null;

  @ApiPropertyOptional({ nullable: true })
  avatarUrl!: string | null;

  @ApiProperty({ enum: ['user', 'admin'] })
  role!: AuthenticatedUserRole;

  @ApiProperty()
  isGuest!: boolean;
}

export class AuthTokensDto {
  @ApiProperty()
  accessToken!: string;

  @ApiPropertyOptional({
    description: 'Returned only for explicit mobile body flows',
  })
  refreshToken?: string;

  @ApiProperty({ type: AuthUserSummaryDto })
  user!: AuthUserSummaryDto;
}

export class UserProfileDto extends AuthUserSummaryDto {
  @ApiProperty()
  createdAt!: Date;
}
