import crypto from 'node:crypto';
import { envConfig } from '../../../config/env.config';
import type {
  EmailProviderInterface,
  SendEmailProviderInput,
  SendEmailProviderResult,
  VerifiedEmailWebhookEvent,
} from './email-provider.interface';

const RESEND_EMAILS_ENDPOINT = 'https://api.resend.com/emails';
const MAX_WEBHOOK_TOLERANCE_SECONDS = 300;

function extractHeader(
  headers: Record<string, string | string[] | undefined>,
  name: string,
): string {
  const lower = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) {
      return Array.isArray(v) ? (v[0] ?? '').trim() : (v ?? '').trim();
    }
  }
  return '';
}

export class ResendEmailProvider implements EmailProviderInterface {
  public readonly providerName = 'resend';

  public isConfigured(): boolean {
    return Boolean(envConfig.emailApiKey);
  }

  public async sendEmail(input: SendEmailProviderInput): Promise<SendEmailProviderResult> {
    if (!this.isConfigured()) {
      return {
        accepted: false,
        provider: this.providerName,
        providerMessageId: '',
        responseCode: 'RESEND_NOT_CONFIGURED',
        failureReason: 'RESEND_API_KEY / EMAIL_API_KEY is not configured.',
      };
    }

    try {
      const response = await fetch(RESEND_EMAILS_ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${envConfig.emailApiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: input.from,
          to: [input.to],
          reply_to: input.replyTo ? [input.replyTo] : undefined,
          subject: input.subject,
          html: input.html,
          text: input.text,
          headers: input.headers,
          tags: input.tags,
        }),
      });

      const body = (await response.json().catch(() => ({}))) as {
        id?: string;
        message?: string;
        name?: string;
      };

      if (!response.ok || !body.id) {
        return {
          accepted: false,
          provider: this.providerName,
          providerMessageId: '',
          responseCode: `HTTP_${response.status}`,
          failureReason: body.message || `Resend rejected request with status ${response.status}`,
        };
      }

      return {
        accepted: true,
        provider: this.providerName,
        providerMessageId: body.id,
        responseCode: `HTTP_${response.status}`,
        failureReason: null,
      };
    } catch (error) {
      return {
        accepted: false,
        provider: this.providerName,
        providerMessageId: '',
        responseCode: 'RESEND_NETWORK_ERROR',
        failureReason: error instanceof Error ? error.message.slice(0, 300) : 'Network failure',
      };
    }
  }

  /**
   * Verifies Svix HMAC-SHA256 webhook signatures used by Resend webhooks:
   * Signed content: `${svix-id}.${svix-timestamp}.${rawBody}`
   * Secret format: `whsec_<base64>`
   */
  public verifyAndNormalizeWebhook(
    rawBody: string,
    headers: Record<string, string | string[] | undefined>,
  ): VerifiedEmailWebhookEvent {
    const secret = envConfig.emailWebhookSecret;
    if (!secret) {
      throw new Error('EMAIL_WEBHOOK_SECRET is not configured for Resend webhook verification.');
    }

    const svixId = extractHeader(headers, 'svix-id');
    const svixTimestamp = extractHeader(headers, 'svix-timestamp');
    const svixSignatureHeader = extractHeader(headers, 'svix-signature');

    if (!svixId || !svixTimestamp || !svixSignatureHeader) {
      throw new Error('Missing required Svix webhook signature headers.');
    }

    const tsNum = Number.parseInt(svixTimestamp, 10);
    if (!Number.isFinite(tsNum)) {
      throw new Error('Invalid svix-timestamp header.');
    }
    const nowSec = Math.floor(Date.now() / 1000);
    if (Math.abs(nowSec - tsNum) > MAX_WEBHOOK_TOLERANCE_SECONDS) {
      throw new Error('Webhook timestamp outside tolerance window.');
    }

    const rawSecret = secret.startsWith('whsec_') ? secret.slice(6) : secret;
    const keyBytes = Buffer.from(rawSecret, 'base64');
    const signedContent = `${svixId}.${svixTimestamp}.${rawBody}`;
    const expectedSigBase64 = crypto
      .createHmac('sha256', keyBytes)
      .update(signedContent)
      .digest('base64');
    const expectedBuf = Buffer.from(expectedSigBase64, 'utf8');

    const candidateSignatures = svixSignatureHeader
      .split(/\s+/)
      .map((entry) => entry.trim())
      .filter((entry) => entry.startsWith('v1,'))
      .map((entry) => entry.slice(3));

    const matched = candidateSignatures.some((sig) => {
      const providedBuf = Buffer.from(sig, 'utf8');
      return (
        providedBuf.length === expectedBuf.length &&
        crypto.timingSafeEqual(providedBuf, expectedBuf)
      );
    });

    if (!matched) {
      throw new Error('Invalid Svix webhook signature.');
    }

    const payload = JSON.parse(rawBody) as {
      type?: string;
      data?: {
        email_id?: string;
        to?: string[] | string;
        bounce?: { message?: string };
      };
    };

    const eventMap: Record<string, VerifiedEmailWebhookEvent['eventType']> = {
      'email.sent': 'sent',
      'email.delivered': 'delivered',
      'email.bounced': 'bounced',
      'email.complained': 'complained',
      'email.opened': 'opened',
      'email.delivery_delayed': 'failed',
      'email.failed': 'failed',
    };

    const rawTo = payload.data?.to;
    const recipientEmail = Array.isArray(rawTo)
      ? (rawTo[0]?.trim().toLowerCase() ?? null)
      : typeof rawTo === 'string'
        ? rawTo.trim().toLowerCase()
        : null;

    return {
      provider: this.providerName,
      providerEventId: svixId,
      eventType: eventMap[payload.type ?? ''] ?? 'delivered',
      providerMessageId: payload.data?.email_id?.trim() || null,
      recipientEmail,
      reason: payload.data?.bounce?.message?.trim() || null,
      safeMetadata: { rawEventType: payload.type ?? 'unknown' },
    };
  }
}
