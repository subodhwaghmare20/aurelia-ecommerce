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

interface AdminNavGroup {
  readonly title: string;
  readonly items: readonly AdminNavItem[];
}

const ACTIVE_NAV_GROUPS: readonly AdminNavGroup[] = [
  {
    title: 'Intelligence',
    items: [
      {
        label: 'Dashboard',
        route: '/admin/dashboard',
        permissions: ['dashboard:read'],
        icon: 'dashboard',
      },
      {
        label: 'Analytics',
        route: '/admin/analytics',
        permissions: ['analytics:read'],
        icon: 'analytics',
      },
      {
        label: 'Reports',
        route: '/admin/reports',
        permissions: ['reports:read'],
        icon: 'reports',
      },
    ],
  },
  {
    title: 'Catalog',
    items: [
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
    ],
  },
  {
    title: 'Orders & Stock',
    items: [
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
    ],
  },
  {
    title: 'Growth',
    items: [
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
    ],
  },
  {
    title: 'Support & Refunds',
    items: [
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
    ],
  },
  {
    title: 'Governance',
    items: [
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
    ],
  },
];

const UPCOMING_MODULES: readonly string[] = ['System Settings'];

@Component({
  selector: 'app-admin-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive, HasPermissionDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <aside
      class="admin-sidebar"
      [class.is-open]="isOpen()"
      [class.is-collapsed]="isCollapsed()"
      aria-label="Admin sidebar navigation"
    >
      <div class="admin-sidebar__brand">
        <a routerLink="/admin/dashboard" class="admin-sidebar__logo" (click)="navigate.emit()">
          <span class="admin-sidebar__logo-badge">AC</span>
          <div class="admin-sidebar__brand-text">
            <span class="admin-sidebar__brand-name">Aurelia Admin</span>
            <span class="admin-sidebar__brand-sub">Commerce Control</span>
          </div>
        </a>
        <button
          type="button"
          class="admin-sidebar__collapse-btn"
          [attr.aria-label]="isCollapsed() ? 'Expand sidebar' : 'Collapse sidebar'"
          [attr.title]="isCollapsed() ? 'Expand sidebar' : 'Collapse sidebar'"
          (click)="toggleCollapse.emit()"
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            @if (isCollapsed()) {
              <polyline points="9 18 15 12 9 6" />
            } @else {
              <polyline points="15 18 9 12 15 6" />
            }
          </svg>
        </button>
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
        @for (group of navGroups; track group.title) {
          <div class="admin-sidebar__group">
            <p class="admin-sidebar__section-title">{{ group.title }}</p>
            <ul class="admin-sidebar__list">
              @for (item of group.items; track item.route) {
                <li *appHasPermission="item.permissions; mode: 'any'">
                  <a
                    [routerLink]="item.route"
                    routerLinkActive="is-active"
                    class="admin-sidebar__link"
                    [attr.title]="isCollapsed() ? item.label : null"
                    [attr.aria-label]="item.label"
                    (click)="navigate.emit()"
                  >
                    <span class="admin-sidebar__icon" aria-hidden="true">
                      @switch (item.icon) {
                        @case ('dashboard') {
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="1.8"
                          >
                            <rect x="3" y="3" width="7" height="9" rx="1" />
                            <rect x="14" y="3" width="7" height="5" rx="1" />
                            <rect x="14" y="12" width="7" height="9" rx="1" />
                            <rect x="3" y="16" width="7" height="5" rx="1" />
                          </svg>
                        }
                        @case ('analytics') {
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="1.8"
                          >
                            <path d="M3 3v18h18" />
                            <path d="M7 15l4-4 4 3 5-6" />
                          </svg>
                        }
                        @case ('reports') {
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="1.8"
                          >
                            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                            <polyline points="14 2 14 8 20 8" />
                            <line x1="8" y1="13" x2="16" y2="13" />
                            <line x1="8" y1="17" x2="13" y2="17" />
                          </svg>
                        }
                        @case ('products') {
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="1.8"
                          >
                            <path d="M21 8l-9-5-9 5v8l9 5 9-5V8z" />
                            <path d="M3 8l9 5 9-5" />
                            <line x1="12" y1="13" x2="12" y2="21" />
                          </svg>
                        }
                        @case ('categories') {
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="1.8"
                          >
                            <rect x="3" y="4" width="7" height="7" rx="1" />
                            <rect x="14" y="4" width="7" height="7" rx="1" />
                            <rect x="14" y="14" width="7" height="7" rx="1" />
                            <path d="M6.5 11v6.5H14" />
                          </svg>
                        }
                        @case ('brands') {
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="1.8"
                          >
                            <path
                              d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"
                            />
                            <line x1="7" y1="7" x2="7.01" y2="7" />
                          </svg>
                        }
                        @case ('orders') {
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="1.8"
                          >
                            <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
                            <line x1="3" y1="6" x2="21" y2="6" />
                            <path d="M16 10a4 4 0 0 1-8 0" />
                          </svg>
                        }
                        @case ('shipments') {
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="1.8"
                          >
                            <rect x="1" y="3" width="15" height="13" rx="1" />
                            <polygon points="16 8 20 8 23 11 23 16 16 16 16 8" />
                            <circle cx="5.5" cy="18.5" r="2.5" />
                            <circle cx="18.5" cy="18.5" r="2.5" />
                          </svg>
                        }
                        @case ('inventory') {
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="1.8"
                          >
                            <rect x="3" y="3" width="18" height="18" rx="2" />
                            <line x1="3" y1="9" x2="21" y2="9" />
                            <line x1="3" y1="15" x2="21" y2="15" />
                            <line x1="9" y1="9" x2="9" y2="21" />
                          </svg>
                        }
                        @case ('warehouses') {
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="1.8"
                          >
                            <path d="M3 9l9-6 9 6v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9z" />
                            <path d="M9 21V12h6v9" />
                          </svg>
                        }
                        @case ('coupons') {
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="1.8"
                          >
                            <line x1="19" y1="5" x2="5" y2="19" />
                            <circle cx="6.5" cy="6.5" r="2.5" />
                            <circle cx="17.5" cy="17.5" r="2.5" />
                          </svg>
                        }
                        @case ('promotions') {
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="1.8"
                          >
                            <polygon
                              points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"
                            />
                          </svg>
                        }
                        @case ('support') {
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="1.8"
                          >
                            <path
                              d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"
                            />
                          </svg>
                        }
                        @case ('returns') {
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="1.8"
                          >
                            <polyline points="9 14 4 9 9 4" />
                            <path d="M20 20v-7a4 4 0 0 0-4-4H4" />
                          </svg>
                        }
                        @case ('cancellations') {
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="1.8"
                          >
                            <circle cx="12" cy="12" r="9" />
                            <line x1="15" y1="9" x2="9" y2="15" />
                            <line x1="9" y1="9" x2="15" y2="15" />
                          </svg>
                        }
                        @case ('refunds') {
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="1.8"
                          >
                            <rect x="2" y="5" width="20" height="14" rx="2" />
                            <line x1="2" y1="10" x2="22" y2="10" />
                          </svg>
                        }
                        @case ('notifications') {
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="1.8"
                          >
                            <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                            <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                          </svg>
                        }
                        @case ('security') {
                          <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            stroke-width="1.8"
                          >
                            <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                          </svg>
                        }
                      }
                    </span>
                    <span class="admin-sidebar__link-label">{{ item.label }}</span>
                  </a>
                </li>
              }
            </ul>
          </div>
        }

        <div class="admin-sidebar__group admin-sidebar__group--planned">
          <p class="admin-sidebar__section-title admin-sidebar__section-title--muted">Planned</p>
          <ul class="admin-sidebar__list" aria-label="Unavailable future admin modules">
            @for (mod of upcomingModules; track mod) {
              <li>
                <span
                  class="admin-sidebar__link is-disabled"
                  aria-disabled="true"
                  title="Planned for upcoming modules"
                >
                  <span class="admin-sidebar__icon" aria-hidden="true">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8">
                      <circle cx="12" cy="12" r="3" />
                      <path
                        d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c0 .66.39 1.26 1 1.51.31.14.66.22 1.01.22H21a2 2 0 0 1 0 4h-.09c-.35 0-.7.08-1.01.22-.61.25-1 .85-1 1.51z"
                      />
                    </svg>
                  </span>
                  <span class="admin-sidebar__link-label">{{ mod }}</span>
                  <span class="admin-sidebar__soon-pill">Soon</span>
                </span>
              </li>
            }
          </ul>
        </div>
      </nav>

      <div class="admin-sidebar__footer">
        <a
          routerLink="/"
          class="admin-sidebar__store-link"
          [attr.title]="isCollapsed() ? 'Back to Storefront' : null"
          (click)="navigate.emit()"
        >
          <span aria-hidden="true">←</span>
          <span class="admin-sidebar__link-label">Back to Storefront</span>
        </a>
      </div>
    </aside>
  `,
})
export class AdminSidebarComponent {
  public readonly isOpen = input<boolean>(false);
  public readonly isCollapsed = input<boolean>(false);
  public readonly toggleCollapse = output<void>();
  public readonly closeRequested = output<void>();
  public readonly navigate = output<void>();

  protected readonly navGroups = ACTIVE_NAV_GROUPS;
  protected readonly upcomingModules = UPCOMING_MODULES;
}
