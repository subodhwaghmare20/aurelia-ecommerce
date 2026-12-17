import nodemailer, { type Transporter } from 'nodemailer';
import { envConfig } from '../../../config/env.config';
import type {
  EmailProviderInterface,
  SendEmailProviderInput,
  SendEmailProviderResult,
} from './email-provider.interface';

export class SmtpEmailProvider implements EmailProviderInterface {
  private transporter: Transporter | null = null;

  constructor(private readonly mode: 'smtp' | 'ethereal') {}

  public get providerName(): string {
    return this.mode;
  }

  public isConfigured(): boolean {
    if (this.mode === 'ethereal') {
      return !envConfig.isProduction;
    }
    return Boolean(envConfig.emailHost && envConfig.emailUser && envConfig.emailApiKey);
  }

  private async getTransporter(): Promise<Transporter> {
    if (this.transporter) {
      return this.transporter;
    }

    if (this.mode === 'ethereal') {
      const account = await nodemailer.createTestAccount();
      this.transporter = nodemailer.createTransport({
        host: account.smtp.host,
        port: account.smtp.port,
        secure: account.smtp.secure,
        auth: {
          user: account.user,
          pass: account.pass,
        },
      });
      return this.transporter;
    }

    if (!this.isConfigured()) {
      throw new Error('SMTP email provider credentials are missing');
    }

    this.transporter = nodemailer.createTransport({
      host: envConfig.emailHost,
      port: envConfig.emailPort,
      secure: envConfig.emailPort === 465,
      auth: {
        user: envConfig.emailUser,
        pass: envConfig.emailApiKey,
      },
    });
    return this.transporter;
  }

  public async sendEmail(input: SendEmailProviderInput): Promise<SendEmailProviderResult> {
    try {
      const transporter = await this.getTransporter();
      const info = await transporter.sendMail({
        from: input.from,
        to: input.to,
        replyTo: input.replyTo,
        subject: input.subject,
        text: input.text,
        html: input.html,
        headers: input.headers,
      });

      const acceptedList = Array.isArray(info.accepted) ? info.accepted : [];
      const messageId = typeof info.messageId === 'string' ? info.messageId : '';

      if (acceptedList.length === 0) {
        return {
          accepted: false,
          provider: this.providerName,
          providerMessageId: messageId,
          responseCode: 'SMTP_REJECTED',
          failureReason: 'SMTP server rejected recipient',
        };
      }

      return {
        accepted: true,
        provider: this.providerName,
        providerMessageId: messageId,
        responseCode: '250_SMTP_ACCEPTED',
        failureReason: null,
      };
    } catch (error) {
      return {
        accepted: false,
        provider: this.providerName,
        providerMessageId: '',
        responseCode: 'SMTP_EXCEPTION',
        failureReason: error instanceof Error ? error.message.slice(0, 300) : 'SMTP error',
      };
    }
  }
}
