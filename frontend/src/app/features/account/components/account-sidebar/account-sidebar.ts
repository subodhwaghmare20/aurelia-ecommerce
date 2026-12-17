import { ChangeDetectionStrategy, Component, computed, inject, output } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthorizationService } from '../../../../core/authorization/services/authorization.service';
import type { AccountNavItem } from '../../models/account.models';

const ACCOUNT_NAV_ITEMS: readonly AccountNavItem[] = [
  {
    id: 'overview',
    label: 'Overview',
    route: '/account',
    icon: 'overview',
    requiredPermission: 'profile:read:own',
  },
  {
    id: 'profile',
    label: 'My Profile',
    route: '/account/profile',
    icon: 'profile',
    requiredPermission: 'profile:read:own',
  },
  {
    id: 'orders',
    label: 'My Orders',
    route: '/account/orders',
    icon: 'orders',
    requiredPermission: 'orders:read:own',
  },
  {
    id: 'returns',
    label: 'Returns',
    route: '/account/returns',
    icon: 'orders',
    requiredPermission: 'orders:read:own',
  },
  {
    id: 'refunds',
    label: 'Refunds',
    route: '/account/refunds',
    icon: 'orders',
    requiredPermission: 'orders:read:own',
  },
  {
    id: 'support',
    label: 'Support Tickets',
    route: '/account/support',
    icon: 'notifications',
    requiredPermission: 'profile:read:own',
  },
  {
    id: 'wishlist',
    label: 'My Wishlist',
    route: '/account/wishlist',
    icon: 'wishlist',
    requiredPermission: 'wishlist:manage:own',
  },
  {
    id: 'recent',
    label: 'Recently Viewed',
    route: '/account/recently-viewed',
    icon: 'recent',
    requiredPermission: 'profile:read:own',
  },
  {
    id: 'addresses',
    label: 'Saved Addresses',
    route: '/account/addresses',
    icon: 'addresses',
    requiredPermission: 'profile:read:own',
  },
  {
    id: 'payments',
    label: 'Payment History',
    route: '/account/payments',
    icon: 'orders',
    requiredPermission: 'cart:manage:own',
  },
  {
    id: 'reviews',
    label: 'My Reviews',
    route: '/account/reviews',
    icon: 'wishlist',
    requiredPermission: 'profile:read:own',
  },
  {
    id: 'security',
    label: 'Account Security',
    route: '/account/security',
    icon: 'security',
    requiredPermission: 'profile:read:own',
  },
  {
    id: 'notifications',
    label: 'Notifications',
    route: '/account/notifications',
    icon: 'notifications',
    requiredPermission: 'profile:read:own',
  },
  {
    id: 'preferences',
    label: 'Preferences',
    route: '/account/preferences',
    icon: 'preferences',
    requiredPermission: 'profile:read:own',
  },
];

@Component({
  selector: 'app-account-sidebar',
  standalone: true,
  imports: [RouterLink, RouterLinkActive],
  templateUrl: './account-sidebar.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountSidebar {
  private readonly authorization = inject(AuthorizationService);

  public readonly navigateClicked = output<void>();
  public readonly logoutClicked = output<void>();

  protected readonly visibleItems = computed(() =>
    ACCOUNT_NAV_ITEMS.filter(
      (item) =>
        !item.requiredPermission || this.authorization.hasPermission(item.requiredPermission),
    ),
  );
}
