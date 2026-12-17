import { computed, Injectable, signal } from '@angular/core';
import type { PaginationMeta } from '../../../core/models/catalog.model';
import type { PaymentInitiationResponseDto, PublicPaymentDto } from '../models/payment.models';

@Injectable({ providedIn: 'root' })
export class PaymentStateService {
  private readonly initiationSignal = signal<PaymentInitiationResponseDto | null>(null);
  private readonly currentPaymentSignal = signal<PublicPaymentDto | null>(null);
  private readonly historySignal = signal<readonly PublicPaymentDto[]>([]);
  private readonly historyPaginationSignal = signal<PaginationMeta | null>(null);
  private readonly loadingSignal = signal<boolean>(false);
  private readonly processingSignal = signal<boolean>(false);
  private readonly errorSignal = signal<string | null>(null);

  public readonly initiation = this.initiationSignal.asReadonly();
  public readonly currentPayment = this.currentPaymentSignal.asReadonly();
  public readonly historyItems = this.historySignal.asReadonly();
  public readonly historyPagination = this.historyPaginationSignal.asReadonly();
  public readonly isLoading = this.loadingSignal.asReadonly();
  public readonly isProcessing = this.processingSignal.asReadonly();
  public readonly errorMessage = this.errorSignal.asReadonly();
  public readonly isCompleted = computed(() => {
    const status = this.currentPaymentSignal()?.status;
    return status === 'captured' || status === 'authorized';
  });

  public setInitiation(data: PaymentInitiationResponseDto): void {
    this.initiationSignal.set(data);
    this.currentPaymentSignal.set(data.payment);
    this.errorSignal.set(null);
  }

  public setCurrentPayment(payment: PublicPaymentDto): void {
    this.currentPaymentSignal.set(payment);
    this.errorSignal.set(null);
  }

  public setHistory(items: readonly PublicPaymentDto[], pagination: PaginationMeta): void {
    this.historySignal.set(items);
    this.historyPaginationSignal.set(pagination);
  }

  public setLoading(loading: boolean): void {
    this.loadingSignal.set(loading);
  }

  public setProcessing(processing: boolean): void {
    this.processingSignal.set(processing);
  }

  public setError(message: string | null): void {
    this.errorSignal.set(message);
  }

  public resetActive(): void {
    this.initiationSignal.set(null);
    this.currentPaymentSignal.set(null);
    this.errorSignal.set(null);
  }
}
