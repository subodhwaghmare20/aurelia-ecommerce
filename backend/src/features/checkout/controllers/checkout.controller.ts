import type { Request, Response } from 'express';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import type { AuthenticatedRequest } from '../../../middlewares/auth.middleware';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { parseCouponCodeBody } from '../../promotions/validators/promotion.validator';
import { CheckoutService } from '../services/checkout.service';
import {
  parseCreateSessionBody,
  parseSelectAddressBody,
  parseSelectShippingBody,
  parseSessionIdParam,
} from '../validators/checkout.validator';

export class CheckoutController {
  constructor(private readonly service: CheckoutService = new CheckoutService()) {}

  public createSession = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const { addressId } = parseCreateSessionBody(req.body);
    const session = await this.service.createSession(userId, addressId);
    sendSuccessResponse(res, { session }, 'Checkout session initialized', HTTP_STATUS.CREATED);
  };

  public getSession = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const sessionId = parseSessionIdParam(req.params['sessionId']);
    const session = await this.service.getSession(userId, sessionId);
    sendSuccessResponse(res, { session }, 'Checkout session retrieved successfully');
  };

  public selectAddress = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const sessionId = parseSessionIdParam(req.params['sessionId']);
    const { addressId } = parseSelectAddressBody(req.body);
    const session = await this.service.selectAddress(userId, sessionId, addressId);
    sendSuccessResponse(res, { session }, 'Delivery address updated for checkout');
  };

  public getShippingMethods = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const sessionId = parseSessionIdParam(req.params['sessionId']);
    const data = await this.service.listShippingMethods(userId, sessionId);
    sendSuccessResponse(res, data, 'Available shipping methods calculated');
  };

  public selectShippingMethod = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const sessionId = parseSessionIdParam(req.params['sessionId']);
    const { shippingMethod } = parseSelectShippingBody(req.body);
    const session = await this.service.selectShippingMethod(userId, sessionId, shippingMethod);
    sendSuccessResponse(res, { session }, 'Shipping method selected and totals recalculated');
  };

  public validateSession = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const sessionId = parseSessionIdParam(req.params['sessionId']);
    const validation = await this.service.validateSession(userId, sessionId);
    sendSuccessResponse(res, validation, 'Checkout revalidation completed');
  };

  public getSummary = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const sessionId = parseSessionIdParam(req.params['sessionId']);
    const summaryData = await this.service.getSummary(userId, sessionId);
    sendSuccessResponse(res, summaryData, 'Checkout summary calculated');
  };

  public confirmReview = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const sessionId = parseSessionIdParam(req.params['sessionId']);
    const session = await this.service.confirmReview(userId, sessionId);
    sendSuccessResponse(res, { session }, 'Checkout review confirmed; ready for payment module');
  };

  public applyCoupon = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const sessionId = parseSessionIdParam(req.params['sessionId']);
    const { code } = parseCouponCodeBody(req.body);
    const session = await this.service.applyCoupon(userId, sessionId, code);
    sendSuccessResponse(res, { session }, `Coupon "${code}" applied to checkout session`);
  };

  public removeCoupon = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const sessionId = parseSessionIdParam(req.params['sessionId']);
    const rawCode = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const session = await this.service.removeCoupon(userId, sessionId, rawCode);
    sendSuccessResponse(res, { session }, 'Coupon removed from checkout session');
  };

  public validateCoupon = async (req: Request, res: Response): Promise<void> => {
    const userId = (req as AuthenticatedRequest).auth?.user.id ?? '';
    const { code, checkoutSessionId } = parseCouponCodeBody(req.body);
    const data = await this.service.validateCheckoutCoupon(userId, code, checkoutSessionId);
    sendSuccessResponse(
      res,
      'sessionId' in data ? { session: data } : data,
      `Coupon "${code}" validated successfully`,
    );
  };
}

export const checkoutController = new CheckoutController();
