import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EmailVerificationCodesService } from './email-verification-codes.service.js';
import { EmailVerificationCode } from './entities/email-verification-code.entity.js';
import { RefreshToken } from './entities/refresh-token.entity.js';
import { User } from './entities/user.entity.js';
import { RefreshTokensService } from './refresh-tokens.service.js';
import { UsersService } from './users.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([User, RefreshToken, EmailVerificationCode])],
  providers: [UsersService, RefreshTokensService, EmailVerificationCodesService],
  exports: [UsersService, RefreshTokensService, EmailVerificationCodesService],
})
export class UsersModule {}
