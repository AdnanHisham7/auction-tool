import React, { useEffect, useState, useCallback } from 'react';
import { subscriptionApi } from '../../services/api';
import { Subscription, SubscriptionPeriod } from '../../types';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { Check, Plus, ChevronRight, X, RefreshCw, Calendar } from 'lucide-react';

const PERIOD_STATUS_STYLE: Record<string, string> = {
  paid: 'bg-field-400/20 text-field-400 border-field-400/30',
  unpaid: 'bg-amber-400/20 text-amber-400 border-amber-400/30',
  overdue: 'bg-ember-400/20 text-ember-400 border-ember-400/30',
};

const PORTAL_LABELS: Record<string, string> = {
  tournament_only: 'Tournament Only',
  auction_only: 'Auction Only',
  auction_tournament: 'Auction + Tournament',
};

interface MarkPaidForm {
  paymentDate: string;
  paymentReference: string;
  notes: string;
}

export const SubscriptionManagementPage: React.FC = () => {
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Subscription | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [markingPaid, setMarkingPaid] = useState<number | null>(null);
  const [showMarkPaid, setShowMarkPaid] = useState<number | null>(null);
  const [markForm, setMarkForm] = useState<MarkPaidForm>({
    paymentDate: new Date().toISOString().split('T')[0],
    paymentReference: '',
    notes: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await subscriptionApi.list();
      setSubscriptions(res.data.data);
      setTotal(res.data.pagination?.total || res.data.data.length);
    } catch {
      toast.error('Failed to load subscriptions');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const loadDetail = async (sub: Subscription) => {
    setDetailLoading(true);
    try {
      const res = await subscriptionApi.getById(sub._id);
      setSelected(res.data.data);
    } catch {
      toast.error('Failed to load subscription detail');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleMarkPaid = async (periodIndex: number) => {
    if (!selected) return;
    setMarkingPaid(periodIndex);
    try {
      const res = await subscriptionApi.markPaid(selected._id, {
        periodIndex,
        paymentDate: markForm.paymentDate,
        paymentReference: markForm.paymentReference || undefined,
        notes: markForm.notes || undefined,
      });
      setSelected(res.data.data);
      setShowMarkPaid(null);
      toast.success('Period marked as paid');
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to mark as paid');
    } finally {
      setMarkingPaid(null);
    }
  };

  const handleAddPeriod = async () => {
    if (!selected) return;
    try {
      const res = await subscriptionApi.addPeriod(selected._id);
      setSelected(res.data.data);
      toast.success('Next period added');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to add period');
    }
  };

  const getAssocName = (sub: Subscription) => {
    if (typeof sub.associationId === 'object' && sub.associationId) {
      return (sub.associationId as any).name || 'Unknown';
    }
    return 'Unknown';
  };

  const getCurrentPeriod = (sub: Subscription) => {
    const now = new Date();
    return sub.periods?.find(
      (p) => new Date(p.periodStart) <= now && new Date(p.periodEnd) >= now
    );
  };

  return (
    <div className="flex h-[calc(100vh-64px)] overflow-hidden">
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="px-6 py-5 border-b border-white/10 flex items-center justify-between">
          <div>
            <h1 className="text-xl font-display font-bold text-white">Subscriptions</h1>
            <p className="text-sm text-slate-500 mt-0.5">{total} total</p>
          </div>
          <button onClick={load} className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-white/5 transition-colors">
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="p-6 space-y-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-16 bg-pitch-800/60 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : (
            <div className="divide-y divide-white/5">
              {subscriptions.map((sub) => {
                const current = getCurrentPeriod(sub);
                const status = (sub as any).subscriptionStatus;
                return (
                  <button
                    key={sub._id}
                    onClick={() => loadDetail(sub)}
                    className={`w-full flex items-center gap-4 px-6 py-4 hover:bg-white/5 text-left transition-colors ${selected?._id === sub._id ? 'bg-white/5 border-l-2 border-volt-400' : ''}`}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-sm font-medium text-white truncate">{getAssocName(sub)}</span>
                        <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${status === 'active' ? 'bg-field-400/20 text-field-400 border-field-400/30' : 'bg-ember-400/20 text-ember-400 border-ember-400/30'}`}>
                          {status}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500">
                        {PORTAL_LABELS[sub.portalType] || sub.portalType} · {sub.cycle}
                        {current && ` · Due ${format(new Date(current.periodEnd), 'dd MMM yyyy')}`}
                      </p>
                    </div>
                    <ChevronRight className="w-4 h-4 text-slate-600 flex-shrink-0" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {selected && (
        <div className="w-[480px] border-l border-white/10 flex flex-col overflow-hidden">
          <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">{getAssocName(selected)}</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {PORTAL_LABELS[selected.portalType]} · {selected.cycle} · started {format(new Date(selected.startDate), 'dd MMM yyyy')}
              </p>
            </div>
            <button onClick={() => setSelected(null)} className="text-slate-500 hover:text-white transition-colors">
              <X className="w-4 h-4" />
            </button>
          </div>

          {detailLoading ? (
            <div className="flex-1 flex items-center justify-center">
              <RefreshCw className="w-6 h-6 text-slate-500 animate-spin" />
            </div>
          ) : (
            <div className="flex-1 overflow-y-auto">
              <div className="p-5 space-y-4">
                <div className="bg-pitch-800/60 border border-white/10 rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
                    <p className="text-xs uppercase tracking-widest text-slate-500 font-semibold">Billing Periods</p>
                    <button
                      onClick={handleAddPeriod}
                      className="flex items-center gap-1 text-xs text-volt-400 hover:text-volt-300 transition-colors"
                    >
                      <Plus className="w-3 h-3" />
                      Add Period
                    </button>
                  </div>
                  <div className="divide-y divide-white/5">
                    {selected.periods?.map((period, idx) => (
                      <div key={idx} className="px-4 py-3">
                        <div className="flex items-center justify-between mb-2">
                          <div>
                            <p className="text-xs font-medium text-white">Period {idx + 1}</p>
                            <p className="text-xs text-slate-500">
                              {format(new Date(period.periodStart), 'dd MMM yyyy')} — {format(new Date(period.periodEnd), 'dd MMM yyyy')}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="text-sm font-semibold text-white">₹{period.amount.toLocaleString('en-IN')}</p>
                            <span className={`text-xs px-2 py-0.5 rounded-full border ${PERIOD_STATUS_STYLE[period.paymentStatus]}`}>
                              {period.paymentStatus}
                            </span>
                          </div>
                        </div>

                        {period.paymentStatus === 'paid' && period.paymentDate && (
                          <p className="text-xs text-slate-600">
                            Paid on {format(new Date(period.paymentDate), 'dd MMM yyyy')}
                            {period.paymentReference && ` · Ref: ${period.paymentReference}`}
                          </p>
                        )}

                        {period.paymentStatus !== 'paid' && showMarkPaid !== idx && (
                          <button
                            onClick={() => setShowMarkPaid(idx)}
                            className="mt-2 text-xs text-volt-400 hover:text-volt-300 transition-colors flex items-center gap-1"
                          >
                            <Check className="w-3 h-3" />
                            Mark as Paid
                          </button>
                        )}

                        {showMarkPaid === idx && (
                          <div className="mt-3 space-y-2 bg-pitch-900/60 rounded-lg p-3 border border-white/10">
                            <div>
                              <label className="text-xs text-slate-500 mb-1 block">Payment Date</label>
                              <input
                                type="date"
                                value={markForm.paymentDate}
                                onChange={(e) => setMarkForm((f) => ({ ...f, paymentDate: e.target.value }))}
                                className="w-full px-3 py-1.5 bg-pitch-800 border border-white/10 rounded-lg text-xs text-white focus:outline-none focus:border-volt-400/50"
                              />
                            </div>
                            <div>
                              <label className="text-xs text-slate-500 mb-1 block">Payment Reference</label>
                              <input
                                value={markForm.paymentReference}
                                onChange={(e) => setMarkForm((f) => ({ ...f, paymentReference: e.target.value }))}
                                className="w-full px-3 py-1.5 bg-pitch-800 border border-white/10 rounded-lg text-xs text-white focus:outline-none focus:border-volt-400/50"
                                placeholder="Cheque / bank ref..."
                              />
                            </div>
                            <div>
                              <label className="text-xs text-slate-500 mb-1 block">Notes</label>
                              <input
                                value={markForm.notes}
                                onChange={(e) => setMarkForm((f) => ({ ...f, notes: e.target.value }))}
                                className="w-full px-3 py-1.5 bg-pitch-800 border border-white/10 rounded-lg text-xs text-white focus:outline-none focus:border-volt-400/50"
                              />
                            </div>
                            <div className="flex gap-2">
                              <button
                                onClick={() => setShowMarkPaid(null)}
                                className="flex-1 px-3 py-1.5 border border-white/10 rounded-lg text-xs text-slate-400 hover:text-white transition-colors"
                              >
                                Cancel
                              </button>
                              <button
                                onClick={() => handleMarkPaid(idx)}
                                disabled={markingPaid === idx}
                                className="flex-1 flex items-center justify-center gap-1 px-3 py-1.5 bg-volt-400 hover:bg-volt-300 disabled:opacity-60 text-pitch-900 rounded-lg text-xs font-semibold transition-colors"
                              >
                                {markingPaid === idx ? <RefreshCw className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3" />}
                                Confirm
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
