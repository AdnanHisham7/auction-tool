import React, { useEffect, useState } from 'react';
import { pricingApi } from '../../services/api';
import { PricingConfig } from '../../types';
import { toast } from 'sonner';
import { Edit2, Check, X, RefreshCw } from 'lucide-react';

const PORTAL_TYPE_LABELS: Record<string, { label: string; hasYearly: boolean }> = {
  tournament_only: { label: 'Tournament Only', hasYearly: true },
  auction_only: { label: 'Auction Only', hasYearly: true },
  auction_tournament: { label: 'Auction + Tournament', hasYearly: true },
  registration_fee: { label: 'Registration Fee (one-time)', hasYearly: false },
  auction_upgrade: { label: 'Auction → Tournament Upgrade', hasYearly: false },
};

const PORTAL_ORDER = ['tournament_only', 'auction_only', 'auction_tournament', 'registration_fee', 'auction_upgrade'];

interface EditState {
  portalType: string;
  cycle: string;
  value: string;
}

export const PricingConfigPage: React.FC = () => {
  const [configs, setConfigs] = useState<PricingConfig[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<EditState | null>(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await pricingApi.listAll();
      setConfigs(res.data.data);
    } catch {
      toast.error('Failed to load pricing');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const getPrice = (portalType: string, cycle: string): number | null => {
    const found = configs.find((c) => c.portalType === portalType && c.cycle === cycle);
    return found ? found.amount : null;
  };

  const startEdit = (portalType: string, cycle: string) => {
    const current = getPrice(portalType, cycle);
    setEditing({ portalType, cycle, value: current != null ? String(current) : '0' });
  };

  const cancelEdit = () => setEditing(null);

  const saveEdit = async () => {
    if (!editing) return;
    const amount = Number(editing.value);
    if (isNaN(amount) || amount < 0) {
      toast.error('Invalid amount');
      return;
    }
    setSaving(true);
    try {
      await pricingApi.upsert(editing.portalType, editing.cycle, { amount });
      toast.success('Price updated');
      setEditing(null);
      load();
    } catch {
      toast.error('Failed to update price');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="p-6 space-y-4">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-20 bg-pitch-800/60 rounded-2xl animate-pulse" />
        ))}
      </div>
    );
  }

  return (
    <div className="p-6 max-w-3xl">
      <div className="mb-6">
        <h1 className="text-xl font-display font-bold text-white">Pricing Configuration</h1>
        <p className="text-sm text-slate-500 mt-1">Manage subscription and one-time pricing for all portal types</p>
      </div>

      <div className="space-y-3">
        {PORTAL_ORDER.map((portalType) => {
          const info = PORTAL_TYPE_LABELS[portalType];
          if (!info) return null;

          return (
            <div key={portalType} className="bg-pitch-800/60 border border-white/10 rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-white/10">
                <p className="text-sm font-semibold text-white">{info.label}</p>
              </div>
              <div className={`grid ${info.hasYearly ? 'grid-cols-2' : 'grid-cols-1'} divide-x divide-white/10`}>
                {(['monthly', info.hasYearly ? 'yearly' : null] as const).filter(Boolean).map((cycle) => {
                  const price = getPrice(portalType, cycle!);
                  const isEditing = editing?.portalType === portalType && editing?.cycle === cycle;

                  return (
                    <div key={cycle} className="px-5 py-4">
                      <p className="text-xs text-slate-500 uppercase tracking-widest mb-2 capitalize">
                        {cycle === 'monthly' && !info.hasYearly ? 'One-time' : cycle}
                      </p>

                      {isEditing ? (
                        <div className="flex items-center gap-2">
                          <span className="text-slate-400 text-sm">₹</span>
                          <input
                            type="number"
                            value={editing.value}
                            onChange={(e) => setEditing((prev) => prev ? { ...prev, value: e.target.value } : null)}
                            autoFocus
                            className="flex-1 bg-pitch-900 border border-volt-400/50 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none w-32"
                            onKeyDown={(e) => { if (e.key === 'Enter') saveEdit(); if (e.key === 'Escape') cancelEdit(); }}
                          />
                          <button
                            onClick={saveEdit}
                            disabled={saving}
                            className="p-1.5 bg-volt-400 hover:bg-volt-300 text-pitch-900 rounded-lg transition-colors disabled:opacity-60"
                          >
                            {saving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            onClick={cancelEdit}
                            className="p-1.5 text-slate-500 hover:text-white rounded-lg hover:bg-white/5 transition-colors"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between">
                          <p className="text-lg font-bold text-white">
                            {price != null ? `₹${price.toLocaleString('en-IN')}` : <span className="text-slate-500 text-sm">Not set</span>}
                          </p>
                          <button
                            onClick={() => startEdit(portalType, cycle!)}
                            className="p-1.5 text-slate-500 hover:text-volt-400 rounded-lg hover:bg-volt-400/10 transition-colors"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
