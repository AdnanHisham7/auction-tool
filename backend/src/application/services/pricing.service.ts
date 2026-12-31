import { PricingConfigModel, PricingPortalType, PricingCycle } from '../../infrastructure/database/models/PricingConfig.model';
import { AppError } from '../../utils/response';

export class PricingService {
  static async listAll() {
    return PricingConfigModel.find().sort({ portalType: 1, cycle: 1 }).lean();
  }

  static async listPublic() {
    return PricingConfigModel.find({ isActive: true }).select('-updatedBy').sort({ portalType: 1, cycle: 1 }).lean();
  }

  static async upsert(
    portalType: PricingPortalType,
    cycle: PricingCycle,
    data: { amount: number; currency?: string; description?: string; isActive?: boolean; updatedBy: string }
  ) {
    const config = await PricingConfigModel.findOneAndUpdate(
      { portalType, cycle },
      {
        $set: {
          amount: data.amount,
          currency: data.currency ?? 'INR',
          description: data.description,
          isActive: data.isActive ?? true,
          updatedBy: data.updatedBy,
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    return config;
  }
}
