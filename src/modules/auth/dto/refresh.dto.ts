import { IsString, Length, Matches } from 'class-validator';

export class RefreshDto {
  @IsString()
  @Length(20, 200)
  @Matches(/^rt_[A-Za-z0-9_-]+$/, { message: 'refreshToken is malformed' })
  refreshToken: string;
}
