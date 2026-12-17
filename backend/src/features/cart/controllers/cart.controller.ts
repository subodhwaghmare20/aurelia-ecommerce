import type { Request, Response } from 'express';
import { envConfig } from '../../../config/env.config';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { parseCouponCodeBody } from '../../promotions/validators/promotion.validator';
import { CART_RULES } from '../config/cart-rules.config';
import type { CartRequest } from '../middlewares/cart-actor.middleware';
import { CartService, type CartMutationResult } from '../services/cart.service';
import {
  parseAddCartItemBody,
  parseCartItemIdParam,
  parseUpdateCartItemBody,
} from '../validators/cart.validator';

export class CartController {
  constructor(private readonly service: CartService = new CartService()) {}

  public getCart = async (req: Request, res: Response): Promise<void> => {
    const actor = (req as CartRequest).cartActor ?? { userId: null, verifiedGuestToken: null };
    const result = await this.service.getCart(actor);
    this.applyGuestCookieHeaders(res, result);
    sendSuccessResponse(res, result.cartData, 'Shopping cart retrieved successfully');
  };

  public getSummary = async (req: Request, res: Response): Promise<void> => {
    const actor = (req as CartRequest).cartActor ?? { userId: null, verifiedGuestToken: null };
    const result = await this.service.getCart(actor);
    this.applyGuestCookieHeaders(res, result);
    sendSuccessResponse(
      res,
      {
        summary: result.cartData.summary,
        itemCount: result.cartData.summary.itemCount,
        distinctItemCount: result.cartData.summary.distinctItemCount,
      },
      'Cart summary calculated successfully',
    );
  };

  public addItem = async (req: Request, res: Response): Promise<void> => {
    const actor = (req as CartRequest).cartActor ?? { userId: null, verifiedGuestToken: null };
    const input = parseAddCartItemBody(req.body);
    const result = await this.service.addItem(actor, input);
    this.applyGuestCookieHeaders(res, result);

    sendSuccessResponse(
      res,
      result.cartData,
      result.createdNewLineItem ? 'Product added to cart' : 'Cart item quantity updated',
      result.createdNewLineItem ? HTTP_STATUS.CREATED : HTTP_STATUS.OK,
    );
  };

  public updateItemQuantity = async (req: Request, res: Response): Promise<void> => {
    const actor = (req as CartRequest).cartActor ?? { userId: null, verifiedGuestToken: null };
    const itemId = parseCartItemIdParam(req.params['itemId']);
    const input = parseUpdateCartItemBody(req.body);
    const result = await this.service.updateItemQuantity(actor, itemId, input);
    this.applyGuestCookieHeaders(res, result);

    sendSuccessResponse(res, result.cartData, 'Cart quantity updated successfully');
  };

  public removeItem = async (req: Request, res: Response): Promise<void> => {
    const actor = (req as CartRequest).cartActor ?? { userId: null, verifiedGuestToken: null };
    const itemId = parseCartItemIdParam(req.params['itemId']);
    const result = await this.service.removeItem(actor, itemId);
    this.applyGuestCookieHeaders(res, result);

    sendSuccessResponse(res, result.cartData, 'Item removed from cart');
  };

  public clearCart = async (req: Request, res: Response): Promise<void> => {
    const actor = (req as CartRequest).cartActor ?? { userId: null, verifiedGuestToken: null };
    const result = await this.service.clearCart(actor);
    this.applyGuestCookieHeaders(res, result);

    sendSuccessResponse(res, result.cartData, 'Shopping cart cleared successfully');
  };

  public mergeCart = async (req: Request, res: Response): Promise<void> => {
    const actor = (req as CartRequest).cartActor ?? { userId: null, verifiedGuestToken: null };
    const result = await this.service.mergeGuestCart(actor.userId ?? '', actor.verifiedGuestToken);
    this.applyGuestCookieHeaders(res, result);

    sendSuccessResponse(res, result.cartData, 'Guest cart synchronized successfully');
  };

  public validateCart = async (req: Request, res: Response): Promise<void> => {
    const actor = (req as CartRequest).cartActor ?? { userId: null, verifiedGuestToken: null };
    const { validation } = await this.service.validateCart(actor);
    sendSuccessResponse(res, validation, 'Cart validation completed');
  };

  public applyCoupon = async (req: Request, res: Response): Promise<void> => {
    const actor = (req as CartRequest).cartActor ?? { userId: null, verifiedGuestToken: null };
    const { code } = parseCouponCodeBody(req.body);
    const result = await this.service.applyCoupon(actor, code);
    this.applyGuestCookieHeaders(res, result);
    sendSuccessResponse(res, result.cartData, `Coupon "${code}" applied successfully`);
  };

  public removeCoupon = async (req: Request, res: Response): Promise<void> => {
    const actor = (req as CartRequest).cartActor ?? { userId: null, verifiedGuestToken: null };
    const rawCode = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const result = await this.service.removeCoupon(actor, rawCode);
    this.applyGuestCookieHeaders(res, result);
    sendSuccessResponse(res, result.cartData, 'Coupon removed from cart');
  };

  private applyGuestCookieHeaders(res: Response, result: CartMutationResult): void {
    if (result.clearGuestCookie) {
      res.clearCookie(CART_RULES.GUEST_CART_COOKIE_NAME, {
        httpOnly: true,
        secure: envConfig.cookieSecure,
        sameSite: envConfig.cookieSameSite,
        path: '/',
      });
    } else if (result.newlyIssuedGuestToken) {
      res.cookie(CART_RULES.GUEST_CART_COOKIE_NAME, result.newlyIssuedGuestToken, {
        httpOnly: true,
        secure: envConfig.cookieSecure,
        sameSite: envConfig.cookieSameSite,
        path: '/',
        maxAge: CART_RULES.GUEST_CART_TTL_MS,
      });
    }
  }
}

export const cartController = new CartController();
