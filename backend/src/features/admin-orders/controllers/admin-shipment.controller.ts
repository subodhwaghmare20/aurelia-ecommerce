import type { Request, Response } from 'express';
import type { AuthorizedSubject } from '../../../authorization/types/authorization.types';
import { buildAuthorizedSubject } from '../../../authorization/utils/authorization.utils';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { ApiError } from '../../../utils/api-error.util';
import { sendSuccessResponse } from '../../../utils/api-response.util';
import { carrierRegistryService } from '../carriers/carrier-registry.service';
import { shipmentService } from '../services/shipment.service';
import {
  parseShipmentCreateBody,
  parseShipmentListQuery,
  parseShipmentStatusBody,
  parseShipmentUpdateBody,
  parseTrackingEventBody,
} from '../validators/admin-orders.validator';

function resolveActor(req: Request): AuthorizedSubject {
  const actor = buildAuthorizedSubject(req);
  if (!actor) {
    throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Authentication required.');
  }
  return actor;
}

export class AdminShipmentController {
  public readonly listCarriers = (_req: Request, res: Response): void => {
    const carriers = carrierRegistryService.listProviders();
    sendSuccessResponse(res, { carriers }, 'Carrier providers fetched', HTTP_STATUS.OK);
  };

  public readonly listShipments = async (req: Request, res: Response): Promise<void> => {
    const query = parseShipmentListQuery(req.query);
    const data = await shipmentService.listShipments(query);
    sendSuccessResponse(res, data, 'Shipments fetched successfully', HTTP_STATUS.OK);
  };

  public readonly exportShipmentsCsv = async (req: Request, res: Response): Promise<void> => {
    const actor = resolveActor(req);
    const query = parseShipmentListQuery(req.query);
    const { csv, filename } = await shipmentService.exportShipmentsCsv(query, actor, req);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.status(HTTP_STATUS.OK).send(csv);
  };

  public readonly getShipmentById = async (req: Request, res: Response): Promise<void> => {
    const shipmentId = String(req.params['shipmentId'] ?? '');
    const shipment = await shipmentService.getShipmentById(shipmentId);
    sendSuccessResponse(res, { shipment }, 'Shipment details fetched successfully', HTTP_STATUS.OK);
  };

  public readonly createShipment = async (req: Request, res: Response): Promise<void> => {
    const actor = resolveActor(req);
    const payload = parseShipmentCreateBody(req.body, req.headers['x-idempotency-key']);
    const result = await shipmentService.createShipment(payload, actor, req);
    sendSuccessResponse(
      res,
      result,
      result.idempotentReplay ? 'Shipment already created' : 'Shipment created successfully',
      result.idempotentReplay ? HTTP_STATUS.OK : HTTP_STATUS.CREATED,
    );
  };

  public readonly updateShipment = async (req: Request, res: Response): Promise<void> => {
    const actor = resolveActor(req);
    const shipmentId = String(req.params['shipmentId'] ?? '');
    const payload = parseShipmentUpdateBody(req.body);
    const shipment = await shipmentService.updateShipmentDetails(shipmentId, payload, actor, req);
    sendSuccessResponse(res, { shipment }, 'Shipment updated successfully', HTTP_STATUS.OK);
  };

  public readonly updateShipmentStatus = async (req: Request, res: Response): Promise<void> => {
    const actor = resolveActor(req);
    const shipmentId = String(req.params['shipmentId'] ?? '');
    const payload = parseShipmentStatusBody(req.body);
    const shipment = await shipmentService.updateShipmentStatus(shipmentId, payload, actor, req);
    sendSuccessResponse(res, { shipment }, 'Shipment status updated successfully', HTTP_STATUS.OK);
  };

  public readonly addTrackingEvent = async (req: Request, res: Response): Promise<void> => {
    const actor = resolveActor(req);
    const shipmentId = String(req.params['shipmentId'] ?? '');
    const payload = parseTrackingEventBody(req.body);
    const shipment = await shipmentService.addManualTrackingEvent(shipmentId, payload, actor, req);
    sendSuccessResponse(res, { shipment }, 'Tracking event appended', HTTP_STATUS.CREATED);
  };

  public readonly getTrackingHistory = async (req: Request, res: Response): Promise<void> => {
    const shipmentId = String(req.params['shipmentId'] ?? '');
    const shipment = await shipmentService.getShipmentById(shipmentId);
    sendSuccessResponse(
      res,
      {
        shipmentId: shipment.id,
        shipmentNumber: shipment.shipmentNumber,
        status: shipment.status,
        trackingEvents: shipment.trackingEvents,
      },
      'Shipment tracking history fetched',
      HTTP_STATUS.OK,
    );
  };

  public readonly getShipmentLabel = async (req: Request, res: Response): Promise<void> => {
    const shipmentId = String(req.params['shipmentId'] ?? '');
    const shipment = await shipmentService.getShipmentById(shipmentId);
    sendSuccessResponse(
      res,
      {
        shipmentId: shipment.id,
        shipmentNumber: shipment.shipmentNumber,
        label: shipment.label,
        message: shipment.label.available
          ? 'Shipping label ready.'
          : 'No carrier label attached for this manual shipment.',
      },
      'Shipment label metadata fetched',
      HTTP_STATUS.OK,
    );
  };

  public readonly handleShippingWebhook = async (req: Request, res: Response): Promise<void> => {
    const provider = String(req.params['provider'] ?? '');
    const rawBody = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(JSON.stringify(req.body ?? {}), 'utf8');
    const signatureHeader =
      (req.headers['x-shipping-signature'] as string | undefined) ??
      (req.headers['x-webhook-signature'] as string | undefined);

    const result = await shipmentService.processCarrierWebhook(provider, rawBody, signatureHeader);
    sendSuccessResponse(
      res,
      result,
      result.deduplicated ? 'Duplicate carrier event ignored' : 'Carrier webhook processed',
      HTTP_STATUS.OK,
    );
  };
}

export const adminShipmentController = new AdminShipmentController();
