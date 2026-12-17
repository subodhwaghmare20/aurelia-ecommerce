import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal, type OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import type { ApiErrorResponse } from '../../../../../core/models/api-response.model';
import { PlatformService } from '../../../../../core/services/platform.service';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import { AdminSupportReturnsService } from '../../services/admin-support-returns.service';

@Component({
  selector: 'app-admin-return-detail-page',
  standalone: true,
  imports: [RouterLink, DatePipe, CurrencyPipe, FormsModule, AdminLayoutComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout sectionTitle="Returns Management" pageTitle="Return Inspection & Processing">
      <div style="margin-bottom: 1rem">
        <a routerLink="/admin/returns" class="adm-btn adm-btn--ghost">← Back to Returns Queue</a>
      </div>

      @if (error(); as err) {
        <div class="adm-alert adm-alert--danger" role="alert" style="margin-bottom: 1rem">
          {{ err }}
        </div>
      }

      @if (adminService.currentReturn(); as ret) {
        <div class="adm-card" style="margin-bottom: 1.25rem">
          <div style="display: flex; flex-wrap: wrap; justify-content: space-between; gap: 1rem">
            <div>
              <p style="margin: 0; font-size: 0.85rem; color: #64748b">
                <code>{{ ret.returnNumber }}</code> · Order
                <a [routerLink]="['/admin/orders', ret.orderId]">{{ ret.orderNumber }}</a> ·
                Customer: <strong>{{ ret.customer.name }}</strong> ({{ ret.customer.email }})
              </p>
              <h2 style="margin: 0.25rem 0">{{ ret.reasonLabel }} ({{ ret.productCondition }})</h2>
              <p style="margin: 0; color: #475569">{{ ret.detailedExplanation }}</p>
            </div>
            <div style="display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center">
              <span class="adm-badge">{{ ret.status.replace('_', ' ') }}</span>
              <strong
                >Est. Refund:
                {{ ret.estimatedRefundAmount | currency: 'INR' : 'symbol' : '1.2-2' }}</strong
              >
            </div>
          </div>

          @if (ret.evidenceAttachments.length > 0) {
            <div style="margin-top: 0.85rem">
              <strong>Customer Evidence:</strong>
              @for (att of ret.evidenceAttachments; track att.id) {
                <a
                  [href]="att.accessUrl"
                  target="_blank"
                  rel="noopener noreferrer"
                  style="margin-left: 0.75rem"
                >
                  {{ att.fileName }}
                </a>
              }
            </div>
          }
        </div>

        <div
          style="display: grid; grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 1.25rem"
        >
          <div class="adm-card">
            <h3 style="margin-top: 0">Decision, Logistics & Refund</h3>

            @if (ret.status === 'requested' || ret.status === 'under_review') {
              <div style="display: grid; gap: 0.65rem; margin-bottom: 1rem">
                <button
                  type="button"
                  class="adm-btn adm-btn--primary"
                  [disabled]="adminService.submitting()"
                  (click)="onApprove(ret.id)"
                >
                  Approve Return Request
                </button>
                <div style="display: flex; gap: 0.5rem">
                  <input
                    type="text"
                    class="adm-input"
                    placeholder="Mandatory rejection reason..."
                    [ngModel]="rejectionReason()"
                    (ngModelChange)="rejectionReason.set($event)"
                  />
                  <button
                    type="button"
                    class="adm-btn adm-btn--danger"
                    [disabled]="adminService.submitting()"
                    (click)="onReject(ret.id)"
                  >
                    Reject
                  </button>
                </div>
              </div>
            }

            <div style="display: flex; flex-wrap: wrap; gap: 0.5rem; margin-bottom: 1rem">
              @if (ret.status === 'approved') {
                <button
                  type="button"
                  class="adm-btn adm-btn--ghost"
                  (click)="onTransition(ret.id, 'pickup_scheduled')"
                >
                  Schedule Pickup
                </button>
                <button
                  type="button"
                  class="adm-btn adm-btn--ghost"
                  (click)="onTransition(ret.id, 'received')"
                >
                  Mark Received
                </button>
              }
              @if (ret.status === 'pickup_scheduled') {
                <button
                  type="button"
                  class="adm-btn adm-btn--ghost"
                  (click)="onTransition(ret.id, 'in_transit')"
                >
                  Mark In Transit
                </button>
                <button
                  type="button"
                  class="adm-btn adm-btn--ghost"
                  (click)="onTransition(ret.id, 'received')"
                >
                  Mark Received
                </button>
              }
              @if (ret.status === 'in_transit') {
                <button
                  type="button"
                  class="adm-btn adm-btn--ghost"
                  (click)="onTransition(ret.id, 'received')"
                >
                  Mark Received
                </button>
              }
              @if (
                (ret.status === 'approved' || ret.status === 'inspection_passed') &&
                !ret.refundReference
              ) {
                <button
                  type="button"
                  class="adm-btn adm-btn--primary"
                  [disabled]="adminService.submitting()"
                  (click)="onInitiateRefund(ret.orderId, ret.id, ret.returnNumber)"
                >
                  Initiate Backend Refund
                </button>
              }
            </div>

            <h4 style="margin: 0.75rem 0 0.5rem">Items Returned</h4>
            @for (item of ret.items; track item.orderItemId) {
              <div style="padding: 0.5rem 0; border-bottom: 1px solid #f1f5f9">
                <strong>{{ item.productName }}</strong> ({{ item.sku }}) — Qty:
                {{ item.requestedQuantity }} ·
                {{ item.refundableAmount | currency: 'INR' : 'symbol' : '1.2-2' }}
              </div>
            }
          </div>

          <div class="adm-card">
            <h3 style="margin-top: 0">Warehouse Inspection</h3>
            @if (ret.status === 'received' || ret.status === 'inspection_pending') {
              <form
                (ngSubmit)="onSubmitInspection(ret.id, ret)"
                style="display: grid; gap: 0.75rem"
              >
                <select
                  class="adm-input"
                  [ngModel]="inspectionResult()"
                  name="overallResult"
                  (ngModelChange)="inspectionResult.set($event)"
                >
                  <option value="passed">Inspection Passed (Restock Eligible)</option>
                  <option value="partial">Partial Pass</option>
                  <option value="failed">Inspection Failed (Do Not Restock)</option>
                </select>
                <label style="display: flex; align-items: center; gap: 0.5rem">
                  <input
                    type="checkbox"
                    [ngModel]="restockOnPass()"
                    name="restockOnPass"
                    (ngModelChange)="restockOnPass.set($event)"
                  />
                  Restock verified sellable items into inventory
                </label>
                <textarea
                  rows="3"
                  class="adm-input"
                  placeholder="Inspection notes and physical condition..."
                  [ngModel]="inspectionNotes()"
                  name="inspectionNotes"
                  (ngModelChange)="inspectionNotes.set($event)"
                ></textarea>
                <button
                  type="submit"
                  class="adm-btn adm-btn--primary"
                  [disabled]="adminService.submitting()"
                >
                  Save Inspection Result
                </button>
              </form>
            } @else if (ret.inspection; as insp) {
              <p style="margin: 0">
                <strong>Result:</strong> {{ insp.overallResult }} · Inspected by
                {{ insp.inspectedByName }} on {{ insp.inspectedAt | date: 'medium' }}
              </p>
              <p style="margin: 0.35rem 0">{{ insp.notes }}</p>
              <p style="margin: 0; font-size: 0.85rem; color: #64748b">
                Inventory Restocked: {{ insp.inventoryRestocked ? 'Yes' : 'No' }}
              </p>
            } @else {
              <p style="color: #64748b">Inspection unlocks once return reaches Received status.</p>
            }

            <h3 style="margin-top: 1.25rem">Status History & Internal Notes</h3>
            <ul
              style="list-style: none; padding: 0; margin: 0 0 0.75rem; display: grid; gap: 0.45rem"
            >
              @for (evt of ret.statusHistory; track $index) {
                <li
                  style="font-size: 0.84rem; padding: 0.45rem 0.65rem; background: #f8fafc; border-radius: 6px"
                >
                  <strong>{{ evt.newStatus }}</strong> · {{ evt.occurredAt | date: 'short' }} —
                  {{ evt.reason }}
                </li>
              }
            </ul>

            <form (ngSubmit)="onAddNote(ret.id)" style="display: flex; gap: 0.5rem">
              <input
                type="text"
                class="adm-input"
                placeholder="Add private internal note..."
                [ngModel]="internalNoteText()"
                name="internalNoteText"
                (ngModelChange)="internalNoteText.set($event)"
              />
              <button type="submit" class="adm-btn adm-btn--ghost">Add Note</button>
            </form>
          </div>
        </div>
      }
    </app-admin-layout>
  `,
})
export class AdminReturnDetailPage implements OnInit {
  protected readonly adminService = inject(AdminSupportReturnsService);
  private readonly route = inject(ActivatedRoute);
  private readonly platformService = inject(PlatformService);

  protected readonly rejectionReason = signal('');
  protected readonly inspectionResult = signal<'passed' | 'failed' | 'partial'>('passed');
  protected readonly restockOnPass = signal(true);
  protected readonly inspectionNotes = signal('');
  protected readonly internalNoteText = signal('');
  protected readonly error = signal<string | null>(null);

  public ngOnInit(): void {
    const returnId = this.route.snapshot?.paramMap?.get('returnId') ?? '';
    if (this.platformService.isBrowser && returnId) {
      this.adminService.getAdminReturnDetail(returnId).subscribe({
        error: () => this.error.set('Return request not found.'),
      });
    }
  }

  protected onApprove(returnId: string): void {
    this.error.set(null);
    this.adminService.approveReturn(returnId).subscribe({ error: (e) => this.handleError(e) });
  }

  protected onReject(returnId: string): void {
    const reason = this.rejectionReason().trim();
    if (reason.length < 5) {
      this.error.set('Rejection reason must be at least 5 characters.');
      return;
    }
    this.error.set(null);
    this.adminService
      .rejectReturn(returnId, reason)
      .subscribe({ error: (e) => this.handleError(e) });
  }

  protected onTransition(returnId: string, status: string): void {
    this.error.set(null);
    this.adminService.updateReturnStatus(returnId, { status }).subscribe({
      error: (e) => this.handleError(e),
    });
  }

  protected onSubmitInspection(
    returnId: string,
    ret: NonNullable<ReturnType<AdminSupportReturnsService['currentReturn']>>,
  ): void {
    this.error.set(null);
    const passed = this.inspectionResult() !== 'failed';
    const restockable = passed && this.restockOnPass();
    this.adminService
      .recordInspection(returnId, {
        overallResult: this.inspectionResult(),
        notes: this.inspectionNotes().trim(),
        itemResults: ret.items.map((item) => ({
          orderItemId: item.orderItemId,
          quantityReceived: item.requestedQuantity,
          condition: passed ? 'good' : 'damaged',
          passed,
          restockable,
          restockQuantity: restockable ? item.requestedQuantity : 0,
          notes: this.inspectionNotes().trim(),
        })),
      })
      .subscribe({ error: (e) => this.handleError(e) });
  }

  protected onInitiateRefund(orderId: string, returnId: string, returnNumber: string): void {
    this.error.set(null);
    this.adminService
      .initiateRefund({
        orderId,
        returnRequestId: returnId,
        reason: `Refund for approved return ${returnNumber}`,
        idempotencyKey: `refund:return:${returnId}`,
      })
      .subscribe({
        next: () => {
          this.adminService.getAdminReturnDetail(returnId).subscribe({ error: () => undefined });
        },
        error: (e) => this.handleError(e),
      });
  }

  protected onAddNote(returnId: string): void {
    const note = this.internalNoteText().trim();
    if (note.length < 2) return;
    this.adminService.addReturnNote(returnId, note).subscribe({
      next: () => this.internalNoteText.set(''),
      error: (e) => this.handleError(e),
    });
  }

  private handleError(err: unknown): void {
    const body =
      err instanceof HttpErrorResponse ? (err.error as Partial<ApiErrorResponse>) : undefined;
    this.error.set(body?.message || 'Unable to update return request.');
  }
}
