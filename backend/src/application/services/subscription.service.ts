import { SubscriptionModel, ISubscription, ISubscriptionPeriod } from '../../infrastructure/database/models/Subscription.model';
import { AssociationModel } from '../../infrastructure/database/models/Tournament.model';
import { PricingConfigModel } from '../../infrastructure/database/models/PricingConfig.model';
import { AppError } from '../../utils/response';
import { PricingCycle } from '../../infrastructure/database/models/PricingConfig.model';

function addPeriod(date: Date, cycle: PricingCycle): Date {
  const d = new Date(date);
  if (cycle === 'monthly') {
    d.setMonth(d.getMonth() + 1);
  } else {
    d.setFullYear(d.getFullYear() + 1);
  }
  d.setHours(23, 59, 59, 999);
  return d;
}

function buildPeriodEnd(start: Date, cycle: PricingCycle): Date {
  return addPeriod(start, cycle);
}

export function deriveSubscriptionStatus(subscription: ISubscription): 'active' | 'expired' | 'not_applicable' {
  const now = new Date();
  const activePeriod = subscription.periods.find(
    (p) => p.periodStart <= now && p.periodEnd >= now && p.paymentStatus === 'paid'
  );
  if (activePeriod) return 'active';
  return 'expired';
}

interface CreateSubscriptionInput {
  associationId: string;
  portalType: string;
  cycle: PricingCycle;
  startDate: Date;
  amount: number;
  createdBy: string;
}

export class SubscriptionService {
  static async createSubscription(input: CreateSubscriptionInput): Promise<ISubscription> {
    const periodStart = new Date(input.startDate);
    periodStart.setHours(0, 0, 0, 0);
    const periodEnd = buildPeriodEnd(periodStart, input.cycle);

    const subscription = await SubscriptionModel.create({
      associationId: input.associationId,
      portalType: input.portalType,
      cycle: input.cycle,
      status: 'active',
      startDate: periodStart,
      periods: [
        {
          periodStart,
          periodEnd,
          amount: input.amount,
          paymentStatus: 'unpaid',
        },
      ],
      createdBy: input.createdBy,
    });

    return subscription;
  }

  static async listAll(page = 1, limit = 20) {
    const skip = (page - 1) * limit;
    const [subscriptions, total] = await Promise.all([
      SubscriptionModel.find()
        .populate('associationId', 'name slug portalType contactEmail')
        .populate('createdBy', 'firstName lastName email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      SubscriptionModel.countDocuments(),
    ]);

    return { subscriptions: subscriptions.map((s) => ({ ...s, subscriptionStatus: deriveSubscriptionStatus(s as any) })), total };
  }

  static async getById(id: string) {
    const sub = await SubscriptionModel.findById(id)
      .populate('associationId', 'name slug portalType contactEmail country city')
      .populate('createdBy', 'firstName lastName email')
      .lean();
    if (!sub) throw new AppError('Subscription not found', 404);
    return { ...sub, subscriptionStatus: deriveSubscriptionStatus(sub as any) };
  }

  static async markPeriodPaid(
    subscriptionId: string,
    periodIndex: number,
    data: { paymentDate: Date; paymentReference?: string; notes?: string; markedPaidBy: string }
  ) {
    const sub = await SubscriptionModel.findById(subscriptionId);
    if (!sub) throw new AppError('Subscription not found', 404);
    if (!sub.periods[periodIndex]) throw new AppError('Period not found', 404);
    if (sub.periods[periodIndex].paymentStatus === 'paid') throw new AppError('Period already marked as paid', 400);

    sub.periods[periodIndex].paymentStatus = 'paid';
    sub.periods[periodIndex].paymentDate = data.paymentDate;
    sub.periods[periodIndex].paymentReference = data.paymentReference;
    sub.periods[periodIndex].notes = data.notes;
    sub.periods[periodIndex].markedPaidBy = data.markedPaidBy as any;

    const lastPeriod = sub.periods[sub.periods.length - 1];
    const nextStart = new Date(lastPeriod.periodEnd);
    nextStart.setSeconds(nextStart.getSeconds() + 1);
    nextStart.setHours(0, 0, 0, 0);

    const nextEnd = buildPeriodEnd(nextStart, sub.cycle);
    const nextAlreadyExists = sub.periods.some(
      (p) => p.periodStart.getTime() === nextStart.getTime()
    );

    if (!nextAlreadyExists) {
      sub.periods.push({
        periodStart: nextStart,
        periodEnd: nextEnd,
        amount: lastPeriod.amount,
        paymentStatus: 'unpaid',
      } as ISubscriptionPeriod);
    }

    await sub.save();
    return sub;
  }

  static async addNextPeriod(subscriptionId: string) {
    const sub = await SubscriptionModel.findById(subscriptionId);
    if (!sub) throw new AppError('Subscription not found', 404);

    const lastPeriod = sub.periods[sub.periods.length - 1];
    if (!lastPeriod) throw new AppError('No periods found', 400);

    const nextStart = new Date(lastPeriod.periodEnd);
    nextStart.setSeconds(nextStart.getSeconds() + 1);
    nextStart.setHours(0, 0, 0, 0);

    const nextEnd = buildPeriodEnd(nextStart, sub.cycle);

    sub.periods.push({
      periodStart: nextStart,
      periodEnd: nextEnd,
      amount: lastPeriod.amount,
      paymentStatus: 'unpaid',
    } as ISubscriptionPeriod);

    await sub.save();
    return sub;
  }

  static async update(
    subscriptionId: string,
    data: { cycle?: PricingCycle; notes?: string }
  ) {
    const sub = await SubscriptionModel.findByIdAndUpdate(subscriptionId, { $set: data }, { new: true });
    if (!sub) throw new AppError('Subscription not found', 404);
    return sub;
  }

  static async getByAssociationId(associationId: string) {
    const sub = await SubscriptionModel.findOne({ associationId }).lean();
    if (!sub) return null;
    return { ...sub, subscriptionStatus: deriveSubscriptionStatus(sub as any) };
  }
}


