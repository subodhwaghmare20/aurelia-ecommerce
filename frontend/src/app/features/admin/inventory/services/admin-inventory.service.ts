import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { map, type Observable } from 'rxjs';
import { API_CONFIG } from '../../../../core/config/api.config';
import type { ApiSuccessResponse } from '../../../../core/models/api-response.model';
import type {
  AdminWarehouse,
  InventoryItemRecord,
  InventoryMovementRecord,
  InventoryMovementType,
  InventorySummary,
  PaginationMeta,
  StockAdjustmentType,
  StockHealthStatus,
  StockTransferRecord,
  StockTransferStatus,
  WarehouseWritePayload,
} from '../models/admin-inventory.model';

@Injectable({ providedIn: 'root' })
export class AdminInventoryService {
  private readonly http = inject(HttpClient);
  private readonly apiConfig = inject(API_CONFIG);
  private readonly inventoryUrl = `${this.apiConfig.baseUrl}/admin/inventory`;
  private readonly warehousesUrl = `${this.apiConfig.baseUrl}/admin/warehouses`;

  public getSummary(): Observable<InventorySummary> {
    return this.http
      .get<ApiSuccessResponse<{ summary: InventorySummary }>>(`${this.inventoryUrl}/summary`, {
        withCredentials: true,
      })
      .pipe(map((res) => res.data.summary));
  }

  public listInventory(query: {
    readonly search?: string;
    readonly warehouseId?: string;
    readonly stockStatus?: 'all' | StockHealthStatus;
    readonly page?: number;
    readonly limit?: number;
  }): Observable<{
    readonly items: readonly InventoryItemRecord[];
    readonly pagination: PaginationMeta;
  }> {
    let params = new HttpParams();
    if (query.search?.trim()) params = params.set('search', query.search.trim());
    if (query.warehouseId?.trim()) params = params.set('warehouseId', query.warehouseId.trim());
    if (query.stockStatus && query.stockStatus !== 'all') {
      params = params.set('stockStatus', query.stockStatus);
    }
    if (query.page) params = params.set('page', String(query.page));
    if (query.limit) params = params.set('limit', String(query.limit));

    return this.http
      .get<
        ApiSuccessResponse<{
          readonly items: readonly InventoryItemRecord[];
          readonly pagination: PaginationMeta;
        }>
      >(this.inventoryUrl, { params, withCredentials: true })
      .pipe(map((res) => res.data));
  }

  public listLowStock(query: {
    readonly search?: string;
    readonly warehouseId?: string;
    readonly page?: number;
    readonly limit?: number;
  }): Observable<{
    readonly items: readonly InventoryItemRecord[];
    readonly pagination: PaginationMeta;
  }> {
    let params = new HttpParams();
    if (query.search?.trim()) params = params.set('search', query.search.trim());
    if (query.warehouseId?.trim()) params = params.set('warehouseId', query.warehouseId.trim());
    if (query.page) params = params.set('page', String(query.page));
    if (query.limit) params = params.set('limit', String(query.limit));

    return this.http
      .get<
        ApiSuccessResponse<{
          readonly items: readonly InventoryItemRecord[];
          readonly pagination: PaginationMeta;
        }>
      >(`${this.inventoryUrl}/low-stock`, { params, withCredentials: true })
      .pipe(map((res) => res.data));
  }

  public receiveStock(payload: {
    readonly productId: string;
    readonly variantSku?: string | null;
    readonly warehouseId: string;
    readonly quantity: number;
    readonly reason?: string;
    readonly supplierReference?: string;
    readonly purchaseReference?: string;
    readonly unitCost?: number | null;
    readonly reorderLevel?: number;
    readonly maxStockLevel?: number | null;
    readonly idempotencyKey?: string;
  }): Observable<{ readonly item: InventoryItemRecord; readonly idempotentReplay: boolean }> {
    return this.http
      .post<
        ApiSuccessResponse<{
          readonly item: InventoryItemRecord;
          readonly idempotentReplay: boolean;
        }>
      >(`${this.inventoryUrl}/receive`, payload, { withCredentials: true })
      .pipe(map((res) => res.data));
  }

  public adjustStock(payload: {
    readonly productId: string;
    readonly variantSku?: string | null;
    readonly warehouseId: string;
    readonly adjustmentType: StockAdjustmentType;
    readonly quantity: number;
    readonly reason: string;
    readonly referenceId?: string | null;
    readonly idempotencyKey?: string;
  }): Observable<{ readonly item: InventoryItemRecord; readonly idempotentReplay: boolean }> {
    return this.http
      .post<
        ApiSuccessResponse<{
          readonly item: InventoryItemRecord;
          readonly idempotentReplay: boolean;
        }>
      >(`${this.inventoryUrl}/adjust`, payload, { withCredentials: true })
      .pipe(map((res) => res.data));
  }

  public updateThresholds(
    itemId: string,
    payload: { readonly reorderLevel: number; readonly maxStockLevel: number | null },
  ): Observable<InventoryItemRecord> {
    return this.http
      .patch<ApiSuccessResponse<{ readonly item: InventoryItemRecord }>>(
        `${this.inventoryUrl}/${itemId}/thresholds`,
        payload,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.item));
  }

  public listMovements(query: {
    readonly search?: string;
    readonly warehouseId?: string;
    readonly movementType?: 'all' | InventoryMovementType;
    readonly dateFrom?: string;
    readonly dateTo?: string;
    readonly page?: number;
    readonly limit?: number;
  }): Observable<{
    readonly movements: readonly InventoryMovementRecord[];
    readonly pagination: PaginationMeta;
  }> {
    let params = new HttpParams();
    if (query.search?.trim()) params = params.set('search', query.search.trim());
    if (query.warehouseId?.trim()) params = params.set('warehouseId', query.warehouseId.trim());
    if (query.movementType && query.movementType !== 'all') {
      params = params.set('movementType', query.movementType);
    }
    if (query.dateFrom) params = params.set('dateFrom', query.dateFrom);
    if (query.dateTo) params = params.set('dateTo', query.dateTo);
    if (query.page) params = params.set('page', String(query.page));
    if (query.limit) params = params.set('limit', String(query.limit));

    return this.http
      .get<
        ApiSuccessResponse<{
          readonly movements: readonly InventoryMovementRecord[];
          readonly pagination: PaginationMeta;
        }>
      >(`${this.inventoryUrl}/movements`, { params, withCredentials: true })
      .pipe(map((res) => res.data));
  }

  public exportMovementsCsv(query: {
    readonly search?: string;
    readonly warehouseId?: string;
    readonly movementType?: 'all' | InventoryMovementType;
    readonly dateFrom?: string;
    readonly dateTo?: string;
  }): Observable<Blob> {
    let params = new HttpParams();
    if (query.search?.trim()) params = params.set('search', query.search.trim());
    if (query.warehouseId?.trim()) params = params.set('warehouseId', query.warehouseId.trim());
    if (query.movementType && query.movementType !== 'all') {
      params = params.set('movementType', query.movementType);
    }
    if (query.dateFrom) params = params.set('dateFrom', query.dateFrom);
    if (query.dateTo) params = params.set('dateTo', query.dateTo);

    return this.http.get(`${this.inventoryUrl}/movements/export`, {
      params,
      responseType: 'blob',
      withCredentials: true,
    });
  }

  public listTransfers(query: {
    readonly status?: 'all' | StockTransferStatus;
    readonly warehouseId?: string;
    readonly page?: number;
    readonly limit?: number;
  }): Observable<{
    readonly transfers: readonly StockTransferRecord[];
    readonly pagination: PaginationMeta;
  }> {
    let params = new HttpParams();
    if (query.status && query.status !== 'all') params = params.set('status', query.status);
    if (query.warehouseId?.trim()) params = params.set('warehouseId', query.warehouseId.trim());
    if (query.page) params = params.set('page', String(query.page));
    if (query.limit) params = params.set('limit', String(query.limit));

    return this.http
      .get<
        ApiSuccessResponse<{
          readonly transfers: readonly StockTransferRecord[];
          readonly pagination: PaginationMeta;
        }>
      >(`${this.inventoryUrl}/transfers`, { params, withCredentials: true })
      .pipe(map((res) => res.data));
  }

  public createTransfer(payload: {
    readonly sourceWarehouseId: string;
    readonly destinationWarehouseId: string;
    readonly items: readonly {
      readonly productId: string;
      readonly variantSku?: string | null;
      readonly quantity: number;
    }[];
    readonly notes?: string;
    readonly status?: 'draft' | 'initiated';
    readonly idempotencyKey?: string;
  }): Observable<StockTransferRecord> {
    return this.http
      .post<ApiSuccessResponse<{ readonly transfer: StockTransferRecord }>>(
        `${this.inventoryUrl}/transfers`,
        payload,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.transfer));
  }

  public transitionTransfer(
    transferId: string,
    action: 'initiate' | 'dispatch' | 'complete' | 'cancel',
    reason = '',
  ): Observable<StockTransferRecord> {
    return this.http
      .post<ApiSuccessResponse<{ readonly transfer: StockTransferRecord }>>(
        `${this.inventoryUrl}/transfers/${transferId}/${action}`,
        action === 'cancel' ? { reason } : {},
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.transfer));
  }

  public listWarehouses(
    status: 'all' | 'active' | 'inactive' = 'all',
  ): Observable<readonly AdminWarehouse[]> {
    let params = new HttpParams();
    if (status !== 'all') params = params.set('status', status);
    return this.http
      .get<ApiSuccessResponse<{ readonly warehouses: readonly AdminWarehouse[] }>>(
        this.warehousesUrl,
        { params, withCredentials: true },
      )
      .pipe(map((res) => res.data.warehouses));
  }

  public createWarehouse(payload: WarehouseWritePayload): Observable<AdminWarehouse> {
    return this.http
      .post<ApiSuccessResponse<{ readonly warehouse: AdminWarehouse }>>(
        this.warehousesUrl,
        payload,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.warehouse));
  }

  public updateWarehouse(
    warehouseId: string,
    payload: Partial<WarehouseWritePayload>,
  ): Observable<AdminWarehouse> {
    return this.http
      .patch<ApiSuccessResponse<{ readonly warehouse: AdminWarehouse }>>(
        `${this.warehousesUrl}/${warehouseId}`,
        payload,
        { withCredentials: true },
      )
      .pipe(map((res) => res.data.warehouse));
  }

  public removeWarehouse(
    warehouseId: string,
    mode: 'deactivate' | 'delete',
  ): Observable<{ readonly warehouseId: string; readonly mode: 'deactivate' | 'delete' }> {
    const params = new HttpParams().set('mode', mode);
    return this.http
      .delete<
        ApiSuccessResponse<{ readonly warehouseId: string; readonly mode: 'deactivate' | 'delete' }>
      >(`${this.warehousesUrl}/${warehouseId}`, { params, withCredentials: true })
      .pipe(map((res) => res.data));
  }
}
