import React, { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Lock, Mail, Phone, LogOut } from 'lucide-react';
import { RootState, AppDispatch } from '../../store';
import { logoutThunk } from '../../store/slices/authSlice';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { SignOutConfirmModal } from '../../components/layout/SignOutConfirmModal';

export const SubscriptionExpiredPage: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const { user } = useSelector((s: RootState) => s.auth);
  const [showSignOutModal, setShowSignOutModal] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const handleLogout = async () => {
    setSigningOut(true);
    try {
      await dispatch(logoutThunk());
      setShowSignOutModal(false);
      toast.success('Logged out');
      navigate('/login');
    } finally {
      setSigningOut(false);
    }
  };

  const supportEmail = import.meta.env.VITE_SUPPORT_EMAIL || 'support@fbsystem.in';
  const supportPhone = import.meta.env.VITE_SUPPORT_PHONE || '+91 00000 00000';

  return (
    <div className="min-h-screen bg-pitch-900 flex items-center justify-center p-4">
      <div className="max-w-md w-full text-center space-y-8">
        <div className="flex justify-center">
          <div className="w-24 h-24 rounded-full bg-ember-500/20 flex items-center justify-center border-2 border-ember-500/40">
            <Lock className="w-12 h-12 text-ember-400" />
          </div>
        </div>

        <div className="space-y-3">
          <h1 className="text-3xl font-display font-black text-white tracking-tight">
            Subscription Expired
          </h1>
          <p className="text-slate-400 text-base leading-relaxed">
            Your access has expired. Please contact your association administrator or the platform
            admin to renew your subscription.
          </p>
        </div>

        <div className="bg-pitch-800/60 border border-white/10 rounded-2xl p-6 space-y-4 text-left">
          <p className="text-xs uppercase tracking-widest text-slate-500 font-semibold">Contact Support</p>
          <div className="space-y-3">
            <a
              href={`mailto:${supportEmail}`}
              className="flex items-center gap-3 text-slate-300 hover:text-volt-400 transition-colors"
            >
              <Mail className="w-4 h-4 text-slate-500" />
              <span className="text-sm">{supportEmail}</span>
            </a>
            <div className="flex items-center gap-3 text-slate-300">
              <Phone className="w-4 h-4 text-slate-500" />
              <span className="text-sm">{supportPhone}</span>
            </div>
          </div>

          {user?.role === 'association' && (
            <div className="pt-3 border-t border-white/10">
              <a
                href={`mailto:${supportEmail}?subject=Subscription Renewal Request`}
                className="inline-flex items-center gap-2 text-volt-400 hover:text-volt-300 text-sm font-medium transition-colors"
              >
                Contact Support to Renew
              </a>
            </div>
          )}
        </div>

        <button
          onClick={() => setShowSignOutModal(true)}
          className="w-full flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white transition-all font-medium"
        >
          <LogOut className="w-4 h-4" />
          Sign Out
        </button>
      </div>

      <SignOutConfirmModal
        isOpen={showSignOutModal}
        onClose={() => setShowSignOutModal(false)}
        onConfirm={handleLogout}
        isLoading={signingOut}
      />
    </div>
  );
};
