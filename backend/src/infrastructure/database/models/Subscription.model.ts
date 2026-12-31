import mongoose, { Schema, Document } from 'mongoose';
import { PricingPortalType, PricingCycle } from './PricingConfig.model';

export type SubscriptionStatus = 'active' | 'expired' | 'cancelled';
export type PaymentStatus = 'paid' | 'unpaid' | 'overdue';

export interface ISubscriptionPeriod {
  periodStart: Date;
  periodEnd: Date;
  amount: number;
  paymentStatus: PaymentStatus;
  paymentDate?: Date;
  paymentReference?: string;
  markedPaidBy?: mongoose.Types.ObjectId;
  notes?: string;
}

export interface ISubscription extends Document {
  associationId: mongoose.Types.ObjectId;
  portalType: PricingPortalType;
  cycle: PricingCycle;
  status: SubscriptionStatus;
  startDate: Date;
  periods: ISubscriptionPeriod[];
  createdBy: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const SubscriptionPeriodSchema = new Schema<ISubscriptionPeriod>(
  {
    periodStart: { type: Date, required: true },
    periodEnd: { type: Date, required: true },
    amount: { type: Number, required: true, min: 0 },
    paymentStatus: { type: String, enum: ['paid', 'unpaid', 'overdue'], default: 'unpaid' },
    paymentDate: { type: Date },
    paymentReference: { type: String },
    markedPaidBy: { type: Schema.Types.ObjectId, ref: 'User' },
    notes: { type: String },
  },
  { _id: false }
);

const SubscriptionSchema = new Schema<ISubscription>(
  {
    associationId: { type: Schema.Types.ObjectId, ref: 'Association', required: true, unique: true },
    portalType: {
      type: String,
      enum: ['tournament_only', 'auction_only', 'auction_tournament', 'registration_fee', 'auction_upgrade'],
      required: true,
    },
    cycle: { type: String, enum: ['monthly', 'yearly'], required: true },
    status: { type: String, enum: ['active', 'expired', 'cancelled'], default: 'active' },
    startDate: { type: Date, required: true },
    periods: [SubscriptionPeriodSchema],
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

SubscriptionSchema.index({ associationId: 1 });
SubscriptionSchema.index({ status: 1 });

export const SubscriptionModel = mongoose.model<ISubscription>('Subscription', SubscriptionSchema);
