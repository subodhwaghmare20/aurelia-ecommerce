import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../../app';
import type { UserRole } from '../../../authorization/constants/roles';
import { BrandModel } from '../../../modules/brands/models/brand.model';
import { CategoryModel } from '../../../modules/categories/models/category.model';
import { ProductModel } from '../../../modules/products/models/product.model';
import { AuthAuditLogModel } from '../../../modules/users/models/auth-audit-log.model';
import { UserModel } from '../../../modules/users/models/user.model';
import { databaseService } from '../../../services/database.service';
import { InventoryMovementModel } from '../../orders/models/inventory-movement.model';
import { orderInventoryService } from '../../orders/services/order-inventory.service';
import { InventoryItemModel } from '../models/inventory-item.model';
import { StockTransferModel } from '../models/stock-transfer.model';
import { WarehouseModel } from '../models/warehouse.model';
import type {
  InventoryItemDto,
  InventoryMovementDto,
  StockTransferDto,
  WarehouseDto,
} from '../types/admin-inventory.types';

interface Envelope<T> {
  success: boolean;
  message: string;
  data: T;
}

function extractCookies(setCookieHeaders: string | string[] | undefined): {
  cookieHeader: string;
  csrf: string;
} {
  const list = Array.isArray(setCookieHeaders)
    ? setCookieHeaders
    : setCookieHeaders
      ? [setCookieHeaders]
      : [];
  const pairs: string[] = [];
  let csrf = '';
  for (const raw of list) {
    const part = raw.split(';')[0] ?? '';
    const eq = part.indexOf('=');
    if (eq > 0) {
      const k = part.slice(0, eq).trim();
      const v = part.slice(eq + 1).trim();
      pairs.push(`${k}=${v}`);
      if (k === 'aurelia_csrf') csrf = decodeURIComponent(v);
    }
  }
  return { cookieHeader: pairs.join('; '), csrf };
}

async function createAndLoginUser(
  app: ReturnType<typeof createApp>,
  role: UserRole,
  mobileNumber: string,
  suffix: string,
): Promise<{ cookieHeader: string; csrf: string; userId: string }> {
  const email = `mod17inv-${role}-${suffix}@example.com`;
  await UserModel.deleteMany({ email });

  const regRes = await request(app).post('/api/v1/auth/register').send({
    firstName: 'Inventory',
    lastName: 'Tester',
    email,
    password: 'Inventory!9876User',
    confirmPassword: 'Inventory!9876User',
    mobileNumber,
    acceptedTerms: true,
  });
  expect(regRes.status).toBe(201);

  const user = await UserModel.findOne({ email }).exec();
  if (!user) throw new Error('User creation failed');
  user.role = role;
  user.roles = [role];
  user.emailVerified = true;
  user.accountStatus = 'active';
  await user.save();

  const loginRes = await request(app).post('/api/v1/auth/login').send({
    identifier: email,
    password: 'Inventory!9876User',
  });
  expect(loginRes.status).toBe(200);
  const { cookieHeader, csrf } = extractCookies(loginRes.headers['set-cookie']);
  return { cookieHeader, csrf, userId: user._id.toString() };
}

describe('Module 17 Warehouse, Multi-Location Stock & Transfer Integration Suite', () => {
  const app = createApp();
  let adminAuth: { cookieHeader: string; csrf: string; userId: string };
  let managerAuth: { cookieHeader: string; csrf: string; userId: string };
  let productId = '';
  let primaryWhId = '';
  let secondaryWhId = '';

  beforeAll(async () => {
    await databaseService.connect();
    await Promise.all([
      WarehouseModel.syncIndexes(),
      InventoryItemModel.syncIndexes(),
      InventoryMovementModel.syncIndexes(),
      StockTransferModel.syncIndexes(),
      ProductModel.syncIndexes(),
      UserModel.syncIndexes(),
    ]);

    const suffix = Date.now().toString();
    await Promise.all([
      WarehouseModel.deleteMany({ code: /^M17WH-/ }),
      ProductModel.deleteMany({ sku: /^M17INV-/ }),
      CategoryModel.deleteMany({ slug: 'm17-inv-cat' }),
      BrandModel.deleteMany({ slug: 'm17-inv-brand' }),
    ]);

    adminAuth = await createAndLoginUser(app, 'admin', '+919988776655', suffix);
    managerAuth = await createAndLoginUser(app, 'inventory_manager', '+919988776656', suffix);

    const [cat, br] = await Promise.all([
      CategoryModel.create({
        name: 'M17 Inv Cat',
        slug: 'm17-inv-cat',
        image: { url: '/images/categories/electronics.svg', alt: 'Inv Cat' },
      }),
      BrandModel.create({ name: 'M17 Inv Brand', slug: 'm17-inv-brand' }),
    ]);

    const prod = await ProductModel.create({
      name: 'M17 Studio Monitor',
      slug: `m17-studio-monitor-${suffix}`,
      sku: `M17INV-MON-${suffix}`,
      shortDescription: 'Studio monitor',
      fullDescription: 'Reference studio monitor',
      brand: br._id,
      category: cat._id,
      pricing: {
        sellingPrice: 19999,
        originalPrice: 22999,
        costPrice: 12000,
        minimumSellingPrice: 15000,
      },
      mainImage: {
        url: '/images/categories/electronics.svg',
        publicId: 'inv-tmp',
        alt: 'Monitor',
        width: 400,
        height: 400,
        order: 0,
      },
      status: 'active',
      publicationStatus: 'published',
      availability: 'out_of_stock',
      stockCount: 0,
      lowStockThreshold: 5,
    });
    productId = prod._id.toString();
  });

  afterAll(async () => {
    await Promise.all([
      InventoryMovementModel.deleteMany({
        product: productId ? new mongoose.Types.ObjectId(productId) : undefined,
      }),
      InventoryItemModel.deleteMany({
        product: productId ? new mongoose.Types.ObjectId(productId) : undefined,
      }),
      StockTransferModel.deleteMany({ notes: /M17Test/ }),
      WarehouseModel.deleteMany({ code: /^M17WH-/ }),
      ProductModel.deleteMany({ sku: /^M17INV-/ }),
      CategoryModel.deleteMany({ slug: 'm17-inv-cat' }),
      BrandModel.deleteMany({ slug: 'm17-inv-brand' }),
      UserModel.deleteMany({ email: /^mod17inv-/ }),
      AuthAuditLogModel.deleteMany({ targetResource: /^(warehouse|inventory|stock_transfer):/ }),
    ]);
    await databaseService.disconnect();
  });

  it('creates primary and secondary warehouses and enforces duplicate code rejection', async () => {
    const wh1 = await request(app)
      .post('/api/v1/admin/warehouses')
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf)
      .send({
        name: 'Bengaluru Fulfillment Center',
        code: 'M17WH-BLR',
        addressLine1: 'Plot 12 Electronic City',
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560100',
        isPrimary: true,
      });
    expect(wh1.status).toBe(201);
    primaryWhId = (wh1.body as Envelope<{ warehouse: WarehouseDto }>).data.warehouse.id;

    const dup = await request(app)
      .post('/api/v1/admin/warehouses')
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf)
      .send({
        name: 'Dup Hub',
        code: 'M17WH-BLR',
        addressLine1: 'Addr',
        city: 'BLR',
        state: 'KA',
        postalCode: '560100',
      });
    expect(dup.status).toBe(409);

    const wh2 = await request(app)
      .post('/api/v1/admin/warehouses')
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf)
      .send({
        name: 'Mumbai Hub',
        code: 'M17WH-BOM',
        addressLine1: 'Bhiwandi Logistics Park',
        city: 'Mumbai',
        state: 'Maharashtra',
        postalCode: '421302',
      });
    expect(wh2.status).toBe(201);
    secondaryWhId = (wh2.body as Envelope<{ warehouse: WarehouseDto }>).data.warehouse.id;
  });

  it('receives stock idempotently, gates cost visibility by RBAC, syncs storefront product stock, and rejects negative adjustments', async () => {
    // Manager without inventory:view_cost cannot pass unitCost
    const deniedCost = await request(app)
      .post('/api/v1/admin/inventory/receive')
      .set('Cookie', managerAuth.cookieHeader)
      .set('X-CSRF-Token', managerAuth.csrf)
      .send({
        productId,
        warehouseId: primaryWhId,
        quantity: 5,
        unitCost: 11500,
      });
    expect(deniedCost.status).toBe(403);

    // Admin receives 10 units with idempotency key & unitCost
    const idempKey = `m17-rcv-${Date.now()}`;
    const rcv1 = await request(app)
      .post('/api/v1/admin/inventory/receive')
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf)
      .send({
        productId,
        warehouseId: primaryWhId,
        quantity: 10,
        unitCost: 11800,
        purchaseReference: 'PO-M17-01',
        reason: '=CMD|calc!A0 Formula injection test receive',
        idempotencyKey: idempKey,
      });
    expect(rcv1.status).toBe(201);
    const rcvItem = (rcv1.body as Envelope<{ item: InventoryItemDto }>).data.item;
    expect(rcvItem.physicalStock).toBe(10);
    expect(rcvItem.lastCostPrice).toBe(11800);

    // Idempotent retry does not double-count stock
    const rcv2 = await request(app)
      .post('/api/v1/admin/inventory/receive')
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf)
      .send({
        productId,
        warehouseId: primaryWhId,
        quantity: 10,
        idempotencyKey: idempKey,
      });
    expect(rcv2.status).toBe(200);
    expect(
      (rcv2.body as Envelope<{ item: InventoryItemDto; idempotentReplay: boolean }>).data
        .idempotentReplay,
    ).toBe(true);

    // Verify synced Product stockCount = 10 & availability = in_stock
    const syncedProduct = await ProductModel.findById(productId).lean();
    expect(syncedProduct?.stockCount).toBe(10);
    expect(syncedProduct?.availability).toBe('in_stock');

    // Manager reading inventory gets redacted lastCostPrice: null
    const mgrList = await request(app)
      .get('/api/v1/admin/inventory')
      .set('Cookie', managerAuth.cookieHeader);
    expect(mgrList.status).toBe(200);
    const mgrItems = (mgrList.body as Envelope<{ items: InventoryItemDto[] }>).data.items;
    const foundMgr = mgrItems.find(
      (i) => i.productId === productId && i.warehouseId === primaryWhId,
    );
    expect(foundMgr?.lastCostPrice).toBeNull();

    // Negative stock adjustment exceeding physical (e.g. damaged 99) is rejected 409
    const negAdj = await request(app)
      .post('/api/v1/admin/inventory/adjust')
      .set('Cookie', managerAuth.cookieHeader)
      .set('X-CSRF-Token', managerAuth.csrf)
      .send({
        productId,
        warehouseId: primaryWhId,
        adjustmentType: 'damaged',
        quantity: 99,
        reason: 'Over-deduction test',
      });
    expect(negAdj.status).toBe(409);

    // Valid damaged adjustment (-2) leaves physicalStock = 8
    const okAdj = await request(app)
      .post('/api/v1/admin/inventory/adjust')
      .set('Cookie', managerAuth.cookieHeader)
      .set('X-CSRF-Token', managerAuth.csrf)
      .send({
        productId,
        warehouseId: primaryWhId,
        adjustmentType: 'damaged',
        quantity: 2,
        reason: 'Box corner crushed during QC',
      });
    expect(okAdj.status).toBe(200);
    expect((okAdj.body as Envelope<{ item: InventoryItemDto }>).data.item.physicalStock).toBe(8);
  });

  it('executes inter-warehouse stock transfers with reservation, completion, cancel release, and duplicate completion guard', async () => {
    // Initiate transfer of 3 units BLR -> BOM
    const createTrf = await request(app)
      .post('/api/v1/admin/inventory/transfers')
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf)
      .send({
        sourceWarehouseId: primaryWhId,
        destinationWarehouseId: secondaryWhId,
        items: [{ productId, quantity: 3 }],
        notes: 'M17Test transfer BLR to BOM',
        status: 'initiated',
      });
    expect(createTrf.status).toBe(201);
    const transfer = (createTrf.body as Envelope<{ transfer: StockTransferDto }>).data.transfer;

    // Physical at BLR is still 8, reserved is 3, available is 5 -> storefront stockCount = 5
    const midInv = await InventoryItemModel.findOne({
      product: productId,
      warehouse: primaryWhId,
    }).lean();
    expect(midInv?.physicalStock).toBe(8);
    expect(midInv?.reservedStock).toBe(3);

    // Dispatch & complete
    const dispatchRes = await request(app)
      .post(`/api/v1/admin/inventory/transfers/${transfer.id}/dispatch`)
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf)
      .send({});
    expect(dispatchRes.status).toBe(200);

    const completeRes = await request(app)
      .post(`/api/v1/admin/inventory/transfers/${transfer.id}/complete`)
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf)
      .send({});
    expect(completeRes.status).toBe(200);

    // Duplicate completion is rejected 409
    const dupComplete = await request(app)
      .post(`/api/v1/admin/inventory/transfers/${transfer.id}/complete`)
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf)
      .send({});
    expect(dupComplete.status).toBe(409);

    // BLR = 5 physical (0 reserved), BOM = 3 physical, total = 8
    const [blrInv, bomInv, syncedProd] = await Promise.all([
      InventoryItemModel.findOne({ product: productId, warehouse: primaryWhId }).lean(),
      InventoryItemModel.findOne({ product: productId, warehouse: secondaryWhId }).lean(),
      ProductModel.findById(productId).lean(),
    ]);
    expect(blrInv?.physicalStock).toBe(5);
    expect(blrInv?.reservedStock).toBe(0);
    expect(bomInv?.physicalStock).toBe(3);
    expect(syncedProd?.stockCount).toBe(8);

    // Cancel path: initiate transfer of 2 units BOM -> BLR, then cancel and verify reservation released cleanly
    const trfCancelCreate = await request(app)
      .post('/api/v1/admin/inventory/transfers')
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf)
      .send({
        sourceWarehouseId: secondaryWhId,
        destinationWarehouseId: primaryWhId,
        items: [{ productId, quantity: 2 }],
        notes: 'M17Test transfer cancel test',
      });
    expect(trfCancelCreate.status).toBe(201);
    const t2Id = (trfCancelCreate.body as Envelope<{ transfer: StockTransferDto }>).data.transfer
      .id;

    const cancelRes = await request(app)
      .post(`/api/v1/admin/inventory/transfers/${t2Id}/cancel`)
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf)
      .send({ reason: 'Truck delayed' });
    expect(cancelRes.status).toBe(200);

    const bomAfterCancel = await InventoryItemModel.findOne({
      product: productId,
      warehouse: secondaryWhId,
    }).lean();
    expect(bomAfterCancel?.reservedStock).toBe(0);
    expect(bomAfterCancel?.physicalStock).toBe(3);
  });

  it('prevents concurrent order overselling across warehouses and rejects movement mutation & formula CSV injection', async () => {
    const prodDoc = await ProductModel.findById(productId).lean();
    if (!prodDoc) throw new Error('Product missing');

    // Total available is 8 (BLR 5 + BOM 3). Race two 6-unit checkouts simultaneously!
    const [r1, r2] = await Promise.allSettled([
      orderInventoryService.deductStockForOrder([
        {
          productId,
          productName: prodDoc.name,
          variantId: null,
          sku: prodDoc.sku,
          quantity: 6,
        },
      ]),
      orderInventoryService.deductStockForOrder([
        {
          productId,
          productName: prodDoc.name,
          variantId: null,
          sku: prodDoc.sku,
          quantity: 6,
        },
      ]),
    ]);

    const successes = [r1, r2].filter((r) => r.status === 'fulfilled');
    const failures = [r1, r2].filter((r) => r.status === 'rejected');
    expect(successes.length).toBe(1);
    expect(failures.length).toBe(1);

    const winningAllocations = (
      successes[0] as PromiseFulfilledResult<
        Awaited<ReturnType<typeof orderInventoryService.deductStockForOrder>>
      >
    ).value;
    const afterRaceProd = await ProductModel.findById(productId).lean();
    expect(afterRaceProd?.stockCount).toBe(2);

    // Restore deduction cleanly
    const restored = await orderInventoryService.restoreDeductions(winningAllocations);
    expect(restored.length).toBeGreaterThan(0);
    const afterRestoreProd = await ProductModel.findById(productId).lean();
    expect(afterRestoreProd?.stockCount).toBe(8);

    // Immutable movement ledger refuses updates/deletes
    const movRes = await request(app)
      .get('/api/v1/admin/inventory/movements?limit=10')
      .set('Cookie', adminAuth.cookieHeader);
    expect(movRes.status).toBe(200);
    const movs = (movRes.body as Envelope<{ movements: InventoryMovementDto[] }>).data.movements;
    expect(movs.length).toBeGreaterThan(0);

    await expect(
      InventoryMovementModel.updateOne({ _id: movs[0]!.id }, { $set: { reason: 'tampered' } }),
    ).rejects.toThrow(/immutable/i);

    // CSV export neutralizes formula injection (=CMD -> '=CMD)
    const csvRes = await request(app)
      .get('/api/v1/admin/inventory/movements/export')
      .set('Cookie', adminAuth.cookieHeader);
    expect(csvRes.status).toBe(200);
    expect(csvRes.text).toContain("'=CMD|calc!A0 Formula injection test receive");

    // Warehouse with inventory cannot be hard-deleted (409 WAREHOUSE_IN_USE)
    const whDeleteBlocked = await request(app)
      .delete(`/api/v1/admin/warehouses/${secondaryWhId}?mode=delete`)
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf);
    expect(whDeleteBlocked.status).toBe(409);

    // Deactivating secondary warehouse removes its 3 units from storefront stock immediately (8 -> 5)
    const whDeactivate = await request(app)
      .delete(`/api/v1/admin/warehouses/${secondaryWhId}?mode=deactivate`)
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf);
    expect(whDeactivate.status).toBe(200);

    const afterDeactivateProd = await ProductModel.findById(productId).lean();
    expect(afterDeactivateProd?.stockCount).toBe(5);
  });
});
