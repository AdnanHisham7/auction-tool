import {
  SubscriptionModel,
  ISubscription,
  ISubscriptionPeriod,
} from '../../infrastructure/database/models/Subscription.model';
import { PricingCycle } from '../../infrastructure/database/models/PricingConfig.model';
import { AppError } from '../../utils/response';
import { assertObjectId, clampPagination } from '../../utils/validation';

export function startOfUtcDay(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 0, 0, 0, 0));
}

export function addUtcPeriodEnd(start: Date, cycle: PricingCycle): Date {
  const year = start.getUTCFullYear();
  const month = start.getUTCMonth();
  const day = start.getUTCDate();

  let targetYear = year;
  let targetMonth = month;
  if (cycle === 'monthly') {
    targetMonth += 1;
    if (targetMonth > 11) {
      targetYear += Math.floor(targetMonth / 12);
      targetMonth %= 12;
    }
  } else {
    targetYear += 1;
  }

  // Clamp day to last day of target month (prevents Jan 31 -> Mar 3 overflow)
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(day, daysInTargetMonth);

  // Subtract 1 ms from the next period start so periods don't overlap
  const nextPeriodStart = Date.UTC(targetYear, targetMonth, clampedDay, 0, 0, 0, 0);
  return new Date(nextPeriodStart - 1);
}

export function nextUtcDayStart(periodEnd: Date): Date {
  const d = new Date(periodEnd.getTime() + 1);
  return startOfUtcDay(d);
}

function sameUtcDate(a: Date, b: Date): boolean {
  return (
    a.getUTCFullYear() === b.getUTCFullYear() &&
    a.getUTCMonth() === b.getUTCMonth() &&
    a.getUTCDate() === b.getUTCDate()
  );
}

export function deriveSubscriptionStatus(
  subscription: Pick<ISubscription, 'status' | 'periods'>
): 'active' | 'expired' | 'not_applicable' {
  if (subscription.status === 'cancelled') return 'expired';
  const now = new Date();
  const activePeriod = (subscription.periods || []).find(
    (p) =>
      new Date(p.periodStart) <= now &&
      new Date(p.periodEnd) >= now &&
      p.paymentStatus === 'paid'
  );
  return activePeriod ? 'active' : 'expired';
}

interface CreateSubscriptionInput {
  associationId: string;
  portalType: string;
  cycle: PricingCycle;
  startDate: Date;
  amount: number;
  createdBy: string;
  markFirstPeriodPaid?: boolean;
  paymentReference?: string;
}

export class SubscriptionService {
  static async createSubscription(input: CreateSubscriptionInput): Promise<ISubscription> {
    const periodStart = startOfUtcDay(new Date(input.startDate));
    const periodEnd = addUtcPeriodEnd(periodStart, input.cycle);

    const firstPeriod: any = {
      periodStart,
      periodEnd,
      amount: input.amount,
      paymentStatus: input.markFirstPeriodPaid ? 'paid' : 'unpaid',
      ...(input.markFirstPeriodPaid
        ? {
            paymentDate: new Date(),
            paymentReference: input.paymentReference,
            markedPaidBy: input.createdBy,
          }
        : {}),
    };

    return SubscriptionModel.create({
      associationId: input.associationId,
      portalType: input.portalType,
      cycle: input.cycle,
      status: 'active',
      startDate: periodStart,
      periods: [firstPeriod],
      createdBy: input.createdBy,
    });
  }

  static async listAll(rawPage = 1, rawLimit = 20): Promise<{ subscriptions: any[]; total: number; page: number; limit: number }> {
    const { page, limit, skip } = clampPagination(rawPage, rawLimit);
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

    return {
      subscriptions: subscriptions.map((s) => ({
        ...s,
        subscriptionStatus: deriveSubscriptionStatus(s as any),
      })),
      total,
      page,
      limit,
    };
  }

  static async getById(id: string, requester?: { role: string; associationId?: string }): Promise<any> {
    assertObjectId(id, 'subscription ID');
    const sub = await SubscriptionModel.findById(id)
      .populate('associationId', 'name slug portalType contactEmail country city')
      .populate('createdBy', 'firstName lastName email')
      .lean();
    if (!sub) throw new AppError('Subscription not found', 404);

    if (requester && requester.role === 'association') {
      const subAssocId = (sub.associationId as any)?._id?.toString() || sub.associationId?.toString();
      if (!requester.associationId || subAssocId !== requester.associationId) {
        throw new AppError('Access denied', 403);
      }
    }

    return { ...sub, subscriptionStatus: deriveSubscriptionStatus(sub as any) };
  }

  static async markPeriodPaid(
    subscriptionId: string,
    periodIndex: number,
    data: { paymentDate: Date; paymentReference?: string; notes?: string; markedPaidBy: string }
  ) {
    assertObjectId(subscriptionId, 'subscription ID');
    const sub = await SubscriptionModel.findById(subscriptionId);
    if (!sub) throw new AppError('Subscription not found', 404);
    if (!Number.isInteger(periodIndex) || !sub.periods[periodIndex]) {
      throw new AppError('Period not found', 404);
    }
    if (sub.periods[periodIndex].paymentStatus === 'paid') {
      throw new AppError('Period already marked as paid', 400);
    }

    const payDate = Number.isNaN(data.paymentDate.getTime()) ? new Date() : data.paymentDate;
    sub.periods[periodIndex].paymentStatus = 'paid';
    sub.periods[periodIndex].paymentDate = payDate;
    sub.periods[periodIndex].paymentReference = data.paymentReference;
    sub.periods[periodIndex].notes = data.notes;
    sub.periods[periodIndex].markedPaidBy = data.markedPaidBy as any;

    if (sub.status === 'expired') sub.status = 'active';

    // Ensure next period exists after the last period
    const lastPeriod = sub.periods[sub.periods.length - 1];
    const nextStart = nextUtcDayStart(new Date(lastPeriod.periodEnd));
    const nextAlreadyExists = sub.periods.some((p) =>
      sameUtcDate(new Date(p.periodStart), nextStart)
    );
    if (periodIndex === sub.periods.length - 1 && !nextAlreadyExists) {
      sub.periods.push({
        periodStart: nextStart,
        periodEnd: addUtcPeriodEnd(nextStart, sub.cycle),
        amount: lastPeriod.amount,
        paymentStatus: 'unpaid',
      } as ISubscriptionPeriod);
    }

    await sub.save();
    return sub;
  }

  static async addNextPeriod(subscriptionId: string) {
    assertObjectId(subscriptionId, 'subscription ID');
    const sub = await SubscriptionModel.findById(subscriptionId);
    if (!sub) throw new AppError('Subscription not found', 404);

    const lastPeriod = sub.periods[sub.periods.length - 1];
    if (!lastPeriod) throw new AppError('No periods found', 400);

    const nextStart = nextUtcDayStart(new Date(lastPeriod.periodEnd));
    const nextEnd = addUtcPeriodEnd(nextStart, sub.cycle);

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
    data: { cycle?: PricingCycle; notes?: string; status?: 'active' | 'expired' | 'cancelled' }
  ) {
    assertObjectId(subscriptionId, 'subscription ID');
    const safeUpdate: Record<string, unknown> = {};
    if (data.cycle) safeUpdate.cycle = data.cycle;
    if (data.notes !== undefined) safeUpdate.notes = data.notes;
    if (data.status) safeUpdate.status = data.status;

    const sub = await SubscriptionModel.findByIdAndUpdate(
      subscriptionId,
      { $set: safeUpdate },
      { new: true, runValidators: true }
    );
    if (!sub) throw new AppError('Subscription not found', 404);
    return sub;
  }

  static async getByAssociationId(associationId: string): Promise<any> {
    assertObjectId(associationId, 'association ID');
    const sub = await SubscriptionModel.findOne({ associationId })
      .sort({ updatedAt: -1, createdAt: -1 })
      .lean();
    if (!sub) return null;
    return { ...sub, subscriptionStatus: deriveSubscriptionStatus(sub as any) };
  }
}
