import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  Mail,
  Lock,
  Smartphone,
  MapPin,
  Clock,
  ClipboardCheck,
  ArrowRight,
  RotateCcw,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth, getDefaultRoute } from '@/components/auth/AuthContext';
import { Button, Card, FormField, Input } from '@/components/ui';

export function LoginPage() {
  const [mode, setMode] = useState('email');
  const [usr, setUsr] = useState('Administrator');
  const [pwd, setPwd] = useState('');

  // Mobile OTP state
  const [mobile, setMobile] = useState('');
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
      if (user.primary_role === 'Administrator') {
        window.location.assign('/desk');
      } else {
        navigate(getDefaultRoute(user.primary_role), { replace: true });
      }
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
      toast.success('Signed in');
      if (ctx?.primary_role === 'Administrator') {
        window.location.assign('/desk');
      } else {
        navigate(getDefaultRoute(ctx?.primary_role), { replace: true });
      }
    } catch (err) {
      toast.error(err.message || 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestOtp = async (e) => {
    if (e) e.preventDefault();
    if (!mobile.trim()) {
      toast.error('Please enter your registered mobile number.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await requestMobileOtp(mobile.trim());
      setOtpSent(true);
      setMaskedMobile(res.masked_mobile || mobile.trim());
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
      const ctx = await verifyMobileOtp(mobile.trim(), code);
      toast.success('OTP verified — welcome back!');
      if (ctx?.primary_role === 'Administrator') {
        window.location.assign('/desk');
      } else {
        navigate(getDefaultRoute(ctx?.primary_role), { replace: true });
      }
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
    <div className="min-h-screen bg-[#F8FAFC] flex flex-col lg:flex-row">
      {/* Desktop Left Brand Panel */}
      <div className="hidden lg:flex lg:w-[46%] bg-[#0F172A] text-white p-12 flex-col justify-between relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-indigo-950/50 via-[#0F172A] to-slate-950 pointer-events-none" />
        <div className="relative z-10 flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-[#4F46E5] flex items-center justify-center shadow-lg shadow-indigo-500/25">
            <ShieldCheck className="h-5 w-5 text-white" />
          </div>
          <div>
            <p className="text-base font-bold tracking-tight leading-none">Workforce Management</p>
            <p className="text-xs text-slate-400 mt-1 leading-none">Field Operations</p>
          </div>
        </div>

        <div className="relative z-10 space-y-6 max-w-md">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/10 border border-indigo-400/20 text-indigo-300 text-xs font-medium">
            Industrial-SaaS Command Center
          </div>
          <h1 className="text-3xl font-bold tracking-tight leading-tight">
            Precision Field Attendance, Geofencing & Operations.
          </h1>
          <p className="text-sm text-slate-400 leading-relaxed">
            Unified workspace for Field Employees, Supervisors, Directors, and Administrators — built for live GPS check-ins, site verification, and real-time oversight.
          </p>

          <div className="space-y-3 pt-2">
            {[
              { icon: MapPin, title: 'GPS Geofence Verification', desc: 'Haversine distance checks with automatic exception flagging' },
              { icon: Clock, title: 'Live Shift Tracking', desc: 'Instant check-in/out with selfie capture & work-entry checks' },
              { icon: ClipboardCheck, title: 'Supervisor Review Queue', desc: 'Approve or reject out-of-radius exceptions with audit trail' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="flex items-start gap-3 p-3 rounded-xl bg-slate-800/50 border border-slate-800">
                  <div className="h-8 w-8 rounded-lg bg-indigo-500/15 text-indigo-300 flex items-center justify-center shrink-0">
                    <Icon className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-white">{item.title}</p>
                    <p className="text-xs text-slate-400 mt-0.5">{item.desc}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <p className="relative z-10 text-xs text-slate-500">
          Workforce Management System · Frappe Framework
        </p>
      </div>

      {/* Right / Mobile Login Panel */}
      <div className="flex-1 flex items-center justify-center p-4 sm:p-8 bg-[#0F172A] lg:bg-[#F8FAFC]">
        <div className="w-full max-w-md space-y-6">
          <div className="text-center lg:hidden">
            <div className="h-12 w-12 rounded-xl bg-[#4F46E5] text-white flex items-center justify-center mx-auto shadow-lg shadow-indigo-500/25">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <h1 className="text-xl font-bold text-white mt-4 tracking-tight">Workforce Management</h1>
            <p className="text-xs text-slate-400 mt-1">Field Operations</p>
          </div>

          <Card className="p-6 sm:p-8 shadow-xl border-slate-200">
            <div className="mb-5">
              <h2 className="text-lg font-bold text-slate-900">Sign in to your account</h2>
              <p className="text-xs text-slate-500 mt-1">Choose email credentials or mobile 6-digit OTP</p>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg mb-6">
              <button
                type="button"
                onClick={() => setMode('email')}
                className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  mode === 'email' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                Email / Password
              </button>
              <button
                type="button"
                onClick={() => setMode('otp')}
                className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  mode === 'otp' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                Mobile + OTP
              </button>
            </div>

            {mode === 'email' ? (
              <form onSubmit={handleEmailSubmit} className="space-y-4">
                <FormField label="Email or Username" required>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input
                      value={usr}
                      onChange={(e) => setUsr(e.target.value)}
                      placeholder="Administrator or email@company.com"
                      className="pl-9"
                      autoComplete="username"
                    />
                  </div>
                </FormField>
                <FormField label="Password" required>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input
                      type="password"
                      value={pwd}
                      onChange={(e) => setPwd(e.target.value)}
                      placeholder="••••••••"
                      className="pl-9"
                      autoComplete="current-password"
                    />
                  </div>
                </FormField>
                <Button type="submit" loading={submitting} className="w-full h-10">
                  Sign In
                  <ArrowRight className="h-4 w-4 ml-1" />
                </Button>
              </form>
            ) : !otpSent ? (
              <form onSubmit={handleRequestOtp} className="space-y-4">
                <FormField label="Registered Mobile Number" required hint="Enter the mobile number linked to your employee profile">
                  <div className="relative">
                    <Smartphone className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <Input
                      type="tel"
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value)}
                      placeholder="+91 9876543210"
                      className="pl-9 font-mono-num"
                      autoComplete="tel"
                    />
                  </div>
                </FormField>
                <Button type="submit" loading={submitting} className="w-full h-10">
                  Send 6-Digit OTP
                  <ArrowRight className="h-4 w-4 ml-1" />
                </Button>
              </form>
            ) : (
              <div className="space-y-5">
                <div className="flex items-center justify-between text-xs">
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
                    className="text-[#4F46E5] font-semibold hover:underline cursor-pointer"
                  >
                    Change
                  </button>
                </div>

                {devOtpHint && (
                  <div className="px-3 py-2 rounded-lg bg-indigo-50 border border-indigo-200 text-xs text-indigo-700 flex items-center justify-between">
                    <span>Dev Mode OTP:</span>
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
                      maxLength={6}
                      value={digit}
                      onChange={(e) => handleDigitChange(idx, e.target.value)}
                      onKeyDown={(e) => handleDigitKeyDown(idx, e)}
                      className="h-12 w-full text-center text-lg font-bold font-mono-num rounded-lg border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#4F46E5] focus:border-[#4F46E5]"
                    />
                  ))}
                </div>

                <Button
                  type="button"
                  loading={submitting}
                  onClick={() => handleVerifyOtp()}
                  className="w-full h-10"
                >
                  Verify & Sign In
                </Button>

                <div className="text-center">
                  {countdown > 0 ? (
                    <p className="text-xs text-slate-500 font-mono-num">
                      Resend OTP in {countdown}s
                    </p>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleRequestOtp()}
                      disabled={submitting}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4F46E5] hover:underline cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Resend OTP
                    </button>
                  )}
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
