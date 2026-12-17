# Role-Based Access Control (RBAC) & Authorization Architecture

## 1. User Roles

All accounts store a validated `roles: UserRole[]` array (defaulting strictly to `['customer']` during public registration) paired with an `authorizationVersion` counter. Client-supplied roles or permissions in registration bodies, profile patches, query strings, or forged JWTs are rejected or ignored.

| Role | Purpose | Privileged |
| --- | --- | --- |
| `customer` | Shopping, wishlist/cart actions, and own profile/orders | No |
| `support` | Limited customer inspection, support workflows, return/refund review | Yes |
| `inventory_manager` | Product read-only views, stock updates, and inventory adjustments | Yes |
| `order_manager` | Order processing, status updates, shipment & return management | Yes |
| `admin` | Store administration across catalog, orders, customers, coupons, reports | Yes |
| `super_admin` | Full administration plus role/permission governance, admin lifecycle, audit logs | Yes |

## 2. Permission Matrix

Defined centrally in `backend/src/authorization/constants/permissions.ts` and mirrored for UX hints in `frontend/src/app/core/authorization/models/authorization.models.ts`:

- **`customer`**: `profile:read:own`, `profile:update:own`, `orders:read:own`, `cart:manage:own`, `wishlist:manage:own`, `reviews:create`, `reviews:update:own`
- **`support`**: Customer baseline + `customers:read:limited`, `orders:read`, `support:manage`, `returns:review`, `refunds:review`
- **`inventory_manager`**: Customer baseline + `products:read`, `inventory:read`, `inventory:update`, `stock:adjust`
- **`order_manager`**: Customer baseline + `orders:read`, `orders:update`, `shipments:manage`, `returns:manage`
- **`admin`**: Customer baseline + `dashboard:read`, `products:read`, `products:manage`, `categories:manage`, `brands:manage`, `orders:read`, `orders:update`, `orders:manage`, `shipments:manage`, `returns:manage`, `returns:review`, `refunds:review`, `support:manage`, `customers:read`, `customers:read:limited`, `coupons:manage`, `inventory:read`, `inventory:update`, `inventory:manage`, `stock:adjust`, `reports:read`
- **`super_admin`**: All `admin` permissions plus `roles:read`, `roles:assign`, `permissions:manage`, `admins:manage`, `system:manage`, `audit-logs:read`

## 3. Protecting Backend APIs

Chain `requireAuthentication()` -> `requireVerifiedEmail()` (when required) -> `requirePermission(...)` / `requireAnyRole(...)` -> resource policy (`requireOwnership(...)` / `requireResourceAccess(...)`):

```ts
import { requireAuthentication, requireVerifiedEmail } from '../authorization/middlewares/authenticate.middleware';
import { requirePermission } from '../authorization/middlewares/authorize-permission.middleware';
import { requireRole } from '../authorization/middlewares/authorize-role.middleware';
import { requireResourceAccess } from '../authorization/middlewares/authorize-resource.middleware';
import { orderPolicy } from '../authorization/policies/order.policy';

router.patch(
  '/admin/users/:userId/roles',
  verifyCsrf,
  requireAuthentication(),
  requireVerifiedEmail(),
  requireRole('super_admin'),
  requirePermission('roles:assign'),
  asyncHandler(controller.assignUserRoles),
);

router.get(
  '/orders/:orderId',
  requireAuthentication(),
  requireResourceAccess(async (req, subject) => {
    const ownerId = await resolveOrderOwnerId(req.params['orderId']);
    return orderPolicy.canReadOrder(subject, ownerId);
  }),
  asyncHandler(orderController.getById),
);
```

- Unauthenticated callers receive **401 Unauthorized**.
- Authenticated callers missing a role, permission, or resource ownership check receive **403 Forbidden** with a sanitized message and an audit log entry recorded in `auth_audit_logs`.

## 4. Protecting Angular Routes & UI Elements

Angular guards and directives enhance UX only; backend enforcement remains authoritative.

### Route Guards

```ts
{
  path: 'admin/roles',
  canActivate: [authGuard, emailVerifiedGuard, adminGuard, roleGuard, permissionGuard],
  data: {
    roles: ['super_admin'],
    permissions: ['roles:read', 'roles:assign'],
    permissionMode: 'all',
  },
  loadComponent: () => import('./features/protected-shell/route-foundation').then((m) => m.RouteFoundationPage),
}
```

### Checking Permissions in Templates (`*appHasPermission`) & TypeScript

```html
<button *appHasPermission="'products:manage'" type="button">Add Product</button>
<button *appHasPermission="['inventory:manage', 'inventory:update']; mode: 'any'" type="button">
  Adjust Stock
</button>
```

```ts
protected readonly authorization = inject(AuthorizationService);
readonly canAssignRoles = this.authorization.hasPermission('roles:assign');
```

## 5. Initial Super-Admin Bootstrap & Role Lifecycle

No public HTTP registration or bootstrap API exists for privileged roles.

1. Set one-time credentials via environment variables (or respond to interactive TTY prompts):
   ```bash
   BOOTSTRAP_SUPER_ADMIN_FIRST_NAME="System" \
   BOOTSTRAP_SUPER_ADMIN_LAST_NAME="Owner" \
   BOOTSTRAP_SUPER_ADMIN_EMAIL="owner@example.com" \
   BOOTSTRAP_SUPER_ADMIN_MOBILE="+919900000001" \
   BOOTSTRAP_SUPER_ADMIN_PASSWORD="<strong-password>" \
   npm --prefix backend run bootstrap:super-admin
   ```
2. Clear the bootstrap password from shell history / env immediately afterward. Once a `super_admin` user exists in MongoDB, re-running the bootstrap command is automatically rejected.
3. Creating additional administrators: sign in as the verified `super_admin` and call `PATCH /api/v1/admin/users/:userId/roles` with `{ "roles": ["admin"] }` (plus valid CSRF header/cookie).
4. The system prevents demoting or removing the final active `super_admin`.

## 6. Session Invalidation Strategy on Role Changes

1. Updating a user's roles via `PATCH /api/v1/admin/users/:userId/roles` atomically increments `user.authorizationVersion` and revokes all active `refresh_sessions` with `revocationReason: 'role_changed'`.
2. Any pre-existing access JWT carrying an outdated `av` claim is rejected with **401 Unauthorized** by `requireAuth` on the very next API request.
3. Furthermore, `requireAuth` resolves `roles` and `permissions` directly from the live database record on every protected request so stale client claims are never trusted.

## 7. Adding a New Role or Permission Safely

1. Add the role constant to `USER_ROLES` and `ROLE_METADATA_MAP` in `backend/src/authorization/constants/roles.ts` (and mirror in `frontend/.../authorization.models.ts`).
2. Add any new permission string to `PERMISSIONS` and map it inside `ROLE_PERMISSION_MAP`.
3. Add domain ownership/action helper methods to `backend/src/authorization/policies/*.policy.ts`.
4. Protect endpoints using `requireAuthentication()`, `requirePermission(...)`, and `requireResourceAccess(...)`, then cover deny-by-default test cases in Vitest.
