export interface TrackingSettings {
  metaPixelEnabled: boolean;
  metaPixelId: string;
  gaMeasurementId: string;
  gtmContainerId: string;
  trackWhatsappClicks: boolean;
  trackCourseViews: boolean;
  updatedByEmail?: string;
  updatedAtIso?: string;
}

export const DEFAULT_META_PIXEL_ID = '1510516794319969';

export const DEFAULT_TRACKING_SETTINGS: TrackingSettings = {
  metaPixelEnabled: true,
  metaPixelId: DEFAULT_META_PIXEL_ID,
  gaMeasurementId: '',
  gtmContainerId: '',
  trackWhatsappClicks: true,
  trackCourseViews: true,
};

export const META_PIXEL_REGEX = /^[0-9]{10,20}$/;
export const GA4_ID_REGEX = /^G-[A-Z0-9]{4,20}$/;
export const GTM_ID_REGEX = /^GTM-[A-Z0-9]{4,20}$/;

type FbqFunction = {
  (...args: unknown[]): void;
  callMethod?: (...args: unknown[]) => void;
  queue: unknown[];
  push: (...args: unknown[]) => void;
  loaded: boolean;
  version: string;
};

declare global {
  interface Window {
    fbq?: FbqFunction;
    _fbq?: FbqFunction;
    __qsaInitializedMetaId?: string;
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

let activeSettings: TrackingSettings = { ...DEFAULT_TRACKING_SETTINGS };
let initializedMetaId =
  typeof window !== 'undefined' && window.__qsaInitializedMetaId
    ? window.__qsaInitializedMetaId
    : '';
let initializedGaId = '';
let initializedGtmId = '';

function getEffectiveMetaId(): string {
  if (initializedMetaId) return initializedMetaId;
  if (typeof window !== 'undefined' && window.__qsaInitializedMetaId) {
    initializedMetaId = window.__qsaInitializedMetaId;
  }
  return initializedMetaId;
}

function loadMetaPixelScript(pixelId: string) {
  if (typeof window === 'undefined' || !META_PIXEL_REGEX.test(pixelId)) return;
  if (getEffectiveMetaId() === pixelId && window.fbq) return;

  if (!window.fbq) {
    const n = function (...args: unknown[]) {
      if (n.callMethod) {
        n.callMethod(...args);
      } else {
        n.queue.push(args);
      }
    } as unknown as FbqFunction;
    n.push = n;
    n.loaded = true;
    n.version = '2.0';
    n.queue = [];
    window.fbq = n;
    window._fbq = n;

    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://connect.facebook.net/en_US/fbevents.js';
    document.head.appendChild(script);
  }

  window.fbq('init', pixelId);
  initializedMetaId = pixelId;
  window.__qsaInitializedMetaId = pixelId;
  window.fbq('track', 'PageView');
}

function loadGa4Script(measurementId: string) {
  if (typeof window === 'undefined' || !GA4_ID_REGEX.test(measurementId)) return;
  if (initializedGaId === measurementId) return;

  window.dataLayer = window.dataLayer || [];
  if (!window.gtag) {
    window.gtag = (...args: unknown[]) => {
      window.dataLayer?.push(args);
    };
    window.gtag('js', new Date());
  }

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`;
  document.head.appendChild(script);

  window.gtag('config', measurementId);
  initializedGaId = measurementId;
}

function loadGtmScript(containerId: string) {
  if (typeof window === 'undefined' || !GTM_ID_REGEX.test(containerId)) return;
  if (initializedGtmId === containerId) return;

  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtm.js?id=${encodeURIComponent(containerId)}`;
  document.head.appendChild(script);

  initializedGtmId = containerId;
}

export function applyTrackingSettings(settings: TrackingSettings): void {
  activeSettings = { ...DEFAULT_TRACKING_SETTINGS, ...settings };

  if (activeSettings.metaPixelEnabled && META_PIXEL_REGEX.test(activeSettings.metaPixelId.trim())) {
    loadMetaPixelScript(activeSettings.metaPixelId.trim());
  }

  const cleanGa = activeSettings.gaMeasurementId.trim().toUpperCase();
  if (cleanGa && GA4_ID_REGEX.test(cleanGa)) {
    loadGa4Script(cleanGa);
  }

  const cleanGtm = activeSettings.gtmContainerId.trim().toUpperCase();
  if (cleanGtm && GTM_ID_REGEX.test(cleanGtm)) {
    loadGtmScript(cleanGtm);
  }
}

export function getActiveTrackingSettings(): TrackingSettings {
  return activeSettings;
}

export function trackCustomOrStandard(
  metaEvent: string,
  params?: Record<string, unknown>,
  gaEventName?: string,
  eventId?: string
): void {
  if (typeof window === 'undefined') return;

  if (activeSettings.metaPixelEnabled && getEffectiveMetaId() && window.fbq) {
    if (params && eventId) {
      window.fbq('track', metaEvent, params, { eventID: eventId });
    } else if (params) {
      window.fbq('track', metaEvent, params);
    } else if (eventId) {
      window.fbq('track', metaEvent, {}, { eventID: eventId });
    } else {
      window.fbq('track', metaEvent);
    }
  }

  if (initializedGaId && window.gtag) {
    window.gtag('event', gaEventName || metaEvent.toLowerCase(), params || {});
  }
}

export function trackThankYouPageView(path: string): void {
  if (typeof window === 'undefined') return;
  if (activeSettings.metaPixelEnabled && getEffectiveMetaId() && window.fbq) {
    window.fbq('track', 'PageView');
  }
  if (initializedGaId && window.gtag) {
    window.gtag('event', 'page_view', {
      page_path: path,
      page_location: window.location.href,
    });
  }
}

export function trackViewContent(contentName: string, contentCategory = 'Course'): void {
  if (!activeSettings.trackCourseViews) return;
  trackCustomOrStandard(
    'ViewContent',
    { content_name: contentName, content_category: contentCategory },
    'view_item'
  );
}

export function trackInitiateCheckout(contentName: string, value = 300): void {
  trackCustomOrStandard(
    'InitiateCheckout',
    { content_name: contentName, value, currency: 'BDT' },
    'begin_checkout'
  );
}

export function trackLead(courseName: string, childAge?: string, refId?: string): void {
  trackCustomOrStandard(
    'Lead',
    {
      content_name: courseName,
      content_category: 'Free Trial Class',
      age_group: childAge || '',
      lead_id: refId || '',
    },
    'generate_lead',
    refId ? `lead_${refId}` : undefined
  );
}

export function trackEnrollmentPurchase(
  courseName: string,
  amountValue: number,
  paymentMethod: string,
  refId: string
): void {
  const safeVal = Number.isFinite(amountValue) && amountValue > 0 ? amountValue : 300;
  trackCustomOrStandard(
    'CompleteRegistration',
    { content_name: courseName, value: safeVal, currency: 'BDT', status: 'submitted' },
    'sign_up',
    `reg_${refId}`
  );
  trackCustomOrStandard(
    'Purchase',
    {
      content_name: courseName,
      content_type: 'product',
      value: safeVal,
      currency: 'BDT',
      payment_method: paymentMethod,
      order_id: refId,
    },
    'purchase',
    `purchase_${refId}`
  );
}

export function trackWhatsappContact(locationLabel = 'Website'): void {
  if (!activeSettings.trackWhatsappClicks) return;
  trackCustomOrStandard(
    'Contact',
    { content_name: `WhatsApp - ${locationLabel}` },
    'contact'
  );
}

export function sendTestPixelEvent(): boolean {
  if (typeof window === 'undefined') return false;
  let sent = false;
  if (activeSettings.metaPixelEnabled && getEffectiveMetaId() && window.fbq) {
    window.fbq('trackCustom', 'QuranShikhiTestEvent', {
      source: 'admin_panel',
      timestamp: new Date().toISOString(),
    });
    sent = true;
  }
  if (initializedGaId && window.gtag) {
    window.gtag('event', 'quran_shikhi_test_event', { source: 'admin_panel' });
    sent = true;
  }
  return sent;
}
