import React, { useState } from 'react';
import type {
  DateFormatOption,
  Organization,
  OrgRole,
  Subscription,
  SupportedCurrency,
} from '../../types/domain';

export function SettingsView({
  org,
  subscription,
  role,
  onSaveOrg,
  onSavePlan,
  onOpenBilling,
}: {
  org: Organization;
  subscription: Subscription | null;
  role: OrgRole;
  onSaveOrg: (patch: Partial<Organization>) => Promise<void>;
  onSavePlan: (plan: Subscription['plan'], billingCycle: Subscription['billingCycle']) => Promise<void>;
  onOpenBilling?: () => void;
}) {
  const canEdit = role === 'Owner' || role === 'Administrator';
  const [name, setName] = useState(org.name);
  const [trade, setTrade] = useState(org.trade || 'HVAC');
  const [email, setEmail] = useState(org.email || '');
  const [phone, setPhone] = useState(org.phone || '');
  const [address, setAddress] = useState(org.address || '');
  const [city, setCity] = useState(org.city || '');
  const [state, setState] = useState(org.state || 'Texas');
  const [postalCode, setPostalCode] = useState(org.postalCode || '');
  const [country, setCountry] = useState(org.country || 'United States');
  const [currency, setCurrency] = useState<SupportedCurrency>(org.currency || 'USD');
  const [timeZone, setTimeZone] = useState(org.timeZone || 'America/Chicago');
  const [dateFormat, setDateFormat] = useState<DateFormatOption>(org.dateFormat || 'MM/DD/YYYY');
  const [taxLabel, setTaxLabel] = useState(org.taxLabel || 'Sales Tax');
  const [defaultTaxRate, setDefaultTaxRate] = useState(String(org.defaultTaxRate ?? 0));
  const [estimatePrefix, setEstimatePrefix] = useState(org.estimatePrefix || 'EST');
  const [invoicePrefix, setInvoicePrefix] = useState(org.invoicePrefix || 'INV');
  const [defaultTerms, setDefaultTerms] = useState(org.defaultTerms || '');
  const [saving, setSaving] = useState(false);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit) return;
    setSaving(true);
    try {
      const rate = Math.max(0, Math.min(100, Number(defaultTaxRate) || 0));
      await onSaveOrg({
        name: name.trim(),
        trade: trade.trim(),
        email: email.trim(),
        phone: phone.trim(),
        address: address.trim(),
        city: city.trim(),
        state: state.trim(),
        postalCode: postalCode.trim(),
        country: country.trim(),
        currency,
        timeZone,
        dateFormat,
        taxLabel: taxLabel.trim() || 'Sales Tax',
        defaultTaxRate: rate,
        estimatePrefix: estimatePrefix.trim() || 'EST',
        invoicePrefix: invoicePrefix.trim() || 'INV',
        defaultTerms: defaultTerms.trim(),
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-[#09172D] tracking-tight">Settings</h1>
        <p className="text-sm text-slate-600">
          Organization profile, Texas-first / international localization, and configurable tax defaults
        </p>
      </div>

      <form onSubmit={handleSave} className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="space-y-4">
          <h2 className="text-base font-semibold text-[#09172D]">Business Profile</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Organization Name</label>
              <input value={name} onChange={(e) => setName(e.target.value)} disabled={!canEdit} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50" required />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Primary Trade</label>
              <input value={trade} onChange={(e) => setTrade(e.target.value)} disabled={!canEdit} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Business Email</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={!canEdit} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} disabled={!canEdit} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Street Address</label>
            <input value={address} onChange={(e) => setAddress(e.target.value)} disabled={!canEdit} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50" />
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
              <input value={city} onChange={(e) => setCity(e.target.value)} disabled={!canEdit} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">State / Region</label>
              <input value={state} onChange={(e) => setState(e.target.value)} disabled={!canEdit} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Postal Code</label>
              <input value={postalCode} onChange={(e) => setPostalCode(e.target.value)} disabled={!canEdit} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Country</label>
              <input value={country} onChange={(e) => setCountry(e.target.value)} disabled={!canEdit} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50" />
            </div>
          </div>
        </div>

        <div className="space-y-4 border-t border-slate-200 pt-6">
          <h2 className="text-base font-semibold text-[#09172D]">Localization & Tax Defaults</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Currency</label>
              <select value={currency} onChange={(e) => setCurrency(e.target.value as SupportedCurrency)} disabled={!canEdit} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-50">
                <option value="USD">USD ($)</option>
                <option value="CAD">CAD ($)</option>
                <option value="GBP">GBP (£)</option>
                <option value="EUR">EUR (€)</option>
                <option value="AUD">AUD ($)</option>
                <option value="KES">KES (KSh)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Time Zone</label>
              <select value={timeZone} onChange={(e) => setTimeZone(e.target.value)} disabled={!canEdit} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-50">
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Date Format</label>
              <select value={dateFormat} onChange={(e) => setDateFormat(e.target.value as DateFormatOption)} disabled={!canEdit} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-50">
                <option value="MM/DD/YYYY">MM/DD/YYYY</option>
                <option value="DD/MM/YYYY">DD/MM/YYYY</option>
                <option value="YYYY-MM-DD">YYYY-MM-DD</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tax Label</label>
              <input value={taxLabel} onChange={(e) => setTaxLabel(e.target.value)} disabled={!canEdit} placeholder="Sales Tax / VAT" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Default Tax Rate (%)</label>
              <input type="number" min="0" max="100" step="0.01" value={defaultTaxRate} onChange={(e) => setDefaultTaxRate(e.target.value)} disabled={!canEdit} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg tabular-nums disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Estimate Prefix</label>
              <input value={estimatePrefix} onChange={(e) => setEstimatePrefix(e.target.value)} disabled={!canEdit} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Invoice Prefix</label>
              <input value={invoicePrefix} onChange={(e) => setInvoicePrefix(e.target.value)} disabled={!canEdit} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Default Estimate & Invoice Terms</label>
            <textarea rows={3} value={defaultTerms} onChange={(e) => setDefaultTerms(e.target.value)} disabled={!canEdit} className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50" />
          </div>
        </div>

        {canEdit && (
          <div className="flex justify-end pt-2 border-t border-slate-200">
            <button type="submit" disabled={saving} className="px-6 py-2.5 text-sm font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg disabled:opacity-60 cursor-pointer">
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        )}
      </form>

      {/* Subscription Preview */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#09172D]">Subscription Plan (Development Preview)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              No live payment processing is connected. Changing plan updates the Firestore subscription record for preview only.
            </p>
          </div>
          <span className="text-xs font-semibold text-[#087FE8]">
            {subscription?.plan || 'Starter'} · {subscription?.status || 'Trial'}
          </span>
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {(['Starter', 'Growth', 'Enterprise'] as Subscription['plan'][]).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => void onSavePlan(p, subscription?.billingCycle || 'Monthly')}
                  className={`px-4 py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                    subscription?.plan === p
                      ? 'bg-[#09172D] text-white border-[#09172D]'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-[#087FE8]'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
            {onOpenBilling && (
              <button
                type="button"
                onClick={onOpenBilling}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#087FE8] hover:bg-[#0669C2] rounded-lg cursor-pointer"
              >
                Manage Billing, Usage &amp; Invoices
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
