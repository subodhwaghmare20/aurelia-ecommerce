import type { Response } from 'express';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import type { AuthenticatedRequest } from '../../../middlewares/auth.middleware';
import { ApiError } from '../../../utils/api-error.util';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { orderPlacementService } from '../services/order-placement.service';
import { orderService } from '../services/order.service';
import {
  parseCancelOrderBody,
  parseListOrdersQuery,
  parsePlaceOrderBody,
} from '../validators/order.validator';

export class OrderController {
  public readonly placeOrder = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
    const auth = req.auth;
    if (!auth) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }

    const input = parsePlaceOrderBody(req.body ?? {});

    const headerKeyRaw = req.headers['x-idempotency-key'];
    const headerIdempotencyKey =
      typeof headerKeyRaw === 'string' && headerKeyRaw.trim().length >= 8
        ? headerKeyRaw.trim().slice(0, 128)
        : undefined;

    const result = await orderPlacementService.placeOrder({
      userId: auth.user.id,
      checkoutSessionId: input.checkoutSessionId,
      paymentId: input.paymentId,
      idempotencyKey: input.idempotencyKey ?? headerIdempotencyKey,
    });

    sendSuccessResponse(
      res,
      {
        order: result.order,
        alreadyCreated: result.alreadyCreated,
      },
      result.alreadyCreated
        ? 'Order already confirmed for this checkout session'
        : 'Order placed and confirmed successfully',
      result.alreadyCreated ? HTTP_STATUS.OK : HTTP_STATUS.CREATED,
    );
  };

  public readonly listMyOrders = async (
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<void> => {
    const auth = req.auth;
    if (!auth) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }

    const query = parseListOrdersQuery(req.query);
    const data = await orderService.listCustomerOrders({
      userId: auth.user.id,
      page: query.page,
      limit: query.limit,
      status: query.status,
      search: query.search,
      dateFrom: query.dateFrom,
      dateTo: query.dateTo,
      sort: query.sort,
    });

    sendSuccessResponse(res, data, 'Customer orders retrieved successfully', HTTP_STATUS.OK);
  };

  public readonly getMyOrderDetail = async (
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<void> => {
    const auth = req.auth;
    if (!auth) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }

    const orderIdParam = String(req.params['orderId'] ?? '');
    const order = await orderService.getCustomerOrderDetail(auth.user, orderIdParam);

    sendSuccessResponse(res, { order }, 'Order details retrieved successfully', HTTP_STATUS.OK);
  };

  public readonly getMyOrderTracking = async (
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<void> => {
    const auth = req.auth;
    if (!auth) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }

    const orderIdParam = String(req.params['orderId'] ?? '');
    const tracking = await orderService.getCustomerOrderTracking(auth.user, orderIdParam);

    sendSuccessResponse(
      res,
      tracking,
      'Order tracking details retrieved successfully',
      HTTP_STATUS.OK,
    );
  };

  public readonly getMyShipmentDetail = async (
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<void> => {
    const auth = req.auth;
    if (!auth) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }

    const shipmentIdParam = String(req.params['shipmentId'] ?? '');
    const shipment = await orderService.getCustomerShipmentById(auth.user, shipmentIdParam);

    sendSuccessResponse(
      res,
      { shipment },
      'Customer shipment details retrieved successfully',
      HTTP_STATUS.OK,
    );
  };

  public readonly cancelMyOrder = async (
    req: AuthenticatedRequest,
    res: Response,
  ): Promise<void> => {
    const auth = req.auth;
    if (!auth) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required');
    }

    const { reason } = parseCancelOrderBody(req.body ?? {});
    const orderIdParam = String(req.params['orderId'] ?? '');
    const order = await orderService.requestCustomerCancellation(auth.user, orderIdParam, reason);

    sendSuccessResponse(res, { order }, 'Order cancelled successfully', HTTP_STATUS.OK);
  };
}

export const orderController = new OrderController();
