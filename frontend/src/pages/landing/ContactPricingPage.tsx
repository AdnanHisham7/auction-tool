import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { enquiryApi, pricingApi } from '../../services/api';
import { PricingConfig } from '../../types';
import { toast } from 'sonner';
import { Trophy, Zap, Layers, ChevronRight, Check, ArrowLeft } from 'lucide-react';
import { motion } from 'framer-motion';
import {
  BRAND_EASE,
  ScrollProgressBar,
  RevealText,
  FadeIn,
  StaggerGrid,
  StaggerItem,
} from '../../components/ui/Motion';

const PORTAL_TYPE_MAP: Record<string, string> = {
  tournament_only: 'Tournament Portal',
  auction_only: 'Auction Portal',
  auction_tournament: 'Auction + Tournament',
};

// Controlled via frontend/.env: VITE_HIDE_PRICING_IN_PUBLIC=true|false (defaults to hidden)
const HIDE_PRICING_IN_PUBLIC =
  String(import.meta.env.VITE_HIDE_PRICING_IN_PUBLIC ?? 'true').toLowerCase() === 'true';

const PricingSection: React.FC = () => {
  const [configs, setConfigs] = useState<PricingConfig[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    pricingApi.listPublic()
      .then((r) => setConfigs(r.data.data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const getPrice = (portalType: string, cycle: string) =>
    configs.find((c) => c.portalType === portalType && c.cycle === cycle);

  if (loading) return (
    <div className="grid md:grid-cols-3 gap-6">
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="h-44 skeleton-shimmer rounded-2xl border border-white/5" />
      ))}
    </div>
  );

  const mainPortals = ['tournament_only', 'auction_only', 'auction_tournament'];

  return (
    <StaggerGrid stagger={0.08} className="grid md:grid-cols-3 gap-6">
      {mainPortals.map((portalType) => {
        const monthly = getPrice(portalType, 'monthly');
        const yearly = getPrice(portalType, 'yearly');
        return (
          <StaggerItem key={portalType}>
            <div className="bg-pitch-800/60 border border-white/10 hover:border-volt-400/25 rounded-2xl p-6 space-y-4 h-full transition-colors">
              <div className="flex items-center gap-2">
                {portalType.includes('auction') ? (
                  <Zap className="w-5 h-5 text-volt-400" />
                ) : (
                  <Trophy className="w-5 h-5 text-field-400" />
                )}
                <h3 className="text-sm font-semibold text-white">{PORTAL_TYPE_MAP[portalType]}</h3>
              </div>
              {monthly && (
                <div>
                  <p className="text-2xl font-display font-black text-white">
                    ₹{monthly.amount.toLocaleString('en-IN')}
                    <span className="text-sm text-slate-400 font-normal">/mo</span>
                  </p>
                  {yearly && (
                    <p className="text-sm text-slate-500 mt-1">
                      or ₹{yearly.amount.toLocaleString('en-IN')}/yr
                    </p>
                  )}
                </div>
              )}
              {!monthly && !yearly && (
                <p className="text-slate-500 text-sm">Contact us for pricing</p>
              )}
            </div>
          </StaggerItem>
        );
      })}
    </StaggerGrid>
  );
};

interface EnquiryForm {
  name: string;
  email: string;
  phone: string;
  organisation: string;
  portalType: 'tournament' | 'auction' | 'auction_tournament';
  message: string;
}

const EnquiryFormSection: React.FC = () => {
  const [form, setForm] = useState<EnquiryForm>({
    name: '',
    email: '',
    phone: '',
    organisation: '',
    portalType: 'tournament',
    message: '',
  });
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name || !form.email || !form.message) {
      toast.error('Please fill in all required fields');
      return;
    }
    setLoading(true);
    try {
      await enquiryApi.submit({
        name: form.name,
        email: form.email,
        phone: form.phone || undefined,
        organisation: form.organisation || undefined,
        portalType: form.portalType,
        message: form.message,
      });
      setSubmitted(true);
    } catch {
      toast.error('Failed to submit. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const navigate = useNavigate();

  if (submitted) {
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.5, ease: BRAND_EASE }}
        className="flex flex-col items-center justify-center py-12 px-6 text-center space-y-5 bg-pitch-800/50 border border-field-400/20 rounded-3xl max-w-lg mx-auto relative overflow-hidden"
      >
        {/* Subtle ambient emerald burst */}
        <motion.div
          initial={{ scale: 0.4, opacity: 0.5 }}
          animate={{ scale: 2.1, opacity: 0 }}
          transition={{ duration: 1.1, ease: 'easeOut' }}
          className="absolute top-12 w-24 h-24 rounded-full bg-field-400/25 pointer-events-none"
        />

        {/* Animated check circle with SVG path draw */}
        <motion.div
          initial={{ scale: 0.5, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 260, damping: 18, delay: 0.08 }}
          className="relative w-20 h-20 rounded-full bg-field-400/15 border-2 border-field-400/40 flex items-center justify-center shadow-lg shadow-field-400/15"
        >
          <svg viewBox="0 0 24 24" className="w-10 h-10 text-field-400" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
            <motion.path
              d="M5 13l4 4L19 7"
              initial={{ pathLength: 0, opacity: 0 }}
              animate={{ pathLength: 1, opacity: 1 }}
              transition={{ duration: 0.55, delay: 0.25, ease: BRAND_EASE }}
            />
          </svg>
        </motion.div>

        <div className="space-y-2 relative z-10">
          <h3 className="text-2xl sm:text-3xl font-display font-black text-white">
            <RevealText text="Thank you!" mode="chars" delay={0.3} stagger={0.03} />
          </h3>
          <FadeIn delay={0.55} distance={10}>
            <p className="text-slate-300 text-sm max-w-sm mx-auto leading-relaxed">
              Your enquiry for <span className="text-volt-400 font-semibold">{form.organisation || form.name}</span> has been received. Our team will reach out to <span className="text-white font-medium">{form.email}</span> within 24 hours.
            </p>
          </FadeIn>
        </div>

        <FadeIn delay={0.72} distance={10} className="flex flex-wrap items-center justify-center gap-3 pt-2 relative z-10">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="px-5 py-2.5 rounded-xl bg-volt-400 hover:bg-volt-300 text-pitch-900 font-bold text-xs transition-colors"
          >
            Explore Tournaments
          </button>
          <button
            type="button"
            onClick={() => {
              setSubmitted(false);
              setForm({ name: '', email: '', phone: '', organisation: '', portalType: 'tournament', message: '' });
            }}
            className="px-5 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white font-semibold text-xs transition-colors"
          >
            Send Another Enquiry
          </button>
        </FadeIn>
      </motion.div>
    );
  }

  const field = (key: keyof EnquiryForm, label: string, type = 'text', required = false) => (
    <div>
      <label className="block text-sm text-slate-400 mb-1.5">
        {label}{required && <span className="text-ember-400 ml-1">*</span>}
      </label>
      <input
        type={type}
        value={form[key] as string}
        onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
        required={required}
        className="w-full px-4 py-2.5 bg-pitch-800 border border-white/10 rounded-xl text-sm text-white placeholder-slate-600 focus:outline-none focus:border-volt-400/60 transition-colors"
      />
    </div>
  );

  return (
    <form onSubmit={handleSubmit} className="space-y-4 max-w-xl mx-auto">
      <div className="grid sm:grid-cols-2 gap-4">
        {field('name', 'Full Name', 'text', true)}
        {field('email', 'Email', 'email', true)}
      </div>
      <div className="grid sm:grid-cols-2 gap-4">
        {field('phone', 'Phone', 'tel')}
        {field('organisation', 'Club / Association')}
      </div>

      <div>
        <label className="block text-sm text-slate-400 mb-1.5">
          Portal Interest<span className="text-amber-400 ml-1">*</span>
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {([
            ['tournament', 'Tournament Portal', Trophy],
            ['auction', 'Auction Portal', Zap],
            ['auction_tournament', 'Auction + Tournament', Layers],
          ] as const).map(([val, label, Icon]) => (
            <label
              key={val}
              className={`flex items-center gap-2.5 p-3 rounded-xl border cursor-pointer transition-colors ${
                form.portalType === val
                  ? 'border-volt-400/60 bg-volt-400/10 text-white'
                  : 'border-white/10 bg-pitch-800 text-slate-400 hover:border-white/20'
              }`}
            >
              <input
                type="radio"
                name="portalType"
                value={val}
                checked={form.portalType === val}
                onChange={() => setForm((f) => ({ ...f, portalType: val }))}
                className="sr-only"
              />
              <Icon className="w-4 h-4 flex-shrink-0" />
              <span className="text-sm font-medium leading-tight">{label}</span>
            </label>
          ))}
        </div>
      </div>

      <div>
        <label className="block text-sm text-slate-400 mb-1.5">
          Message<span className="text-amber-400 ml-1">*</span>
        </label>
        <textarea
          value={form.message}
          onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))}
          required
          rows={4}
          placeholder="Tell us about your needs..."
          className="w-full px-4 py-2.5 bg-pitch-800 border border-white/10 rounded-xl text-sm text-white placeholder-slate-600 focus:outline-none focus:border-volt-400/60 resize-none transition-colors"
        />
      </div>

      <button
        type="submit"
        disabled={loading}
        className="w-full flex items-center justify-center gap-2 px-6 py-3 bg-volt-400 hover:bg-volt-300 disabled:opacity-60 text-pitch-900 rounded-xl font-bold text-sm transition-colors"
      >
        {loading ? 'Sending...' : 'Send Enquiry'}
        {!loading && <ChevronRight className="w-4 h-4" />}
      </button>
    </form>
  );
};

export const ContactPricingPage: React.FC = () => {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-pitch-900 text-white pb-20">
      <header className="h-14 sm:h-16 border-b border-white/5 flex items-center justify-between px-4 sm:px-6 sticky top-0 bg-pitch-900/90 backdrop-blur-md z-50">
        <button 
          onClick={() => navigate('/')} 
          className="flex items-center gap-1.5 sm:gap-2 text-xs sm:text-sm text-slate-400 hover:text-white transition-colors whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4" />
          <span className="hidden sm:inline">Back to Tournaments</span>
          <span className="sm:hidden">Back</span>
        </button>
        <div className="flex items-center gap-2">
          <img src="/logo.png" alt="" className="w-6 h-6 object-contain" onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }} />
          <span className="font-display font-black text-sm tracking-tight text-white">NOXPHERE</span>
        </div>
      </header>

      {/* Info About Portals */}
      <ScrollProgressBar />
      <section className="py-12 px-6 max-w-5xl mx-auto space-y-12">
        <div className="text-center max-w-2xl mx-auto space-y-3">
          <h1 className="text-4xl font-display font-black tracking-tight">
            <RevealText text="Our Portals" mode="chars" delay={0.08} stagger={0.032} />
          </h1>
          <FadeIn delay={0.38} distance={12}>
            <p className="text-slate-400 text-sm">Explore our specialized management solutions designed for clubs and associations.</p>
          </FadeIn>
        </div>

        <StaggerGrid stagger={0.08} delay={0.18} className="grid md:grid-cols-3 gap-6">
          <StaggerItem>
            <div className="bg-pitch-800/40 border border-white/10 hover:border-field-400/30 rounded-2xl p-6 space-y-3 h-full transition-colors">
              <div className="w-10 h-10 rounded-xl bg-field-400/10 border border-field-400/20 flex items-center justify-center">
                <Trophy className="w-5 h-5 text-field-400" />
              </div>
              <h3 className="text-base font-semibold text-white">Tournament Portal</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Create tournaments, manage team registrations, generate fixtures (group stage, league, knockout), run live scoring, and publish real-time public standings.
              </p>
            </div>
          </StaggerItem>
          <StaggerItem>
            <div className="bg-pitch-800/40 border border-white/10 hover:border-volt-400/30 rounded-2xl p-6 space-y-3 h-full transition-colors">
              <div className="w-10 h-10 rounded-xl bg-volt-400/10 border border-volt-400/20 flex items-center justify-center">
                <Zap className="w-5 h-5 text-volt-400" />
              </div>
              <h3 className="text-base font-semibold text-white">Auction Portal</h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Set up a real-time player auction room with live bidding, manager wallets, category limits, QR player registration, and optional post-auction tournament conversion.
              </p>
            </div>
          </StaggerItem>
          <StaggerItem>
            <div className="bg-pitch-800/40 border border-volt-400/30 hover:border-volt-400/50 rounded-2xl p-6 space-y-3 h-full transition-colors">
              <div className="w-10 h-10 rounded-xl bg-ice-400/10 border border-ice-400/20 flex items-center justify-center">
                <Layers className="w-5 h-5 text-ice-400" />
              </div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-white">Auction + Tournament</h3>
                <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-volt-400/15 text-volt-400 border border-volt-400/30">Full Suite</span>
              </div>
              <p className="text-sm text-slate-400 leading-relaxed">
                Get the complete end-to-end platform: run standalone or tournament-linked live player auctions, automatically build team squads, then manage fixtures, live scoring, and stats.
              </p>
            </div>
          </StaggerItem>
        </StaggerGrid>
      </section>

      {/* Pricing Configuration Layout (hidden when VITE_HIDE_PRICING_IN_PUBLIC=true) */}
      {!HIDE_PRICING_IN_PUBLIC && (
        <FadeIn inView className="py-12 px-6 border-t border-white/5 max-w-5xl mx-auto space-y-8">
          <div className="text-center">
            <h2 className="text-2xl font-display font-bold text-white">Pricing Plans</h2>
            <p className="text-slate-400 text-sm mt-2">Monthly and yearly plans available for all portal types</p>
          </div>
          <PricingSection />
        </FadeIn>
      )}

      {/* Get Started / Enquiry Form Section */}
      <FadeIn inView className="py-12 px-6 border-t border-white/5 max-w-3xl mx-auto space-y-8">
        <div className="text-center">
          <h2 className="text-2xl font-display font-bold text-white">Get Started — Contact Us</h2>
          <p className="text-slate-400 text-sm mt-2">Fill in your details and we will get back to you within 24 hours</p>
        </div>
        <EnquiryFormSection />
      </FadeIn>
    </div>
  );
};