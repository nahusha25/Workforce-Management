import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Lock, Mail, RotateCcw, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth, getDefaultRoute } from '@/components/auth/AuthContext';
import { Button, FormField, Input } from '@/components/ui';
import { BrandMark } from '@/components/BrandMark';
import { SitePlan } from '@/components/SitePlan';
import { cn } from '@/lib/utils';

// The demo code is shown on screen, so these would let anyone in on a public site
const IS_LOCAL = /^(localhost|127\.0\.0\.1|.+\.localhost)$/.test(window.location.hostname);
const DEMO_NUMBERS = [
  { label: 'Admin', mobile: '9999900001' },
  { label: 'Employee', mobile: '9999900004' },
];

/** Keep ten digits, dropping the +91 or 0 that comes with a pasted number. */
function cleanMobile(value) {
  let digits = value.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return digits.slice(0, 10);
}

export function LoginPage() {
  const [mode, setMode] = useState('email');
  const [usr, setUsr] = useState('');
  const [pwd, setPwd] = useState('');

  // Mobile OTP state
  const [mobile, setMobile] = useState('');
  const [mobileError, setMobileError] = useState('');
  const mobileRef = useRef(null);
  const [otpSent, setOtpSent] = useState(false);
  const [maskedMobile, setMaskedMobile] = useState('');
  const [devOtpHint, setDevOtpHint] = useState('');
  const [digits, setDigits] = useState(['', '', '', '', '', '']);
  const [countdown, setCountdown] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const digitRefs = useRef([]);

  const { user, loginWithEmail, requestMobileOtp, verifyMobileOtp } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (user && user.user !== 'Guest') {
      navigate(getDefaultRoute(user.primary_role), { replace: true });
    }
  }, [user, navigate]);

  useEffect(() => {
    if (countdown <= 0) return undefined;
    const timer = setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [countdown]);

  const handleEmailSubmit = async (e) => {
    e.preventDefault();
    if (!usr || !pwd) {
      toast.error('Please enter your email/username and password.');
      return;
    }
    setSubmitting(true);
    try {
      const ctx = await loginWithEmail(usr, pwd);
      toast.success('Signed in to Workforce Management');
      navigate(getDefaultRoute(ctx?.primary_role), { replace: true });
    } catch (err) {
      toast.error(err.message || 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestOtp = async (e) => {
    if (e) e.preventDefault();
    if (mobile.length !== 10) {
      setMobileError(
        mobile ? `Enter all 10 digits. You have entered ${mobile.length}.` : 'Enter your 10-digit mobile number.'
      );
      mobileRef.current?.focus();
      return;
    }
    setSubmitting(true);
    try {
      const res = await requestMobileOtp(mobile);
      setOtpSent(true);
      setMaskedMobile(res.masked_mobile || mobile);
      setDigits(['', '', '', '', '', '']);
      setCountdown(30);
      if (res.dev_otp) {
        setDevOtpHint(res.dev_otp);
        toast.info(`Dev Mode OTP: ${res.dev_otp}`, { duration: 10000 });
      } else {
        setDevOtpHint('');
        toast.success(`6-digit OTP sent to ${res.masked_mobile || mobile}`);
      }
      setTimeout(() => digitRefs.current[0]?.focus(), 50);
    } catch (err) {
      toast.error(err.message || 'Could not send OTP');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (otpCode) => {
    const code = otpCode || digits.join('');
    if (code.length !== 6) {
      toast.error('Please enter all 6 digits of your OTP.');
      return;
    }
    setSubmitting(true);
    try {
      const ctx = await verifyMobileOtp(mobile, code);
      toast.success('OTP verified — welcome back!');
      navigate(getDefaultRoute(ctx?.primary_role), { replace: true });
    } catch (err) {
      toast.error(err.message || 'Invalid or expired OTP');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDigitChange = (idx, value) => {
    const clean = value.replace(/\D/g, '');
    if (!clean) {
      const next = [...digits];
      next[idx] = '';
      setDigits(next);
      return;
    }

    // Handle paste of multiple digits
    if (clean.length > 1) {
      const next = [...digits];
      for (let i = 0; i < 6; i++) {
        next[i] = clean[i] || '';
      }
      setDigits(next);
      const focusIdx = Math.min(clean.length, 5);
      digitRefs.current[focusIdx]?.focus();
      if (clean.length >= 6) {
        handleVerifyOtp(next.join(''));
      }
      return;
    }

    const next = [...digits];
    next[idx] = clean[0];
    setDigits(next);
    if (idx < 5) {
      digitRefs.current[idx + 1]?.focus();
    } else if (next.every((d) => d !== '')) {
      handleVerifyOtp(next.join(''));
    }
  };

  const handleDigitKeyDown = (idx, e) => {
    if (e.key === 'Backspace' && !digits[idx] && idx > 0) {
      digitRefs.current[idx - 1]?.focus();
    }
  };

  return (
    <div className="min-h-screen blueprint lg:bg-none lg:bg-canvas flex flex-col lg:flex-row">
      <section className="relative h-[38vh] min-h-64 lg:h-auto lg:min-h-screen lg:w-[56%] blueprint text-white overflow-hidden">
        <SitePlan className="absolute inset-0 h-full w-full" />
        <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/40 to-transparent" />
        <div className="relative h-full lg:min-h-screen flex flex-col justify-between p-6 sm:p-8 lg:p-12">
          <div className="flex items-center gap-3">
            <BrandMark className="h-10 w-10" />
            <p className="text-base font-bold font-wide leading-[1.1]">
              Workforce
              <br />
              Management
            </p>
          </div>
          <div className="max-w-xl pb-6 lg:pb-0">
            <h1 className="text-[1.75rem] sm:text-4xl xl:text-[3.25rem] font-extrabold font-wide leading-[1.05] tracking-[-0.03em]">
              Know who is on site, and what got built today.
            </h1>
            <p className="hidden lg:block mt-5 text-base text-white/70 max-w-md leading-relaxed">
              Check-ins matched to the site boundary, measured work, stock, payroll and billing. One record, from the
              field to the invoice.
            </p>
          </div>
        </div>
      </section>

      <main className="relative flex-1 flex justify-center lg:items-center -mt-6 lg:mt-0 rounded-t-3xl lg:rounded-none bg-surface lg:bg-canvas p-6 pt-8 sm:p-10">
        <div className="w-full max-w-sm">
          <h2 className="page-title">Sign in</h2>
          <p className="text-sm text-slate-500 mt-1.5">
            {mode === 'email' ? 'Use the account your administrator gave you.' : 'We will send a 6-digit code to your phone.'}
          </p>

          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-200/60 rounded-xl my-7">
            {[
              { id: 'email', label: 'Email' },
              { id: 'otp', label: 'Mobile number' },
            ].map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={mode === option.id}
                onClick={() => setMode(option.id)}
                className={cn(
                  'h-10 text-sm font-semibold rounded-lg transition-colors cursor-pointer',
                  mode === option.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-900'
                )}
              >
                {option.label}
              </button>
            ))}
          </div>

          {mode === 'email' ? (
          <form onSubmit={handleEmailSubmit} className="space-y-4">
            <FormField label="Email or Username" required>
              <div className="relative">
                <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <Input
                  value={usr}
                  onChange={(e) => setUsr(e.target.value)}
                  placeholder="you@company.com"
                  className="h-12 pl-10"
                  autoComplete="username"
                />
              </div>
            </FormField>
            <FormField label="Password" required>
              <div className="relative">
                <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <Input
                  type="password"
                  value={pwd}
                  onChange={(e) => setPwd(e.target.value)}
                  placeholder="••••••••"
                  className="h-12 pl-10"
                  autoComplete="current-password"
                />
              </div>
            </FormField>
            <Button type="submit" loading={submitting} iconRight={ArrowRight} size="lg" className="w-full">
              Sign in
            </Button>
          </form>
        ) : !otpSent ? (
          <form onSubmit={handleRequestOtp} noValidate className="space-y-4">
            <FormField
              label="Registered Mobile Number"
              required
              error={mobileError}
              hint="The 10-digit number on your employee profile"
            >
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 flex items-center gap-2 text-sm text-slate-500 pointer-events-none">
                  <Smartphone className="h-4 w-4 text-slate-400" />
                  +91
                </span>
                <input
                  ref={mobileRef}
                  type="tel"
                  inputMode="numeric"
                  aria-label="Registered mobile number"
                  aria-invalid={mobileError ? true : undefined}
                  value={mobile}
                  onChange={(e) => {
                    setMobile(cleanMobile(e.target.value));
                    setMobileError('');
                  }}
                  placeholder="9876543210"
                  className="field h-12 pl-18 pr-14 font-mono-num"
                  autoComplete="tel"
                />
                <span
                  className={cn(
                    'absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-mono-num pointer-events-none',
                    mobile.length === 10 ? 'font-semibold text-emerald-700' : 'text-slate-500'
                  )}
                  aria-hidden="true"
                >
                  {mobile.length}/10
                </span>
              </div>
            </FormField>
            {IS_LOCAL && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-slate-500 mr-1">Fill demo number</span>
                {DEMO_NUMBERS.map((demo) => (
                  <Button
                    key={demo.mobile}
                    size="sm"
                    variant="secondary"
                    className="h-10"
                    aria-pressed={mobile === demo.mobile}
                    onClick={() => {
                      setMobile(demo.mobile);
                      setMobileError('');
                    }}
                  >
                    {demo.label}
                  </Button>
                ))}
              </div>
            )}
            <Button type="submit" loading={submitting} iconRight={ArrowRight} size="lg" className="w-full">
              Send code
            </Button>
          </form>
        ) : (
          <div className="space-y-5">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-600">
                OTP sent to <span className="font-semibold font-mono-num text-slate-900">{maskedMobile}</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setOtpSent(false);
                  setDevOtpHint('');
                  setDigits(['', '', '', '', '', '']);
                }}
                className="text-indigo-600 font-semibold hover:underline cursor-pointer"
              >
                Change
              </button>
            </div>

            {devOtpHint && (
              <div className="px-3 py-2 rounded-lg bg-indigo-50 border border-indigo-200 text-sm text-indigo-700 flex items-center justify-between">
                <span>Test code (no SMS gateway set up)</span>
                <span className="font-mono-num font-bold tracking-widest">{devOtpHint}</span>
              </div>
            )}

            <div className="grid grid-cols-6 gap-2">
              {digits.map((digit, idx) => (
                <input
                  key={idx}
                  ref={(el) => {
                    digitRefs.current[idx] = el;
                  }}
                  type="text"
                  inputMode="numeric"
                  autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                  aria-label={`Digit ${idx + 1}`}
                  maxLength={6}
                  value={digit}
                  onChange={(e) => handleDigitChange(idx, e.target.value)}
                  onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                  className="field h-14 text-center !text-xl font-bold font-mono-num"
                />
              ))}
            </div>

            <Button
              type="button"
              loading={submitting}
              onClick={() => handleVerifyOtp()}
              size="lg" className="w-full"
            >
              Verify & Sign in
            </Button>

            <div className="text-center">
              {countdown > 0 ? (
                <p className="text-sm text-slate-500 font-mono-num">
                  Resend OTP in {countdown}s
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => handleRequestOtp()}
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-600 hover:underline cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Resend OTP
                </button>
              )}
            </div>
          </div>
        )}
        </div>
      </main>
    </div>
  );
}
