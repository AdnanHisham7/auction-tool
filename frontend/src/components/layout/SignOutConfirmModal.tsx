import React from 'react';
import { LogOut } from 'lucide-react';
import { Modal, Button } from '../ui';

export const SignOutConfirmModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
  isLoading?: boolean;
}> = ({ isOpen, onClose, onConfirm, isLoading }) => (
  <Modal isOpen={isOpen} onClose={onClose} title="Sign Out" size="sm">
    <div className="space-y-4">
      <div className="flex items-start gap-3 bg-white/[0.03] border border-white/10 rounded-xl p-4">
        <div className="w-9 h-9 rounded-xl bg-ember-400/10 border border-ember-400/20 flex items-center justify-center flex-shrink-0">
          <LogOut className="w-4 h-4 text-ember-400" />
        </div>
        <div>
          <p className="text-sm font-semibold text-white">Are you sure you want to sign out?</p>
          <p className="text-xs text-slate-400 mt-1">
            You will need to sign in again to access your dashboard and live rooms.
          </p>
        </div>
      </div>
      <div className="flex gap-3">
        <Button variant="secondary" className="flex-1" onClick={onClose} disabled={isLoading}>
          Cancel
        </Button>
        <Button
          variant="danger"
          className="flex-1"
          isLoading={isLoading}
          icon={<LogOut className="w-4 h-4" />}
          onClick={onConfirm}
        >
          Sign Out
        </Button>
      </div>
    </div>
  </Modal>
);
