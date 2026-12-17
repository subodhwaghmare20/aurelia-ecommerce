import type { AuthorizedSubject, PolicyDecision } from '../types/authorization.types';

export class ProductPolicy {
  public canReadProductForAdmin(actor: AuthorizedSubject): PolicyDecision {
    if (
      actor.permissions.includes('products:manage') ||
      actor.permissions.includes('products:read')
    ) {
      return { allowed: true, reason: 'Product read permission granted' };
    }
    return { allowed: false, reason: 'Insufficient permission to read internal product data' };
  }

  public canModifyProductDetailsOrPricing(actor: AuthorizedSubject): PolicyDecision {
    if (actor.permissions.includes('products:manage')) {
      return { allowed: true, reason: 'Product management permission granted' };
    }
    return {
      allowed: false,
      reason: 'Modifying product pricing or details requires products:manage permission',
    };
  }

  public canAdjustInventory(actor: AuthorizedSubject): PolicyDecision {
    if (
      actor.permissions.includes('inventory:manage') ||
      actor.permissions.includes('inventory:update') ||
      actor.permissions.includes('stock:adjust')
    ) {
      return { allowed: true, reason: 'Inventory adjustment permission granted' };
    }
    return { allowed: false, reason: 'Insufficient permission to modify inventory' };
  }
}

export const productPolicy = new ProductPolicy();
