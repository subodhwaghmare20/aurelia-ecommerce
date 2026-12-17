import { envConfig } from '../../../config/env.config';
import {
  devEmailProvider,
  type DevOutboxMessage,
} from '../../../features/notifications/providers/dev-email.provider';
import { emailProviderRegistry } from '../../../features/notifications/providers/email-provider.factory';
import { NotificationDeliveryModel } from '../../../features/notifications/models/notification-delivery.model';
import { renderNotificationTemplate } from '../../../features/notifications/templates/email-template.renderer';
import { logger } from '../../../utils/logger.util';

const LOG_CONTEXT = 'EmailService';

export interface EmailDeliveryResult {
  readonly delivered: boolean;
  readonly messageId: string;
}

export type { DevOutboxMessage };

export function maskEmailForLogs(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  const visible = local.slice(0, 2);
  return `${visible}***@${domain}`;
}

export class EmailService {
  public async sendVerificationEmail(
    toEmail: string,
    firstName: string,
    rawToken: string,
  ): Promise<EmailDeliveryResult> {
    const verifyUrl = `${envConfig.primaryFrontendUrl}/verify-email?token=${encodeURIComponent(rawToken)}`;
    const rendered = renderNotificationTemplate({
      templateKey: 'user.registered',
      recipientName: firstName,
      vars: { firstName },
      details: [{ label: 'Link Expires In', value: envConfig.emailVerificationExpiry }],
      actionUrl: verifyUrl,
      messageClass: 'security',
    });

    return this.dispatch({
      to: toEmail,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
      templateName: 'verify-email',
      templateKey: 'user.registered',
      actionUrl: verifyUrl,
      rawToken,
    });
  }

  public async sendPasswordResetEmail(
    toEmail: string,
    firstName: string,
    rawToken: string,
  ): Promise<EmailDeliveryResult> {
    const resetUrl = `${envConfig.primaryFrontendUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;
    const rendered = renderNotificationTemplate({
      templateKey: 'user.password_reset_requested',
      recipientName: firstName,
      vars: { firstName },
      details: [{ label: 'Link Expires In', value: envConfig.passwordResetExpiry }],
      actionUrl: resetUrl,
      messageClass: 'security',
    });

    return this.dispatch({
      to: toEmail,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
      templateName: 'password-reset',
      templateKey: 'user.password_reset_requested',
      actionUrl: resetUrl,
      rawToken,
    });
  }

  public async sendPasswordChangedNotification(
    toEmail: string,
    firstName: string,
  ): Promise<EmailDeliveryResult> {
    const rendered = renderNotificationTemplate({
      templateKey: 'user.password_changed',
      recipientName: firstName,
      vars: { firstName },
      actionUrl: '/account/security',
      messageClass: 'security',
    });

    return this.dispatch({
      to: toEmail,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
      templateName: 'password-changed',
      templateKey: 'user.password_changed',
      actionUrl: rendered.resolvedActionUrl ?? undefined,
    });
  }

  public getDevOutbox(): readonly DevOutboxMessage[] {
    return devEmailProvider.getOutbox();
  }

  public clearDevOutbox(): void {
    devEmailProvider.clearOutbox();
  }

  private async dispatch(input: {
    to: string;
    subject: string;
    text: string;
    html: string;
    templateName: string;
    templateKey: string;
    actionUrl?: string;
    rawToken?: string;
  }): Promise<EmailDeliveryResult> {
    try {
      const provider = emailProviderRegistry.getActiveProvider();
      const result = await provider.sendEmail({
        to: input.to,
        from: envConfig.emailFrom,
        replyTo: envConfig.emailReplyTo || undefined,
        subject: input.subject,
        text: input.text,
        html: input.html,
        templateKey: input.templateKey,
        actionUrl: input.actionUrl,
        rawToken: input.rawToken,
      });

      const idempotencyKey = `auth:${input.templateKey}:${input.to.toLowerCase()}:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;
      await NotificationDeliveryModel.create({
        eventKey: input.templateKey,
        category: input.templateKey === 'user.registered' ? 'account' : 'security',
        recipientEmail: input.to.toLowerCase(),
        channel: 'email',
        messageClass: 'security',
        templateKey: input.templateKey,
        deliveryProvider: result.provider,
        status: result.accepted ? 'sent' : 'failed',
        retryCount: 0,
        maxRetries: 0,
        providerMessageId: result.providerMessageId || null,
        providerResponseCode: result.responseCode,
        failureReason: result.failureReason,
        idempotencyKey,
        payloadSnapshot: { subject: input.subject },
        sentAt: result.accepted ? new Date() : null,
      }).catch(() => undefined);

      if (!result.accepted) {
        logger.error(
          LOG_CONTEXT,
          `Email provider rejected delivery (${input.templateName}) for ${maskEmailForLogs(input.to)}`,
        );
        return { delivered: false, messageId: result.providerMessageId };
      }

      // Security requirement: never log verification/reset tokens or raw links
      logger.info(
        LOG_CONTEXT,
        `Dispatched ${input.templateName} email via ${result.provider} to ${maskEmailForLogs(input.to)} (messageId=${result.providerMessageId})`,
      );
      return { delivered: true, messageId: result.providerMessageId };
    } catch (error) {
      logger.error(
        LOG_CONTEXT,
        `Failed to send ${input.templateName} email to ${maskEmailForLogs(input.to)}`,
        error,
      );
      return { delivered: false, messageId: '' };
    }
  }
}

export const emailService = new EmailService();
