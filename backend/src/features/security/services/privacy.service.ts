import crypto from 'node:crypto';
import type { Request } from 'express';
import mongoose from 'mongoose';
import { HTTP_STATUS } from '../../../constants/http-status.constants';
import { passwordService } from '../../../modules/auth/services/password.service';
import { sessionRepository } from '../../../modules/auth/repositories/session.repository';
import { extractRequestMeta } from '../../../modules/auth/utils/cookie.util';
import { RefreshSessionModel } from '../../../modules/users/models/refresh-session.model';
import {
  extractUserRoles,
  mapUserToPublicDto,
  UserModel,
} from '../../../modules/users/models/user.model';
import { UserRepository } from '../../../modules/users/repositories/user.repository';
import { ApiError } from '../../../utils/api-error.util';
import { AddressModel, mapAddressToPublicDto } from '../../addresses/models/address.model';
import { OrderModel } from '../../orders/models/order.model';
import { ProductReviewModel } from '../../reviews/models/product-review.model';
import { SupportTicketModel } from '../../support/models/support-ticket.model';
import { auditLogService } from './audit-log.service';

export class PrivacyService {
  constructor(private readonly userRepository: UserRepository = new UserRepository()) {}

  public async exportCustomerData(userId: string, req: Request) {
    if (!mongoose.isValidObjectId(userId)) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Invalid authenticated customer identifier');
    }

    const userObjId = new mongoose.Types.ObjectId(userId);
    const userDoc = await this.userRepository.findById(userId);
    if (!userDoc) {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Account not found');
    }

    const [addresses, orders, supportTickets, reviews, sessions] = await Promise.all([
      AddressModel.find({ user: userObjId, isArchived: false }).exec(),
      OrderModel.find({ user: userObjId })
        .select('orderNumber fulfillmentStatus pricing createdAt shippingAddressSnapshot items')
        .sort({ createdAt: -1 })
        .limit(100)
        .lean()
        .exec(),
      SupportTicketModel.find({ customer: userObjId })
        .select('ticketNumber subject category priority status createdAt updatedAt')
        .sort({ createdAt: -1 })
        .limit(100)
        .lean()
        .exec(),
      ProductReviewModel.find({ customer: userObjId, isDeleted: false })
        .select('product rating title description status verifiedPurchase createdAt')
        .sort({ createdAt: -1 })
        .limit(100)
        .lean()
        .exec(),
      RefreshSessionModel.find({ customerId: userObjId })
        .select('-refreshTokenHash')
        .sort({ createdAt: -1 })
        .limit(50)
        .lean()
        .exec(),
    ]);

    const meta = extractRequestMeta(req);
    await auditLogService.appendAuditRecord({
      eventType: 'privacy_data_exported',
      actorType: 'customer',
      actorUserId: userId,
      customerId: userId,
      action: 'export_personal_data',
      targetResource: `user:${userId}`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      outcome: 'success',
    });

    const safeUser = mapUserToPublicDto(userDoc);
    return {
      exportedAt: new Date().toISOString(),
      disclaimer:
        'Export includes core account, saved addresses, order summaries, public support ticket headers, reviews, and session metadata. Passwords, token hashes, and internal staff notes are omitted.',
      account: {
        id: safeUser.id,
        firstName: safeUser.firstName,
        lastName: safeUser.lastName,
        email: safeUser.email,
        mobileNumber: safeUser.mobileNumber,
        dateOfBirth: safeUser.dateOfBirth,
        gender: safeUser.gender,
        preferences: safeUser.preferences,
        notificationPreferences: safeUser.notificationPreferences,
        createdAt: safeUser.createdAt,
      },
      addresses: addresses.map(mapAddressToPublicDto),
      orders: orders.map((o) => ({
        orderNumber: o.orderNumber,
        status: o.fulfillmentStatus,
        grandTotalPaise: o.pricing?.grandTotalPaise ?? 0,
        currency: o.pricing?.currency ?? 'INR',
        itemCount: Array.isArray(o.items) ? o.items.length : 0,
        createdAt: o.createdAt instanceof Date ? o.createdAt.toISOString() : o.createdAt,
      })),
      supportTickets: supportTickets.map((t) => ({
        ticketNumber: t.ticketNumber,
        subject: t.subject,
        category: t.category,
        priority: t.priority,
        status: t.status,
        createdAt: t.createdAt instanceof Date ? t.createdAt.toISOString() : t.createdAt,
      })),
      reviews: reviews.map((r) => ({
        productId: String(r.product),
        rating: r.rating,
        title: r.title,
        status: r.status,
        verifiedPurchase: Boolean(r.verifiedPurchase),
        createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : r.createdAt,
      })),
      sessions: sessions.map((s) => ({
        id: s._id.toString(),
        deviceLabel: s.deviceInfo?.deviceLabel || 'Web Browser',
        ipAddress: s.deviceInfo?.ipAddress || 'Unknown',
        active: s.revokedAt === null && s.expiresAt.getTime() > Date.now(),
        lastUsedAt: s.lastUsedAt instanceof Date ? s.lastUsedAt.toISOString() : s.lastUsedAt,
        createdAt: s.createdAt instanceof Date ? s.createdAt.toISOString() : s.createdAt,
      })),
    };
  }

  public async anonymizeAndDeactivateAccount(
    userId: string,
    currentPassword: string,
    reason: string,
    req: Request,
  ): Promise<{
    readonly deactivated: boolean;
    readonly anonymizedAt: string;
    readonly retainedRecordsNotice: string;
  }> {
    if (!mongoose.isValidObjectId(userId)) {
      throw new ApiError(HTTP_STATUS.UNAUTHORIZED, 'Invalid authenticated customer identifier');
    }

    const userWithPwd = await this.userRepository.findByIdWithPassword(userId);
    if (!userWithPwd || userWithPwd.accountStatus === 'disabled') {
      throw new ApiError(HTTP_STATUS.NOT_FOUND, 'Active account not found');
    }

    const roles = extractUserRoles(userWithPwd);
    if (roles.some((r) => r !== 'customer')) {
      throw new ApiError(
        HTTP_STATUS.FORBIDDEN,
        'Administrative or staff accounts must be offboarded via super-admin governance rather than self-anonymization.',
      );
    }

    const validPassword = await passwordService.verifyPassword(
      userWithPwd.passwordHash,
      currentPassword,
    );
    if (!validPassword) {
      throw new ApiError(
        HTTP_STATUS.UNAUTHORIZED,
        'Current password verification failed before account anonymization.',
      );
    }

    const now = new Date();
    const anonSuffix = `${userId.slice(-6)}-${crypto.randomBytes(4).toString('hex')}`;
    const anonymizedEmail = `deleted-${anonSuffix}@anonymized.local`;
    const anonymizedMobile = `+000${crypto.randomInt(100000000, 999999999)}`;

    await UserModel.updateOne(
      { _id: userWithPwd._id },
      {
        $set: {
          firstName: 'Deleted',
          lastName: 'Customer',
          email: anonymizedEmail,
          mobileNumber: anonymizedMobile,
          profileImage: '',
          profileImageMeta: null,
          dateOfBirth: null,
          gender: null,
          accountStatus: 'disabled',
          emailVerified: false,
          mobileVerified: false,
          emailVerificationTokenHash: null,
          passwordResetTokenHash: null,
          'preferences.marketingEmails': false,
          'preferences.notifications.promotions': false,
          'notificationPreferences.promotionalEmails': false,
          'notificationPreferences.productAnnouncements': false,
          lastActivityAt: now,
        },
        $inc: { authorizationVersion: 1 },
      },
    ).exec();

    await AddressModel.deleteMany({ user: userWithPwd._id }).exec();
    await sessionRepository.revokeAllCustomerSessions(userWithPwd._id, 'user_revoked');

    const meta = extractRequestMeta(req);
    await auditLogService.appendAuditRecord({
      eventType: 'account_anonymized',
      actorType: 'customer',
      actorUserId: userId,
      customerId: userId,
      action: 'anonymize_customer_account',
      targetResource: `user:${userId}`,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      outcome: 'success',
      reason:
        reason.trim().slice(0, 200) || 'Customer requested account deactivation & anonymization',
    });

    return {
      deactivated: true,
      anonymizedAt: now.toISOString(),
      retainedRecordsNotice:
        'Your profile and saved addresses have been anonymized and all active sessions revoked. Historical orders, invoices, payment/refund records, and security audit entries remain retained for tax, accounting, and fraud-prevention obligations.',
    };
  }
}

export const privacyService = new PrivacyService();
