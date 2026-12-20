import React, { useEffect, useState } from 'react';
import {
  Bell,
  Building2,
  Cpu,
  LogIn,
  LogOut,
  Moon,
  Plus,
  ShieldAlert,
  Sun,
  Trash2,
  Usb,
  Users,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useRideSafety } from '../../context/RideSafetyContext';
import { useTheme } from '../../context/ThemeContext';
import {
  BLOOD_GROUP_OPTIONS,
  validateEmergencyContactForm,
  validateRiderProfileForm,
} from '../../config/validation';
import { requestBrowserFcmSetup } from '../../services/fcmService';
import type { DashboardPortal, VehicleType } from '../../types/models';
import { PWAInstallButton } from '../common/PWAInstallButton';

export function ProfileTab({
  onSwitchPortal,
}: {
  onSwitchPortal: (portal: DashboardPortal) => void;
}) {
  const { user, signIn, signOut, isAdmin } = useAuth();
  const { theme, setTheme } = useTheme();
  const {
    activeProfile,
    contacts,
    saveProfile,
    addContact,
    removeContact,
    countdownSeconds,
    setCountdownSeconds,
    serialConnected,
    toggleEsp32Serial,
    deviceState,
  } = useRideSafety();

  const [form, setForm] = useState({
    displayName: activeProfile.displayName || '',
    phone: activeProfile.phone || '',
    bloodGroup: activeProfile.bloodGroup || '',
    medicalNotes: activeProfile.medicalNotes || '',
    deviceId: activeProfile.deviceId || '',
    makeModel: activeProfile.vehicle?.makeModel || '',
    registrationNumber: activeProfile.vehicle?.registrationNumber || '',
    color: activeProfile.vehicle?.color || '',
    vehicleType: (activeProfile.vehicle?.vehicleType || 'motorcycle') as VehicleType,
  });
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const [contactForm, setContactForm] = useState({
    name: '',
    relationship: 'Family',
    phone: '',
    notifySms: true,
    notifyPush: true,
    priority: 1,
  });
  const [contactError, setContactError] = useState<string | null>(null);
  const [pushMessage, setPushMessage] = useState<string | null>(null);

  useEffect(() => {
    setForm({
      displayName: activeProfile.displayName || '',
      phone: activeProfile.phone || '',
      bloodGroup: activeProfile.bloodGroup || '',
      medicalNotes: activeProfile.medicalNotes || '',
      deviceId: activeProfile.deviceId || '',
      makeModel: activeProfile.vehicle?.makeModel || '',
      registrationNumber: activeProfile.vehicle?.registrationNumber || '',
      color: activeProfile.vehicle?.color || '',
      vehicleType: (activeProfile.vehicle?.vehicleType || 'motorcycle') as VehicleType,
    });
  }, [activeProfile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateRiderProfileForm(form);
    setFormErrors(validation.errors);
    if (!validation.valid) return;
    setSaving(true);
    try {
      await saveProfile(form);
    } finally {
      setSaving(false);
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateEmergencyContactForm(contactForm);
    if (!validation.valid) {
      setContactError(Object.values(validation.errors)[0] || 'Check contact fields.');
      return;
    }
    setContactError(null);
    await addContact(contactForm);
    setContactForm({
      name: '',
      relationship: 'Family',
      phone: '',
      notifySms: true,
      notifyPush: true,
      priority: Math.min(5, contacts.length + 2),
    });
  };

  const handleEnablePush = async () => {
    const res = await requestBrowserFcmSetup();
    setPushMessage(res.message);
  };

  return (
    <div className="px-4 pt-5 pb-6 space-y-4">
      {/* Account */}
      <div className="rr-card p-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-base font-semibold text-white truncate">
            {user ? user.displayName || user.email : activeProfile.displayName}
          </p>
          <p className="text-xs text-slate-400 truncate">
            {user ? (isAdmin ? 'Admin' : user.email) : 'Sign in to sync your profile'}
          </p>
        </div>
        {user ? (
          <button
            type="button"
            onClick={() => void signOut()}
            className="rr-btn-secondary !py-2 !px-3 !text-xs shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign out</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void signIn()}
            className="rr-btn-primary !py-2 !px-3 !text-xs shrink-0"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Sign in</span>
          </button>
        )}
      </div>

      {/* PWA Install Prompt (auto-hides if already installed or unavailable) */}
      <PWAInstallButton />

      {/* Appearance & Safety Settings */}
      <div className="rr-card p-4 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {theme === 'dark' ? (
              <Moon className="w-4 h-4 text-teal-400" />
            ) : (
              <Sun className="w-4 h-4 text-teal-400" />
            )}
            <h2 className="text-sm font-semibold text-white">Settings</h2>
          </div>

          <div
            className="inline-flex p-1 rounded-xl bg-[#0e1726] border border-[#1b283b]"
            role="group"
            aria-label="Color theme"
          >
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                theme === 'light'
                  ? 'bg-teal-500/20 text-teal-200 border border-teal-400/40'
                  : 'text-slate-400 border border-transparent hover:text-white'
              }`}
              aria-pressed={theme === 'light'}
            >
              <Sun className="w-3.5 h-3.5" />
              <span>Light</span>
            </button>
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors ${
                theme === 'dark'
                  ? 'bg-teal-500/20 text-teal-200 border border-teal-400/40'
                  : 'text-slate-400 border border-transparent hover:text-white'
              }`}
              aria-pressed={theme === 'dark'}
            >
              <Moon className="w-3.5 h-3.5" />
              <span>Dark</span>
            </button>
          </div>
        </div>

        <div className="space-y-2 pt-3 border-t border-[#1b283b]">
          <div className="flex items-center gap-2">
            <Bell className="w-3.5 h-3.5 text-teal-400" />
            <p className="text-xs text-slate-400">Countdown before sending alert</p>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {[10, 15, 20, 30].map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => setCountdownSeconds(sec)}
                className={`py-2 rounded-xl text-xs font-mono font-semibold border transition-colors ${
                  countdownSeconds === sec
                    ? 'bg-teal-500/20 border-teal-400/50 text-teal-200'
                    : 'bg-[#0e1726] border-[#1b283b] text-slate-400 hover:text-white'
                }`}
              >
                {sec}s
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-1.5">
          <button
            type="button"
            onClick={() => void handleEnablePush()}
            className="rr-btn-secondary w-full !text-xs"
          >
            Enable Push Alerts
          </button>
          {pushMessage && (
            <p className="text-[11px] text-amber-200/90 leading-snug">{pushMessage}</p>
          )}
        </div>
      </div>

      {/* Emergency Contacts */}
      <div className="rr-card p-4 space-y-3">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-teal-400" />
          <h2 className="text-sm font-semibold text-white">
            Emergency Contacts ({contacts.length})
          </h2>
        </div>

        <div className="divide-y divide-[#1b283b]">
          {contacts.map((c) => (
            <div key={c.id} className="py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-white truncate">
                  {c.name}{' '}
                  <span className="text-xs text-slate-400">· {c.relationship}</span>
                </p>
                <p className="text-xs font-mono text-slate-400 tabular-nums">{c.phone}</p>
              </div>
              <button
                type="button"
                onClick={() => void removeContact(c.id)}
                className="p-2 text-slate-500 hover:text-red-400 transition-colors"
                aria-label={`Remove ${c.name}`}
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>

        <form
          onSubmit={(e) => void handleAddContact(e)}
          className="space-y-2.5 pt-2 border-t border-[#1b283b]"
        >
          {contactError && <p className="text-xs text-red-400">{contactError}</p>}
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              placeholder="Name *"
              value={contactForm.name}
              onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
              className="rr-input !py-2 !text-xs"
            />
            <input
              type="text"
              placeholder="Relation"
              value={contactForm.relationship}
              onChange={(e) => setContactForm({ ...contactForm, relationship: e.target.value })}
              className="rr-input !py-2 !text-xs"
            />
          </div>
          <div className="flex gap-2">
            <input
              type="tel"
              placeholder="Phone number *"
              value={contactForm.phone}
              onChange={(e) => setContactForm({ ...contactForm, phone: e.target.value })}
              className="rr-input !py-2 !text-xs flex-1"
            />
            <button type="submit" className="rr-btn-primary !py-2 !px-3.5 !text-xs">
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </div>
        </form>
      </div>

      {/* Rider & Vehicle */}
      <form onSubmit={(e) => void handleSave(e)} className="rr-card p-4 space-y-3">
        <h2 className="text-sm font-semibold text-white">Rider &amp; Vehicle</h2>

        <div className="space-y-2.5">
          <div>
            <label className="rr-label">Full name *</label>
            <input
              type="text"
              value={form.displayName}
              onChange={(e) => setForm({ ...form, displayName: e.target.value })}
              className="rr-input !py-2 !text-xs"
            />
            {formErrors.displayName && (
              <p className="mt-1 text-[11px] text-red-400">{formErrors.displayName}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="rr-label">Blood group</label>
              <select
                value={form.bloodGroup}
                onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })}
                className="rr-input !py-2 !text-xs"
              >
                {BLOOD_GROUP_OPTIONS.map((bg) => (
                  <option key={bg || 'none'} value={bg}>
                    {bg || 'Not set'}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="rr-label">Vehicle type</label>
              <select
                value={form.vehicleType}
                onChange={(e) => setForm({ ...form, vehicleType: e.target.value as VehicleType })}
                className="rr-input !py-2 !text-xs"
              >
                <option value="motorcycle">Motorcycle</option>
                <option value="scooter">Scooter</option>
                <option value="ev_two_wheeler">EV Two-Wheeler</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="rr-label">Vehicle model</label>
              <input
                type="text"
                value={form.makeModel}
                onChange={(e) => setForm({ ...form, makeModel: e.target.value })}
                className="rr-input !py-2 !text-xs"
              />
            </div>
            <div>
              <label className="rr-label">Plate number</label>
              <input
                type="text"
                value={form.registrationNumber}
                onChange={(e) => setForm({ ...form, registrationNumber: e.target.value })}
                className="rr-input !py-2 !text-xs font-mono"
              />
            </div>
          </div>

          <div>
            <label className="rr-label">Medical notes</label>
            <textarea
              rows={2}
              value={form.medicalNotes}
              onChange={(e) => setForm({ ...form, medicalNotes: e.target.value })}
              placeholder="Allergies, conditions..."
              className="rr-input !py-2 !text-xs"
            />
          </div>
        </div>

        <button type="submit" disabled={saving} className="rr-btn-primary w-full !text-xs">
          {saving ? 'Saving...' : 'Save Changes'}
        </button>
      </form>

      {/* Fall Sensor */}
      <div className="rr-card p-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Cpu className={`w-4 h-4 shrink-0 ${serialConnected ? 'text-emerald-400' : 'text-teal-400'}`} />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white">Fall Sensor</p>
            <p className="text-[11px] text-slate-400 truncate">
              {serialConnected ? 'Connected' : deviceState.error || 'Not connected'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void toggleEsp32Serial()}
          className="rr-btn-secondary !py-2 !px-3 !text-xs shrink-0"
        >
          <Usb className="w-3.5 h-3.5 text-teal-300" />
          <span>{serialConnected ? 'Disconnect' : 'Connect'}</span>
        </button>
      </div>

      {/* Role Switchers */}
      <div className="grid grid-cols-2 gap-2.5">
        <button
          type="button"
          onClick={() => onSwitchPortal('hospital')}
          className="p-3 rounded-xl bg-[#0e1726] border border-[#233249] hover:border-teal-400/45 flex items-center gap-2.5 text-left transition-colors"
        >
          <Building2 className="w-4 h-4 text-teal-400 shrink-0" />
          <span className="text-xs font-semibold text-white">Hospital Desk</span>
        </button>
        <button
          type="button"
          onClick={() => onSwitchPortal('admin')}
          className="p-3 rounded-xl bg-[#0e1726] border border-[#233249] hover:border-teal-400/45 flex items-center gap-2.5 text-left transition-colors"
        >
          <ShieldAlert className="w-4 h-4 text-teal-400 shrink-0" />
          <span className="text-xs font-semibold text-white">Admin</span>
        </button>
      </div>
    </div>
  );
}
