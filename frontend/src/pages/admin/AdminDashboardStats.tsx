import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { RootState } from '../../store';
import { adminApi } from '../../services/api';
import { AdminStats } from '../../types';
import {
  TrendingUp, Users, Building2, AlertTriangle,
  MessageSquare, IndianRupee, Calendar, Zap, Trophy,
} from 'lucide-react';
import { toast } from 'sonner';
import { format } from 'date-fns';

const StatCard: React.FC<{
  label: string;
  value: string | number;
  icon: React.ReactNode;
  sub?: string;
  highlight?: 'green' | 'amber' | 'red' | 'blue';
}> = ({ label, value, icon, sub, highlight }) => {
  const colorMap = {
    green: 'text-field-400 bg-field-400/10 border-field-400/20',
    amber: 'text-amber-400 bg-amber-400/10 border-amber-400/20',
    red: 'text-ember-400 bg-ember-400/10 border-ember-400/20',
    blue: 'text-ice-400 bg-ice-400/10 border-ice-400/20',
  };
  const cls = highlight ? colorMap[highlight] : 'text-volt-400 bg-volt-400/10 border-volt-400/20';
  return (
    <div className="bg-pitch-800/60 border border-white/10 rounded-2xl p-5 space-y-4">
      <div className={`w-10 h-10 rounded-xl flex items-center justify-center border ${cls}`}>
        {icon}
      </div>
      <div>
        <p className="text-2xl font-display font-black text-white">{value}</p>
        <p className="text-sm text-slate-400 mt-0.5">{label}</p>
        {sub && <p className="text-xs text-slate-500 mt-1">{sub}</p>}
      </div>
    </div>
  );
};

export const AdminDashboardStats: React.FC = () => {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    adminApi.stats()
      .then((r) => setStats(r.data.data))
      .catch(() => toast.error('Failed to load stats'))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="h-32 bg-pitch-800/60 rounded-2xl border border-white/10" />
        ))}
      </div>
    );
  }

  if (!stats) return null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          label="Total Revenue"
          value={`₹${stats.totalRevenue.toLocaleString('en-IN')}`}
          icon={<IndianRupee className="w-5 h-5" />}
          highlight="green"
        />
        <StatCard
          label="Revenue This Month"
          value={`₹${stats.revenueThisMonth.toLocaleString('en-IN')}`}
          icon={<TrendingUp className="w-5 h-5" />}
        />
        <StatCard
          label="Revenue This Year"
          value={`₹${stats.revenueThisYear.toLocaleString('en-IN')}`}
          icon={<Calendar className="w-5 h-5" />}
          highlight="blue"
        />
        <StatCard
          label="New Enquiries"
          value={stats.newEnquiries}
          icon={<MessageSquare className="w-5 h-5" />}
          highlight={stats.newEnquiries > 0 ? 'amber' : undefined}
        />
        <StatCard
          label="Active Subscriptions"
          value={stats.activeSubscriptions}
          icon={<Users className="w-5 h-5" />}
          highlight="green"
        />
        <StatCard
          label="Expired Subscriptions"
          value={stats.expiredSubscriptions}
          icon={<AlertTriangle className="w-5 h-5" />}
          highlight={stats.expiredSubscriptions > 0 ? 'red' : undefined}
        />
        <StatCard
          label="Total Associations"
          value={stats.totalAssociations}
          icon={<Building2 className="w-5 h-5" />}
        />
        <div className="bg-pitch-800/60 border border-white/10 rounded-2xl p-5 space-y-3">
          <p className="text-xs uppercase tracking-widest text-slate-500 font-semibold">Portal Breakdown</p>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Trophy className="w-3.5 h-3.5 text-field-400" />
                <span className="text-sm text-slate-300">Tournament</span>
              </div>
              <span className="text-sm font-semibold text-white">{stats.associationsByPortalType.tournament_only}</span>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Zap className="w-3.5 h-3.5 text-volt-400" />
                <span className="text-sm text-slate-300">Auction</span>
              </div>
              <span className="text-sm font-semibold text-white">{stats.associationsByPortalType.auction_only}</span>
            </div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Zap className="w-3.5 h-3.5 text-ice-400" />
                <span className="text-sm text-slate-300">Auction+Tournament</span>
              </div>
              <span className="text-sm font-semibold text-white">{stats.associationsByPortalType.auction_tournament}</span>
            </div>
          </div>
        </div>
      </div>

      {stats.recentPayments.length > 0 && (
        <div className="bg-pitch-800/60 border border-white/10 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-white/10">
            <h3 className="text-sm font-semibold text-white">Recent Payments</h3>
          </div>
          <div className="divide-y divide-white/5">
            {stats.recentPayments.map((p, i) => (
              <div key={i} className="px-5 py-3 flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-white">{p.association}</p>
                  <p className="text-xs text-slate-500">
                    {p.cycle} · {format(new Date(p.date), 'dd MMM yyyy')}
                  </p>
                </div>
                <span className="text-sm font-semibold text-field-400">
                  ₹{p.amount.toLocaleString('en-IN')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
