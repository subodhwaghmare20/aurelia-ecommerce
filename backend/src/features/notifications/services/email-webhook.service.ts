import type { Request } from 'express';
import { recordSecurityAuditEvent } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { UserModel } from '../../../modules/users/models/user.model';
import { ApiError } from '../../../utils/api-error.util';
import { EmailSuppressionModel, EmailWebhookEventModel } from '../models/email-suppression.model';
import { NotificationDeliveryModel } from '../models/notification-delivery.model';
import { emailProviderRegistry } from '../providers/email-provider.factory';
import { securityDetectionService } from '../../security/services/security-detection.service';

export class EmailWebhookService {
  public async processWebhook(
    providerName: string,
    rawBody: string,
    headers: Record<string, string | string[] | undefined>,
    req: Request | null,
  ): Promise<{
    readonly deduplicated: boolean;
    readonly eventType: string;
    readonly suppressed: boolean;
  }> {
    const provider = emailProviderRegistry.getProviderByName(providerName);
    if (!provider.verifyAndNormalizeWebhook) {
      throw new ApiError(
        HTTP_STATUS.BAD_REQUEST,
        `Email webhooks are not supported for provider "${providerName}"`,
      );
    }

    let verifiedEvent;
    try {
      verifiedEvent = provider.verifyAndNormalizeWebhook(rawBody, headers);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Invalid webhook signature';
      void securityDetectionService.recordWebhookSignatureRejected({
        provider: providerName,
        reason: msg,
        ipAddress: req?.ip ?? 'webhook',
      });
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, msg);
    }

    try {
      await EmailWebhookEventModel.create({
        provider: verifiedEvent.provider,
        providerEventId: verifiedEvent.providerEventId,
        eventType: verifiedEvent.eventType,
        providerMessageId: verifiedEvent.providerMessageId,
        recipientEmail: verifiedEvent.recipientEmail,
        processingStatus: 'processed',
        safeMetadata: verifiedEvent.safeMetadata,
        processedAt: new Date(),
      });
    } catch (err) {
      const code = (err as { code?: number }).code;
      if (code === 11000) {
        return {
          deduplicated: true,
          eventType: verifiedEvent.eventType,
          suppressed: false,
        };
      }
      throw err;
    }

    if (verifiedEvent.providerMessageId) {
      const delivery = await NotificationDeliveryModel.findOne({
        providerMessageId: verifiedEvent.providerMessageId,
      }).exec();

      if (delivery) {
        const now = new Date();
        if (verifiedEvent.eventType === 'delivered') {
          delivery.status = 'delivered';
          delivery.deliveredAt = delivery.deliveredAt ?? now;
          delivery.sentAt = delivery.sentAt ?? now;
        } else if (verifiedEvent.eventType === 'sent') {
          if (delivery.status === 'queued' || delivery.status === 'processing') {
            delivery.status = 'sent';
          }
          delivery.sentAt = delivery.sentAt ?? now;
        } else if (verifiedEvent.eventType === 'opened') {
          delivery.openedAt = delivery.openedAt ?? now;
        } else if (
          verifiedEvent.eventType === 'bounced' ||
          verifiedEvent.eventType === 'complained' ||
          verifiedEvent.eventType === 'failed'
        ) {
          delivery.status = 'failed';
          delivery.failureReason =
            verifiedEvent.reason || `Provider reported email.${verifiedEvent.eventType}`;
        }
        await delivery.save();
      }
    }

    let suppressed = false;
    if (
      verifiedEvent.recipientEmail &&
      (verifiedEvent.eventType === 'bounced' || verifiedEvent.eventType === 'complained')
    ) {
      const normalizedEmail = verifiedEvent.recipientEmail.trim().toLowerCase();
      const matchedUser = await UserModel.findOne({ email: normalizedEmail })
        .select('_id')
        .lean()
        .exec();

      await EmailSuppressionModel.findOneAndUpdate(
        { email: normalizedEmail },
        {
          $set: {
            email: normalizedEmail,
            user: matchedUser?._id ?? null,
            reason: verifiedEvent.eventType === 'complained' ? 'spam_complaint' : 'hard_bounce',
            provider: verifiedEvent.provider,
            providerEventId: verifiedEvent.providerEventId,
            details: verifiedEvent.reason ?? '',
            active: true,
            suppressedAt: new Date(),
          },
        },
        { upsert: true, returnDocument: 'after' },
      ).exec();

      if (verifiedEvent.eventType === 'complained' && matchedUser) {
        await UserModel.updateOne(
          { _id: matchedUser._id },
          {
            $set: {
              'notificationPreferences.promotionalEmails': false,
              'preferences.notifications.promotions': false,
              'preferences.marketingEmails': false,
            },
          },
        ).exec();
      }

      suppressed = true;
      await recordSecurityAuditEvent(req, {
        eventType: 'email_suppressed',
        action: 'Suppress recipient email after webhook event',
        targetResource: verifiedEvent.eventType,
        outcome: 'success',
        reason: `Suppressed due to ${verifiedEvent.eventType}`,
      });
    }

    await recordSecurityAuditEvent(req, {
      eventType: 'email_webhook_processed',
      action: 'Process email provider webhook',
      targetResource: `${verifiedEvent.provider}:${verifiedEvent.eventType}`,
      outcome: 'success',
    });

    return {
      deduplicated: false,
      eventType: verifiedEvent.eventType,
      suppressed,
    };
  }
}

export const emailWebhookService = new EmailWebhookService();
