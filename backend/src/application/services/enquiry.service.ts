import bcrypt from 'bcryptjs';
import { EnquiryModel, EnquiryPortalType } from '../../infrastructure/database/models/Enquiry.model';
import { AssociationModel } from '../../infrastructure/database/models/Tournament.model';
import { UserModel } from '../../infrastructure/database/models/User.model';
import { SubscriptionModel } from '../../infrastructure/database/models/Subscription.model';
import {
  PricingConfigModel,
  PricingCycle,
  PricingPortalType,
} from '../../infrastructure/database/models/PricingConfig.model';
import { AppError } from '../../utils/response';
import { assertObjectId, clampPagination } from '../../utils/validation';
import { logger } from '../../utils/logger';
import { EmailService } from '../../infrastructure/email/email.service';
import { addUtcPeriodEnd, startOfUtcDay } from './subscription.service';

const ALLOWED_PORTAL_TYPES: PricingPortalType[] = [
  'tournament_only',
  'auction_only',
  'auction_tournament',
];

function buildSlug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-') + '-' + Date.now();
}

export class EnquiryService {
  static async create(data: {
    name: string;
    email: string;
    phone?: string;
    organisation?: string;
    portalType: EnquiryPortalType;
    message: string;
  }) {
    // Allowlist strictly — prevent status/adminNotes mass assignment
    const created = await EnquiryModel.create({
      name: data.name.trim(),
      email: data.email.toLowerCase().trim(),
      phone: data.phone?.trim(),
      organisation: data.organisation?.trim(),
      portalType: data.portalType,
      message: data.message.trim(),
      status: 'new',
    });

    // Notify SUPER_ADMIN_EMAIL asynchronously without delaying the user response
    EmailService.sendNewEnquiryNotification({
      name: created.name,
      email: created.email,
      phone: created.phone,
      organisation: created.organisation,
      portalType: created.portalType,
      message: created.message,
    }).catch((err) => logger.warn('Failed to send enquiry notification email:', err));

    return created;
  }

  static async list(filter: { status?: string; portalType?: string; page?: number; limit?: number }) {
    const query: Record<string, unknown> = {};
    if (filter.status) query.status = filter.status;
    if (filter.portalType) query.portalType = filter.portalType;

    const { page, limit, skip } = clampPagination(filter.page, filter.limit);

    const [enquiries, total] = await Promise.all([
      EnquiryModel.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      EnquiryModel.countDocuments(query),
    ]);

    return { enquiries, total, page, limit };
  }

  static async getById(id: string) {
    assertObjectId(id, 'enquiry ID');
    const enquiry = await EnquiryModel.findById(id).lean();
    if (!enquiry) throw new AppError('Enquiry not found', 404);
    return enquiry;
  }

  static async update(id: string, data: { status?: string; adminNotes?: string }) {
    assertObjectId(id, 'enquiry ID');
    const safe: Record<string, unknown> = {};
    if (data.status) safe.status = data.status;
    if (data.adminNotes !== undefined) safe.adminNotes = data.adminNotes;

    const enquiry = await EnquiryModel.findByIdAndUpdate(
      id,
      { $set: safe },
      { new: true, runValidators: true }
    );
    if (!enquiry) throw new AppError('Enquiry not found', 404);
    return enquiry;
  }

  static async convertToAssociation(
    enquiryId: string,
    adminUserId: string,
    data: {
      firstName: string;
      lastName?: string;
      email: string;
      password: string;
      associationName: string;
      country: string;
      city?: string;
      contactPhone?: string;
      portalType: PricingPortalType;
      subscriptionCycle: PricingCycle;
      subscriptionStartDate: Date | string;
      registrationFee?: number;
      registrationPaymentRef?: string;
      subscriptionAmount?: number;
      markFirstPeriodPaid?: boolean;
    }
  ) {
    assertObjectId(enquiryId, 'enquiry ID');
    if (!ALLOWED_PORTAL_TYPES.includes(data.portalType)) {
      throw new AppError('Invalid portalType for association onboarding', 400);
    }
    const startDateRaw = new Date(data.subscriptionStartDate);
    if (Number.isNaN(startDateRaw.getTime())) {
      throw new AppError('Invalid subscriptionStartDate', 400);
    }

    const enquiry = await EnquiryModel.findById(enquiryId);
    if (!enquiry) throw new AppError('Enquiry not found', 404);
    if (enquiry.status === 'converted') throw new AppError('Enquiry already converted', 400);

    const existing = await UserModel.findOne({ email: data.email.toLowerCase() });
    if (existing) throw new AppError('Email already registered', 409);

    let subscriptionAmount = data.subscriptionAmount;
    if (subscriptionAmount === undefined || subscriptionAmount === null) {
      const pricing = await PricingConfigModel.findOne({
        portalType: data.portalType,
        cycle: data.subscriptionCycle,
        isActive: true,
      });
      if (!pricing) {
        throw new AppError(
          `No active pricing configured for ${data.portalType} (${data.subscriptionCycle}). Please specify subscriptionAmount explicitly.`,
          400
        );
      }
      subscriptionAmount = pricing.amount;
    }
    if (!Number.isFinite(subscriptionAmount) || subscriptionAmount < 0) {
      throw new AppError('Invalid subscriptionAmount', 400);
    }

    const passwordHash = await bcrypt.hash(data.password, 12);

    let user: any = null;
    let association: any = null;
    let subscription: any = null;

    try {
      user = await UserModel.create({
        email: data.email.toLowerCase().trim(),
        passwordHash,
        firstName: data.firstName.trim(),
        lastName: (data.lastName || '').trim(),
        role: 'association',
        phone: data.contactPhone?.trim(),
        isActive: true,
        isEmailVerified: true,
        refreshTokens: [],
      });

      const slug = buildSlug(data.associationName);
      association = await AssociationModel.create({
        ownerId: user._id,
        name: data.associationName.trim(),
        slug,
        country: data.country.trim(),
        city: data.city?.trim(),
        contactEmail: data.email.toLowerCase().trim(),
        contactPhone: data.contactPhone?.trim(),
        isVerified: true,
        isActive: true,
        portalType: data.portalType,
        registrationFee: data.registrationFee,
        registrationPaymentRef: data.registrationPaymentRef,
        onboardedBy: adminUserId,
      });

      await UserModel.findByIdAndUpdate(user._id, { associationId: association._id });

      const periodStart = startOfUtcDay(startDateRaw);
      const periodEnd = addUtcPeriodEnd(periodStart, data.subscriptionCycle);
      const isPaid = Boolean(data.markFirstPeriodPaid || data.registrationPaymentRef);

      subscription = await SubscriptionModel.create({
        associationId: association._id,
        portalType: data.portalType,
        cycle: data.subscriptionCycle,
        status: 'active',
        startDate: periodStart,
        periods: [
          {
            periodStart,
            periodEnd,
            amount: subscriptionAmount,
            paymentStatus: isPaid ? 'paid' : 'unpaid',
            ...(isPaid
              ? {
                  paymentDate: new Date(),
                  paymentReference: data.registrationPaymentRef,
                  markedPaidBy: adminUserId,
                }
              : {}),
          },
        ],
        createdBy: adminUserId,
      });

      await AssociationModel.findByIdAndUpdate(association._id, { subscriptionId: subscription._id });
      await EnquiryModel.findByIdAndUpdate(enquiryId, {
        status: 'converted',
        convertedAssociationId: association._id,
      });

      return { user, association, subscription };
    } catch (err) {
      // Full reverse-order rollback to prevent orphaned records
      if (subscription?._id) await SubscriptionModel.findByIdAndDelete(subscription._id);
      if (association?._id) await AssociationModel.findByIdAndDelete(association._id);
      if (user?._id) await UserModel.findByIdAndDelete(user._id);
      throw err;
    }
  }
}
