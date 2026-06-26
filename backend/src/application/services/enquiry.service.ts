import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { EnquiryModel } from '../../infrastructure/database/models/Enquiry.model';
import { AssociationModel } from '../../infrastructure/database/models/Tournament.model';
import { UserModel } from '../../infrastructure/database/models/User.model';
import { SubscriptionModel } from '../../infrastructure/database/models/Subscription.model';
import { PricingConfigModel } from '../../infrastructure/database/models/PricingConfig.model';
import { AppError } from '../../utils/response';
import { SubscriptionService, deriveSubscriptionStatus } from './subscription.service';
import { PricingCycle } from '../../infrastructure/database/models/PricingConfig.model';

function buildSlug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-') + '-' + Date.now();
}

export class EnquiryService {
  static async create(data: {
    name: string;
    email: string;
    phone?: string;
    organisation?: string;
    portalType: 'tournament' | 'auction';
    message: string;
  }) {
    return EnquiryModel.create(data);
  }

  static async list(filter: { status?: string; portalType?: string; page?: number; limit?: number }) {
    const query: any = {};
    if (filter.status) query.status = filter.status;
    if (filter.portalType) query.portalType = filter.portalType;

    const page = filter.page || 1;
    const limit = filter.limit || 20;
    const skip = (page - 1) * limit;

    const [enquiries, total] = await Promise.all([
      EnquiryModel.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      EnquiryModel.countDocuments(query),
    ]);

    return { enquiries, total };
  }

  static async getById(id: string) {
    const enquiry = await EnquiryModel.findById(id).lean();
    if (!enquiry) throw new AppError('Enquiry not found', 404);
    return enquiry;
  }

  static async update(id: string, data: { status?: string; adminNotes?: string }) {
    const enquiry = await EnquiryModel.findByIdAndUpdate(id, { $set: data }, { new: true });
    if (!enquiry) throw new AppError('Enquiry not found', 404);
    return enquiry;
  }

  static async convertToAssociation(
    enquiryId: string,
    adminUserId: string,
    data: {
      firstName: string;
      lastName: string;
      email: string;
      password: string;
      associationName: string;
      country: string;
      city?: string;
      contactPhone?: string;
      portalType: string;
      subscriptionCycle: PricingCycle;
      subscriptionStartDate: Date;
      registrationFee?: number;
      registrationPaymentRef?: string;
      subscriptionAmount?: number;
    }
  ) {
    const enquiry = await EnquiryModel.findById(enquiryId);
    if (!enquiry) throw new AppError('Enquiry not found', 404);
    if (enquiry.status === 'converted') throw new AppError('Enquiry already converted', 400);

    const existing = await UserModel.findOne({ email: data.email.toLowerCase() });
    if (existing) throw new AppError('Email already registered', 409);

    let subscriptionAmount = data.subscriptionAmount;
    if (!subscriptionAmount) {
      const pricing = await PricingConfigModel.findOne({
        portalType: data.portalType,
        cycle: data.subscriptionCycle,
        isActive: true,
      });
      subscriptionAmount = pricing?.amount ?? 0;
    }

    // --- REMOVED TRANSACTION SESSIONS ---
    const passwordHash = await bcrypt.hash(data.password, 12);

    // 1. Create the User
    const user = await UserModel.create({
      email: data.email.toLowerCase(),
      passwordHash,
      firstName: data.firstName,
      lastName: data.lastName,
      role: 'association',
      phone: data.contactPhone,
      isActive: true,
      isEmailVerified: true,
      refreshTokens: [],
    });

    try {
      const slug = buildSlug(data.associationName);
      
      // 2. Create the Association
      const association = await AssociationModel.create({
        ownerId: user._id,
        name: data.associationName,
        slug,
        country: data.country,
        city: data.city,
        contactEmail: data.email.toLowerCase(),
        contactPhone: data.contactPhone,
        isVerified: true,
        isActive: true,
        portalType: data.portalType,
        registrationFee: data.registrationFee,
        registrationPaymentRef: data.registrationPaymentRef,
        onboardedBy: adminUserId,
      });

      // Update User with Association ID
      await UserModel.findByIdAndUpdate(user._id, { associationId: association._id });

      const periodStart = new Date(data.subscriptionStartDate);
      periodStart.setHours(0, 0, 0, 0);
      let periodEnd = new Date(periodStart);
      if (data.subscriptionCycle === 'monthly') {
        periodEnd.setMonth(periodEnd.getMonth() + 1);
      } else {
        periodEnd.setFullYear(periodEnd.getFullYear() + 1);
      }
      periodEnd.setHours(23, 59, 59, 999);

      // 3. Create Subscription
      const subscription = await SubscriptionModel.create({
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
            paymentStatus: 'unpaid',
          },
        ],
        createdBy: adminUserId,
      });

      // Connect references
      await AssociationModel.findByIdAndUpdate(association._id, { subscriptionId: subscription._id });
      await EnquiryModel.findByIdAndUpdate(enquiryId, { status: 'converted', convertedAssociationId: association._id });

      return { user, association, subscription };
    } catch (err) {
      // Manual cleanup block: If things fail after user creation, remove the partial user
      await UserModel.findByIdAndDelete(user._id);
      throw err;
    }
  }
}
