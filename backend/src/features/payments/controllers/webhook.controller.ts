import type { Request, Response } from 'express';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { PaymentWebhookService } from '../services/payment-webhook.service';

export class WebhookController {
  constructor(
    private readonly webhookService: PaymentWebhookService = new PaymentWebhookService(),
  ) {}

  public handleRazorpayWebhook = async (req: Request, res: Response): Promise<void> => {
    if (!Buffer.isBuffer(req.body)) {
      throw new ApiError(HTTP_STATUS.BAD_REQUEST, 'Raw webhook payload buffer is required');
    }

    const rawSig = req.headers['x-razorpay-signature'];
    const signatureHeader = typeof rawSig === 'string' ? rawSig : undefined;

    const rawEventId = req.headers['x-razorpay-event-id'];
    const eventIdHeader = typeof rawEventId === 'string' ? rawEventId : undefined;

    const result = await this.webhookService.processRazorpayWebhook({
      rawBody: req.body,
      signatureHeader,
      eventIdHeader,
    });

    sendSuccessResponse(
      res,
      result,
      result.duplicate ? 'Duplicate webhook event acknowledged' : 'Webhook processed successfully',
    );
  };
}

export const webhookController = new WebhookController();
