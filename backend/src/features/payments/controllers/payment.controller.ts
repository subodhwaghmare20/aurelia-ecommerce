import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '../../../middlewares/auth.middleware';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { parsePaginationParams } from '../../../utils/pagination.util';
import { PaymentVerificationService } from '../services/payment-verification.service';
import { PaymentService } from '../services/payment.service';
import {
  parseFailureNoticeBody,
  parseInitiatePaymentBody,
  parsePaymentIdParam,
  parseVerifyPaymentBody,
} from '../validators/payment.validator';

export class PaymentController {
  constructor(
    private readonly service: PaymentService = new PaymentService(),
    private readonly verificationService: PaymentVerificationService = new PaymentVerificationService(),
  ) {}

  public initiate = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const { checkoutSessionId, currency } = parseInitiatePaymentBody(req.body);
    const data = await this.service.initiatePayment(userId, checkoutSessionId, currency);
    sendSuccessResponse(res, data, 'Payment order initialized successfully');
  };

  public verify = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const input = parseVerifyPaymentBody(req.body);
    const payment = await this.verificationService.verifyAndSettle({
      userId,
      paymentId: input.paymentId,
      providerOrderId: input.providerOrderId,
      providerPaymentId: input.providerPaymentId,
      signature: input.signature,
    });
    sendSuccessResponse(res, { payment }, 'Payment signature verified successfully');
  };

  public getPayment = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const paymentId = parsePaymentIdParam(req.params['paymentId']);
    const payment = await this.service.getOwnedPayment(userId, paymentId);
    sendSuccessResponse(res, { payment }, 'Payment details retrieved successfully');
  };

  public listMyPayments = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const { page, limit } = parsePaginationParams(req.query['page'], req.query['limit']);
    const data = await this.service.listCustomerPayments(userId, page, limit);
    sendSuccessResponse(res, data, 'Customer payment history retrieved successfully');
  };

  public markCancelled = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const paymentId = parsePaymentIdParam(req.params['paymentId']);
    const { reason, code } = parseFailureNoticeBody(req.body);
    const payment = await this.service.markClientOutcome(
      userId,
      paymentId,
      'cancelled',
      reason,
      code,
    );
    sendSuccessResponse(res, { payment }, 'Payment cancellation recorded');
  };

  public markFailed = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const paymentId = parsePaymentIdParam(req.params['paymentId']);
    const { reason, code } = parseFailureNoticeBody(req.body);
    const payment = await this.service.markClientOutcome(userId, paymentId, 'failed', reason, code);
    sendSuccessResponse(res, { payment }, 'Payment failure recorded');
  };

  public retry = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const paymentId = parsePaymentIdParam(req.params['paymentId']);
    const data = await this.service.retryPayment(userId, paymentId);
    sendSuccessResponse(res, data, 'New payment attempt initialized successfully');
  };
}

export const paymentController = new PaymentController();
