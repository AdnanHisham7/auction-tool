import { SubscriptionModel } from '../../infrastructure/database/models/Subscription.model';
import { AssociationModel } from '../../infrastructure/database/models/Tournament.model';
import { EnquiryModel } from '../../infrastructure/database/models/Enquiry.model';
import { deriveSubscriptionStatus } from './subscription.service';

export class AdminStatsService {
  static async getDashboardStats() {
    const now = new Date();
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfYear = new Date(now.getFullYear(), 0, 1);

    const [allSubscriptions, allAssociations, newEnquiries] = await Promise.all([
      SubscriptionModel.find()
        .populate('associationId', 'name portalType')
        .lean(),
      AssociationModel.find({ isDeleted: false }).lean(),
      EnquiryModel.countDocuments({ status: 'new' }),
    ]);

    let totalRevenue = 0;
    let revenueThisMonth = 0;
    let revenueThisYear = 0;
    let activeSubscriptions = 0;
    let expiredSubscriptions = 0;
    const recentPayments: any[] = [];

    for (const sub of allSubscriptions) {
      const status = deriveSubscriptionStatus(sub as any);
      if (status === 'active') activeSubscriptions++;
      else expiredSubscriptions++;

      for (const period of sub.periods) {
        if (period.paymentStatus === 'paid') {
          totalRevenue += period.amount;
          const paidDate = period.paymentDate || sub.createdAt;
          if (paidDate >= startOfYear) revenueThisYear += period.amount;
          if (paidDate >= startOfMonth) revenueThisMonth += period.amount;

          recentPayments.push({
            association: (sub.associationId as any)?.name || 'Unknown',
            amount: period.amount,
            date: paidDate,
            cycle: sub.cycle,
          });
        }
      }
    }

    recentPayments.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    const associationsByPortalType = {
      tournament_only: allAssociations.filter((a) => (a as any).portalType === 'tournament_only').length,
      auction_only: allAssociations.filter((a) => (a as any).portalType === 'auction_only').length,
      auction_tournament: allAssociations.filter((a) => (a as any).portalType === 'auction_tournament').length,
    };

    return {
      totalRevenue,
      revenueThisMonth,
      revenueThisYear,
      totalAssociations: allAssociations.length,
      associationsByPortalType,
      activeSubscriptions,
      expiredSubscriptions,
      newEnquiries,
      recentPayments: recentPayments.slice(0, 10),
    };
  }
}
