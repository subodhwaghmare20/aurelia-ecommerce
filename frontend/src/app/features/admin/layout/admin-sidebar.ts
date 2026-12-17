import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { HasPermissionDirective } from '../../../core/authorization/directives/has-permission.directive';
import type { Permission } from '../../../core/authorization/models/authorization.models';

interface AdminNavItem {
  readonly label: string;
  readonly route: string;
  readonly permissions: readonly Permission[];
  readonly icon:
    | 'dashboard'
    | 'analytics'
    | 'reports'
    | 'products'
    | 'categories'
    | 'brands'
    | 'inventory'
    | 'warehouses'
    | 'orders'
    | 'shipments'
    | 'coupons'
    | 'promotions'
    | 'support'
    | 'returns'
    | 'cancellations'
    | 'refunds'
    | 'notifications'
    | 'security';
}

const ACTIVE_NAV_ITEMS: readonly AdminNavItem[] = [
  {
    label: 'Dashboard',
    route: '/admin/dashboard',
    permissions: ['dashboard:read'],
    icon: 'dashboard',
  },
  {
    label: 'Orders',
    route: '/admin/orders',
    permissions: ['orders.admin.read', 'orders:read', 'orders:manage'],
    icon: 'orders',
  },
  {
    label: 'Shipments',
    route: '/admin/shipments',
    permissions: ['shipments.read', 'shipments:manage'],
    icon: 'shipments',
  },
  {
    label: 'Products',
    route: '/admin/products',
    permissions: ['products:read', 'products:manage'],
    icon: 'products',
  },
  {
    label: 'Categories',
    route: '/admin/categories',
    permissions: ['categories:read', 'categories:manage'],
    icon: 'categories',
  },
  {
    label: 'Brands',
    route: '/admin/brands',
    permissions: ['brands:read', 'brands:manage'],
    icon: 'brands',
  },
  {
    label: 'Coupons',
    route: '/admin/coupons',
    permissions: ['coupons:read', 'coupons:manage'],
    icon: 'coupons',
  },
  {
    label: 'Promotions',
    route: '/admin/promotions',
    permissions: ['promotions:read', 'promotions:manage'],
    icon: 'promotions',
  },
  {
    label: 'Support Desk',
    route: '/admin/support',
    permissions: ['support:read', 'support:manage'],
    icon: 'support',
  },
  {
    label: 'Returns',
    route: '/admin/returns',
    permissions: ['returns:review', 'returns:manage', 'returns:inspect'],
    icon: 'returns',
  },
  {
    label: 'Cancellations',
    route: '/admin/cancellations',
    permissions: ['cancellations:read', 'cancellations:review', 'orders:manage'],
    icon: 'cancellations',
  },
  {
    label: 'Refunds',
    route: '/admin/refunds',
    permissions: ['refunds:read', 'refunds:review', 'payments:read'],
    icon: 'refunds',
  },
  {
    label: 'Inventory',
    route: '/admin/inventory',
    permissions: ['inventory:read', 'inventory:manage'],
    icon: 'inventory',
  },
  {
    label: 'Warehouses',
    route: '/admin/inventory/warehouses',
    permissions: ['warehouses:read', 'inventory:read', 'inventory:manage'],
    icon: 'warehouses',
  },
  {
    label: 'Analytics',
    route: '/admin/analytics',
    permissions: ['analytics:read'],
    icon: 'analytics',
  },
  {
    label: 'Notifications',
    route: '/admin/notifications',
    permissions: ['notifications:read'],
    icon: 'notifications',
  },
  {
    label: 'Security & Audit',
    route: '/admin/security',
    permissions: ['security:events:read', 'audit-logs:read'],
    icon: 'security',
  },
  {
    label: 'Reports',
    route: '/admin/reports',
    permissions: ['reports:read'],
    icon: 'reports',
  },
];

const UPCOMING_MODULES: readonly string[] = ['System Settings'];

@Component({
  selector: 'app-admin-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, HasPermissionDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <aside class="admin-sidebar" [class.is-open]="isOpen()" aria-label="Admin sidebar navigation">
      <div class="admin-sidebar__brand">
        <a routerLink="/admin/dashboard" class="admin-sidebar__logo" (click)="navigate.emit()">
          <span class="admin-sidebar__logo-badge">AC</span>
          <div>
            <span class="admin-sidebar__brand-name">Aurelia Admin</span>
            <span class="admin-sidebar__brand-sub">Commerce Control</span>
          </div>
        </a>
        <button
          type="button"
          class="admin-sidebar__close"
          aria-label="Close sidebar"
          (click)="closeRequested.emit()"
        >
          ✕
        </button>
      </div>

      <nav class="admin-sidebar__nav">
        <p class="admin-sidebar__section-title">Intelligence & Operations</p>
        <ul class="admin-sidebar__list">
          @for (item of navItems; track item.route) {
            <li *appHasPermission="item.permissions; mode: 'any'">
              <a
                [routerLink]="item.route"
                routerLinkActive="is-active"
                class="admin-sidebar__link"
                (click)="navigate.emit()"
              >
                <span class="admin-sidebar__icon" aria-hidden="true">
                  @switch (item.icon) {
                    @case ('dashboard') {
                      ◫
                    }
                    @case ('products') {
                      ◧
                    }
                    @case ('categories') {
                      ▤
                    }
                    @case ('brands') {
                      ◈
                    }
                    @case ('inventory') {
                      ▥
                    }
                    @case ('warehouses') {
                      ⌂
                    }
                    @case ('orders') {
                      ⊞
                    }
                    @case ('shipments') {
                      ✈
                    }
                    @case ('coupons') {
                      %
                    }
                    @case ('promotions') {
                      ★
                    }
                    @case ('support') {
                      ✉
                    }
                    @case ('returns') {
                      ↩
                    }
                    @case ('cancellations') {
                      ⊘
                    }
                    @case ('refunds') {
                      ₹
                    }
                    @case ('analytics') {
                      ◔
                    }
                    @case ('reports') {
                      ⎙
                    }
                    @case ('notifications') {
                      🔔
                    }
                    @case ('security') {
                      🛡
                    }
                  }
                </span>
                <span>{{ item.label }}</span>
              </a>
            </li>
          }
        </ul>

        <p class="admin-sidebar__section-title admin-sidebar__section-title--muted">
          Management Suites (Planned)
        </p>
        <ul class="admin-sidebar__list" aria-label="Unavailable future admin modules">
          @for (mod of upcomingModules; track mod) {
            <li>
              <span
                class="admin-sidebar__link is-disabled"
                aria-disabled="true"
                title="Planned for upcoming modules"
              >
                <span>{{ mod }}</span>
                <span class="admin-sidebar__soon-pill">Soon</span>
              </span>
            </li>
          }
        </ul>
      </nav>

      <div class="admin-sidebar__footer">
        <a routerLink="/" class="admin-sidebar__store-link" (click)="navigate.emit()">
          ← Back to Storefront
        </a>
      </div>
    </aside>
  `,
})
export class AdminSidebarComponent {
  public readonly isOpen = input<boolean>(false);
  public readonly closeRequested = output<void>();
  public readonly navigate = output<void>();

  protected readonly navItems = ACTIVE_NAV_ITEMS;
  protected readonly upcomingModules = UPCOMING_MODULES;
}
