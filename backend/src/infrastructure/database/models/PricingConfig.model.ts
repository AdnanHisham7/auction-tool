import mongoose, { Schema, Document } from 'mongoose';

export type PricingPortalType =
  | 'tournament_only'
  | 'auction_only'
  | 'auction_tournament'
  | 'registration_fee'
  | 'auction_upgrade';

export type PricingCycle = 'monthly' | 'yearly';

export interface IPricingConfig extends Document {
  portalType: PricingPortalType;
  cycle: PricingCycle;
  amount: number;
  currency: string;
  description?: string;
  isActive: boolean;
  updatedBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const PricingConfigSchema = new Schema<IPricingConfig>(
  {
    portalType: {
      type: String,
      enum: ['tournament_only', 'auction_only', 'auction_tournament', 'registration_fee', 'auction_upgrade'],
      required: true,
    },
    cycle: { type: String, enum: ['monthly', 'yearly'], required: true },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, default: 'INR' },
    description: { type: String },
    isActive: { type: Boolean, default: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

PricingConfigSchema.index({ portalType: 1, cycle: 1 }, { unique: true });

export const PricingConfigModel = mongoose.model<IPricingConfig>('PricingConfig', PricingConfigSchema);
