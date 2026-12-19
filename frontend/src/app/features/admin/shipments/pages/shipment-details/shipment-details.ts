import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { HasPermissionDirective } from '../../../../../core/authorization/directives/has-permission.directive';
import { AdminLayoutComponent } from '../../../layout/admin-layout';
import { AdminPackageDetailsComponent } from '../../components/package-details/package-details';
import { AdminShipmentStatusComponent } from '../../components/shipment-status/shipment-status';
import { AdminShipmentTimelineComponent } from '../../components/shipment-timeline/shipment-timeline';
import { AdminTrackingEventsComponent } from '../../components/tracking-events/tracking-events';
import type {
  AdminShipment,
  ShipmentStatus,
  ShipmentTrackingEventCode,
} from '../../models/admin-shipments.model';
import { AdminShipmentsService } from '../../services/admin-shipments.service';

@Component({
  selector: 'app-admin-shipment-details-page',
  standalone: true,
  imports: [
    DatePipe,
    RouterLink,
    ReactiveFormsModule,
    AdminLayoutComponent,
    HasPermissionDirective,
    AdminPackageDetailsComponent,
    AdminShipmentStatusComponent,
    AdminTrackingEventsComponent,
    AdminShipmentTimelineComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-admin-layout
      sectionTitle="Shipments"
      pageTitle="Shipment Details &amp; Tracking"
      pageSubtitle="Inspect package allocation, carrier references, status transitions, and append-only tracking checkpoints."
    >
      <div class="admin-toolbar">
        <div class="admin-row-actions">
          <a routerLink="/admin/shipments" class="admin-btn admin-btn--secondary"
            >← All Shipments</a
          >
          @if (shipment(); as s) {
            <a [routerLink]="['/admin/orders', s.orderId]" class="admin-btn admin-btn--secondary">
              View Order {{ s.orderNumber }}
            </a>
          }
        </div>
      </div>

      @if (feedback(); as msg) {
        <div class="admin-alert admin-alert--success" role="status">{{ msg }}</div>
      }
      @if (error(); as err) {
        <div class="admin-alert admin-alert--error" role="alert">{{ err }}</div>
      }

      @if (loading() && !shipment()) {
        <section class="admin-panel"><p class="admin-muted">Loading shipment…</p></section>
      } @else if (shipment(); as s) {
        <section class="admin-panel">
          <div class="admin-toolbar" style="margin-bottom: 0">
            <div>
              <h2 style="margin: 0">
                Shipment <code>{{ s.shipmentNumber }}</code>
              </h2>
              <p class="admin-muted admin-text-xs">
                Order <code>{{ s.orderNumber }}</code> · Customer: {{ s.customerName }} ({{
                  s.customerEmail
                }}) · Created {{ s.createdAt | date: 'medium' }}
              </p>
            </div>
            <div class="admin-row-actions">
              <span class="admin-badge">{{ s.status }}</span>
              <span class="admin-badge admin-badge--info">
                {{ s.isManualCarrier ? 'Manual Dispatch' : 'Webhook Carrier' }}
              </span>
            </div>
          </div>
        </section>

        <section
          *appHasPermission="['shipments.update', 'shipments:manage']; mode: 'any'"
          class="admin-panel"
        >
          <h3>Carrier &amp; Tracking Metadata</h3>
          <form [formGroup]="metaForm" (ngSubmit)="onUpdateMeta()" class="admin-form-grid">
            <label class="admin-field">
              <span>Carrier Name</span>
              <input type="text" class="admin-input" formControlName="carrierName" />
            </label>
            <label class="admin-field">
              <span>Carrier Service</span>
              <input type="text" class="admin-input" formControlName="carrierService" />
            </label>
            <label class="admin-field">
              <span>Tracking Number</span>
              <input type="text" class="admin-input" formControlName="trackingNumber" />
            </label>
            <label class="admin-field">
              <span>Tracking URL</span>
              <input
                type="url"
                class="admin-input"
                formControlName="trackingUrl"
                placeholder="https://…"
              />
            </label>
            <div class="admin-field admin-field--end">
              <button type="submit" class="admin-btn admin-btn--secondary" [disabled]="saving()">
                Save Carrier Info
              </button>
            </div>
          </form>
        </section>

        <app-admin-package-details [shipment]="s" />

        <app-admin-shipment-status
          *appHasPermission="
            ['shipments.update', 'shipments.cancel', 'shipments:manage'];
            mode: 'any'
          "
          [currentStatus]="s.status"
          [saving]="saving()"
          (statusChanged)="onStatusChange($event)"
        />

        <app-admin-tracking-events-form
          *appHasPermission="['shipments.tracking.update', 'shipments:manage']; mode: 'any'"
          [saving]="saving()"
          (eventSubmitted)="onAddTrackingEvent($event)"
        />

        <app-admin-shipment-timeline [events]="s.trackingEvents" />
      }
    </app-admin-layout>
  `,
})
export class AdminShipmentDetailsPage implements OnInit {
  private readonly shipmentsService = inject(AdminShipmentsService);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(FormBuilder);

  protected readonly shipment = signal<AdminShipment | null>(null);
  protected readonly loading = signal(false);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly feedback = signal<string | null>(null);

  protected readonly metaForm = this.fb.nonNullable.group({
    carrierName: [''],
    carrierService: [''],
    trackingNumber: [''],
    trackingUrl: [''],
  });

  public ngOnInit(): void {
    const shipmentId = this.route.snapshot.paramMap.get('shipmentId') ?? '';
    if (!shipmentId) return;
    this.loading.set(true);
    this.shipmentsService.getShipmentById(shipmentId).subscribe({
      next: (s) => {
        this.applyLoaded(s);
        this.loading.set(false);
      },
      error: (err) => {
        this.error.set(err?.error?.message ?? 'Failed loading shipment.');
        this.loading.set(false);
      },
    });
  }

  protected onUpdateMeta(): void {
    const id = this.shipment()?.id;
    if (!id) return;
    this.saving.set(true);
    this.error.set(null);
    const raw = this.metaForm.getRawValue();
    this.shipmentsService
      .updateShipment(id, {
        carrierName: raw.carrierName.trim(),
        carrierService: raw.carrierService.trim(),
        trackingNumber: raw.trackingNumber.trim() || null,
        trackingUrl: raw.trackingUrl.trim() || null,
      })
      .subscribe({
        next: (s) => {
          this.applyLoaded(s);
          this.saving.set(false);
          this.feedback.set('Carrier & tracking details updated.');
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(err?.error?.message ?? 'Failed updating shipment metadata.');
        },
      });
  }

  protected onStatusChange(event: {
    readonly status: ShipmentStatus;
    readonly reason: string;
    readonly location: string;
  }): void {
    const id = this.shipment()?.id;
    if (!id) return;
    this.saving.set(true);
    this.error.set(null);
    this.shipmentsService.updateShipmentStatus(id, event).subscribe({
      next: (s) => {
        this.applyLoaded(s);
        this.saving.set(false);
        this.feedback.set(`Shipment status updated to ${s.status}.`);
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.message ?? 'Invalid shipment status transition.');
      },
    });
  }

  protected onAddTrackingEvent(event: {
    readonly eventCode: ShipmentTrackingEventCode;
    readonly description: string;
    readonly location: string;
  }): void {
    const id = this.shipment()?.id;
    if (!id) return;
    this.saving.set(true);
    this.error.set(null);
    this.shipmentsService.addTrackingEvent(id, event).subscribe({
      next: (s) => {
        this.applyLoaded(s);
        this.saving.set(false);
        this.feedback.set('Tracking checkpoint appended.');
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.message ?? 'Failed appending tracking event.');
      },
    });
  }

  private applyLoaded(s: AdminShipment): void {
    this.shipment.set(s);
    this.metaForm.patchValue({
      carrierName: s.carrierName,
      carrierService: s.carrierService,
      trackingNumber: s.trackingNumber ?? '',
      trackingUrl: s.trackingUrl ?? '',
    });
  }
}
