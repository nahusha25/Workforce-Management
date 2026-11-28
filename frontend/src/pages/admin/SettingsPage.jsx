import React, { useCallback, useEffect, useState } from 'react';
import { Settings, Send, ShieldCheck, MessageSquare, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { callMethod } from '@/lib/api';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  FormField,
  Input,
  Select,
  Skeleton,
} from '@/components/ui';

const PROVIDER_HINTS = {
  Twilio: {
    keyLabel: 'Twilio Account SID',
    keyPlaceholder: 'ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx',
    secretLabel: 'Twilio Auth Token',
    senderLabel: 'Twilio From Number (E.164)',
    senderPlaceholder: '+14155552671',
    showSecret: true,
    showTemplate: false,
    help: 'Uses Twilio Programmable Messaging REST API with HTTP Basic Auth.',
  },
  '2Factor.in': {
    keyLabel: '2Factor.in API Key',
    keyPlaceholder: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx',
    secretLabel: '',
    senderLabel: 'Sender ID (Optional)',
    senderPlaceholder: 'WRKFRC',
    showSecret: false,
    showTemplate: true,
    help: 'Uses 2Factor.in SMS OTP endpoint (/API/V1/{KEY}/SMS/{MOBILE}/{OTP}). Optional DLT template name.',
  },
  MSG91: {
    keyLabel: 'MSG91 Auth Key',
    keyPlaceholder: 'Your MSG91 authkey',
    secretLabel: '',
    senderLabel: 'Sender ID (6 chars)',
    senderPlaceholder: 'WRKFRC',
    showSecret: false,
    showTemplate: true,
    help: 'Uses MSG91 v5 OTP API (/api/v5/otp). Requires a registered DLT Flow/Template ID.',
  },
  Fast2SMS: {
    keyLabel: 'Fast2SMS API Key',
    keyPlaceholder: 'Your Fast2SMS authorization key',
    secretLabel: '',
    senderLabel: 'Sender ID (DLT)',
    senderPlaceholder: 'WRKFRC',
    showSecret: false,
    showTemplate: true,
    help: 'Uses Fast2SMS BulkV2 OTP/DLT route for Indian 10-digit mobile numbers.',
  },
};

export function SettingsPage() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testMobile, setTestMobile] = useState('');

  const [form, setForm] = useState({
    sms_mode: 'Dev Toast',
    sms_provider: 'Twilio',
    api_key: '',
    api_secret: '',
    sender_id: '',
    dlt_template_id: '',
    otp_expiry_minutes: 5,
    otp_resend_cooldown_seconds: 60,
    has_api_key: false,
    has_api_secret: false,
    api_key_masked: '',
    api_secret_masked: '',
  });

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await callMethod('workforce_management.api.settings.get_sms_settings');
      setForm((prev) => ({
        ...prev,
        ...res,
        api_key: '',
        api_secret: '',
      }));
    } catch (err) {
      toast.error(err.message || 'Failed to load SMS settings');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await callMethod('workforce_management.api.settings.save_sms_settings', {
        data: {
          sms_mode: form.sms_mode,
          sms_provider: form.sms_provider,
          api_key: form.api_key || undefined,
          api_secret: form.api_secret || undefined,
          sender_id: form.sender_id,
          dlt_template_id: form.dlt_template_id,
          otp_expiry_minutes: Number(form.otp_expiry_minutes || 5),
          otp_resend_cooldown_seconds: Number(form.otp_resend_cooldown_seconds || 60),
        },
      });
      setForm((prev) => ({ ...prev, ...res, api_key: '', api_secret: '' }));
      toast.success('SMS & OTP settings saved');
    } catch (err) {
      toast.error(err.message || 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const handleTestSms = async (e) => {
    e.preventDefault();
    if (!testMobile.trim()) {
      toast.error('Enter a mobile number to send a test SMS.');
      return;
    }
    setTesting(true);
    try {
      const res = await callMethod('workforce_management.api.settings.send_test_sms', {
        mobile_number: testMobile.trim(),
      });
      toast.success(res?.message || 'Test SMS dispatched');
    } catch (err) {
      toast.error(err.message || 'Test SMS failed');
    } finally {
      setTesting(false);
    }
  };

  const hint = PROVIDER_HINTS[form.sms_provider] || PROVIDER_HINTS.Twilio;

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">SMS &amp; App Settings</h1>
          <p className="text-sm text-slate-500 mt-1">
            Configure live SMS OTP delivery, provider credentials, and rate-limiting policies
          </p>
        </div>
        <Badge tone={form.sms_mode === 'Live SMS' ? 'emerald' : 'amber'} dot>
          {form.sms_mode}
        </Badge>
      </div>

      {loading ? (
        <Skeleton className="h-96 w-full rounded-xl" />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <Card className="lg:col-span-8">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Settings className="h-4 w-4 text-indigo-600" />
                OTP &amp; SMS Gateway Configuration
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSave} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField label="SMS Delivery Mode" required>
                    <Select
                      value={form.sms_mode}
                      onChange={(e) => setForm({ ...form, sms_mode: e.target.value })}
                    >
                      <option value="Dev Toast">Dev Toast (Offline / Local Testing)</option>
                      <option value="Live SMS">Live SMS (Production Gateway)</option>
                    </Select>
                  </FormField>

                  <FormField label="SMS Provider" required>
                    <Select
                      value={form.sms_provider}
                      onChange={(e) => setForm({ ...form, sms_provider: e.target.value })}
                    >
                      <option value="Twilio">Twilio</option>
                      <option value="2Factor.in">2Factor.in</option>
                      <option value="MSG91">MSG91</option>
                      <option value="Fast2SMS">Fast2SMS</option>
                    </Select>
                  </FormField>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-start gap-2.5">
                  <ShieldCheck className="h-4 w-4 text-indigo-600 shrink-0 mt-0.5" />
                  <span>{hint.help}</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <FormField
                    label={hint.keyLabel}
                    hint={form.has_api_key ? `Saved: ${form.api_key_masked}` : 'Leave blank to keep existing'}
                  >
                    <Input
                      type="password"
                      value={form.api_key}
                      onChange={(e) => setForm({ ...form, api_key: e.target.value })}
                      placeholder={form.has_api_key ? form.api_key_masked : hint.keyPlaceholder}
                    />
                  </FormField>

                  {hint.showSecret && (
                    <FormField
                      label={hint.secretLabel}
                      hint={form.has_api_secret ? `Saved: ${form.api_secret_masked}` : ''}
                    >
                      <Input
                        type="password"
                        value={form.api_secret}
                        onChange={(e) => setForm({ ...form, api_secret: e.target.value })}
                        placeholder={form.has_api_secret ? form.api_secret_masked : 'Auth Token'}
                      />
                    </FormField>
                  )}

                  <FormField label={hint.senderLabel}>
                    <Input
                      mono
                      value={form.sender_id}
                      onChange={(e) => setForm({ ...form, sender_id: e.target.value })}
                      placeholder={hint.senderPlaceholder}
                    />
                  </FormField>

                  {hint.showTemplate && (
                    <FormField label="DLT / Flow Template ID (Optional)">
                      <Input
                        mono
                        value={form.dlt_template_id}
                        onChange={(e) => setForm({ ...form, dlt_template_id: e.target.value })}
                        placeholder="Template or Flow ID"
                      />
                    </FormField>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
                  <FormField label="OTP Expiry (Minutes)">
                    <Input
                      type="number"
                      min={1}
                      max={30}
                      value={form.otp_expiry_minutes}
                      onChange={(e) => setForm({ ...form, otp_expiry_minutes: e.target.value })}
                    />
                  </FormField>
                  <FormField label="Resend Cooldown (Seconds)">
                    <Input
                      type="number"
                      min={10}
                      max={300}
                      value={form.otp_resend_cooldown_seconds}
                      onChange={(e) =>
                        setForm({ ...form, otp_resend_cooldown_seconds: e.target.value })
                      }
                    />
                  </FormField>
                </div>

                <div className="flex justify-end pt-2">
                  <Button type="submit" loading={saving}>
                    <CheckCircle2 className="h-4 w-4" />
                    Save Settings
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <Card className="lg:col-span-4 h-fit">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-emerald-600" />
                Send Test SMS
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleTestSms} className="space-y-4">
                <p className="text-xs text-slate-500">
                  Dispatch a live test OTP using your saved provider credentials to verify delivery.
                </p>
                <FormField label="Recipient Mobile Number" required>
                  <Input
                    mono
                    type="tel"
                    value={testMobile}
                    onChange={(e) => setTestMobile(e.target.value)}
                    placeholder="+91 9876543210"
                  />
                </FormField>
                <Button type="submit" variant="secondary" loading={testing} className="w-full">
                  <Send className="h-4 w-4" />
                  Send Test SMS
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
