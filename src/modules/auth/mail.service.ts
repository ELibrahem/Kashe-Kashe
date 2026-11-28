import { Inject, Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { ConfigService, type ConfigType } from '@nestjs/config';
import nodemailer, { type Transporter } from 'nodemailer';
import { ApiException } from '../../common/exceptions/api.exception.js';
import { mailConfig } from '../../config/mail.config.js';

@Injectable()
export class MailService implements OnModuleInit {
  private readonly logger = new Logger(MailService.name);
  private transporter: Transporter | null = null;

  constructor(
    @Inject(mailConfig.KEY)
    private readonly mail: ConfigType<typeof mailConfig>,
    private readonly config: ConfigService,
  ) { }

  onModuleInit(): void {
    if (!this.mail.configured) {
      if (this.config.get<string>('NODE_ENV') === 'production') {
        throw new Error(
          'SMTP configuration is incomplete: MAIL_HOST, MAIL_PORT, MAIL_USER, MAIL_PASSWORD and MAIL_FROM are required in production.',
        );
      }

      this.logger.warn(
        'SMTP is not configured. Verification emails cannot be delivered in this environment.',
      );

      return;
    }

    this.transporter = nodemailer.createTransport({
      host: this.mail.host,
      port: this.mail.port,
      secure: this.mail.secure,
      ...(this.mail.user && this.mail.password
        ? {
          auth: {
            user: this.mail.user,
            pass: this.mail.password,
          },
        }
        : {}),
    });
    // this.transporter = nodemailer.createTransport({
    //   host: this.mail.host,
    //   port: this.mail.port,
    //   secure: this.mail.secure,
    //   auth: { user: this.mail.user, pass: this.mail.password },
    // });
  }

  /** The code is placed in the email body only; it is never logged. */
  async sendVerificationCode(to: string, code: string, expiresInMinutes: number): Promise<void> {
    if (!this.transporter) {
      throw new ApiException(
        503,
        'EMAIL_DELIVERY_FAILED',
        'Email delivery is not configured on this server.',
      );
    }

    try {
      await this.transporter.sendMail({
        from: this.mail.from,
        to,
        subject: 'Verify your email address',
        text: `Your verification code is ${code}. It expires in ${expiresInMinutes} minutes.`,
        html: `<p>Your verification code is <strong>${code}</strong>.</p><p>It expires in ${expiresInMinutes} minutes.</p>`,
      });
    } catch (error) {
      this.logger.error(
        'Failed to deliver a verification email.',
        error instanceof Error ? error.stack : undefined,
      );

      throw new ApiException(
        503,
        'EMAIL_DELIVERY_FAILED',
        'Verification email could not be sent. Please try again later.',
      );
    }
  }
}
