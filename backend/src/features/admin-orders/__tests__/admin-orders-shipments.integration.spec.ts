import crypto from 'node:crypto';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../../app';
import type { UserRole } from '../../../authorization/constants/roles';
import { envConfig } from '../../../config/env.config';
import { BrandModel } from '../../../modules/brands/models/brand.model';
import { CategoryModel } from '../../../modules/categories/models/category.model';
import { ProductModel } from '../../../modules/products/models/product.model';
import { AuthAuditLogModel } from '../../../modules/users/models/auth-audit-log.model';
import { UserModel } from '../../../modules/users/models/user.model';
import { databaseService } from '../../../services/database.service';
import { AddressModel } from '../../addresses/models/address.model';
import { InventoryItemModel } from '../../admin-inventory/models/inventory-item.model';
import { WarehouseModel } from '../../admin-inventory/models/warehouse.model';
import { CartModel } from '../../cart/models/cart.model';
import { CheckoutSessionModel } from '../../checkout/models/checkout-session.model';
import { InventoryMovementModel } from '../../orders/models/inventory-movement.model';
import { OrderStatusHistoryModel } from '../../orders/models/order-status-history.model';
import { OrderModel } from '../../orders/models/order.model';
import { PaymentModel } from '../../payments/models/payment.model';
import { OrderInternalNoteModel } from '../models/order-internal-note.model';
import { ShipmentTrackingEventModel } from '../models/shipment-tracking-event.model';
import { ShipmentModel } from '../models/shipment.model';
import type {
  AdminOrderDetailDto,
  AdminOrderListResponseDto,
  AdminShipmentDto,
  CustomerTrackingWithShipmentsDto,
} from '../types/admin-orders.types';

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
  const email = `mod18-${role}-${suffix}@example.com`;
  await UserModel.deleteMany({ email });

  const regRes = await request(app).post('/api/v1/auth/register').send({
    firstName: 'ModEighteen',
    lastName: 'Tester',
    email,
    password: 'Orders!9876User',
    confirmPassword: 'Orders!9876User',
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
    password: 'Orders!9876User',
  });
  expect(loginRes.status).toBe(200);
  const { cookieHeader, csrf } = extractCookies(loginRes.headers['set-cookie']);
  return { cookieHeader, csrf, userId: user._id.toString() };
}

describe('Module 18 Admin Order Management, Shipments & Delivery Tracking Suite', () => {
  const app = createApp();
  const suffix = Date.now().toString();

  let adminAuth: { cookieHeader: string; csrf: string; userId: string };
  let orderMgrAuth: { cookieHeader: string; csrf: string; userId: string };
  let customerAuth: { cookieHeader: string; csrf: string; userId: string };
  let otherCustomerAuth: { cookieHeader: string; csrf: string; userId: string };

  let productId = '';
  let warehouseId = '';
  let orderId1 = '';
  let orderNumber1 = '';
  let orderItem1Id = '';
  let orderId2 = '';
  let shipment1Id = '';
  let shipment2Id = '';

  const previousShippingSecret = envConfig.shippingWebhookSecret;

  beforeAll(async () => {
    await databaseService.connect();
    await Promise.all([
      OrderModel.syncIndexes(),
      ShipmentModel.syncIndexes(),
      ShipmentTrackingEventModel.syncIndexes(),
      OrderInternalNoteModel.syncIndexes(),
      WarehouseModel.syncIndexes(),
      InventoryItemModel.syncIndexes(),
      UserModel.syncIndexes(),
    ]);

    (envConfig as { shippingWebhookSecret: string }).shippingWebhookSecret =
      'mod18-test-webhook-secret';

    adminAuth = await createAndLoginUser(app, 'admin', '+919800110001', suffix);
    orderMgrAuth = await createAndLoginUser(app, 'order_manager', '+919800110002', suffix);
    customerAuth = await createAndLoginUser(app, 'customer', '+919800110003', `c1-${suffix}`);
    otherCustomerAuth = await createAndLoginUser(app, 'customer', '+919800110004', `c2-${suffix}`);

    const [cat, br] = await Promise.all([
      CategoryModel.create({
        name: 'Mod18 Category',
        slug: `m18-cat-${suffix}`,
        image: { url: '/images/categories/electronics.svg', alt: 'm18' },
      }),
      BrandModel.create({ name: 'Mod18 Brand', slug: `m18-brand-${suffix}` }),
    ]);

    const wh = await WarehouseModel.create({
      name: 'Mumbai Hub M18',
      code: `M18WH-${suffix.slice(-5)}`,
      addressLine1: 'Plot 5 Bhiwandi',
      city: 'Mumbai',
      state: 'Maharashtra',
      postalCode: '421302',
      isPrimary: true,
      status: 'active',
    });
    warehouseId = wh._id.toString();

    const prod = await ProductModel.create({
      name: 'M18 Studio Microphone',
      slug: `m18-mic-${suffix}`,
      sku: `M18-MIC-${suffix}`,
      shortDescription: 'Condenser mic',
      fullDescription: 'Broadcast condenser microphone',
      brand: br._id,
      category: cat._id,
      pricing: {
        sellingPrice: 5000,
        originalPrice: 6000,
        costPrice: 2500,
        minimumSellingPrice: 3500,
      },
      mainImage: {
        url: '/images/categories/electronics.svg',
        publicId: 'm18',
        alt: 'Mic',
        width: 400,
        height: 400,
        order: 0,
      },
      status: 'active',
      publicationStatus: 'published',
      availability: 'in_stock',
      stockCount: 20,
    });
    productId = prod._id.toString();

    await InventoryItemModel.create({
      product: prod._id,
      variantSku: null,
      sku: prod.sku,
      warehouse: wh._id,
      physicalStock: 20,
      reservedStock: 0,
      reorderLevel: 5,
    });

    const seedPaidOrder = async (
      ordNum: string,
      qty: number,
      status: 'confirmed' | 'cancellation_requested' = 'confirmed',
    ) => {
      const ckId = new mongoose.Types.ObjectId();
      const payRef = `PAY-M18-${ordNum}`;
      const provOrderId = `order_m18_${ordNum}`;
      const provPayId = `pay_m18_${ordNum}`;
      const pay = await new PaymentModel({
        paymentReference: payRef,
        user: new mongoose.Types.ObjectId(customerAuth.userId),
        checkoutSession: ckId,
        checkoutReference: `CHK-M18-${ordNum}`,
        idempotencyKey: `idem-pay-${ordNum}`,
        provider: 'razorpay',
        providerOrderId: provOrderId,
        providerPaymentId: provPayId,
        method: 'upi',
        currency: 'INR',
        amountMinor: 500000 * qty,
        refundedAmountMinor: 0,
        status: 'captured',
        verificationStatus: 'verified',
        paidAt: new Date(),
      }).save();

      const orderDoc = await OrderModel.create({
        orderNumber: ordNum,
        user: new mongoose.Types.ObjectId(customerAuth.userId),
        checkoutSession: ckId,
        checkoutReference: `CHK-M18-${ordNum}`,
        payment: pay._id,
        paymentReference: payRef,
        providerPaymentId: provPayId,
        source: 'web_checkout',
        idempotencyKey: `idem-${ordNum}`,
        items: [
          {
            product: prod._id,
            productName: prod.name,
            productSlug: prod.slug,
            sku: prod.sku,
            variantId: null,
            productImage: '/images/categories/electronics.svg',
            selectedVariant: {},
            selectedSpecifications: [],
            quantity: qty,
            originalUnitPricePaise: 600000,
            discountPerUnitPaise: 100000,
            finalUnitPricePaise: 500000,
            discountPercentage: 17,
            taxRateBps: 1800,
            taxPercentage: 18,
            taxInclusive: true,
            taxAmountPaise: 76271 * qty,
            lineSubtotalPaise: 500000 * qty,
            lineTotalPaise: 500000 * qty,
          },
        ],
        shippingAddressSnapshot: {
          fullName: 'Asha Customer',
          mobile: '+919800110003',
          alternateMobile: null,
          email: customerAuth.userId,
          addressLine1: '42 MG Road',
          addressLine2: 'Suite 3',
          landmark: null,
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: '560001',
          country: 'India',
          addressType: 'home',
        },
        billingAddressSnapshot: {
          fullName: 'Asha Customer',
          mobile: '+919800110003',
          alternateMobile: null,
          email: null,
          addressLine1: '42 MG Road',
          addressLine2: 'Suite 3',
          landmark: null,
          city: 'Bengaluru',
          state: 'Karnataka',
          postalCode: '560001',
          country: 'India',
          addressType: 'home',
        },
        shippingMethod: 'standard',
        shippingOptionSnapshot: {
          code: 'standard',
          name: 'Standard Ground',
          estimatedDeliveryWindow: '3-5 business days',
          isEstimateOnly: true,
          description: 'Standard delivery',
          chargePaise: 9900,
        },
        pricing: {
          subtotalPaise: 600000 * qty,
          itemDiscountsPaise: 100000 * qty,
          couponDiscountPaise: 0,
          netMerchandisePaise: 500000 * qty,
          shippingChargesPaise: 9900,
          taxAmountPaise: 76271 * qty,
          taxIncludedInPricesPaise: 76271 * qty,
          exclusiveTaxPaise: 0,
          grandTotalPaise: 500000 * qty + 9900,
          currency: 'INR',
        },
        paymentSnapshot: {
          method: 'upi',
          provider: 'razorpay',
          providerOrderId: provOrderId,
          providerPaymentId: provPayId,
          status: 'captured',
          verificationStatus: 'verified',
          paidAt: new Date(),
        },
        fulfillmentStatus: status,
        inventorySynced: true,
        confirmedAt: new Date(),
      });

      await InventoryItemModel.updateOne(
        { product: prod._id, warehouse: wh._id },
        { $inc: { physicalStock: -qty } },
      ).exec();
      await InventoryMovementModel.create({
        product: prod._id,
        variantId: null,
        sku: prod.sku,
        warehouse: wh._id,
        order: orderDoc._id,
        orderNumber: orderDoc.orderNumber,
        movementType: 'order_deduction',
        quantityDelta: -qty,
        previousStock: 20,
        newStock: 20 - qty,
        referenceType: 'order',
        referenceId: orderDoc._id.toString(),
      });

      return orderDoc;
    };

    const o1 = await seedPaidOrder(`ORD-M18A-${suffix.slice(-5)}`, 4, 'confirmed');
    orderId1 = o1._id.toString();
    orderNumber1 = o1.orderNumber;
    orderItem1Id = o1.items[0]!._id.toString();

    const o2 = await seedPaidOrder(`ORD-M18B-${suffix.slice(-5)}`, 2, 'cancellation_requested');
    orderId2 = o2._id.toString();
  });

  afterAll(async () => {
    (envConfig as { shippingWebhookSecret: string }).shippingWebhookSecret = previousShippingSecret;
    const ordIds = [orderId1, orderId2]
      .filter(Boolean)
      .map((id) => new mongoose.Types.ObjectId(id));
    await Promise.all([
      ShipmentTrackingEventModel.deleteMany({ order: { $in: ordIds } }),
      ShipmentModel.deleteMany({ order: { $in: ordIds } }),
      OrderInternalNoteModel.deleteMany({ order: { $in: ordIds } }),
      OrderStatusHistoryModel.deleteMany({ order: { $in: ordIds } }),
      InventoryMovementModel.deleteMany({ order: { $in: ordIds } }),
      OrderModel.deleteMany({ _id: { $in: ordIds } }),
      PaymentModel.deleteMany({ paymentReference: /^PAY-M18-/ }),
      InventoryItemModel.deleteMany({
        product: productId ? new mongoose.Types.ObjectId(productId) : undefined,
      }),
      WarehouseModel.deleteMany({ code: /^M18WH-/ }),
      ProductModel.deleteMany({ sku: /^M18-MIC-/ }),
      CategoryModel.deleteMany({ slug: /^m18-cat-/ }),
      BrandModel.deleteMany({ slug: /^m18-brand-/ }),
      AddressModel.deleteMany({}),
      CartModel.deleteMany({}),
      CheckoutSessionModel.deleteMany({}),
      UserModel.deleteMany({ email: /^mod18-/ }),
      AuthAuditLogModel.deleteMany({ targetResource: /^(order|shipment)/ }),
    ]);
    await databaseService.disconnect();
  });

  it('enforces RBAC, masks phone for order_manager, transitions status validly, rejects invalid transitions, assigns manager/hub, and keeps internal notes private', async () => {
    // Customer denied admin orders
    const custDenied = await request(app)
      .get('/api/v1/admin/orders')
      .set('Cookie', customerAuth.cookieHeader);
    expect(custDenied.status).toBe(403);

    // Order manager sees masked phone (lacks customers:read); Admin sees full phone
    const mgrList = await request(app)
      .get(`/api/v1/admin/orders?search=${orderNumber1}`)
      .set('Cookie', orderMgrAuth.cookieHeader);
    expect(mgrList.status).toBe(200);
    const mgrItem = (mgrList.body as Envelope<AdminOrderListResponseDto>).data.orders[0];
    expect(mgrItem?.customerPhone).toBeNull();

    const adminList = await request(app)
      .get(`/api/v1/admin/orders?search=${orderNumber1}`)
      .set('Cookie', adminAuth.cookieHeader);
    expect(adminList.status).toBe(200);
    expect(
      (adminList.body as Envelope<AdminOrderListResponseDto>).data.orders[0]?.customerPhone,
    ).toBe('+919800110003');

    // Invalid jump confirmed -> delivered must fail 409
    const invalidJump = await request(app)
      .patch(`/api/v1/admin/orders/${orderId1}/status`)
      .set('Cookie', orderMgrAuth.cookieHeader)
      .set('X-CSRF-Token', orderMgrAuth.csrf)
      .send({ nextStatus: 'delivered' });
    expect(invalidJump.status).toBe(409);

    // Valid confirmed -> processing with warehouse assignment
    const procRes = await request(app)
      .patch(`/api/v1/admin/orders/${orderId1}/status`)
      .set('Cookie', orderMgrAuth.cookieHeader)
      .set('X-CSRF-Token', orderMgrAuth.csrf)
      .send({ nextStatus: 'processing', warehouseId, reason: 'Started QC pick' });
    expect(procRes.status).toBe(200);
    expect((procRes.body as Envelope<AdminOrderDetailDto>).data.order.fulfillmentStatus).toBe(
      'processing',
    );
    expect((procRes.body as Envelope<AdminOrderDetailDto>).data.warehouse.id).toBe(warehouseId);

    // Assign order manager
    const assignRes = await request(app)
      .patch(`/api/v1/admin/orders/${orderId1}/assignment`)
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf)
      .send({ assignedToUserId: orderMgrAuth.userId });
    expect(assignRes.status).toBe(200);
    expect((assignRes.body as Envelope<AdminOrderDetailDto>).data.assignment.assignedToId).toBe(
      orderMgrAuth.userId,
    );

    // Add private internal note
    const noteRes = await request(app)
      .post(`/api/v1/admin/orders/${orderId1}/notes`)
      .set('Cookie', orderMgrAuth.cookieHeader)
      .set('X-CSRF-Token', orderMgrAuth.csrf)
      .send({ category: 'packing', content: 'SECRET_STAFF_NOTE: Fragile boom arm inside box' });
    expect(noteRes.status).toBe(201);

    // Verify customer API never receives internal note text
    const custOrderRes = await request(app)
      .get(`/api/v1/users/me/orders/${orderNumber1}`)
      .set('Cookie', customerAuth.cookieHeader);
    expect(custOrderRes.status).toBe(200);
    expect(JSON.stringify(custOrderRes.body)).not.toContain('SECRET_STAFF_NOTE');
  });

  it('creates partial shipments, rejects over-shipments & duplicates, verifies signed carrier webhooks & out-of-order safety, and protects customer ownership', async () => {
    // Reject shipping 5 units when only 4 were ordered
    const overShip = await request(app)
      .post('/api/v1/admin/shipments')
      .set('Cookie', orderMgrAuth.cookieHeader)
      .set('X-CSRF-Token', orderMgrAuth.csrf)
      .send({
        orderId: orderId1,
        warehouseId,
        carrierCode: 'manual',
        carrierName: 'Delhivery',
        carrierService: 'Surface',
        items: [{ orderItemId: orderItem1Id, quantity: 5 }],
      });
    expect(overShip.status).toBe(409);

    // Create first partial shipment for 2 units (manual mode, idempotent)
    const shpIdempKey = `m18-shp1-${suffix}`;
    const shp1Create = await request(app)
      .post('/api/v1/admin/shipments')
      .set('Cookie', orderMgrAuth.cookieHeader)
      .set('X-CSRF-Token', orderMgrAuth.csrf)
      .send({
        orderId: orderId1,
        warehouseId,
        carrierCode: 'delhivery',
        carrierName: 'Delhivery',
        carrierService: 'Express Air',
        trackingNumber: `DEL-${suffix}-01`,
        trackingUrl: 'https://track.example.com/1',
        items: [{ orderItemId: orderItem1Id, quantity: 2 }],
        packageCount: 1,
        initialStatus: 'shipped',
        notes: 'STAFF_ONLY_SHIPMENT_MEMO',
        idempotencyKey: shpIdempKey,
      });
    expect(shp1Create.status).toBe(201);
    shipment1Id = (shp1Create.body as Envelope<{ shipment: AdminShipmentDto }>).data.shipment.id;

    // Duplicate idempotency key returns replay without creating second shipment
    const shp1Replay = await request(app)
      .post('/api/v1/admin/shipments')
      .set('Cookie', orderMgrAuth.cookieHeader)
      .set('X-CSRF-Token', orderMgrAuth.csrf)
      .send({
        orderId: orderId1,
        warehouseId,
        carrierCode: 'delhivery',
        carrierName: 'Delhivery',
        carrierService: 'Express Air',
        items: [{ orderItemId: orderItem1Id, quantity: 2 }],
        idempotencyKey: shpIdempKey,
      });
    expect(shp1Replay.status).toBe(200);
    expect((shp1Replay.body as Envelope<{ idempotentReplay: boolean }>).data.idempotentReplay).toBe(
      true,
    );

    // Attempt second shipment for 3 units (only 2 remaining!) -> 409
    const exceedRemaining = await request(app)
      .post('/api/v1/admin/shipments')
      .set('Cookie', orderMgrAuth.cookieHeader)
      .set('X-CSRF-Token', orderMgrAuth.csrf)
      .send({
        orderId: orderId1,
        warehouseId,
        carrierCode: 'manual',
        carrierName: 'Blue Dart',
        carrierService: 'Standard',
        items: [{ orderItemId: orderItem1Id, quantity: 3 }],
      });
    expect(exceedRemaining.status).toBe(409);

    // Valid second partial shipment for remaining 2 units -> total 4/4 covered
    const shp2Create = await request(app)
      .post('/api/v1/admin/shipments')
      .set('Cookie', orderMgrAuth.cookieHeader)
      .set('X-CSRF-Token', orderMgrAuth.csrf)
      .send({
        orderId: orderId1,
        warehouseId,
        carrierCode: 'manual',
        carrierName: 'Blue Dart',
        carrierService: 'Standard',
        trackingNumber: `BD-${suffix}-02`,
        items: [{ orderItemId: orderItem1Id, quantity: 2 }],
        initialStatus: 'shipped',
      });
    expect(shp2Create.status).toBe(201);
    shipment2Id = (shp2Create.body as Envelope<{ shipment: AdminShipmentDto }>).data.shipment.id;

    // Signed webhook test for shipment1
    const sign = (payload: object) => {
      const raw = JSON.stringify(payload);
      const sig = crypto
        .createHmac('sha256', 'mod18-test-webhook-secret')
        .update(Buffer.from(raw, 'utf8'))
        .digest('hex');
      return { raw, sig };
    };

    const badWebhook = await request(app)
      .post('/api/v1/webhooks/shipping/delhivery')
      .set('Content-Type', 'application/json')
      .set('x-shipping-signature', 'invalid-sig')
      .send({
        trackingNumber: `DEL-${suffix}-01`,
        eventId: 'ev1',
        eventCode: 'delivered',
        description: 'Delivered',
      });
    expect(badWebhook.status).toBe(401);

    // Deliver shipment1 via valid signed webhook
    const whPayloadDelivered = {
      trackingNumber: `DEL-${suffix}-01`,
      eventId: 'ev-del-1',
      eventCode: 'delivered',
      description: 'Handed over to recipient',
      location: 'Bengaluru',
      occurredAt: new Date(Date.now() + 60000).toISOString(),
    };
    const signedDel = sign(whPayloadDelivered);
    const okWebhook = await request(app)
      .post('/api/v1/webhooks/shipping/delhivery')
      .set('Content-Type', 'application/json')
      .set('x-shipping-signature', signedDel.sig)
      .send(signedDel.raw);
    expect(okWebhook.status).toBe(200);

    // Duplicate webhook event is deduplicated safely
    const dupWebhook = await request(app)
      .post('/api/v1/webhooks/shipping/delhivery')
      .set('Content-Type', 'application/json')
      .set('x-shipping-signature', signedDel.sig)
      .send(signedDel.raw);
    expect(dupWebhook.status).toBe(200);
    expect((dupWebhook.body as Envelope<{ deduplicated: boolean }>).data.deduplicated).toBe(true);

    // Stale out-of-order webhook (arrived_at_facility) logs in history WITHOUT regressing delivered status back to in_transit!
    const stalePayload = {
      trackingNumber: `DEL-${suffix}-01`,
      eventId: 'ev-stale-hub',
      eventCode: 'arrived_at_facility',
      description: 'Sorted at Mumbai Hub',
      location: 'Mumbai',
      occurredAt: new Date(Date.now() - 60000).toISOString(),
    };
    const signedStale = sign(stalePayload);
    const staleRes = await request(app)
      .post('/api/v1/webhooks/shipping/delhivery')
      .set('Content-Type', 'application/json')
      .set('x-shipping-signature', signedStale.sig)
      .send(signedStale.raw);
    expect(staleRes.status).toBe(200);

    const shp1After = await request(app)
      .get(`/api/v1/admin/shipments/${shipment1Id}`)
      .set('Cookie', adminAuth.cookieHeader);
    expect((shp1After.body as Envelope<{ shipment: AdminShipmentDto }>).data.shipment.status).toBe(
      'delivered',
    );

    // Manual tracking & status completion on shipment2 advances Order to delivered (all 4 units delivered!)
    const trkManual = await request(app)
      .post(`/api/v1/admin/shipments/${shipment2Id}/tracking-events`)
      .set('Cookie', orderMgrAuth.cookieHeader)
      .set('X-CSRF-Token', orderMgrAuth.csrf)
      .send({
        eventCode: 'delivered',
        description: 'Delivered manually by courier',
        location: 'Bengaluru',
      });
    expect(trkManual.status).toBe(201);

    // Customer tracking sees both shipments + 100% progress + zero internal notes!
    const custTrack = await request(app)
      .get(`/api/v1/users/me/orders/${orderNumber1}/tracking`)
      .set('Cookie', customerAuth.cookieHeader);
    expect(custTrack.status).toBe(200);
    const trkData = (custTrack.body as Envelope<CustomerTrackingWithShipmentsDto>).data;
    expect(trkData.shipments.length).toBe(2);
    expect(trkData.fulfillmentProgress.percentage).toBe(100);
    expect(JSON.stringify(trkData)).not.toContain('STAFF_ONLY_SHIPMENT_MEMO');

    // Different customer cannot access shipment
    const stolen = await request(app)
      .get(`/api/v1/users/me/shipments/${shipment1Id}`)
      .set('Cookie', otherCustomerAuth.cookieHeader);
    expect(stolen.status).toBe(404);

    // Post-delivery cancellation is blocked
    const postDispatchCancel = await request(app)
      .patch(`/api/v1/admin/orders/${orderId1}/status`)
      .set('Cookie', adminAuth.cookieHeader)
      .set('X-CSRF-Token', adminAuth.csrf)
      .send({ nextStatus: 'cancelled', reason: 'Attempt invalid cancel' });
    expect(postDispatchCancel.status).toBe(409);
  });

  it('processes cancellation approval cleanly and restores inventory once without duplication', async () => {
    const whInvBefore = await InventoryItemModel.findOne({
      product: productId,
      warehouse: warehouseId,
    }).lean();
    const stockBefore = whInvBefore?.physicalStock ?? 0;

    // Order2 has qty=2 in cancellation_requested status -> approve cancellation
    const approveRes = await request(app)
      .post(`/api/v1/admin/orders/${orderId2}/cancellation-decision`)
      .set('Cookie', orderMgrAuth.cookieHeader)
      .set('X-CSRF-Token', orderMgrAuth.csrf)
      .send({ decision: 'approve', reason: 'Approved before packing' });
    expect(approveRes.status).toBe(200);
    expect((approveRes.body as Envelope<AdminOrderDetailDto>).data.order.fulfillmentStatus).toBe(
      'cancelled',
    );

    const whInvAfter = await InventoryItemModel.findOne({
      product: productId,
      warehouse: warehouseId,
    }).lean();
    expect(whInvAfter?.physicalStock).toBe(stockBefore + 2);

    // Second approval attempt is blocked cleanly (409) so stock can never restore twice
    const doubleApprove = await request(app)
      .post(`/api/v1/admin/orders/${orderId2}/cancellation-decision`)
      .set('Cookie', orderMgrAuth.cookieHeader)
      .set('X-CSRF-Token', orderMgrAuth.csrf)
      .send({ decision: 'approve', reason: 'Duplicate check' });
    expect(doubleApprove.status).toBe(409);
  });
});
