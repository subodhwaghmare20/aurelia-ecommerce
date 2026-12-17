import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { HasPermissionDirective } from '../../../../core/authorization/directives/has-permission.directive';
import type { Permission } from '../../../../core/authorization/models/authorization.models';

interface SubnavItem {
  readonly label: string;
  readonly route: string;
  readonly exact: boolean;
  readonly permissions: readonly Permission[];
}

const SUBNAV_ITEMS: readonly SubnavItem[] = [
  {
    label: 'Overview',
    route: '/admin/inventory',
    exact: true,
    permissions: ['inventory:read', 'inventory:manage'],
  },
  {
    label: 'Receive Stock',
    route: '/admin/inventory/receive',
    exact: false,
    permissions: ['inventory:receive', 'inventory:update', 'inventory:manage'],
  },
  {
    label: 'Adjustments',
    route: '/admin/inventory/adjustments',
    exact: false,
    permissions: ['inventory:adjust', 'stock:adjust', 'inventory:manage'],
  },
  {
    label: 'Transfers',
    route: '/admin/inventory/transfers',
    exact: false,
    permissions: ['inventory:transfer', 'inventory:read', 'inventory:manage'],
  },
  {
    label: 'Low Stock Alerts',
    route: '/admin/inventory/low-stock',
    exact: false,
    permissions: ['inventory:read', 'inventory:manage'],
  },
  {
    label: 'Movement Ledger',
    route: '/admin/inventory/movements',
    exact: false,
    permissions: ['inventory_movements:read', 'inventory:read', 'inventory:manage'],
  },
  {
    label: 'Warehouses',
    route: '/admin/inventory/warehouses',
    exact: false,
    permissions: ['warehouses:read', 'inventory:read', 'inventory:manage'],
  },
];

@Component({
  selector: 'app-inventory-subnav',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, HasPermissionDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav class="admin-subnav" aria-label="Inventory operations navigation">
      @for (item of items; track item.route) {
        <a
          *appHasPermission="item.permissions; mode: 'any'"
          [routerLink]="item.route"
          routerLinkActive="is-active"
          [routerLinkActiveOptions]="{ exact: item.exact }"
          class="admin-subnav__link"
        >
          {{ item.label }}
        </a>
      }
    </nav>
  `,
})
export class InventorySubnavComponent {
  protected readonly items = SUBNAV_ITEMS;
}
