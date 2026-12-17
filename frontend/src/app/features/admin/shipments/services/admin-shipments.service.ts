import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, type Observable } from 'rxjs';
import { API_CONFIG } from '../../../../core/config/api.config';
import type { ApiSuccessResponse } from '../../../../core/models/api-response.model';
import type {
  AdminShipment,
  AdminShipmentListResponse,
  CarrierProviderSummary,
  ShipmentStatus,
  ShipmentTrackingEventCode,
  ShipmentTrackingEventRecord,
} from '../models/admin-shipments.model';

export interface ShipmentQueryInput {
  readonly search?: string;
  readonly status?: string;
  readonly carrierCode?: string;
  readonly warehouseId?: string;
  readonly orderNumber?: string;
  readonly trackingNumber?: string;
  readonly dateFrom?: string;
  readonly dateTo?: string;
  readonly sort?: 'newest' | 'oldest';
  readonly page?: number;
  readonly limit?: number;
}

@Injectable({ providedIn: 'root' })
export class AdminShipmentsService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly baseUrl = `${this.apiConfig.baseUrl}/admin/shipments`;

  public listCarriers(): Observable<readonly CarrierProviderSummary[]> {
    return this.http
      .get<ApiSuccessResponse<{ readonly carriers: readonly CarrierProviderSummary[] }>>(
        `${this.baseUrl}/carriers`,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.carriers));
  }

  public listShipments(query: ShipmentQueryInput): Observable<AdminShipmentListResponse> {
    const params = this.buildParams(query);
    return this.http
      .get<ApiSuccessResponse<AdminShipmentListResponse>>(this.baseUrl, {
        params,
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  public exportShipmentsCsv(query: ShipmentQueryInput): Observable<Blob> {
    const params = this.buildParams(query);
    return this.http.get(`${this.baseUrl}/export`, {
      params,
      responseType: 'blob',
      withCredentials: true,
    });
  }

  public getShipmentById(shipmentId: string): Observable<AdminShipment> {
    return this.http
      .get<ApiSuccessResponse<{ readonly shipment: AdminShipment }>>(
        `${this.baseUrl}/${encodeURIComponent(shipmentId)}`,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.shipment));
  }

  public createShipment(payload: {
    readonly orderId: string;
    readonly warehouseId: string;
    readonly carrierCode: string;
    readonly carrierName: string;
    readonly carrierService: string;
    readonly trackingNumber?: string | null;
    readonly trackingUrl?: string | null;
    readonly items: readonly { readonly orderItemId: string; readonly quantity: number }[];
    readonly packageCount: number;
    readonly packageWeightGrams?: number | null;
    readonly dimensions?: {
      readonly lengthCm?: number | null;
      readonly widthCm?: number | null;
      readonly heightCm?: number | null;
    };
    readonly shippingCostPaise?: number | null;
    readonly shippingReference?: string;
    readonly notes?: string;
    readonly estimatedDeliveryAt?: string | null;
    readonly initialStatus?: 'pending' | 'ready_to_ship' | 'packed' | 'shipped';
    readonly idempotencyKey?: string;
  }): Observable<{ readonly shipment: AdminShipment; readonly idempotentReplay: boolean }> {
    return this.http
      .post<
        ApiSuccessResponse<{ readonly shipment: AdminShipment; readonly idempotentReplay: boolean }>
      >(this.baseUrl, payload, { withCredentials: true })
      .pipe(map((res) => res.data));
  }

  public updateShipment(
    shipmentId: string,
    payload: {
      readonly carrierName?: string;
      readonly carrierService?: string;
      readonly trackingNumber?: string | null;
      readonly trackingUrl?: string | null;
      readonly shippingReference?: string;
      readonly notes?: string;
      readonly estimatedDeliveryAt?: string | null;
      readonly labelUrl?: string | null;
    },
  ): Observable<AdminShipment> {
    return this.http
      .patch<ApiSuccessResponse<{ readonly shipment: AdminShipment }>>(
        `${this.baseUrl}/${encodeURIComponent(shipmentId)}`,
        payload,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.shipment));
  }

  public updateShipmentStatus(
    shipmentId: string,
    payload: {
      readonly status: ShipmentStatus;
      readonly reason?: string;
      readonly location?: string;
    },
  ): Observable<AdminShipment> {
    return this.http
      .patch<ApiSuccessResponse<{ readonly shipment: AdminShipment }>>(
        `${this.baseUrl}/${encodeURIComponent(shipmentId)}/status`,
        payload,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.shipment));
  }

  public addTrackingEvent(
    shipmentId: string,
    payload: {
      readonly eventCode: ShipmentTrackingEventCode;
      readonly description: string;
      readonly location?: string;
      readonly occurredAt?: string;
    },
  ): Observable<AdminShipment> {
    return this.http
      .post<ApiSuccessResponse<{ readonly shipment: AdminShipment }>>(
        `${this.baseUrl}/${encodeURIComponent(shipmentId)}/tracking-events`,
        payload,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.shipment));
  }

  public getTrackingHistory(shipmentId: string): Observable<{
    readonly shipmentId: string;
    readonly shipmentNumber: string;
    readonly status: ShipmentStatus;
    readonly trackingEvents: readonly ShipmentTrackingEventRecord[];
  }> {
    return this.http
      .get<
        ApiSuccessResponse<{
          readonly shipmentId: string;
          readonly shipmentNumber: string;
          readonly status: ShipmentStatus;
          readonly trackingEvents: readonly ShipmentTrackingEventRecord[];
        }>
      >(`${this.baseUrl}/${encodeURIComponent(shipmentId)}/tracking`, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  public getLabelMetadata(shipmentId: string): Observable<{
    readonly shipmentId: string;
    readonly shipmentNumber: string;
    readonly label: AdminShipment['label'];
    readonly message: string;
  }> {
    return this.http
      .get<
        ApiSuccessResponse<{
          readonly shipmentId: string;
          readonly shipmentNumber: string;
          readonly label: AdminShipment['label'];
          readonly message: string;
        }>
      >(`${this.baseUrl}/${encodeURIComponent(shipmentId)}/label`, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data));
  }

  private buildParams(query: ShipmentQueryInput): HttpParams {
    let params = new HttpParams();
    const pairs: [string, string | number | undefined][] = [
      ['search', query.search],
      ['status', query.status && query.status !== 'all' ? query.status : undefined],
      ['carrierCode', query.carrierCode],
      ['warehouseId', query.warehouseId],
      ['orderNumber', query.orderNumber],
      ['trackingNumber', query.trackingNumber],
      ['dateFrom', query.dateFrom],
      ['dateTo', query.dateTo],
      ['sort', query.sort],
      ['page', query.page],
      ['limit', query.limit],
    ];
    for (const [k, v] of pairs) {
      if (v !== undefined && String(v).trim().length > 0) {
        params = params.set(k, String(v).trim());
      }
    }
    return params;
  }
}
