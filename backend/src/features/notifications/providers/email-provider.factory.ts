import { envConfig } from '../../../config/env.config';
import { logger } from '../../../utils/logger.util';
import { devEmailProvider } from './dev-email.provider';
import type { EmailProviderInterface } from './email-provider.interface';
import { ResendEmailProvider } from './resend-email.provider';
import { SmtpEmailProvider } from './smtp-email.provider';

class EmailProviderRegistry {
  private readonly resendProvider = new ResendEmailProvider();
  private readonly smtpProvider = new SmtpEmailProvider('smtp');
  private readonly etherealProvider = new SmtpEmailProvider('ethereal');
  private overrideProvider: EmailProviderInterface | null = null;
  private warnedMissingConfig = false;

  public getActiveProvider(): EmailProviderInterface {
    if (this.overrideProvider) {
      return this.overrideProvider;
    }

    // Never accidentally dispatch live external customer emails inside automated tests
    if (envConfig.isTest) {
      return devEmailProvider;
    }

    if (envConfig.emailProvider === 'resend') {
      if (!this.resendProvider.isConfigured()) {
        this.warnOnce(
          'EMAIL_PROVIDER=resend is active but RESEND_API_KEY / EMAIL_API_KEY is missing.',
        );
      }
      return this.resendProvider;
    }

    if (envConfig.emailProvider === 'smtp') {
      if (!this.smtpProvider.isConfigured()) {
        this.warnOnce('EMAIL_PROVIDER=smtp is active but SMTP credentials are incomplete.');
      }
      return this.smtpProvider;
    }

    if (envConfig.emailProvider === 'ethereal' && !envConfig.isProduction) {
      return this.etherealProvider;
    }

    return devEmailProvider;
  }

  public getProviderByName(name: string): EmailProviderInterface {
    switch (name.trim().toLowerCase()) {
      case 'resend':
        return this.resendProvider;
      case 'smtp':
        return this.smtpProvider;
      case 'ethereal':
        return this.etherealProvider;
      default:
        return devEmailProvider;
    }
  }

  public setTestProviderOverride(provider: EmailProviderInterface | null): void {
    if (envConfig.isProduction) {
      return;
    }
    this.overrideProvider = provider;
  }

  private warnOnce(message: string): void {
    if (this.warnedMissingConfig) {
      return;
    }
    this.warnedMissingConfig = true;
    logger.warn('EmailProviderRegistry', message);
  }
}

export const emailProviderRegistry = new EmailProviderRegistry();
