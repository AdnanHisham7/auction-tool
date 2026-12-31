import React, { useEffect, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { enquiryApi, subscriptionApi, pricingApi } from '../../services/api';
import { BRAND_EASE } from '../../components/ui/Motion';
import { Enquiry } from '../../types';
import { toast } from 'sonner';
import { format } from 'date-fns';
import {
  MessageSquare, ChevronRight, X, Check, AlertCircle,
  Building2, RefreshCw, Search,
} from 'lucide-react';

const STATUS_COLORS: Record<string, string> = {
  new: 'bg-volt-400/20 text-volt-400 border-volt-400/30',
  reviewed: 'bg-ice-400/20 text-ice-400 border-ice-400/30',
  converted: 'bg-field-400/20 text-field-400 border-field-400/30',
  rejected: 'bg-ember-400/20 text-ember-400 border-ember-400/30',
};

const PORTAL_LABELS: Record<string, string> = {
  tournament: 'Tournament',
  auction: 'Auction',
  auction_tournament: 'Auction + Tournament',
};

interface ConvertFormData {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  associationName: string;
  country: string;
  city: string;
  contactPhone: string;
  portalType: string;
  subscriptionCycle: 'monthly' | 'yearly';
  subscriptionStartDate: string;
  registrationFee: string;
  registrationPaymentRef: string;
}

const PORTAL_TYPES = [
  { value: 'tournament_only', label: 'Tournament Only' },
  { value: 'auction_only', label: 'Auction Only' },
  { value: 'auction_tournament', label: 'Auction + Tournament' },
];

export const EnquiriesPage: React.FC = () => {
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [portalFilter, setPortalFilter] = useState('');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Enquiry | null>(null);
  const [adminNotes, setAdminNotes] = useState('');
  const [converting, setConverting] = useState(false);
  const [showConvertModal, setShowConvertModal] = useState(false);
  const [convertForm, setConvertForm] = useState<ConvertFormData>({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    associationName: '',
    country: 'India',
    city: '',
    contactPhone: '',
    portalType: 'tournament_only',
    subscriptionCycle: 'monthly',
    subscriptionStartDate: new Date().toISOString().split('T')[0],
    registrationFee: '',
    registrationPaymentRef: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await enquiryApi.list({ status: statusFilter || undefined, portalType: portalFilter || undefined });
      setEnquiries(res.data.data);
      setTotal(res.data.meta?.total ?? res.data.data.length);
    } catch {
      toast.error('Failed to load enquiries');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, portalFilter]);

  useEffect(() => { load(); }, [load]);

  const selectEnquiry = (e: Enquiry) => {
    setSelected(e);
    setAdminNotes(e.adminNotes || '');
  };

  const saveNotes = async () => {
    if (!selected) return;
    try {
      await enquiryApi.update(selected._id, { adminNotes });
      toast.success('Notes saved');
      setSelected((prev) => prev ? { ...prev, adminNotes } : null);
    } catch {
      toast.error('Failed to save notes');
    }
  };

  const updateStatus = async (status: string) => {
    if (!selected) return;
    try {
      await enquiryApi.update(selected._id, { status });
      toast.success('Status updated');
      setSelected((prev) => prev ? { ...prev, status: status as any } : null);
      setEnquiries((prev) => prev.map((e) => e._id === selected._id ? { ...e, status: status as any } : e));
    } catch {
      toast.error('Failed to update status');
    }
  };

  const openConvertModal = () => {
    if (!selected) return;
    setConvertForm((f) => ({
      ...f,
      email: selected.email,
      associationName: selected.organisation || '',
      portalType:
        selected.portalType === 'auction_tournament'
          ? 'auction_tournament'
          : selected.portalType === 'auction'
          ? 'auction_only'
          : 'tournament_only',
    }));
    setShowConvertModal(true);
  };

  const submitConvert = async () => {
    if (!selected) return;
    setConverting(true);
    try {
      await enquiryApi.convert(selected._id, {
        ...convertForm,
        registrationFee: convertForm.registrationFee ? Number(convertForm.registrationFee) : undefined,
        subscriptionStartDate: new Date(convertForm.subscriptionStartDate),
      });
      toast.success('Lead converted to association successfully');
      setShowConvertModal(false);
      setSelected(null);
      load();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Conversion failed');
    } finally {
      setConverting(false);
    }
  };

  const filtered = enquiries.filter((e) =>
    !search || e.name.toLowerCase().includes(search.toLowerCase()) || e.email.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="flex h-[calc(100vh-64px)] overflow-hidden">
      <div className="flex-1 flex flex-col overflow-hidden">
        <div className="px-6 py-5 border-b border-white/10 space-y-4">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-display font-bold text-white">Enquiries & Leads</h1>
            <button onClick={load} className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-white/5 transition-colors">
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
          <div className="flex gap-3 flex-wrap">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name or email..."
                className="pl-9 pr-4 py-2 bg-pitch-800 border border-white/10 rounded-lg text-sm text-white placeholder-slate-500 focus:outline-none focus:border-volt-400/50 w-56"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-3 py-2 bg-pitch-800 border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-volt-400/50"
            >
              <option value="">All Statuses</option>
              <option value="new">New</option>
              <option value="reviewed">Reviewed</option>
              <option value="converted">Converted</option>
              <option value="rejected">Rejected</option>
            </select>
            <select
              value={portalFilter}
              onChange={(e) => setPortalFilter(e.target.value)}
              className="px-3 py-2 bg-pitch-800 border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-volt-400/50"
            >
              <option value="">All Portal Types</option>
              <option value="tournament">Tournament</option>
              <option value="auction">Auction</option>
              <option value="auction_tournament">Auction + Tournament</option>
            </select>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="p-6 space-y-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-16 bg-pitch-800/60 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-64 text-slate-500">
              <MessageSquare className="w-10 h-10 mb-3 opacity-40" />
              <p>No enquiries found</p>
            </div>
          ) : (
            <div className="divide-y divide-white/5">
              {filtered.map((e) => (
                <button
                  key={e._id}
                  onClick={() => selectEnquiry(e)}
                  className={`w-full flex items-center gap-4 px-6 py-4 hover:bg-white/5 text-left transition-colors ${selected?._id === e._id ? 'bg-white/5 border-l-2 border-volt-400' : ''}`}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-sm font-medium text-white truncate">{e.name}</span>
                      <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${STATUS_COLORS[e.status]}`}>
                        {e.status}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 truncate">{e.email} · {e.organisation || 'No org'}</p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-xs text-slate-400">{PORTAL_LABELS[e.portalType]}</p>
                    <p className="text-xs text-slate-600">{format(new Date(e.createdAt), 'dd MMM')}</p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-600 flex-shrink-0" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {selected && (
        <div className="w-96 border-l border-white/10 flex flex-col overflow-hidden">
          <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Enquiry Detail</h2>
            <button onClick={() => setSelected(null)} className="text-slate-500 hover:text-white transition-colors">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            <div className="space-y-2">
              <p className="text-lg font-semibold text-white">{selected.name}</p>
              <p className="text-sm text-slate-400">{selected.email}</p>
              {selected.phone && <p className="text-sm text-slate-500">{selected.phone}</p>}
              {selected.organisation && <p className="text-sm text-slate-500">{selected.organisation}</p>}
              <div className="flex items-center gap-2 pt-1">
                <span className={`text-xs px-2 py-0.5 rounded-full border ${STATUS_COLORS[selected.status]}`}>
                  {selected.status}
                </span>
                <span className="text-xs text-slate-500 bg-pitch-800 border border-white/10 px-2 py-0.5 rounded-full">
                  {PORTAL_LABELS[selected.portalType]}
                </span>
              </div>
            </div>

            <div className="bg-pitch-800/60 border border-white/10 rounded-xl p-4">
              <p className="text-xs text-slate-500 mb-2 uppercase tracking-widest">Message</p>
              <p className="text-sm text-slate-300 leading-relaxed">{selected.message}</p>
            </div>

            <div className="space-y-2">
              <label className="text-xs text-slate-500 uppercase tracking-widest">Status</label>
              <select
                value={selected.status}
                onChange={(e) => updateStatus(e.target.value)}
                disabled={selected.status === 'converted'}
                className="w-full px-3 py-2 bg-pitch-800 border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-volt-400/50 disabled:opacity-50"
              >
                <option value="new">New</option>
                <option value="reviewed">Reviewed</option>
                <option value="rejected">Rejected</option>
                {selected.status === 'converted' && <option value="converted">Converted</option>}
              </select>
            </div>

            <div className="space-y-2">
              <label className="text-xs text-slate-500 uppercase tracking-widest">Admin Notes</label>
              <textarea
                value={adminNotes}
                onChange={(e) => setAdminNotes(e.target.value)}
                rows={3}
                className="w-full px-3 py-2 bg-pitch-800 border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-volt-400/50 resize-none"
                placeholder="Internal notes..."
              />
              <button
                onClick={saveNotes}
                className="text-xs text-volt-400 hover:text-volt-300 transition-colors"
              >
                Save Notes
              </button>
            </div>
          </div>

          {selected.status !== 'converted' && (
            <div className="p-5 border-t border-white/10 space-y-2">
              <button
                onClick={openConvertModal}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-volt-400 hover:bg-volt-300 text-pitch-900 rounded-xl font-semibold text-sm transition-colors"
              >
                <Building2 className="w-4 h-4" />
                Convert to Association
              </button>
              {selected.status !== 'rejected' && (
                <button
                  onClick={() => updateStatus('rejected')}
                  className="w-full flex items-center justify-center gap-2 px-4 py-2 text-ember-400 hover:text-ember-300 text-sm transition-colors rounded-xl hover:bg-ember-400/10"
                >
                  <X className="w-4 h-4" />
                  Reject
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <AnimatePresence>
        {showConvertModal && (
          <div className="fixed inset-0 flex items-center justify-center z-50 p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="absolute inset-0 bg-black/70 backdrop-blur-sm"
              onClick={() => setShowConvertModal(false)}
            />
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              transition={{ duration: 0.24, ease: BRAND_EASE }}
              className="relative bg-pitch-800 border border-white/10 rounded-2xl shadow-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto"
            >
            <div className="px-6 py-5 border-b border-white/10 flex items-center justify-between">
              <h2 className="text-base font-semibold text-white">Convert Lead to Association</h2>
              <button onClick={() => setShowConvertModal(false)} className="text-slate-500 hover:text-white transition-colors">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                {[
                  { key: 'firstName', label: 'First Name *' },
                  { key: 'lastName', label: 'Last Name *' },
                ].map(({ key, label }) => (
                  <div key={key}>
                    <label className="text-xs text-slate-500 mb-1 block">{label}</label>
                    <input
                      value={(convertForm as any)[key]}
                      onChange={(e) => setConvertForm((f) => ({ ...f, [key]: e.target.value }))}
                      className="w-full px-3 py-2 bg-pitch-900 border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-volt-400/50"
                    />
                  </div>
                ))}
              </div>

              {[
                { key: 'email', label: 'Owner Email *', type: 'email' },
                { key: 'password', label: 'Temp Password *', type: 'password' },
                { key: 'associationName', label: 'Association Name *' },
                { key: 'country', label: 'Country *' },
                { key: 'city', label: 'City' },
                { key: 'contactPhone', label: 'Phone' },
              ].map(({ key, label, type }) => (
                <div key={key}>
                  <label className="text-xs text-slate-500 mb-1 block">{label}</label>
                  <input
                    type={type || 'text'}
                    value={(convertForm as any)[key]}
                    onChange={(e) => setConvertForm((f) => ({ ...f, [key]: e.target.value }))}
                    className="w-full px-3 py-2 bg-pitch-900 border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-volt-400/50"
                  />
                </div>
              ))}

              <div>
                <label className="text-xs text-slate-500 mb-1 block">Portal Type *</label>
                <select
                  value={convertForm.portalType}
                  onChange={(e) => setConvertForm((f) => ({ ...f, portalType: e.target.value }))}
                  className="w-full px-3 py-2 bg-pitch-900 border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-volt-400/50"
                >
                  {PORTAL_TYPES.map((pt) => (
                    <option key={pt.value} value={pt.value}>{pt.label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs text-slate-500 mb-2 block">Subscription Cycle *</label>
                <div className="flex gap-3">
                  {(['monthly', 'yearly'] as const).map((c) => (
                    <label key={c} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="cycle"
                        value={c}
                        checked={convertForm.subscriptionCycle === c}
                        onChange={() => setConvertForm((f) => ({ ...f, subscriptionCycle: c }))}
                        className="accent-volt-400"
                      />
                      <span className="text-sm text-slate-300 capitalize">{c}</span>
                    </label>
                  ))}
                </div>
              </div>

              <div>
                <label className="text-xs text-slate-500 mb-1 block">Subscription Start Date *</label>
                <input
                  type="date"
                  value={convertForm.subscriptionStartDate}
                  onChange={(e) => setConvertForm((f) => ({ ...f, subscriptionStartDate: e.target.value }))}
                  className="w-full px-3 py-2 bg-pitch-900 border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-volt-400/50"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-500 mb-1 block">Registration Fee (₹)</label>
                  <input
                    type="number"
                    value={convertForm.registrationFee}
                    onChange={(e) => setConvertForm((f) => ({ ...f, registrationFee: e.target.value }))}
                    className="w-full px-3 py-2 bg-pitch-900 border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-volt-400/50"
                    placeholder="0"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-500 mb-1 block">Payment Ref</label>
                  <input
                    value={convertForm.registrationPaymentRef}
                    onChange={(e) => setConvertForm((f) => ({ ...f, registrationPaymentRef: e.target.value }))}
                    className="w-full px-3 py-2 bg-pitch-900 border border-white/10 rounded-lg text-sm text-white focus:outline-none focus:border-volt-400/50"
                    placeholder="Ref number"
                  />
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-white/10 flex gap-3">
              <button
                onClick={() => setShowConvertModal(false)}
                className="flex-1 px-4 py-2.5 border border-white/10 rounded-xl text-sm text-slate-300 hover:text-white hover:bg-white/5 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={submitConvert}
                disabled={converting}
                className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 bg-volt-400 hover:bg-volt-300 disabled:opacity-60 text-pitch-900 rounded-xl font-semibold text-sm transition-colors"
              >
                {converting ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                {converting ? 'Converting...' : 'Confirm Convert'}
              </button>
            </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
};
