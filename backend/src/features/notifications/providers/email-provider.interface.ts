export interface SendEmailProviderInput {
  readonly to: string;
  readonly from: string;
  readonly replyTo?: string;
  readonly subject: string;
  readonly html: string;
  readonly text: string;
  readonly headers?: Record<string, string>;
  readonly templateKey: string;
  readonly actionUrl?: string;
  readonly rawToken?: string;
  readonly tags?: ReadonlyArray<{ readonly name: string; readonly value: string }>;
}

export interface SendEmailProviderResult {
  readonly accepted: boolean;
  readonly provider: string;
  readonly providerMessageId: string;
  readonly responseCode: string | null;
  readonly failureReason: string | null;
}

export interface VerifiedEmailWebhookEvent {
  readonly provider: string;
  readonly providerEventId: string;
  readonly eventType: 'sent' | 'delivered' | 'bounced' | 'complained' | 'opened' | 'failed';
  readonly providerMessageId: string | null;
  readonly recipientEmail: string | null;
  readonly reason: string | null;
  readonly safeMetadata: Record<string, unknown>;
}

export interface EmailProviderInterface {
  readonly providerName: string;
  isConfigured(): boolean;
  sendEmail(input: SendEmailProviderInput): Promise<SendEmailProviderResult>;
  verifyAndNormalizeWebhook?(
    rawBody: string,
    headers: Record<string, string | string[] | undefined>,
  ): VerifiedEmailWebhookEvent;
}
