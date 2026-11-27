import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ShieldCheck, Mail, Lock, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/components/auth/AuthContext';
import { Button, Card, FormField, Input } from '@/components/ui';

export function LoginPage() {
  const [mode, setMode] = useState('email');
  const [usr, setUsr] = useState('Administrator');
  const [pwd, setPwd] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!usr || !pwd) {
      toast.error('Please enter your username/email and password.');
      return;
    }
    setSubmitting(true);
    try {
      await login(usr, pwd);
      toast.success('Signed in to Workforce Command Center');
      navigate('/admin');
    } catch (err) {
      toast.error(err.message || 'Login failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0F172A] flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="h-12 w-12 rounded-xl bg-[#4F46E5] text-white flex items-center justify-center mx-auto shadow-lg shadow-indigo-500/25">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-white mt-4 tracking-tight">Workforce Command Center</h1>
          <p className="text-xs text-slate-400 mt-1">Role-Based Field Operations ERP</p>
        </div>

        <Card className="p-6 shadow-xl border-slate-800">
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg mb-5">
            <button
              type="button"
              onClick={() => setMode('email')}
              className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                mode === 'email' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Email / Password
            </button>
            <button
              type="button"
              onClick={() => setMode('otp')}
              className={`py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                mode === 'otp' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              Mobile + OTP
            </button>
          </div>

          {mode === 'email' ? (
            <form onSubmit={handleSubmit} className="space-y-4">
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
              </Button>
            </form>
          ) : (
            <div className="py-6 text-center space-y-2">
              <div className="h-10 w-10 rounded-full bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto">
                <Smartphone className="h-5 w-5" />
              </div>
              <p className="text-sm font-semibold text-slate-900">Mobile + 6-Digit OTP</p>
              <p className="text-xs text-slate-500">
                OTP authentication gateway will be enabled with SMS provider configuration. Use Email / Password to sign in now.
              </p>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
