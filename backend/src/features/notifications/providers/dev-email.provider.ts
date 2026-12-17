import crypto from 'node:crypto';
import { envConfig } from '../../../config/env.config';
import { logger } from '../../../utils/logger.util';
import type {
  EmailProviderInterface,
  SendEmailProviderInput,
  SendEmailProviderResult,
  VerifiedEmailWebhookEvent,
} from './email-provider.interface';

export interface DevOutboxMessage {
  readonly messageId: string;
  readonly to: string;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
  readonly templateKey?: string;
  readonly actionUrl?: string;
  readonly rawToken?: string;
  readonly sentAt: string;
}

export class DevEmailProvider implements EmailProviderInterface {
  public readonly providerName = 'dev';
  private readonly devOutbox: DevOutboxMessage[] = [];
  private simulatedFailureRule: {
    readonly remainingFailures: number;
    readonly reason: string;
  } | null = null;

  public isConfigured(): boolean {
    return true;
  }

  public setSimulatedFailuresForTest(
    count: number,
    reason = 'Simulated transient SMTP timeout',
  ): void {
    if (envConfig.isProduction) {
      return;
    }
    this.simulatedFailureRule = count > 0 ? { remainingFailures: count, reason } : null;
  }

  public sendEmail(input: SendEmailProviderInput): Promise<SendEmailProviderResult> {
    if (
      !envConfig.isProduction &&
      this.simulatedFailureRule &&
      this.simulatedFailureRule.remainingFailures > 0
    ) {
      const reason = this.simulatedFailureRule.reason;
      const nextCount = this.simulatedFailureRule.remainingFailures - 1;
      this.simulatedFailureRule = nextCount > 0 ? { remainingFailures: nextCount, reason } : null;
      return Promise.resolve({
        accepted: false,
        provider: this.providerName,
        providerMessageId: '',
        responseCode: '421_TRANSIENT_ERROR',
        failureReason: reason,
      });
    }

    const messageId = `<dev-${crypto.randomUUID()}@aureliacommerce.local>`;
    if (!envConfig.isProduction) {
      this.devOutbox.unshift({
        messageId,
        to: input.to,
        subject: input.subject,
        text: input.text,
        html: input.html,
        templateKey: input.templateKey,
        actionUrl: input.actionUrl,
        rawToken: input.rawToken,
        sentAt: new Date().toISOString(),
      });
      if (this.devOutbox.length > 200) {
        this.devOutbox.length = 200;
      }
    } else {
      logger.warn(
        'DevEmailProvider',
        'DevEmailProvider invoked in production; skipping storage and returning safe message id.',
      );
    }

    return Promise.resolve({
      accepted: true,
      provider: this.providerName,
      providerMessageId: messageId,
      responseCode: '250_DEV_ACCEPTED',
      failureReason: null,
    });
  }

  public getOutbox(): readonly DevOutboxMessage[] {
    if (envConfig.isProduction) {
      return [];
    }
    return this.devOutbox;
  }

  public clearOutbox(): void {
    this.devOutbox.length = 0;
    this.simulatedFailureRule = null;
  }

  public verifyAndNormalizeWebhook(
    rawBody: string,
    headers: Record<string, string | string[] | undefined>,
  ): VerifiedEmailWebhookEvent {
    const signature = Array.isArray(headers['x-dev-webhook-secret'])
      ? headers['x-dev-webhook-secret'][0]
      : headers['x-dev-webhook-secret'];
    const expectedSecret = envConfig.emailWebhookSecret;
    if (expectedSecret) {
      const providedBuf = Buffer.from(signature ?? '');
      const expectedBuf = Buffer.from(expectedSecret);
      if (
        providedBuf.length !== expectedBuf.length ||
        !crypto.timingSafeEqual(providedBuf, expectedBuf)
      ) {
        throw new Error('Invalid webhook signature');
      }
    }
    const parsed = JSON.parse(rawBody) as {
      id?: string;
      type?: string;
      email_id?: string;
      to?: string;
      reason?: string;
    };
    const eventTypeMap: Record<string, VerifiedEmailWebhookEvent['eventType']> = {
      'email.sent': 'sent',
      'email.delivered': 'delivered',
      'email.bounced': 'bounced',
      'email.complained': 'complained',
      'email.opened': 'opened',
      'email.delivery_delayed': 'failed',
    };
    const mappedType = eventTypeMap[parsed.type ?? ''] ?? 'delivered';
    return {
      provider: this.providerName,
      providerEventId: parsed.id?.trim() || crypto.randomUUID(),
      eventType: mappedType,
      providerMessageId: parsed.email_id?.trim() || null,
      recipientEmail: parsed.to?.trim().toLowerCase() || null,
      reason: parsed.reason?.trim() || null,
      safeMetadata: { rawEventType: parsed.type ?? 'unknown' },
    };
  }
}

export const devEmailProvider = new DevEmailProvider();
