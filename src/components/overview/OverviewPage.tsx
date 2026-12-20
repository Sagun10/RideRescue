import React from 'react';
import {
  ArrowRight,
  Building2,
  Cpu,
  Navigation,
  ShieldCheck,
  Siren,
  SlidersHorizontal,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import type { DashboardPortal } from '../../types/models';

const HERO_IMAGE = '/src/assets/images/riderescue_hero_mobility_1797678510871.jpg';
const SENSOR_IMAGE = '/src/assets/images/riderescue_sensor_unit_1797678510406.jpg';
const COMMAND_IMAGE = '/src/assets/images/riderescue_command_center_1797678513784.jpg';

export function OverviewPage({
  onEnterPortal,
  onOpenArchitecture,
}: {
  onEnterPortal: (portal: DashboardPortal) => void;
  onOpenArchitecture: () => void;
}) {
  const { user, isAdmin, hospitalStaff, isDemoMode, setDemoMode, signIn } = useAuth();
  const mapsConfigured = Boolean(import.meta.env.VITE_GOOGLE_MAPS_API_KEY);

  return (
    <div className="w-full">
      {/* FULL-BLEED OBSIDIAN HERO */}
      <section className="relative bg-[#0b111b] text-white overflow-hidden">
        <div className="absolute inset-0">
          <img
            src={HERO_IMAGE}
            alt="Two-wheeler rider travelling along an architectural urban avenue at dawn"
            className="w-full h-full object-cover object-[center_42%] opacity-60"
          />
          <div
            className="absolute inset-0 bg-gradient-to-r from-[#070b12]/95 via-[#0b111b]/75 to-[#0b111b]/35"
            aria-hidden="true"
          />
          <div
            className="absolute inset-0 bg-gradient-to-t from-[#070b12] via-transparent to-[#070b12]/40"
            aria-hidden="true"
          />
        </div>

        <div className="relative max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 pt-16 pb-16 sm:pt-24 sm:pb-20 lg:pt-28 lg:pb-24">
          <div className="max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#22d3ee]">
              Two-Wheeler Safety &amp; Emergency Coordination
            </p>
            <h1 className="mt-4 font-display text-3xl sm:text-5xl font-semibold tracking-tight leading-[1.08] text-white">
              When seconds count, the road speaks first.
            </h1>
            <p className="mt-5 text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl">
              RideRescue pairs two-wheeler fall detection and live GPS lock with automatic
              family alerts and hospital triage coordination—so help knows where to go before a
              call is even placed.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onEnterPortal('rider')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-[#0d9488] hover:bg-[#0f766e] text-white text-sm font-medium transition-colors"
              >
                <span>Open Rider Portal</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onEnterPortal('hospital')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-white/10 hover:bg-white/15 border border-white/20 text-white text-sm font-medium backdrop-blur-xs transition-colors"
              >
                <span>Hospital Desk</span>
              </button>
              {!user && (
                <button
                  type="button"
                  onClick={() => void signIn()}
                  className="px-4 py-3 text-sm font-medium text-slate-300 hover:text-white transition-colors"
                >
                  Sign in with Google
                </button>
              )}
            </div>
          </div>

          {/* Live System State Ledger — grounded strictly in real app state */}
          <div className="mt-14 pt-6 border-t border-white/15 grid grid-cols-2 lg:grid-cols-4 gap-6 text-xs">
            <div>
              <p className="text-slate-400 uppercase tracking-[0.08em] text-[10px] font-semibold">
                Session Mode
              </p>
              <p className="mt-1.5 font-medium text-white">
                {user
                  ? isAdmin
                    ? 'Authenticated · Admin'
                    : hospitalStaff?.status === 'active'
                    ? 'Authenticated · Hospital Staff'
                    : 'Authenticated · Rider'
                  : isDemoMode
                  ? 'Demo sample preview'
                  : 'Guest view'}
              </p>
            </div>
            <div>
              <p className="text-slate-400 uppercase tracking-[0.08em] text-[10px] font-semibold">
                Cloud Persistence
              </p>
              <p className="mt-1.5 font-medium text-white">
                Firebase Auth &amp; Firestore live
              </p>
            </div>
            <div>
              <p className="text-slate-400 uppercase tracking-[0.08em] text-[10px] font-semibold">
                Mapping &amp; Routing
              </p>
              <p className="mt-1.5 font-medium text-white">
                {mapsConfigured ? 'Google Maps, Places & Routes ready' : 'API key required'}
              </p>
            </div>
            <div>
              <p className="text-slate-400 uppercase tracking-[0.08em] text-[10px] font-semibold">
                Telemetry Hardware
              </p>
              <p className="mt-1.5 font-medium text-white">
                ESP32 Web Serial &amp; simulation ready
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* THREE-STAGE EMERGENCY WORKFLOW */}
      <section className="max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 py-16 sm:py-24">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-10 border-b border-[#e2e6ec]">
          <div className="max-w-xl">
            <p className="rr-section-kicker">Emergency Pipeline</p>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl font-semibold text-[#0b111b]">
              From sudden impact to coordinated response in three clear stages.
            </h2>
          </div>
          <p className="text-sm text-[#475569] max-w-sm leading-relaxed">
            Built to minimize false alarms while keeping verified rider coordinates immediately
            actionable for family and hospital triage teams.
          </p>
        </div>

        <div className="divide-y divide-[#e2e6ec]">
          {[
            {
              step: '01',
              title: 'Detect impact',
              summary:
                'Onboard ESP32 IMU sensors (accelerometer & gyroscope) watch for high-G impact spikes paired with rapid tilt change—or riders can trigger SOS manually at any time.',
              meta: 'Web Serial USB · 3.2G threshold · Manual SOS override',
              icon: Cpu,
            },
            {
              step: '02',
              title: 'Verify & countdown',
              summary:
                'A cancellable 10-second verification window lets conscious riders dismiss false bumps with one tap before alerts leave the device.',
              meta: '10-sec abort timer · Clear false-alarm dismissal · Instant send option',
              icon: Siren,
            },
            {
              step: '03',
              title: 'Coordinate response',
              summary:
                'Once confirmed, coordinates, blood group, and vehicle details route to nearby participating hospitals and family notification queues with live driving directions.',
              meta: 'Live route ETA · Hospital acknowledgement · Family ledger',
              icon: Navigation,
            },
          ].map((stage) => {
            const Icon = stage.icon;
            return (
              <div
                key={stage.step}
                className="py-9 grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-8 items-start"
              >
                <div className="md:col-span-2 flex items-center gap-3">
                  <span className="font-mono text-sm font-semibold text-[#0d9488] tabular-nums">
                    {stage.step}
                  </span>
                  <Icon className="w-4 h-4 text-[#475569]" />
                </div>
                <div className="md:col-span-4">
                  <h3 className="font-display text-xl font-semibold text-[#0b111b]">
                    {stage.title}
                  </h3>
                </div>
                <div className="md:col-span-6 space-y-2">
                  <p className="text-sm text-[#475569] leading-relaxed">{stage.summary}</p>
                  <p className="text-xs text-[#64748b] font-mono">{stage.meta}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* EDITORIAL HARDWARE + COMMAND CENTER SHOWCASE */}
      <section className="bg-white border-y border-[#e2e6ec]">
        <div className="max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 py-16 sm:py-24 space-y-20">
          {/* Hardware Pairing Story */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
            <div className="lg:col-span-6 overflow-hidden rounded-xl border border-[#e2e6ec] bg-[#eceef2]">
              <img
                src={SENSOR_IMAGE}
                alt="Compact RideRescue telemetry safety module on stone surface"
                className="w-full aspect-[4/3] object-cover"
              />
            </div>
            <div className="lg:col-span-6 space-y-5 max-w-lg">
              <p className="rr-section-kicker">Hardware Readiness</p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#0b111b]">
                Separate tracking for sensor hardware and phone GPS.
              </h2>
              <p className="text-sm text-[#475569] leading-relaxed">
                RideRescue never assumes a sensor is connected. Hardware telemetry status and
                browser GPS availability are monitored independently—paired over USB Web Serial
                for live ESP32 units or exercised safely using an explicitly labeled software
                simulation.
              </p>
              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onEnterPortal('rider')}
                  className="rr-btn-primary"
                >
                  <span>Inspect Rider Workspace</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onOpenArchitecture}
                  className="rr-btn-secondary"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>Architecture status</span>
                </button>
              </div>
            </div>
          </div>

          {/* Hospital Command Center Story */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-center">
            <div className="lg:col-span-6 order-2 lg:order-1 space-y-5 max-w-lg">
              <p className="rr-section-kicker">Triage &amp; Dispatch</p>
              <h2 className="font-display text-2xl sm:text-3xl font-semibold text-[#0b111b]">
                One shared map from crash site to trauma bay.
              </h2>
              <p className="text-sm text-[#475569] leading-relaxed">
                Hospital coordinators work in a calm split-view workspace linking incoming alert
                dossiers, rider medical context, structured status progression, and live driving
                routes computed directly on the map.
              </p>
              <div className="pt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onEnterPortal('hospital')}
                  className="rr-btn-primary"
                >
                  <span>Open Hospital Portal</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onEnterPortal('admin')}
                  className="rr-btn-secondary"
                >
                  <span>Admin Operations</span>
                </button>
              </div>
            </div>
            <div className="lg:col-span-6 order-1 lg:order-2 overflow-hidden rounded-xl border border-[#e2e6ec] bg-[#0b111b]">
              <img
                src={COMMAND_IMAGE}
                alt="Modern emergency mobility coordination center overlooking a city street"
                className="w-full aspect-[16/9] object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      {/* THREE PORTALS ENTRY DIRECTORY */}
      <section className="max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-12 py-16 sm:py-24">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-10">
          <div>
            <p className="rr-section-kicker">Workspaces</p>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl font-semibold text-[#0b111b]">
              Three role-specific interfaces, one system.
            </h2>
          </div>
          {!user && (
            <button
              type="button"
              onClick={() => setDemoMode(!isDemoMode)}
              className="text-xs font-medium text-[#0f766e] hover:underline"
            >
              {isDemoMode ? 'Disable demo preview data' : 'Enable demo sample preview'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 border-t border-b border-[#d2d8e1] divide-y md:divide-y-0 md:divide-x divide-[#e2e6ec]">
          {[
            {
              id: 'rider' as DashboardPortal,
              kicker: 'Personal Safety',
              title: 'Rider & Family',
              desc: 'Emergency SOS with 10-second cancellation countdown, live GPS lock, fall simulation, nearby hospitals with driving routes, contacts, and vehicle profile.',
              icon: ShieldCheck,
              action: 'Launch Rider Portal',
            },
            {
              id: 'hospital' as DashboardPortal,
              kicker: 'Emergency Desk',
              title: 'Hospital Coordination',
              desc: 'Split-view triage queue distinguishing received, acknowledged, and confirmed alerts with rider medical notes, status timeline, and live map routes.',
              icon: Building2,
              action: 'Launch Hospital Desk',
            },
            {
              id: 'admin' as DashboardPortal,
              kicker: 'Operations',
              title: 'Admin Console',
              desc: 'Interactive city overview map, incident distribution analytics, hospital onboarding and staff approvals, user role management, and delivery audit logs.',
              icon: SlidersHorizontal,
              action: 'Launch Admin Console',
            },
          ].map((portal) => {
            const Icon = portal.icon;
            return (
              <div
                key={portal.id}
                className="py-8 md:px-8 md:first:pl-0 md:last:pr-0 flex flex-col justify-between gap-6"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="rr-section-kicker">{portal.kicker}</span>
                    <Icon className="w-4 h-4 text-[#0d9488]" />
                  </div>
                  <h3 className="mt-3 font-display text-xl font-semibold text-[#0b111b]">
                    {portal.title}
                  </h3>
                  <p className="mt-2.5 text-sm text-[#475569] leading-relaxed">
                    {portal.desc}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onEnterPortal(portal.id)}
                  className="inline-flex items-center gap-2 text-sm font-medium text-[#0b111b] hover:text-[#0d9488] transition-colors self-start"
                >
                  <span>{portal.action}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>

        {/* Quiet honesty & emergency disclaimer */}
        <p className="mt-8 text-xs text-[#64748b] leading-relaxed max-w-3xl">
          Safety notice: RideRescue is an informational alert coordination aid and does not
          replace official 112 / 911 emergency dispatch. SMS gateways, FCM push delivery, and
          physical ESP32 webhooks display as queued/unconfigured until Firebase Cloud Functions
          and hardware credentials are attached.
        </p>
      </section>
    </div>
  );
}
