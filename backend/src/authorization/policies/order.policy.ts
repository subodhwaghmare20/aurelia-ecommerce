import type { AuthorizedSubject, PolicyDecision } from '../types/authorization.types';

export class OrderPolicy {
  public canReadOrder(actor: AuthorizedSubject, orderOwnerId: string): PolicyDecision {
    if (actor.permissions.includes('orders:manage') || actor.permissions.includes('orders:read')) {
      return { allowed: true, reason: 'Authorized staff order read access' };
    }

    if (actor.id === orderOwnerId && actor.permissions.includes('orders:read:own')) {
      return { allowed: true, reason: 'Customer own order read access' };
    }

    return { allowed: false, reason: 'Access to this order is denied' };
  }

  public canUpdateOrder(actor: AuthorizedSubject): PolicyDecision {
    if (
      actor.permissions.includes('orders:manage') ||
      actor.permissions.includes('orders:update')
    ) {
      return { allowed: true, reason: 'Order update permission granted' };
    }

    return { allowed: false, reason: 'Insufficient permission to update orders' };
  }

  public canManageShipment(actor: AuthorizedSubject): PolicyDecision {
    if (
      actor.permissions.includes('orders:manage') ||
      actor.permissions.includes('shipments:manage')
    ) {
      return { allowed: true, reason: 'Shipment management permission granted' };
    }

    return { allowed: false, reason: 'Insufficient permission to manage shipments' };
  }

  public canReviewRefund(actor: AuthorizedSubject): PolicyDecision {
    if (
      actor.permissions.includes('orders:manage') ||
      actor.permissions.includes('refunds:review')
    ) {
      return { allowed: true, reason: 'Refund review permission granted' };
    }

    return { allowed: false, reason: 'Insufficient permission to review refunds' };
  }
}

export const orderPolicy = new OrderPolicy();
