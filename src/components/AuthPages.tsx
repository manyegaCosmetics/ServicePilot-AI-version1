import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Mail, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { extractFriendlyError } from '../lib/firebase';
import type { DateFormatOption, PublicRoute, SupportedCurrency } from '../types/domain';
import { ServicePilotMark } from './BrandUI';

function mapFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  if (code === 'auth/popup-closed-by-user') return 'Google sign-in popup was closed before finishing.';
  if (code === 'auth/operation-not-allowed') {
    return 'Email/Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method → Email/Password). Use Google Sign-In now or enable Email/Password in your Firebase Console.';
  }
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'Invalid email or password. Please check your credentials and try again.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists. Try logging in instead.';
  }
  if (code === 'auth/weak-password') {
    return 'Password should be at least 6 characters long.';
  }
  return extractFriendlyError(err);
}

export function LoginPage({
  onNavigate,
  onSuccess,
}: {
  onNavigate: (r: PublicRoute) => void;
  onSuccess: () => void;
}) {
  const { signInWithGoogle, signInEmail, sendResetEmail } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'login' | 'reset'>('login');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function handleGoogle() {
    setError(null);
    setLoading(true);
    try {
      await signInWithGoogle();
      onSuccess();
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    if (!email.trim()) {
      setError('Please enter your email address.');
      return;
    }
    setLoading(true);
    try {
      if (mode === 'reset') {
        await sendResetEmail(email.trim());
        setNotice('Password recovery email sent if an account exists for that address.');
      } else {
        if (!password) {
          setError('Please enter your password.');
          setLoading(false);
          return;
        }
        await signInEmail(email.trim(), password);
        onSuccess();
      }
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-md mx-auto px-4 py-16">
      <div className="bg-white border border-slate-200 rounded-xl p-8 shadow-sm">
        <div className="flex items-center gap-2.5 mb-6">
          <ServicePilotMark className="w-8 h-8" />
          <div>
            <h1 className="text-xl font-bold text-[#09172D]">
              {mode === 'reset' ? 'Reset your password' : 'Sign in to ServicePilot AI'}
            </h1>
            <p className="text-xs text-slate-500">Your Business. Better Managed.</p>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
        {notice && (
          <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        {mode === 'login' && (
          <>
            <button
              onClick={handleGoogle}
              disabled={loading}
              className="w-full py-2.5 px-4 border border-slate-300 rounded-lg text-sm font-medium text-[#09172D] hover:bg-slate-50 transition-colors flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z" />
                <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z" />
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z" />
              </svg>
              Continue with Google
            </button>

            <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
              <div className="h-px bg-slate-200 flex-1" />
              <span>or use email</span>
              <div className="h-px bg-slate-200 flex-1" />
            </div>
          </>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">Email Address</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:border-[#087FE8]"
              placeholder="name@company.com"
              required
            />
          </div>
          {mode === 'login' && (
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-medium text-slate-700">Password</label>
                <button
                  type="button"
                  onClick={() => {
                    setMode('reset');
                    setError(null);
                    setNotice(null);
                  }}
                  className="text-xs text-[#087FE8] hover:underline cursor-pointer"
                >
                  Forgot password?
                </button>
              </div>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:border-[#087FE8]"
                placeholder="Enter your password"
                required
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            {loading
              ? 'Please wait...'
              : mode === 'reset'
                ? 'Send Recovery Link'
                : 'Sign In'}
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-slate-200 text-xs text-slate-600 flex items-center justify-between">
          {mode === 'reset' ? (
            <button
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className="text-[#087FE8] font-medium hover:underline cursor-pointer"
            >
              Back to Sign In
            </button>
          ) : (
            <>
              <span>New to ServicePilot AI?</span>
              <button
                onClick={() => onNavigate('register')}
                className="text-[#087FE8] font-semibold hover:underline cursor-pointer"
              >
                Create free account
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export function RegisterPage({
  onNavigate,
  onSuccess,
}: {
  onNavigate: (r: PublicRoute) => void;
  onSuccess: () => void;
}) {
  const { signInWithGoogle, registerEmail } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [orgName, setOrgName] = useState('');
  const [country, setCountry] = useState('United States');
  const [state, setState] = useState('Texas');
  const [currency, setCurrency] = useState<SupportedCurrency>('USD');
  const [timeZone, setTimeZone] = useState('America/Chicago');
  const [dateFormat, setDateFormat] = useState<DateFormatOption>('MM/DD/YYYY');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleGoogle() {
    setError(null);
    setLoading(true);
    try {
      await signInWithGoogle();
      onSuccess();
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2 || orgName.trim().length < 2) {
      setError('Please enter your full name and company name.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    setLoading(true);
    try {
      await registerEmail({
        name,
        email: email.trim(),
        password,
        orgName,
        country,
        state,
        currency,
        timeZone,
        dateFormat,
      });
      onSuccess();
    } catch (err) {
      setError(mapFirebaseAuthError(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="max-w-lg mx-auto px-4 py-12">
      <div className="bg-white border border-slate-200 rounded-xl p-8 shadow-sm">
        <div className="flex items-center gap-2.5 mb-6">
          <ServicePilotMark className="w-8 h-8" />
          <div>
            <h1 className="text-xl font-bold text-[#09172D]">Create your workspace</h1>
            <p className="text-xs text-slate-500">Texas-first defaults pre-configured · Change anytime</p>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <button
          onClick={handleGoogle}
          disabled={loading}
          className="w-full py-2.5 px-4 border border-slate-300 rounded-lg text-sm font-medium text-[#09172D] hover:bg-slate-50 transition-colors flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-60"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
            <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z" />
            <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z" />
            <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z" />
          </svg>
          Quick Start with Google
        </button>

        <div className="my-5 flex items-center gap-3 text-xs text-slate-400">
          <div className="h-px bg-slate-200 flex-1" />
          <span>or register with email</span>
          <div className="h-px bg-slate-200 flex-1" />
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Full Name *</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="Jordan Ellis"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Company Name *</label>
              <input
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="Lone Star Climate Co."
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Work Email *</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="you@company.com"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Password *</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                placeholder="Min. 6 characters"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Country</label>
              <input
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">State / Region</label>
              <input
                value={state}
                onChange={(e) => setState(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Currency</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as SupportedCurrency)}
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="USD">USD</option>
                <option value="CAD">CAD</option>
                <option value="GBP">GBP</option>
                <option value="EUR">EUR</option>
                <option value="AUD">AUD</option>
                <option value="KES">KES</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Time Zone</label>
              <select
                value={timeZone}
                onChange={(e) => setTimeZone(e.target.value)}
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="America/Chicago">America/Chicago</option>
                <option value="America/New_York">America/New_York</option>
                <option value="America/Denver">America/Denver</option>
                <option value="America/Los_Angeles">America/Los_Angeles</option>
                <option value="Europe/London">Europe/London</option>
                <option value="Africa/Nairobi">Africa/Nairobi</option>
                <option value="Australia/Sydney">Australia/Sydney</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">Date Format</label>
              <select
                value={dateFormat}
                onChange={(e) => setDateFormat(e.target.value as DateFormatOption)}
                className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD</option>
              </select>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            {loading ? 'Creating account...' : 'Create Free Workspace'}
          </button>
        </form>

        <div className="mt-6 pt-5 border-t border-slate-200 text-xs text-slate-600 flex items-center justify-between">
          <span>Already have an account?</span>
          <button
            onClick={() => onNavigate('login')}
            className="text-[#087FE8] font-semibold hover:underline cursor-pointer"
          >
            Sign in
          </button>
        </div>
      </div>
    </div>
  );
}

export function OnboardingWorkspace({
  onBackHome,
  onCreated,
}: {
  onBackHome: () => void;
  onCreated?: () => void;
}) {
  const { user, createOrg, resendVerification, refreshUserAndOrg, logout } = useAuth();
  const [pending] = useState<Partial<{
    orgName: string;
    trade: string;
    country: string;
    state: string;
    currency: SupportedCurrency;
    timeZone: string;
    dateFormat: DateFormatOption;
  }>>(() => {
    try {
      const raw = sessionStorage.getItem('sp_pending_org');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [orgName, setOrgName] = useState(pending.orgName || '');
  const [businessEmail, setBusinessEmail] = useState(user?.email || '');
  const [phone, setPhone] = useState('');
  const [trade, setTrade] = useState(pending.trade || 'HVAC');
  const [country, setCountry] = useState(pending.country || 'United States');
  const [state, setState] = useState(pending.state || 'Texas');
  const [city, setCity] = useState('Austin');
  const [currency, setCurrency] = useState<SupportedCurrency>(pending.currency || 'USD');
  const [timeZone, setTimeZone] = useState(pending.timeZone || 'America/Chicago');
  const [dateFormat, setDateFormat] = useState<DateFormatOption>(pending.dateFormat || 'MM/DD/YYYY');
  const [taxLabel, setTaxLabel] = useState('Sales Tax');
  const [defaultTaxRate, setDefaultTaxRate] = useState('0');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  if (user && !user.emailVerified) {
    return (
      <div className="min-h-screen bg-[#F4F7FB] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8 text-center shadow-sm">
          <Mail className="w-10 h-10 text-[#087FE8] mx-auto mb-4" />
          <h2 className="text-xl font-bold text-[#09172D]">Verify your email address</h2>
          <p className="text-sm text-slate-600 mt-2 leading-relaxed">
            We sent a verification link to <strong className="text-[#09172D]">{user.email}</strong>. Firestore security rules require a verified email before creating an organization workspace.
          </p>
          {msg && <p className="mt-3 text-xs text-emerald-700 font-medium">{msg}</p>}
          {error && <p className="mt-3 text-xs text-red-700 font-medium">{error}</p>}
          <div className="mt-6 flex flex-col gap-2.5">
            <button
              disabled={loading}
              onClick={async () => {
                setError(null);
                setMsg(null);
                setLoading(true);
                try {
                  await refreshUserAndOrg();
                } catch (err) {
                  setError(extractFriendlyError(err));
                } finally {
                  setLoading(false);
                }
              }}
              className="w-full py-2.5 px-4 bg-[#087FE8] text-white text-sm font-semibold rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              I&apos;ve Verified — Continue
            </button>
            <button
              disabled={loading}
              onClick={async () => {
                setError(null);
                try {
                  await resendVerification();
                  setMsg('Verification email resent.');
                } catch (e) {
                  setError(mapFirebaseAuthError(e));
                }
              }}
              className="w-full py-2 px-4 border border-slate-300 text-sm font-medium text-[#09172D] rounded-lg cursor-pointer disabled:opacity-60"
            >
              Resend Verification Email
            </button>
            <button
              onClick={async () => {
                await logout();
                onBackHome();
              }}
              className="text-xs text-slate-500 hover:text-[#09172D] mt-2 cursor-pointer"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  function handleNextStep() {
    setError(null);
    if (step === 1) {
      if (orgName.trim().length < 2) {
        setError('Please enter your company or organization name.');
        return;
      }
      if (businessEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(businessEmail.trim())) {
        setError('Please enter a valid business email address.');
        return;
      }
      setStep(2);
    } else if (step === 2) {
      if (!country.trim() || !state.trim()) {
        setError('Country and state/region are required.');
        return;
      }
      setStep(3);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (step < 3) {
      handleNextStep();
      return;
    }
    setError(null);
    const taxNum = Number(defaultTaxRate);
    if (Number.isNaN(taxNum) || taxNum < 0 || taxNum > 100) {
      setError('Default tax rate must be a number between 0 and 100.');
      return;
    }
    setLoading(true);
    try {
      await createOrg({
        orgName: orgName.trim(),
        trade,
        businessEmail: businessEmail.trim(),
        phone: phone.trim(),
        country: country.trim(),
        state: state.trim(),
        city: city.trim(),
        currency,
        timeZone,
        dateFormat,
        taxLabel: taxLabel.trim() || 'Sales Tax',
        defaultTaxRate: taxNum,
      });
      onCreated?.();
    } catch (err) {
      setError(extractFriendlyError(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F4F7FB] flex items-center justify-center p-4">
      <div className="max-w-xl w-full bg-white border border-slate-200 rounded-xl p-8 shadow-sm">
        <div className="flex items-center gap-2.5 mb-5">
          <ServicePilotMark className="w-8 h-8" />
          <div>
            <h1 className="text-xl font-bold text-[#09172D]">Set up your organization</h1>
            <p className="text-xs text-slate-500">
              You will be assigned as the organization Owner with full role control.
            </p>
          </div>
        </div>

        {/* Step Indicator */}
        <div className="flex items-center gap-2 mb-6 text-xs">
          {[
            { id: 1, label: '01. Business Profile' },
            { id: 2, label: '02. Location & Locale' },
            { id: 3, label: '03. Tax & Review' },
          ].map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                if (s.id < step) setStep(s.id as 1 | 2 | 3);
              }}
              className={`flex-1 py-2 px-2 rounded-lg text-center font-medium border transition-colors ${
                step === s.id
                  ? 'bg-[#09172D] text-white border-[#09172D]'
                  : step > s.id
                    ? 'bg-[#087FE8]/10 text-[#087FE8] border-[#087FE8]/30 cursor-pointer'
                    : 'bg-slate-50 text-slate-400 border-slate-200'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}

        <form onSubmit={handleCreate} className="space-y-4">
          {step === 1 && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Company Name *</label>
                  <input
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                    placeholder="Hill Country Air & Heat"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Business Type</label>
                  <select
                    value={trade}
                    onChange={(e) => setTrade(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="HVAC">HVAC</option>
                    <option value="Plumbing">Plumbing</option>
                    <option value="Electrical">Electrical</option>
                    <option value="Roofing">Roofing</option>
                    <option value="General Contracting">General Contracting</option>
                    <option value="Multi-Trade">Multi-Trade</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Business Email</label>
                  <input
                    type="email"
                    value={businessEmail}
                    onChange={(e) => setBusinessEmail(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                    placeholder="dispatch@company.com"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Phone Number</label>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                    placeholder="(512) 555-0100"
                  />
                </div>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Country *</label>
                  <input
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">State / Region *</label>
                  <input
                    value={state}
                    onChange={(e) => setState(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">City</label>
                  <input
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Currency</label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as SupportedCurrency)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="USD">USD ($)</option>
                    <option value="CAD">CAD ($)</option>
                    <option value="GBP">GBP (£)</option>
                    <option value="EUR">EUR (€)</option>
                    <option value="AUD">AUD ($)</option>
                    <option value="KES">KES (KSh)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Time Zone</label>
                  <select
                    value={timeZone}
                    onChange={(e) => setTimeZone(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="America/Chicago">America/Chicago</option>
                    <option value="America/New_York">America/New_York</option>
                    <option value="America/Denver">America/Denver</option>
                    <option value="America/Los_Angeles">America/Los_Angeles</option>
                    <option value="Europe/London">Europe/London</option>
                    <option value="Europe/Berlin">Europe/Berlin</option>
                    <option value="Africa/Nairobi">Africa/Nairobi</option>
                    <option value="Australia/Sydney">Australia/Sydney</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Date Format</label>
                  <select
                    value={dateFormat}
                    onChange={(e) => setDateFormat(e.target.value as DateFormatOption)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                    <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                    <option value="YYYY-MM-DD">YYYY-MM-DD</option>
                  </select>
                </div>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Tax Label</label>
                  <input
                    value={taxLabel}
                    onChange={(e) => setTaxLabel(e.target.value)}
                    placeholder="Sales Tax, VAT, GST..."
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">Default Tax Rate (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={defaultTaxRate}
                    onChange={(e) => setDefaultTaxRate(e.target.value)}
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg tabular-nums"
                  />
                </div>
              </div>
              <p className="text-xs text-slate-500">
                ServicePilot AI never assumes tax rates. Leave at 0% if unsure and adjust per estimate or in Settings anytime.
              </p>

              <div className="bg-[#F4F7FB] border border-slate-200 rounded-lg p-4 text-xs space-y-1.5">
                <p className="font-semibold text-[#09172D] mb-2">Workspace Summary</p>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500">Company</span>
                  <span className="font-medium text-[#09172D]">{orgName} ({trade})</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500">Region</span>
                  <span className="font-medium text-[#09172D]">{[city, state, country].filter(Boolean).join(', ')}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500">Locale</span>
                  <span className="font-medium text-[#09172D]">{currency} · {timeZone} · {dateFormat}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500">Tax Default</span>
                  <span className="font-medium text-[#09172D]">{taxLabel || 'Sales Tax'} ({defaultTaxRate || 0}%)</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-500">Assigned Role</span>
                  <span className="font-semibold text-[#087FE8]">Owner</span>
                </div>
              </div>
            </>
          )}

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-4">
            {step === 1 ? (
              <button
                type="button"
                onClick={async () => {
                  await logout();
                  onBackHome();
                }}
                className="text-xs text-slate-500 hover:text-[#09172D] cursor-pointer"
              >
                Sign out
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setStep((prev) => (prev - 1) as 1 | 2);
                }}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
              >
                Back
              </button>
            )}

            <button
              type="submit"
              disabled={loading}
              className="px-6 py-2.5 text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {loading
                ? 'Creating workspace...'
                : step < 3
                  ? 'Continue'
                  : 'Create Organization'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
