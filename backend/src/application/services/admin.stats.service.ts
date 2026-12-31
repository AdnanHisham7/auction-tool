import { SubscriptionModel } from '../../infrastructure/database/models/Subscription.model';
import { AssociationModel } from '../../infrastructure/database/models/Tournament.model';
import { EnquiryModel } from '../../infrastructure/database/models/Enquiry.model';
import { deriveSubscriptionStatus } from './subscription.service';

export class AdminStatsService {
  static async getDashboardStats() {
    const now = new Date();
    const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const startOfYear = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));

    const [allSubscriptions, allAssociations, newEnquiries] = await Promise.all([
      SubscriptionModel.find()
        .populate({ path: 'associationId', match: { isDeleted: false }, select: 'name portalType isDeleted' })
        .lean(),
      AssociationModel.find({ isDeleted: false }).lean(),
      EnquiryModel.countDocuments({ status: 'new' }),
    ]);

    let totalRevenue = 0;
    let revenueThisMonth = 0;
    let revenueThisYear = 0;
    const revenueByCurrency: Record<string, number> = {};
    let activeSubscriptions = 0;
    let expiredSubscriptions = 0;
    const recentPayments: any[] = [];

    for (const sub of allSubscriptions) {
      if (!sub.associationId) continue; // skip soft-deleted associations
      const status = deriveSubscriptionStatus(sub as any);
      if (status === 'active') activeSubscriptions++;
      else expiredSubscriptions++;

      const currency = (sub as any).currency || 'INR';
      for (const period of sub.periods) {
        if (period.paymentStatus === 'paid') {
          totalRevenue += period.amount;
          revenueByCurrency[currency] = (revenueByCurrency[currency] || 0) + period.amount;
          const paidDate = period.paymentDate ? new Date(period.paymentDate) : new Date(sub.createdAt);
          if (paidDate >= startOfYear) revenueThisYear += period.amount;
          if (paidDate >= startOfMonth) revenueThisMonth += period.amount;

          recentPayments.push({
            association: (sub.associationId as any)?.name || 'Unknown',
            amount: period.amount,
            currency,
            date: paidDate,
            cycle: sub.cycle,
          });
        }
      }
    }

    recentPayments.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    const associationsByPortalType = {
      tournament_only: allAssociations.filter((a: any) => a.portalType === 'tournament_only').length,
      auction_only: allAssociations.filter((a: any) => a.portalType === 'auction_only').length,
      auction_tournament: allAssociations.filter((a: any) => a.portalType === 'auction_tournament').length,
      registration_fee: allAssociations.filter((a: any) => a.portalType === 'registration_fee').length,
      auction_upgrade: allAssociations.filter((a: any) => a.portalType === 'auction_upgrade').length,
    };

    return {
      totalRevenue,
      revenueThisMonth,
      revenueThisYear,
      revenueByCurrency,
      totalAssociations: allAssociations.length,
      associationsByPortalType,
      activeSubscriptions,
      expiredSubscriptions,
      newEnquiries,
      recentPayments: recentPayments.slice(0, 10),
    };
  }
}
