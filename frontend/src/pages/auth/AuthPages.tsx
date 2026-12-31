import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Eye, EyeOff, Trophy, ArrowLeft } from 'lucide-react';
import { loginThunk, registerThunk } from '../../store/slices/authSlice';
import { setActiveTournament } from '../../store/slices/activeTournamentSlice';
import { RootState, AppDispatch } from '../../store';
import { Button, Input, Select } from '../../components/ui';
import { FadeIn, RevealText } from '../../components/ui/Motion';
import { toast } from 'sonner';

// ======================== LOGIN ========================
const loginSchema = z.object({
  email: z.string().email('Invalid email'),
  password: z.string().min(1, 'Password required'),
});

type LoginForm = z.infer<typeof loginSchema>;

export const LoginPage: React.FC = () => {
  const [showPassword, setShowPassword] = useState(false);
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const { isLoading, error } = useSelector((s: RootState) => s.auth);

  const { register, handleSubmit, formState: { errors } } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (data: LoginForm) => {
    const result = await dispatch(loginThunk(data));
    if (loginThunk.fulfilled.match(result)) {
      const t = (result.payload as any)?.activeTournament;
      if (t?._id) {
        dispatch(setActiveTournament({
          _id: t._id,
          name: t.name,
          slug: t.slug,
          status: t.status,
          format: t.format,
          logo: t.logo,
        }));
      }
      toast.success('Welcome back!');
      // Yield to the microtask queue so Redux store (token) is fully
      // flushed before page components fire their useEffect API calls.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      navigate('/app/dashboard');
    } else {
      toast.error(result.payload as string);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-pitch-900 p-4 relative">
      <Link
        to="/"
        className="absolute top-5 left-5 inline-flex items-center gap-2 text-sm text-slate-400 hover:text-volt-400 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Home
      </Link>
      <div className="w-full max-w-md">
        {/* Logo */}
        <Link to="/" className="text-center mb-8 flex flex-col items-center group">
          {/* Premium Brand Logo Wrapper */}
          <FadeIn direction="down" distance={14} delay={0.05} className="w-16 h-16 md:w-20 md:h-20 mb-3 flex items-center justify-center select-none transition-transform group-hover:scale-105">
            <img 
              src="/logo.png" 
              alt="Noxphere Logo" 
              className="w-full h-full object-contain filter drop-shadow-[0_4px_15px_rgba(255,255,255,0.05)]"
            />
          </FadeIn>
          
          {/* Brand Name Typography */}
          <h1 className="font-display text-3xl md:text-4xl font-black text-volt-400 uppercase tracking-tight leading-none">
            <RevealText text="Noxphere" mode="chars" delay={0.12} stagger={0.032} />
          </h1>
          
          {/* Brand Metadata Subtitle */}
          <FadeIn delay={0.36} distance={8}>
            <p className="text-slate-500 font-medium text-xs tracking-wider uppercase mt-2">
              Tournament & Auction Management
            </p>
          </FadeIn>
        </Link>

        <FadeIn delay={0.22} distance={18} className="bg-pitch-800 border border-white/5 rounded-2xl p-8">
          <h2 className="text-xl font-bold text-white mb-6">Sign in to your account</h2>

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <Input
              label="Email address"
              type="email"
              placeholder="you@example.com"
              error={errors.email?.message}
              {...register('email')}
            />
            <Input
              label="Password"
              type={showPassword ? 'text' : 'password'}
              placeholder="Enter your password"
              error={errors.password?.message}
              rightElement={
                <button type="button" onClick={() => setShowPassword(!showPassword)} className="text-slate-400 hover:text-white transition-colors">
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              }
              {...register('password')}
            />

            {error && <p className="text-sm text-ember-400 bg-ember-400/10 border border-ember-400/20 rounded-xl px-3 py-2">{error}</p>}

            <div className="flex items-center justify-end">
              <Link to="/forgot-password" className="text-xs text-volt-400 hover:underline">Forgot password?</Link>
            </div>

            <Button type="submit" className="w-full" isLoading={isLoading} size="lg">
              Sign In
            </Button>
          </form>

          <p className="text-center text-sm text-slate-500 mt-6">
            Don't have an account?{' '}
            <Link to="/register" className="text-volt-400 hover:underline font-semibold">Sign up</Link>
          </p>
        </FadeIn>

       <div className="mt-6 text-center space-y-1">
        <p className="text-xs text-slate-600">
          Protected by enterprise-grade security
        </p>
        <p className="text-[10px] text-slate-700 tracking-wide">
          Engineered by{' '}
          <a 
            href="https://noxwing.site" 
            target="_blank" 
            rel="noopener noreferrer" 
            className="text-slate-500 hover:text-volt-400 font-medium transition-colors duration-200 underline underline-offset-2 decoration-slate-800 hover:decoration-volt-400"
          >
            Noxwing
          </a>
        </p>
      </div>
      </div>
    </div>
  );
};

// ======================== REGISTER ========================
const registerSchema = z.object({
  firstName: z.string().min(2, 'Min 2 characters'),
  lastName: z.string().min(2, 'Min 2 characters'),
  email: z.string().email('Invalid email'),
  password: z.string().min(8, 'Min 8 characters').regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, 'Must include uppercase, lowercase and number'),
  confirmPassword: z.string(),
  role: z.enum(['manager', 'player']),
  phone: z.string().optional(),
}).refine((d) => d.password === d.confirmPassword, {
  message: "Passwords don't match",
  path: ['confirmPassword'],
});

type RegisterForm = z.infer<typeof registerSchema>;

export const RegisterPage: React.FC = () => {
  const [showPassword, setShowPassword] = useState(false);
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const { isLoading } = useSelector((s: RootState) => s.auth);

  const { register, handleSubmit, formState: { errors } } = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: { role: 'manager' },
  });

  const onSubmit = async (data: RegisterForm) => {
    const { confirmPassword, ...payload } = data;
    const result = await dispatch(registerThunk(payload as any));
    if (registerThunk.fulfilled.match(result)) {
      toast.success('Account created! Please verify your email.');
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      navigate('/app/dashboard');
    } else {
      toast.error(result.payload as string);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-pitch-900 p-4 relative">
      <Link
        to="/"
        className="absolute top-5 left-5 inline-flex items-center gap-2 text-sm text-slate-400 hover:text-volt-400 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Home
      </Link>
      <div className="w-full max-w-lg">
        <Link to="/" className="block text-center mb-8 group">
          <FadeIn direction="down" distance={14} delay={0.05}>
            <div className="inline-flex items-center justify-center w-16 h-16 bg-volt-400 rounded-2xl mb-4 transition-transform group-hover:scale-105">
              <Trophy className="w-8 h-8 text-pitch-900" />
            </div>
          </FadeIn>
          <h1 className="font-display text-4xl font-black text-white uppercase tracking-tight">
            <RevealText text="Noxphere" mode="chars" delay={0.12} stagger={0.032} />
          </h1>
          <FadeIn delay={0.34} distance={8}>
            <p className="text-slate-500 mt-1 text-sm">Create your account</p>
          </FadeIn>
        </Link>

        <FadeIn delay={0.2} distance={18} className="bg-pitch-800 border border-white/5 rounded-2xl p-8">
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <Input label="First Name" placeholder="John" error={errors.firstName?.message} {...register('firstName')} />
              <Input label="Last Name" placeholder="Doe" error={errors.lastName?.message} {...register('lastName')} />
            </div>

            <Input label="Email" type="email" placeholder="you@example.com" error={errors.email?.message} {...register('email')} />
            <Input label="Phone" type="tel" placeholder="+91 9876543210" {...register('phone')} />

            <Select
              label="Account Type"
              error={errors.role?.message}
              options={[
                { value: 'manager', label: 'Manager (Team Manager)' },
                { value: 'player', label: 'Player' },
              ]}
              {...register('role')}
            />

            <Input
              label="Password"
              type={showPassword ? 'text' : 'password'}
              placeholder="Min 8 characters"
              error={errors.password?.message}
              hint="Must include uppercase, lowercase and number"
              rightElement={
                <button type="button" onClick={() => setShowPassword(!showPassword)} className="text-slate-400 hover:text-white">
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              }
              {...register('password')}
            />

            <Input
              label="Confirm Password"
              type={showPassword ? 'text' : 'password'}
              placeholder="Repeat password"
              error={errors.confirmPassword?.message}
              {...register('confirmPassword')}
            />

            <Button type="submit" className="w-full" isLoading={isLoading} size="lg">
              Create Account
            </Button>
          </form>

          <p className="text-center text-sm text-slate-500 mt-6">
            Already have an account?{' '}
            <Link to="/login" className="text-volt-400 hover:underline font-semibold">Sign in</Link>
          </p>
        </FadeIn>
      </div>
    </div>
  );
};