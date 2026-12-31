import React, { forwardRef, useEffect } from 'react';
import { clsx } from 'clsx';
import { Loader2 } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';

// ===================== Button =====================
interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'volt';
  size?: 'xs' | 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  icon?: React.ReactNode;
  iconPosition?: 'left' | 'right';
}

export const Button: React.FC<ButtonProps> = ({
  variant = 'primary', size = 'md', isLoading, icon, iconPosition = 'left',
  children, className, disabled, ...props
}) => {
  const variants = {
    primary: 'bg-volt-400 text-pitch-900 hover:bg-volt-500 focus:ring-volt-400/50 font-bold',
    secondary: 'bg-pitch-600 text-white border border-white/10 hover:bg-pitch-500 hover:border-white/20 focus:ring-white/20',
    danger: 'bg-ember-400/10 text-ember-400 border border-ember-400/20 hover:bg-ember-400/20 focus:ring-ember-400/40',
    ghost: 'text-slate-400 hover:text-white hover:bg-white/5 focus:ring-white/20',
    volt: 'bg-volt-400/10 text-volt-400 border border-volt-400/20 hover:bg-volt-400/20 focus:ring-volt-400/40',
  };
  const sizes = {
    xs: 'px-2.5 py-1 text-xs rounded-lg',
    sm: 'px-3 py-1.5 text-xs rounded-xl',
    md: 'px-4 py-2.5 text-sm rounded-xl',
    lg: 'px-6 py-3 text-base rounded-2xl',
  };

  return (
    <button
      className={clsx(
        'inline-flex items-center justify-center gap-2 font-semibold',
        'transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-offset-pitch-900',
        'disabled:opacity-50 disabled:cursor-not-allowed active:scale-[0.98]',
        variants[variant], sizes[size], className
      )}
      disabled={disabled || isLoading}
      {...props}
    >
      {isLoading && <Loader2 className="h-4 w-4 animate-spin" />}
      {!isLoading && icon && iconPosition === 'left' && <span className="flex-shrink-0">{icon}</span>}
      {children}
      {!isLoading && icon && iconPosition === 'right' && <span className="flex-shrink-0">{icon}</span>}
    </button>
  );
};


interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
  icon?: React.ReactNode;
  rightElement?: React.ReactNode;
}

// Wrap the component with forwardRef
export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, hint, icon, rightElement, className, ...props }, ref) => {
    return (
      <div className="space-y-1.5">
        {label && <label className="label">{label}</label>}
        <div className="relative">
          {icon && (
            <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500">
              {icon}
            </span>
          )}
          <input
            ref={ref} // <--- CRITICAL: Pass the ref to the native input element here
            className={clsx(
              'input',
              icon && 'pl-10',
              rightElement && 'pr-10',
              error && 'border-ember-400/50 focus:ring-ember-400/40 focus:border-ember-400/40',
              className
            )}
            {...props}
          />
          {rightElement && (
            <span className="absolute right-3.5 top-1/2 -translate-y-1/2">
              {rightElement}
            </span>
          )}
        </div>
        {error && <p className="text-xs text-ember-400">{error}</p>}
        {hint && !error && <p className="text-xs text-slate-500">{hint}</p>}
      </div>
    );
  }
);


// ===================== Select =====================
interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  error?: string;
  options: { value: string; label: string }[];
  placeholder?: string;
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  ({ label, error, options, placeholder, className, ...props }, ref) => {
    return (
      <div className="space-y-1.5">
        {label && <label className="label">{label}</label>}
        <select
          ref={ref} // <--- CRITICAL: Pass the forwarded ref to the native select element
          className={clsx('input', error && 'border-ember-400/50', className)}
          {...props}
        >
          {placeholder && <option value="">{placeholder}</option>}
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
        {error && <p className="text-xs text-ember-400">{error}</p>}
      </div>
    );
  }
);

// ===================== Badge =====================
export type BadgeVariant = 'green' | 'blue' | 'yellow' | 'red' | 'gray' | 'gold' | 'purple';

interface BadgeProps {
  variant?: BadgeVariant; // Updated from string
  size?: 'sm' | 'md';
  children: React.ReactNode;
  className?: string;
  dot?: boolean;
}

export const Badge: React.FC<BadgeProps> = ({ 
  variant = 'gray', 
  size = 'md', 
  children, 
  className, 
  dot 
}) => {
  const variants: Record<BadgeVariant, string> = {
    green: 'bg-field-400/10 text-field-400 border border-field-400/20',
    blue: 'bg-ice-400/10 text-ice-400 border border-ice-400/20',
    yellow: 'bg-volt-400/10 text-volt-400 border border-volt-400/20',
    red: 'bg-ember-400/10 text-ember-400 border border-ember-400/20',
    gray: 'bg-white/5 text-slate-400 border border-white/10',
    gold: 'bg-gold-400/10 text-gold-400 border border-gold-400/20',
    purple: 'bg-purple-400/10 text-purple-400 border border-purple-400/20',
  };

  const dotColors: Record<BadgeVariant, string> = {
    green: 'bg-field-400', 
    blue: 'bg-ice-400', 
    yellow: 'bg-volt-400',
    red: 'bg-ember-400', 
    gray: 'bg-slate-400', 
    gold: 'bg-gold-400', 
    purple: 'bg-purple-400',
  };

  return (
    <span className={clsx(
      'inline-flex items-center gap-1.5 rounded-full font-semibold',
      size === 'sm' ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-xs',
      variants[variant], 
      className
    )}>
      {dot && <span className={clsx('w-1.5 h-1.5 rounded-full', dotColors[variant])} />}
      {children}
    </span>
  );
};

// ===================== Card =====================
interface CardProps {
  children?: React.ReactNode;
  className?: string;
  hover?: boolean;
  glow?: boolean;
  onClick?: () => void;
}

export const Card: React.FC<CardProps> = ({ children, className, hover, glow, onClick }) => (
  <div
    className={clsx(
      'bg-pitch-700 border border-white/5 rounded-2xl',
      hover && 'transition-all duration-200 hover:border-white/10 hover:bg-pitch-600 cursor-pointer',
      glow && 'hover:shadow-lg hover:shadow-volt-400/10 hover:border-volt-400/20',
      className
    )}
    onClick={onClick}
  >
    {children}
  </div>
);

// ===================== Avatar =====================
interface AvatarProps {
  name: string;
  src?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

export const Avatar: React.FC<AvatarProps> = ({ name, src, size = 'md', className }) => {
  const sizes = { xs: 'w-6 h-6 text-[8px]', sm: 'w-8 h-8 text-xs', md: 'w-10 h-10 text-sm', lg: 'w-12 h-12 text-base', xl: 'w-16 h-16 text-xl' };
  const initials = name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2);
  const colors = ['bg-volt-400/20 text-volt-400', 'bg-field-400/20 text-field-400', 'bg-ice-400/20 text-ice-400', 'bg-ember-400/20 text-ember-400'];
  const colorIdx = name.charCodeAt(0) % colors.length;

  return src ? (
    <img src={src} alt={name} className={clsx('rounded-full object-cover flex-shrink-0', sizes[size], className)} />
  ) : (
    <div className={clsx('rounded-full flex items-center justify-center font-bold flex-shrink-0', sizes[size], colors[colorIdx], className)}>
      {initials}
    </div>
  );
};

// ===================== Modal =====================
interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
}

export const Modal: React.FC<ModalProps> = ({ isOpen, onClose, title, children, size = 'md' }) => {
  const sizes = { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-2xl', xl: 'max-w-4xl', full: 'max-w-7xl' };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className={clsx(
              'relative w-full bg-pitch-800 border border-white/10 rounded-2xl shadow-2xl max-h-[90vh] flex flex-col overflow-hidden',
              sizes[size]
            )}
          >
            {title && (
              <div className="flex items-center justify-between px-6 py-4 border-b border-white/5 flex-shrink-0">
                <h2 className="font-display text-xl text-white uppercase tracking-wide">{title}</h2>
                <button onClick={onClose} className="text-slate-500 hover:text-white transition-colors p-1 rounded-lg hover:bg-white/5">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                </button>
              </div>
            )}
            <div className="p-6 overflow-y-auto flex-1">{children}</div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

// ===================== Skeleton =====================
export const Skeleton: React.FC<{ className?: string; count?: number }> = ({ className, count = 1 }) => (
  <>
    {Array.from({ length: count }).map((_, i) => (
      <div key={i} className={clsx('skeleton-shimmer rounded-xl', className)} />
    ))}
  </>
);

// ===================== EmptyState =====================
interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({ icon, title, description, action }) => (
  <motion.div
    initial={{ opacity: 0, y: 12 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.38, ease: [0.22, 1, 0.36, 1] }}
    className="flex flex-col items-center justify-center py-16 px-4 text-center"
  >
    {icon && <div className="text-5xl mb-4 opacity-40">{icon}</div>}
    <h3 className="text-lg font-bold text-slate-300 mb-2">{title}</h3>
    {description && <p className="text-sm text-slate-500 max-w-sm mb-6">{description}</p>}
    {action}
  </motion.div>
);

// ===================== Stat Card =====================
interface StatCardProps {
  label: string;
  value: string | number;
  icon?: React.ReactNode;
  trend?: { value: number; positive: boolean };
  color?: 'volt' | 'field' | 'ice' | 'ember' | 'gold';
  subtitle?: string;
}

export const StatCard: React.FC<StatCardProps> = ({ label, value, icon, trend, color = 'volt', subtitle }) => {
  const colors = {
    volt: 'text-volt-400', field: 'text-field-400', ice: 'text-ice-400', ember: 'text-ember-400', gold: 'text-gold-400',
  };
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between mb-3">
        <p className="section-title">{label}</p>
        {icon && <div className={clsx('p-2 rounded-xl bg-white/5', colors[color])}>{icon}</div>}
      </div>
      <p className={clsx('font-display text-3xl font-black tracking-tight', colors[color])}>{value}</p>
      {subtitle && <p className="text-xs text-slate-500 mt-1">{subtitle}</p>}
      {trend && (
        <p className={clsx('text-xs font-semibold mt-2', trend.positive ? 'text-field-400' : 'text-ember-400')}>
          {trend.positive ? '↑' : '↓'} {Math.abs(trend.value)}%
        </p>
      )}
    </Card>
  );
};

// ===================== Progress Bar =====================
interface ProgressBarProps {
  value: number;
  max?: number;
  color?: 'volt' | 'field' | 'ice' | 'ember';
  size?: 'sm' | 'md';
  showLabel?: boolean;
}

export const ProgressBar: React.FC<ProgressBarProps> = ({ value, max = 100, color = 'volt', size = 'sm', showLabel }) => {
  const pct = Math.min(100, Math.max(0, (value / max) * 100));
  const colors = { volt: 'bg-volt-400', field: 'bg-field-400', ice: 'bg-ice-400', ember: 'bg-ember-400' };
  return (
    <div className="flex items-center gap-3">
      <div className={clsx('flex-1 rounded-full bg-white/10 overflow-hidden', size === 'sm' ? 'h-1.5' : 'h-2.5')}>
        <div className={clsx('h-full rounded-full transition-all duration-500', colors[color])} style={{ width: `${pct}%` }} />
      </div>
      {showLabel && <span className="text-xs text-slate-400 w-10 text-right">{Math.round(pct)}%</span>}
    </div>
  );
};

interface TabsProps {
  tabs: Array<{ id: string; label: string; icon?: React.ReactNode; count?: number }>;
  activeTab: string;
  onChange: (id: string) => void;
}

export const Tabs: React.FC<TabsProps> = ({ tabs, activeTab, onChange }) => (
  <div className="overflow-x-auto overflow-y-hidden -mx-4 px-4 sm:mx-0 sm:px-0 scrollbar-none">
    <div className="flex gap-1 bg-pitch-800 rounded-xl p-1 border border-white/5 min-w-max sm:min-w-0 sm:w-full">
      {tabs.map((tab) => (
        <button
          key={tab.id}
          onClick={() => onChange(tab.id)}
          className={clsx(
            /* Changed `flex-1` to `sm:flex-1` so tabs expand naturally on desktop 
              but remain dynamic and readable on mobile without squishing text.
              Added `whitespace-nowrap` to prevent tab words from breaking onto new lines.
            */
            'flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold transition-all duration-200 sm:flex-1 justify-center whitespace-nowrap',
            activeTab === tab.id
              ? 'bg-volt-400 text-pitch-900 shadow-sm'
              : 'text-slate-400 hover:text-white hover:bg-white/5'
          )}
        >
          {tab.icon}
          {tab.label}
          {tab.count !== undefined && (
            <span 
              className={clsx(
                'text-xs rounded-full px-1.5 py-0.5 font-bold', 
                activeTab === tab.id ? 'bg-pitch-900/20 text-pitch-900' : 'bg-white/10 text-slate-300'
              )}
            >
              {tab.count}
            </span>
          )}
        </button>
      ))}
    </div>
  </div>
);

// ===================== Table =====================
interface Column<T> {
  key: string;
  header: string;
  render?: (row: T) => React.ReactNode;
  className?: string;
}

interface TableProps<T> {
  columns: Column<T>[];
  data: T[];
  isLoading?: boolean;
  emptyMessage?: string;
  keyExtractor: (row: T) => string;
}

export function Table<T>({ columns, data, isLoading, emptyMessage = 'No data found', keyExtractor }: TableProps<T>) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead>
          <tr className="border-b border-white/5">
            {columns.map((col) => (
              <th key={col.key} className={clsx('table-head', col.className)}>{col.header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {isLoading ? (
            Array.from({ length: 5 }).map((_, i) => (
              <tr key={i} className="border-b border-white/5">
                {columns.map((col) => (
                  <td key={col.key} className="table-cell"><Skeleton className="h-4 w-full" /></td>
                ))}
              </tr>
            ))
          ) : data.length === 0 ? (
            <tr><td colSpan={columns.length}><EmptyState title={emptyMessage} /></td></tr>
          ) : (
            data.map((row) => (
              <tr key={keyExtractor(row)} className="table-row">
                {columns.map((col) => (
                  <td key={col.key} className={clsx('table-cell', col.className)}>
                    {col.render ? col.render(row) : (row as any)[col.key]}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

// ===================== Drawer =====================
interface DrawerProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  side?: 'left' | 'right';
  width?: string;
}

export const Drawer: React.FC<DrawerProps> = ({ isOpen, onClose, title, children, side = 'right', width = 'w-96' }) => (
  <>
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40"
          onClick={onClose}
        />
      )}
    </AnimatePresence>
    <div className={clsx(
      'fixed top-0 bottom-0 z-50 bg-pitch-800 border-white/10 shadow-2xl transition-transform duration-300 ease-in-out overflow-y-auto',
      side === 'right' ? 'right-0 border-l' : 'left-0 border-r',
      width,
      isOpen ? 'translate-x-0' : side === 'right' ? 'translate-x-full' : '-translate-x-full'
    )}>
      {title && (
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/5 sticky top-0 bg-pitch-800 z-10">
          <h3 className="font-bold text-white">{title}</h3>
          <button onClick={onClose} className="text-slate-500 hover:text-white transition-colors">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>
      )}
      <div className="p-5">{children}</div>
    </div>
  </>
);

// ===================== Spinner =====================
export const Spinner: React.FC<{ size?: 'sm' | 'md' | 'lg'; className?: string }> = ({ size = 'md', className }) => {
  const sizes = { sm: 'h-4 w-4', md: 'h-8 w-8', lg: 'h-12 w-12' };
  return <Loader2 className={clsx('animate-spin text-volt-400', sizes[size], className)} />;
};

// ===================== Textarea =====================
interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
}

export const Textarea: React.FC<TextareaProps> = ({ label, error, className, ...props }) => (
  <div className="space-y-1.5">
    {label && <label className="label">{label}</label>}
    <textarea
      className={clsx('input resize-none', error && 'border-ember-400/50', className)}
      rows={4}
      {...props}
    />
    {error && <p className="text-xs text-ember-400">{error}</p>}
  </div>
);

// ===================== Toggle =====================
interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
}

export const Toggle: React.FC<ToggleProps> = ({ checked, onChange, label, description, disabled }) => (
  <div className="flex items-start gap-3">
    <button
      role="switch"
      aria-checked={checked}
      onClick={() => !disabled && onChange(!checked)}
      className={clsx(
        'relative inline-flex h-6 w-11 flex-shrink-0 rounded-full border-2 border-transparent transition-colors duration-200',
        checked ? 'bg-volt-400' : 'bg-pitch-500',
        disabled && 'opacity-50 cursor-not-allowed'
      )}
    >
      <span className={clsx(
        'pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transition-transform duration-200',
        checked ? 'translate-x-5' : 'translate-x-0'
      )} />
    </button>
    {(label || description) && (
      <div>
        {label && <p className="text-sm font-semibold text-white">{label}</p>}
        {description && <p className="text-xs text-slate-500">{description}</p>}
      </div>
    )}
  </div>
);

// ===================== ColorPicker =====================
interface ColorPickerProps {
  label?: string;
  value: string;
  onChange: (color: string) => void;
  presets?: string[];
}

export const ColorPicker: React.FC<ColorPickerProps> = ({ label, value, onChange, presets = ['#ccff00', '#00ff88', '#00d4ff', '#ff6b35', '#ffd700', '#a855f7'] }) => (
  <div className="space-y-2">
    {label && <label className="label">{label}</label>}
    <div className="flex items-center gap-3">
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-10 h-10 rounded-lg cursor-pointer bg-transparent border border-white/10"
      />
      <div className="flex gap-2">
        {presets.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => onChange(c)}
            className={clsx('w-7 h-7 rounded-lg border-2 transition-transform hover:scale-110', value === c ? 'border-white' : 'border-transparent')}
            style={{ backgroundColor: c }}
          />
        ))}
      </div>
      <span className="text-xs font-mono text-slate-400">{value}</span>
    </div>
  </div>
);
