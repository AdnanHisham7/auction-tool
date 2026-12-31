import {
  PricingConfigModel,
  PricingPortalType,
  PricingCycle,
} from '../../infrastructure/database/models/PricingConfig.model';
import { AppError } from '../../utils/response';

const VALID_PORTAL_TYPES: PricingPortalType[] = [
  'tournament_only',
  'auction_only',
  'auction_tournament',
  'registration_fee',
  'auction_upgrade',
];
const VALID_CYCLES: PricingCycle[] = ['monthly', 'yearly'];

export class PricingService {
  static async listAll() {
    return PricingConfigModel.find().sort({ portalType: 1, cycle: 1 }).lean();
  }

  static async listPublic() {
    return PricingConfigModel.find({ isActive: true })
      .select('-updatedBy')
      .sort({ portalType: 1, cycle: 1 })
      .lean();
  }

  static async upsert(
    portalType: PricingPortalType,
    cycle: PricingCycle,
    data: { amount: number; currency?: string; description?: string; isActive?: boolean; updatedBy: string }
  ) {
    if (!VALID_PORTAL_TYPES.includes(portalType)) {
      throw new AppError('Invalid portalType', 400);
    }
    if (!VALID_CYCLES.includes(cycle)) {
      throw new AppError('Invalid billing cycle', 400);
    }
    if (!Number.isFinite(data.amount) || data.amount < 0) {
      throw new AppError('Amount must be a non-negative number', 400);
    }

    return PricingConfigModel.findOneAndUpdate(
      { portalType, cycle },
      {
        $set: {
          amount: data.amount,
          currency: (data.currency ?? 'INR').toUpperCase(),
          description: data.description,
          isActive: data.isActive ?? true,
          updatedBy: data.updatedBy,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true, runValidators: true }
    );
  }
}
