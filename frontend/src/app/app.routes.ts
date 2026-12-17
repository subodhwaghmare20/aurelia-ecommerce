import type { Routes } from '@angular/router';
import {
  adminGuard,
  authGuard,
  emailVerifiedGuard,
  guestGuard,
  permissionGuard,
  roleGuard,
} from './core/guards/auth.guard';
import { unsavedProductChangesGuard } from './features/admin/products/guards/unsaved-product-changes.guard';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    title: 'Home | Aurelia Commerce',
    loadComponent: () => import('./features/home/home').then((m) => m.Home),
  },
  {
    path: 'products',
    title: 'Products | Aurelia Commerce',
    data: { mode: 'all' },
    loadComponent: () =>
      import('./features/catalog/pages/product-list/product-list').then((m) => m.ProductListPage),
  },
  {
    path: 'products/category/:slug',
    title: 'Category | Aurelia Commerce',
    data: { mode: 'category' },
    loadComponent: () =>
      import('./features/catalog/pages/product-list/product-list').then((m) => m.ProductListPage),
  },
  {
    path: 'products/brand/:slug',
    title: 'Brand | Aurelia Commerce',
    data: { mode: 'brand' },
    loadComponent: () =>
      import('./features/catalog/pages/product-list/product-list').then((m) => m.ProductListPage),
  },
  {
    path: 'products/:slug',
    title: 'Product Details | Aurelia Commerce',
    loadComponent: () =>
      import('./features/product-details/pages/product-details/product-details').then(
        (m) => m.ProductDetailsPage,
      ),
  },
  {
    path: 'search',
    title: 'Search Products | Aurelia Commerce',
    loadComponent: () =>
      import('./features/search/pages/search-results/search-results').then(
        (m) => m.SearchResultsPage,
      ),
  },
  {
    path: 'compare',
    title: 'Compare Products | Aurelia Commerce',
    loadComponent: () =>
      import('./features/compare/pages/comparison-page/comparison-page').then(
        (m) => m.ComparisonPage,
      ),
  },
  {
    path: 'cart',
    title: 'Shopping Cart | Aurelia Commerce',
    loadComponent: () =>
      import('./features/cart/pages/cart-page/cart-page').then((m) => m.CartPage),
  },
  {
    path: 'checkout',
    title: 'Checkout | Aurelia Commerce',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: ['cart:manage:own'] },
    loadComponent: () =>
      import('./features/checkout/pages/checkout-page/checkout-page').then((m) => m.CheckoutPage),
  },
  {
    path: 'checkout/review/:sessionId',
    title: 'Checkout Review | Aurelia Commerce',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: ['cart:manage:own'] },
    loadComponent: () =>
      import('./features/checkout/pages/checkout-review-page/checkout-review-page').then(
        (m) => m.CheckoutReviewPage,
      ),
  },
  {
    path: 'checkout/payment-preparation/:sessionId',
    title: 'Payment Preparation | Aurelia Commerce',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: ['cart:manage:own'] },
    loadComponent: () =>
      import('./features/checkout/pages/payment-preparation-page/payment-preparation-page').then(
        (m) => m.PaymentPreparationPage,
      ),
  },
  {
    path: 'checkout/payment',
    title: 'Secure Payment | Aurelia Commerce',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: ['cart:manage:own'] },
    loadComponent: () =>
      import('./features/payments/pages/payment-page/payment-page').then((m) => m.PaymentPage),
  },
  {
    path: 'checkout/payment/result/:paymentId',
    title: 'Payment Status | Aurelia Commerce',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: ['cart:manage:own'] },
    loadComponent: () =>
      import('./features/payments/pages/payment-result-page/payment-result-page').then(
        (m) => m.PaymentResultPage,
      ),
  },
  {
    path: 'order-confirmation/:orderNumber',
    title: 'Order Confirmation | Aurelia Commerce',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: ['orders:read:own'] },
    loadComponent: () =>
      import('./features/orders/pages/order-confirmation/order-confirmation').then(
        (m) => m.OrderConfirmationPage,
      ),
  },
  {
    path: 'login',
    title: 'Sign In | Aurelia Commerce',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/pages/login/login').then((m) => m.LoginPage),
  },
  {
    path: 'register',
    title: 'Create Account | Aurelia Commerce',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./features/auth/pages/register/register').then((m) => m.RegisterPage),
  },
  {
    path: 'forgot-password',
    title: 'Forgot Password | Aurelia Commerce',
    loadComponent: () =>
      import('./features/auth/pages/forgot-password/forgot-password').then(
        (m) => m.ForgotPasswordPage,
      ),
  },
  {
    path: 'reset-password',
    title: 'Reset Password | Aurelia Commerce',
    loadComponent: () =>
      import('./features/auth/pages/reset-password/reset-password').then(
        (m) => m.ResetPasswordPage,
      ),
  },
  {
    path: 'verify-email',
    title: 'Verify Email | Aurelia Commerce',
    loadComponent: () =>
      import('./features/auth/pages/verify-email/verify-email').then((m) => m.VerifyEmailPage),
  },
  {
    path: 'unsubscribe',
    title: 'Email Preferences | Aurelia Commerce',
    loadComponent: () =>
      import('./features/notifications/pages/unsubscribe/unsubscribe').then(
        (m) => m.UnsubscribePage,
      ),
  },
  {
    path: 'account',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: ['profile:read:own'] },
    loadComponent: () =>
      import('./features/account/pages/account-overview/account-overview').then(
        (m) => m.AccountOverviewPage,
      ),
  },
  {
    path: 'account/profile',
    canActivate: [authGuard, emailVerifiedGuard, permissionGuard],
    data: { permissions: ['profile:update:own'] },
    loadComponent: () =>
      import('./features/account/pages/profile/profile').then((m) => m.AccountProfilePage),
  },
  {
    path: 'account/security',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: ['profile:read:own'] },
    loadComponent: () =>
      import('./features/account/pages/security/security').then((m) => m.AccountSecurityPage),
  },
  {
    path: 'account/preferences',
    canActivate: [authGuard, emailVerifiedGuard, permissionGuard],
    data: { permissions: ['profile:update:own'] },
    loadComponent: () =>
      import('./features/account/pages/preferences/preferences').then(
        (m) => m.AccountPreferencesPage,
      ),
  },
  {
    path: 'account/notifications',
    canActivate: [authGuard, emailVerifiedGuard, permissionGuard],
    data: { permissions: ['profile:update:own'] },
    loadComponent: () =>
      import('./features/account/pages/notifications/notifications').then(
        (m) => m.AccountNotificationsPage,
      ),
  },
  {
    path: 'account/notifications/inbox',
    title: 'Notification Inbox | Aurelia Commerce',
    canActivate: [authGuard, emailVerifiedGuard, permissionGuard],
    data: { permissions: ['profile:read:own'] },
    loadComponent: () =>
      import('./features/notifications/pages/notification-inbox/notification-inbox').then(
        (m) => m.NotificationInboxPage,
      ),
  },
  {
    path: 'account/wishlist',
    title: 'My Wishlist | Aurelia Commerce',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: ['wishlist:manage:own'] },
    loadComponent: () =>
      import('./features/wishlist/pages/wishlist-page/wishlist-page').then((m) => m.WishlistPage),
  },
  {
    path: 'account/recently-viewed',
    title: 'Recently Viewed | Aurelia Commerce',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: ['profile:read:own'] },
    loadComponent: () =>
      import('./features/recently-viewed/pages/recently-viewed-page/recently-viewed-page').then(
        (m) => m.RecentlyViewedPage,
      ),
  },
  {
    path: 'account/addresses',
    title: 'Saved Addresses | Aurelia Commerce',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: ['profile:read:own'] },
    loadComponent: () =>
      import('./features/addresses/pages/address-list-page/address-list-page').then(
        (m) => m.AddressListPage,
      ),
  },
  {
    path: 'account/payments',
    title: 'Payment History | Aurelia Commerce',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: ['cart:manage:own'] },
    loadComponent: () =>
      import('./features/payments/pages/payment-history-page/payment-history-page').then(
        (m) => m.PaymentHistoryPage,
      ),
  },
  {
    path: 'account/reviews',
    title: 'My Reviews | Aurelia Commerce',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: ['profile:read:own'] },
    loadComponent: () =>
      import('./features/reviews/pages/account-reviews/account-reviews').then(
        (m) => m.AccountReviewsPage,
      ),
  },
  {
    path: 'account/orders',
    title: 'My Orders | Aurelia Commerce',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: ['orders:read:own'] },
    loadComponent: () =>
      import('./features/orders/pages/order-list/order-list').then((m) => m.OrderListPage),
  },
  {
    path: 'account/orders/:orderNumber',
    title: 'Order Details | Aurelia Commerce',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: ['orders:read:own'] },
    loadComponent: () =>
      import('./features/orders/pages/order-details/order-details').then((m) => m.OrderDetailsPage),
  },
  {
    path: 'account/orders/:orderId/cancel',
    title: 'Cancel Order | Aurelia Commerce',
    canActivate: [authGuard, emailVerifiedGuard, permissionGuard],
    data: { permissions: ['orders:read:own'] },
    loadComponent: () =>
      import('./features/support/pages/order-cancel/order-cancel').then(
        (m) => m.CustomerOrderCancelPage,
      ),
  },
  {
    path: 'account/support',
    title: 'Support Tickets | Aurelia Commerce',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: ['profile:read:own'] },
    loadComponent: () =>
      import('./features/support/pages/support-list/support-list').then(
        (m) => m.CustomerSupportListPage,
      ),
  },
  {
    path: 'account/support/new',
    title: 'Create Support Ticket | Aurelia Commerce',
    canActivate: [authGuard, emailVerifiedGuard, permissionGuard],
    data: { permissions: ['profile:read:own'] },
    loadComponent: () =>
      import('./features/support/pages/support-create/support-create').then(
        (m) => m.CustomerSupportCreatePage,
      ),
  },
  {
    path: 'account/support/:ticketId',
    title: 'Support Ticket Details | Aurelia Commerce',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: ['profile:read:own'] },
    loadComponent: () =>
      import('./features/support/pages/support-detail/support-detail').then(
        (m) => m.CustomerSupportDetailPage,
      ),
  },
  {
    path: 'account/returns',
    title: 'My Returns | Aurelia Commerce',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: ['orders:read:own'] },
    loadComponent: () =>
      import('./features/support/pages/return-list/return-list').then(
        (m) => m.CustomerReturnListPage,
      ),
  },
  {
    path: 'account/returns/new',
    title: 'Request Return | Aurelia Commerce',
    canActivate: [authGuard, emailVerifiedGuard, permissionGuard],
    data: { permissions: ['orders:read:own'] },
    loadComponent: () =>
      import('./features/support/pages/return-create/return-create').then(
        (m) => m.CustomerReturnCreatePage,
      ),
  },
  {
    path: 'account/returns/:returnId',
    title: 'Return Details | Aurelia Commerce',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: ['orders:read:own'] },
    loadComponent: () =>
      import('./features/support/pages/return-detail/return-detail').then(
        (m) => m.CustomerReturnDetailPage,
      ),
  },
  {
    path: 'account/refunds',
    title: 'Refund History | Aurelia Commerce',
    canActivate: [authGuard, permissionGuard],
    data: { permissions: ['orders:read:own'] },
    loadComponent: () =>
      import('./features/support/pages/refund-list/refund-list').then(
        (m) => m.CustomerRefundListPage,
      ),
  },
  {
    path: 'admin',
    pathMatch: 'full',
    redirectTo: 'admin/dashboard',
  },
  {
    path: 'admin/dashboard',
    title: 'Admin Dashboard | Aurelia Commerce',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: { permissions: ['dashboard:read'] },
    loadComponent: () =>
      import('./features/admin/dashboard/admin-dashboard').then((m) => m.AdminDashboardPage),
  },
  {
    path: 'admin/analytics',
    title: 'Admin Analytics | Aurelia Commerce',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: { permissions: ['analytics:read'] },
    loadComponent: () =>
      import('./features/admin/analytics/admin-analytics').then((m) => m.AdminAnalyticsPage),
  },
  {
    path: 'admin/reports',
    title: 'Admin Reports | Aurelia Commerce',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: { permissions: ['reports:read'] },
    loadComponent: () =>
      import('./features/admin/reports/admin-reports').then((m) => m.AdminReportsPage),
  },
  {
    path: 'admin/products',
    title: 'Admin Products | Aurelia Commerce',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['products:manage', 'products:read'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/products/pages/product-list/product-list').then(
        (m) => m.AdminProductListPage,
      ),
  },
  {
    path: 'admin/products/create',
    title: 'Create Product | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    canDeactivate: [unsavedProductChangesGuard],
    data: {
      permissions: ['products:manage', 'products:create'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/products/pages/product-create/product-create').then(
        (m) => m.AdminProductCreatePage,
      ),
  },
  {
    path: 'admin/products/edit/:productId',
    title: 'Edit Product | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    canDeactivate: [unsavedProductChangesGuard],
    data: {
      permissions: ['products:manage', 'products:update'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/products/pages/product-edit/product-edit').then(
        (m) => m.AdminProductEditPage,
      ),
  },
  {
    path: 'admin/products/:productId',
    title: 'Product Details | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['products:manage', 'products:read'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/products/pages/product-details/product-details').then(
        (m) => m.AdminProductDetailsPage,
      ),
  },
  {
    path: 'admin/orders',
    title: 'Admin Orders | Aurelia Commerce',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      queue: 'all',
      permissions: ['orders.admin.read', 'orders:manage', 'orders:read'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/orders/pages/order-list/order-list').then(
        (m) => m.AdminOrderListPage,
      ),
  },
  {
    path: 'admin/orders/pending',
    title: 'Pending Orders | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      queue: 'pending',
      permissions: ['orders.admin.read', 'orders:manage', 'orders:read'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/orders/pages/order-list/order-list').then(
        (m) => m.AdminOrderListPage,
      ),
  },
  {
    path: 'admin/orders/processing',
    title: 'Processing Orders | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      queue: 'processing',
      permissions: ['orders.admin.read', 'orders:manage', 'orders:read'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/orders/pages/order-list/order-list').then(
        (m) => m.AdminOrderListPage,
      ),
  },
  {
    path: 'admin/orders/shipped',
    title: 'Shipped Orders | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      queue: 'shipped',
      permissions: ['orders.admin.read', 'orders:manage', 'orders:read'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/orders/pages/order-list/order-list').then(
        (m) => m.AdminOrderListPage,
      ),
  },
  {
    path: 'admin/orders/cancelled',
    title: 'Cancelled Orders | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      queue: 'cancelled',
      permissions: ['orders.admin.read', 'orders:manage', 'orders:read'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/orders/pages/order-list/order-list').then(
        (m) => m.AdminOrderListPage,
      ),
  },
  {
    path: 'admin/orders/:orderId',
    title: 'Order Details | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['orders.admin.read', 'orders:manage', 'orders:read'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/orders/pages/order-details/order-details').then(
        (m) => m.AdminOrderDetailsPage,
      ),
  },
  {
    path: 'admin/shipments',
    title: 'Shipments | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['shipments.read', 'shipments:manage'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/shipments/pages/shipment-list/shipment-list').then(
        (m) => m.AdminShipmentListPage,
      ),
  },
  {
    path: 'admin/shipments/create',
    title: 'Create Shipment | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['shipments.create', 'shipments:manage'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/shipments/pages/shipment-create/shipment-create').then(
        (m) => m.AdminShipmentCreatePage,
      ),
  },
  {
    path: 'admin/shipments/:shipmentId',
    title: 'Shipment Details | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['shipments.read', 'shipments:manage'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/shipments/pages/shipment-details/shipment-details').then(
        (m) => m.AdminShipmentDetailsPage,
      ),
  },
  {
    path: 'admin/categories',
    title: 'Categories | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['categories:read', 'categories:manage'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/categories/admin-categories').then((m) => m.AdminCategoriesPage),
  },
  {
    path: 'admin/brands',
    title: 'Brands | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['brands:read', 'brands:manage'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/brands/admin-brands').then((m) => m.AdminBrandsPage),
  },
  {
    path: 'admin/coupons',
    title: 'Coupon Management | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['coupons:read', 'coupons:manage'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/promotions/components/admin-coupon-list/admin-coupon-list').then(
        (m) => m.AdminCouponListComponent,
      ),
  },
  {
    path: 'admin/coupons/create',
    title: 'Create Coupon | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['coupons:create', 'coupons:manage'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/promotions/components/admin-coupon-form/admin-coupon-form').then(
        (m) => m.AdminCouponFormComponent,
      ),
  },
  {
    path: 'admin/coupons/:couponId/edit',
    title: 'Edit Coupon | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['coupons:update', 'coupons:manage'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/promotions/components/admin-coupon-form/admin-coupon-form').then(
        (m) => m.AdminCouponFormComponent,
      ),
  },
  {
    path: 'admin/promotions',
    title: 'Promotional Campaigns | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['promotions:read', 'promotions:manage'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/promotions/components/admin-promotion-list/admin-promotion-list').then(
        (m) => m.AdminPromotionListComponent,
      ),
  },
  {
    path: 'admin/promotions/analytics',
    title: 'Campaign Analytics | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['promotions:read', 'promotions:manage', 'analytics:read'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/promotions/components/campaign-analytics/campaign-analytics').then(
        (m) => m.CampaignAnalyticsComponent,
      ),
  },
  {
    path: 'admin/promotions/create',
    title: 'Create Campaign | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['promotions:create', 'promotions:manage'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/promotions/components/admin-promotion-form/admin-promotion-form').then(
        (m) => m.AdminPromotionFormComponent,
      ),
  },
  {
    path: 'admin/promotions/:promotionId/edit',
    title: 'Edit Campaign | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['promotions:update', 'promotions:manage'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/promotions/components/admin-promotion-form/admin-promotion-form').then(
        (m) => m.AdminPromotionFormComponent,
      ),
  },
  {
    path: 'admin/support',
    title: 'Support Desk | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['support:read', 'support:manage'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/support/pages/support-list/support-list').then(
        (m) => m.AdminSupportListPage,
      ),
  },
  {
    path: 'admin/support/:ticketId',
    title: 'Ticket Workspace | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['support:read', 'support:manage'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/support/pages/support-detail/support-detail').then(
        (m) => m.AdminSupportDetailPage,
      ),
  },
  {
    path: 'admin/returns',
    title: 'Returns & Policies | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['returns:review', 'returns:manage', 'returns:inspect'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/support/pages/return-list/return-list').then(
        (m) => m.AdminReturnListPage,
      ),
  },
  {
    path: 'admin/returns/:returnId',
    title: 'Return Processing | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['returns:review', 'returns:manage', 'returns:inspect'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/support/pages/return-detail/return-detail').then(
        (m) => m.AdminReturnDetailPage,
      ),
  },
  {
    path: 'admin/cancellations',
    title: 'Cancellations | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['cancellations:read', 'cancellations:review', 'orders:manage'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/support/pages/cancellation-list/cancellation-list').then(
        (m) => m.AdminCancellationListPage,
      ),
  },
  {
    path: 'admin/refunds',
    title: 'Refunds | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['refunds:read', 'refunds:review', 'payments:read'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/support/pages/refund-list/refund-list').then(
        (m) => m.AdminRefundListPage,
      ),
  },
  {
    path: 'admin/inventory',
    title: 'Inventory Control | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['inventory:manage', 'inventory:read'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/inventory/pages/inventory-dashboard/inventory-dashboard').then(
        (m) => m.AdminInventoryDashboardPage,
      ),
  },
  {
    path: 'admin/inventory/receive',
    title: 'Receive Stock | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['inventory:receive', 'inventory:update', 'inventory:manage'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/inventory/pages/inventory-receive/inventory-receive').then(
        (m) => m.AdminInventoryReceivePage,
      ),
  },
  {
    path: 'admin/inventory/adjustments',
    title: 'Stock Adjustments | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['inventory:adjust', 'stock:adjust', 'inventory:update', 'inventory:manage'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/inventory/pages/inventory-adjustments/inventory-adjustments').then(
        (m) => m.AdminInventoryAdjustmentsPage,
      ),
  },
  {
    path: 'admin/inventory/transfers',
    title: 'Stock Transfers | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['inventory:transfer', 'inventory:read', 'inventory:manage'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/inventory/pages/inventory-transfers/inventory-transfers').then(
        (m) => m.AdminInventoryTransfersPage,
      ),
  },
  {
    path: 'admin/inventory/low-stock',
    title: 'Low Stock Alerts | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['inventory:read', 'inventory:manage'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/inventory/pages/inventory-low-stock/inventory-low-stock').then(
        (m) => m.AdminInventoryLowStockPage,
      ),
  },
  {
    path: 'admin/inventory/movements',
    title: 'Inventory Movement Ledger | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['inventory_movements:read', 'inventory:read', 'inventory:manage'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/inventory/pages/inventory-movements/inventory-movements').then(
        (m) => m.AdminInventoryMovementsPage,
      ),
  },
  {
    path: 'admin/inventory/warehouses',
    title: 'Warehouses | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['warehouses:read', 'inventory:read', 'inventory:manage'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/inventory/pages/inventory-warehouses/inventory-warehouses').then(
        (m) => m.AdminInventoryWarehousesPage,
      ),
  },
  {
    path: 'admin/notifications',
    title: 'Notifications & Delivery | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['notifications:read'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/notifications/pages/admin-notifications/admin-notifications').then(
        (m) => m.AdminNotificationsPage,
      ),
  },
  {
    path: 'admin/security',
    title: 'Security Overview | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['security:events:read'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/security/pages/security-overview/security-overview').then(
        (m) => m.AdminSecurityOverviewPage,
      ),
  },
  {
    path: 'admin/security/audit-logs',
    title: 'Audit Logs | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, roleGuard, permissionGuard],
    data: {
      roles: ['super_admin'],
      permissions: ['audit-logs:read'],
      permissionMode: 'all',
    },
    loadComponent: () =>
      import('./features/admin/security/pages/audit-logs/audit-logs').then(
        (m) => m.AdminAuditLogsPage,
      ),
  },
  {
    path: 'admin/security/events',
    title: 'Security Events | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['security:events:read'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/security/pages/security-events/security-events').then(
        (m) => m.AdminSecurityEventsPage,
      ),
  },
  {
    path: 'admin/security/sessions',
    title: 'Session Governance | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      permissions: ['security:sessions:read'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/admin/security/pages/security-sessions/security-sessions').then(
        (m) => m.AdminSecuritySessionsPage,
      ),
  },
  {
    path: 'admin/security/settings',
    title: 'Security Posture | Admin',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, roleGuard, permissionGuard],
    data: {
      roles: ['super_admin'],
      permissions: ['security:settings:read'],
      permissionMode: 'all',
    },
    loadComponent: () =>
      import('./features/admin/security/pages/security-settings/security-settings').then(
        (m) => m.AdminSecuritySettingsPage,
      ),
  },
  {
    path: 'admin/customers',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, permissionGuard],
    data: {
      sectionTitle: 'Admin Customer Directory',
      permissions: ['customers:read', 'customers:read:limited'],
      permissionMode: 'any',
    },
    loadComponent: () =>
      import('./features/protected-shell/route-foundation').then((m) => m.RouteFoundationPage),
  },
  {
    path: 'admin/roles',
    canActivate: [authGuard, emailVerifiedGuard, adminGuard, roleGuard, permissionGuard],
    data: {
      sectionTitle: 'Super-Admin Role Governance',
      roles: ['super_admin'],
      permissions: ['roles:read', 'roles:assign'],
      permissionMode: 'all',
    },
    loadComponent: () =>
      import('./features/protected-shell/route-foundation').then((m) => m.RouteFoundationPage),
  },
  {
    path: 'unauthorized',
    title: 'Access Denied | Aurelia Commerce',
    loadComponent: () =>
      import('./features/unauthorized/unauthorized').then((m) => m.UnauthorizedPage),
  },
  {
    path: 'not-found',
    title: 'Page Not Found | Aurelia Commerce',
    loadComponent: () => import('./features/not-found/not-found').then((m) => m.NotFound),
  },
  {
    path: '**',
    redirectTo: 'not-found',
  },
];
