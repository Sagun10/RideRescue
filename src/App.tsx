import React, { useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import {
  Activity,
  Home,
  LogIn,
  MapPin,
  Shield,
  User,
  X,
} from 'lucide-react';
import { AdminDashboard } from './components/admin/AdminDashboard';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { PlacesLibraryBridge } from './components/common/IncidentMap';
import { OfflineIndicator } from './components/common/OfflineIndicator';
import { HospitalDashboard } from './components/hospital/HospitalDashboard';
import { ActivityTab } from './components/mobile/ActivityTab';
import { HomeTab } from './components/mobile/HomeTab';
import { MapTab } from './components/mobile/MapTab';
import { ProfileTab } from './components/mobile/ProfileTab';
import { AccidentVerificationOverlay } from './components/safety/AccidentVerificationOverlay';
import { FalseAlarmCancelModal } from './components/safety/FalseAlarmCancelModal';
import { AuthProvider, useAuth } from './context/AuthContext';
import { RideSafetyProvider, useRideSafety } from './context/RideSafetyContext';
import { ThemeProvider } from './context/ThemeContext';
import type { DashboardPortal, MobileTab } from './types/models';

const MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';

function RideRescueMobileShell() {
  const { authReady, user, authError, signIn } = useAuth();
  const {
    locationState,
    placesSearchTrigger,
    setPlacesHospitals,
    setPlacesError,
    offlineQueue,
    banner,
    dismissBanner,
    pendingVerification,
  } = useRideSafety();

  const [portal, setPortal] = useState<DashboardPortal>('rider');
  const [activeTab, setActiveTab] = useState<MobileTab>('home');

  // Auto-dismiss transient feedback banners after 5s
  useEffect(() => {
    if (!banner) return;
    const t = window.setTimeout(dismissBanner, 5000);
    return () => window.clearTimeout(t);
  }, [banner, dismissBanner]);

  const handleNavigateTab = (tab: MobileTab) => {
    setPortal('rider');
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleSwitchPortal = (next: DashboardPortal) => {
    setPortal(next);
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const bannerToneClasses =
    banner?.tone === 'critical'
      ? 'bg-red-950/95 border-red-500/50 text-red-100'
      : banner?.tone === 'warning'
      ? 'bg-amber-950/95 border-amber-400/50 text-amber-100'
      : banner?.tone === 'success'
      ? 'bg-emerald-950/95 border-emerald-400/45 text-emerald-100'
      : banner?.tone === 'teal'
      ? 'bg-[#0f2429]/95 border-teal-400/45 text-teal-100'
      : 'bg-[#182538]/95 border-[#2c3f5c] text-slate-100';

  const navTabs: { id: MobileTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'map', label: 'Map', icon: MapPin },
    { id: 'activity', label: 'Activity', icon: Activity },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  return (
    <div className="min-h-screen bg-[#0c1118] text-slate-100 flex flex-col">
      {/* Global Google Places Bridge (runs once under APIProvider) */}
      {MAPS_API_KEY && (
        <PlacesLibraryBridge
          centerLat={locationState.lat}
          centerLng={locationState.lng}
          searchTrigger={placesSearchTrigger}
          onPlacesResolved={setPlacesHospitals}
          onPlacesError={setPlacesError}
        />
      )}

      {/* Offline Status & Recovery Queue Indicator */}
      <OfflineIndicator queuedCount={offlineQueue.length} />

      {/* Compact Dark Top Bar */}
      <header className="sticky top-0 z-30 h-14 bg-[#0c1118]/92 backdrop-blur-md border-b border-[#1b283b]">
        <div
          className={`h-full mx-auto px-4 flex items-center justify-between gap-3 ${
            portal === 'rider' ? 'max-w-lg' : 'max-w-6xl'
          }`}
        >
          <button
            type="button"
            onClick={() => handleNavigateTab('home')}
            className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0"
          >
            <span className="w-8 h-8 rounded-xl bg-teal-500/15 border border-teal-400/35 text-teal-300 flex items-center justify-center">
              <Shield className="w-4 h-4" />
            </span>
            <div className="leading-tight">
              <span className="font-display text-[15px] font-bold tracking-tight text-white block">
                RideRescue
              </span>
              <span className="text-[10px] text-slate-400 block">
                {portal === 'hospital'
                  ? 'Hospital Desk'
                  : portal === 'admin'
                  ? 'Admin Console'
                  : 'Personal Safety'}
              </span>
            </div>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            {!user && (
              <button
                type="button"
                onClick={() => void signIn()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#182538] border border-[#283852] text-[11px] font-medium text-slate-200 hover:text-white transition-colors"
              >
                <LogIn className="w-3 h-3 text-teal-400" />
                <span>Sign in</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full">
        {authError && (
          <div className="max-w-lg mx-auto px-4 pt-3">
            <div className="px-3.5 py-2.5 rounded-xl bg-red-950/60 border border-red-500/35 text-xs text-red-200">
              {authError}
            </div>
          </div>
        )}

        {!authReady ? (
          <div className="py-24 text-center text-xs text-slate-400">
            Starting RideRescue safety monitor...
          </div>
        ) : portal === 'rider' ? (
          <div className="max-w-lg mx-auto w-full pb-24">
            {activeTab === 'home' && <HomeTab onNavigate={handleNavigateTab} />}
            {activeTab === 'map' && <MapTab />}
            {activeTab === 'activity' && <ActivityTab />}
            {activeTab === 'profile' && <ProfileTab onSwitchPortal={handleSwitchPortal} />}
          </div>
        ) : portal === 'hospital' ? (
          <div className="max-w-6xl mx-auto w-full px-4 py-4 sm:py-6 pb-12">
            <HospitalDashboard onBack={() => handleSwitchPortal('rider')} />
          </div>
        ) : (
          <div className="max-w-6xl mx-auto w-full px-4 py-4 sm:py-6 pb-12">
            <AdminDashboard onBack={() => handleSwitchPortal('rider')} />
          </div>
        )}
      </main>

      {/* Floating Transient Feedback Toast */}
      {banner && !pendingVerification && (
        <div
          className={`fixed left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-md px-3.5 py-2.5 rounded-xl border shadow-2xl backdrop-blur-md flex items-start gap-2.5 ${
            portal === 'rider' ? 'bottom-20' : 'bottom-5'
          } ${bannerToneClasses}`}
          role="status"
          aria-live="polite"
        >
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold">{banner.title}</p>
            <p className="text-[11px] opacity-85 leading-snug mt-0.5">{banner.message}</p>
          </div>
          <button
            type="button"
            onClick={dismissBanner}
            className="p-1 rounded hover:bg-white/10 shrink-0"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Mobile-First 4-Tab Bottom Navigation (always accessible in Rider app) */}
      {portal === 'rider' && (
        <nav
          className="fixed bottom-0 left-0 right-0 z-30 bg-[#0e1726]/95 backdrop-blur-md border-t border-[#1b283b] safe-bottom"
          aria-label="Primary Mobile Navigation"
        >
          <div className="max-w-lg mx-auto grid grid-cols-4 h-16 px-2">
            {navTabs.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavigateTab(item.id)}
                  className={`flex flex-col items-center justify-center gap-1 rounded-xl transition-colors ${
                    active ? 'text-teal-300' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span
                    className={`px-3 py-1 rounded-full transition-colors ${
                      active ? 'bg-teal-500/15' : ''
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </span>
                  <span className="text-[10px] font-medium tracking-wide">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Global Overlays & Modals */}
      <AccidentVerificationOverlay />
      <FalseAlarmCancelModal />
    </div>
  );
}

export default function App() {
  const [mapsQuotaExceeded, setMapsQuotaExceeded] = useState(false);

  useEffect(() => {
    const handler = () => setMapsQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', handler);
    return () => window.removeEventListener('gmp-quota-exceeded', handler);
  }, []);

  const content = (
    <RideSafetyProvider>
      {mapsQuotaExceeded && (
        <div className="bg-amber-950 border-b border-amber-500/40 text-amber-100 px-4 py-2 text-xs text-center sticky top-0 z-50">
          <span>
            Google Maps Platform quota reached. If you are the app owner, visit{' '}
            <a
              href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
              target="_blank"
              rel="noopener noreferrer"
              className="underline font-semibold text-amber-200 hover:text-white"
            >
              maps developer site
            </a>{' '}
            for instructions to update your account.
          </span>
        </div>
      )}
      <RideRescueMobileShell />
    </RideSafetyProvider>
  );

  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          {MAPS_API_KEY ? (
            <APIProvider
              apiKey={MAPS_API_KEY}
              libraries={['places', 'marker', 'routes']}
              language="en"
              region="US"
            >
              {content}
            </APIProvider>
          ) : (
            content
          )}
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
