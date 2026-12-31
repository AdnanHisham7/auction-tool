import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { CheckCircle2, Zap, ClipboardList } from 'lucide-react';
import { auctionPortalApi } from '../../services/api';
import { toast } from 'sonner';

const POSITIONS = ['goalkeeper', 'defender', 'midfielder', 'forward', 'all_rounder'];

export const AuctionQRRegisterPage: React.FC = () => {
  const { roomCode } = useParams<{ roomCode: string }>();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [form, setForm] = useState({
    firstName: '', lastName: '', dateOfBirth: '',
    position: 'midfielder', category: 'C', nationality: '',
  });

  const f = (k: keyof typeof form, v: string) => setForm(p => ({ ...p, [k]: v }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.firstName || !form.dateOfBirth || !form.position) {
      toast.error('First name, date of birth, and position are required');
      return;
    }
    if (!roomCode) { toast.error('Invalid room code'); return; }
    setLoading(true);
    try {
      await auctionPortalApi.registerViaQR(roomCode, form);
      setSubmitted(true);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Registration failed. The auction may not be open.');
    } finally {
      setLoading(false);
    }
  };

  if (submitted) {
    return (
      <div className="min-h-screen bg-pitch-900 flex items-center justify-center p-4">
        <div className="bg-pitch-800 border border-white/5 rounded-3xl p-8 max-w-md w-full text-center">
          <div className="w-16 h-16 rounded-full bg-field-400/20 flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 className="w-8 h-8 text-field-400" />
          </div>
          <h1 className="font-display font-black text-white text-2xl uppercase mb-2">Registered!</h1>
          <p className="text-slate-400 text-sm mb-6">
            Your registration has been submitted and is <strong className="text-ember-400">pending review</strong> by the association. You'll be notified once approved.
          </p>
          <div className="bg-pitch-700/50 rounded-2xl p-4 text-left mb-6">
            <p className="text-xs text-slate-500 uppercase tracking-wider mb-2">Submitted Details</p>
            <p className="text-sm text-white font-semibold">{form.firstName} {form.lastName}</p>
            <p className="text-xs text-slate-400">{form.position.replace('_', ' ')} · {form.nationality || 'Nationality not provided'}</p>
          </div>
          <p className="text-xs text-slate-500">Room: <span className="font-mono text-slate-400">{roomCode}</span></p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-pitch-900 flex items-center justify-center p-4">
      <div className="bg-pitch-800 border border-white/5 rounded-3xl p-8 max-w-md w-full">
        <div className="text-center mb-6">
          <div className="w-14 h-14 rounded-2xl bg-volt-400/10 border border-volt-400/20 flex items-center justify-center mx-auto mb-3">
            <Zap className="w-6 h-6 text-volt-400" />
          </div>
          <h1 className="font-display font-black text-white text-2xl uppercase">Player Registration</h1>
          <p className="text-sm text-slate-400 mt-1">Auction Room: <span className="font-mono text-volt-400">{roomCode}</span></p>
        </div>

        <div className="bg-ember-400/10 border border-ember-400/20 rounded-xl p-3 mb-5">
          <p className="text-xs text-ember-400">
            <ClipboardList className="w-4 h-4 flex-shrink-0 mt-0.5 inline mr-1.5" />
        Your registration will be <strong>pending review</strong> by the association before you're added to the auction pool.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">First Name *</label>
              <input className="input w-full" value={form.firstName} onChange={e => f('firstName', e.target.value)} placeholder="First name" required />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Last Name</label>
              <input className="input w-full" value={form.lastName} onChange={e => f('lastName', e.target.value)} placeholder="Last name" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Date of Birth *</label>
            <input type="date" className="input w-full" value={form.dateOfBirth} onChange={e => f('dateOfBirth', e.target.value)} required max={new Date().toISOString().split('T')[0]} />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Position *</label>
            <select className="input w-full" value={form.position} onChange={e => f('position', e.target.value)}>
              {POSITIONS.map(p => (
                <option key={p} value={p}>{p.replace('_', ' ').replace(/\b\w/g, c => c.toUpperCase())}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1.5">Nationality</label>
            <input className="input w-full" value={form.nationality} onChange={e => f('nationality', e.target.value)} placeholder="e.g. Indian" />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full btn-primary py-3 text-sm font-bold mt-2 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {loading ? 'Submitting...' : 'Submit Registration'}
          </button>
        </form>
      </div>
    </div>
  );
};
