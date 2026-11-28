import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiException } from '../../common/exceptions/api.exception.js';
import { MailService } from './mail.service.js';

const mocks = vi.hoisted(() => {
  const sendMail = vi.fn();
  const createTransport = vi.fn(() => ({ sendMail }));

  return { sendMail, createTransport };
});

vi.mock('nodemailer', () => ({
  default: { createTransport: mocks.createTransport },
}));

const mailConfig = (configured: boolean) =>
  ({
    host: 'smtp.example.com',
    port: 587,
    secure: false,
    user: 'smtp-user',
    password: 'smtp-password',
    from: 'no-reply@example.com',
    configured,
  }) as never;

const configService = (nodeEnv: string) =>
  ({ get: (key: string) => (key === 'NODE_ENV' ? nodeEnv : undefined) }) as never;

describe('MailService', () => {
  beforeEach(() => {
    mocks.sendMail.mockReset();
    mocks.createTransport.mockClear();
  });

  it('refuses to boot in production when SMTP is not configured', () => {
    const service = new MailService(mailConfig(false), configService('production'));

    expect(() => service.onModuleInit()).toThrow(/SMTP configuration is incomplete/);
  });

  it('disables delivery in development when SMTP is not configured', async () => {
    const service = new MailService(mailConfig(false), configService('development'));

    service.onModuleInit();

    expect(mocks.createTransport).not.toHaveBeenCalled();
    await expect(service.sendVerificationCode('a@b.com', '123456', 10)).rejects.toMatchObject({
      code: 'EMAIL_DELIVERY_FAILED',
    });
  });

  it('creates the SMTP transport from environment configuration and sends the code', async () => {
    const service = new MailService(mailConfig(true), configService('development'));

    service.onModuleInit();

    expect(mocks.createTransport).toHaveBeenCalledWith({
      host: 'smtp.example.com',
      port: 587,
      secure: false,
      auth: { user: 'smtp-user', pass: 'smtp-password' },
    });

    await service.sendVerificationCode('layla@example.com', '123456', 10);

    expect(mocks.sendMail).toHaveBeenCalledTimes(1);

    const message = mocks.sendMail.mock.calls[0][0] as {
      from: string;
      to: string;
      text: string;
      html: string;
    };

    expect(message.from).toBe('no-reply@example.com');
    expect(message.to).toBe('layla@example.com');
    expect(message.text).toContain('123456');
    expect(message.html).toContain('123456');
  });

  it('maps a transport failure to 503 without leaking the SMTP error', async () => {
    const service = new MailService(mailConfig(true), configService('development'));

    service.onModuleInit();
    mocks.sendMail.mockRejectedValue(new Error('getaddrinfo ENOTFOUND smtp.example.com'));

    const error = await service.sendVerificationCode('a@b.com', '123456', 10).catch((e) => e);

    expect(error).toBeInstanceOf(ApiException);
    expect(error.getStatus()).toBe(503);
    expect(error.code).toBe('EMAIL_DELIVERY_FAILED');
    expect(error.errorMessage).not.toContain('ENOTFOUND');
  });
});
