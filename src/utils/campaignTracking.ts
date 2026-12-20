export interface CampaignAttribution {
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  utmContent: string;
  fbclid: string;
  landingUrl: string;
  capturedAt: string;
}

export interface StoredBooking {
  id: number;
  refId: string;
  mode: 'enroll' | 'trial';
  status?: 'pending' | 'verified' | 'contacted' | 'cancelled';
  childName: string;
  childAge: string;
  parentName: string;
  phone: string;
  teacherGender: string;
  selectedCourse: string;
  selectedPlan: string;
  admissionFee: string;
  preferredTime: string;
  note?: string;
  paymentMethod: string;
  senderPhone: string;
  trxId: string;
  paidAmount: string;
  createdAt: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  utmContent?: string;
  fbclid?: string;
}

const ATTRIBUTION_KEY = 'quran_shikhi_campaign_attribution';
export const BOOKINGS_STORAGE_KEY = 'quran_shikhi_bookings';

export function captureCampaignAttribution(): CampaignAttribution | null {
  if (typeof window === 'undefined') return null;

  const params = new URLSearchParams(window.location.search);
  const utmSource = params.get('utm_source')?.trim() || '';
  const utmMedium = params.get('utm_medium')?.trim() || '';
  const utmCampaign = params.get('utm_campaign')?.trim() || '';
  const utmContent = params.get('utm_content')?.trim() || '';
  const fbclid = params.get('fbclid')?.trim() || '';

  if (utmSource || utmMedium || utmCampaign || utmContent || fbclid) {
    const data: CampaignAttribution = {
      utmSource: utmSource || (fbclid ? 'facebook' : ''),
      utmMedium: utmMedium || (fbclid ? 'paid_social' : ''),
      utmCampaign,
      utmContent,
      fbclid,
      landingUrl: window.location.href,
      capturedAt: new Date().toISOString(),
    };
    try {
      localStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage quota errors
    }
    return data;
  }

  return getCampaignAttribution();
}

export function getCampaignAttribution(): CampaignAttribution | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(ATTRIBUTION_KEY);
    return raw ? (JSON.parse(raw) as CampaignAttribution) : null;
  } catch {
    return null;
  }
}

export function buildCampaignUrl(
  baseUrl: string,
  source: string,
  medium: string,
  campaign: string,
  content?: string
): string {
  try {
    const url = new URL(baseUrl);
    if (source.trim()) url.searchParams.set('utm_source', source.trim().toLowerCase().replace(/\s+/g, '_'));
    if (medium.trim()) url.searchParams.set('utm_medium', medium.trim().toLowerCase().replace(/\s+/g, '_'));
    if (campaign.trim()) url.searchParams.set('utm_campaign', campaign.trim().toLowerCase().replace(/\s+/g, '_'));
    if (content?.trim()) url.searchParams.set('utm_content', content.trim().toLowerCase().replace(/\s+/g, '_'));
    return url.toString();
  } catch {
    return baseUrl;
  }
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  // Prevent CSV formula injection in Excel/Google Sheets
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${neutralized.replace(/"/g, '""')}"`;
}

export function exportBookingsToCsv(bookings: StoredBooking[]): void {
  const headers = [
    'Ref ID',
    'Date',
    'Type',
    'Status',
    'Child Name',
    'Age',
    'Parent Name',
    'Phone',
    'Course',
    'Plan',
    'Teacher Preference',
    'Preferred Time',
    'Payment Method',
    'Sender Phone',
    'TrxID',
    'Paid Amount',
    'Campaign Source',
    'Campaign Medium',
    'Campaign Name',
    'Note',
  ];

  const rows = bookings.map((b) => [
    b.refId,
    new Date(b.createdAt).toLocaleString('en-GB'),
    b.mode === 'enroll' ? 'Enroll' : 'Free Trial',
    b.status || 'pending',
    b.childName,
    b.childAge,
    b.parentName,
    b.phone,
    b.selectedCourse,
    b.selectedPlan,
    b.teacherGender,
    b.preferredTime,
    b.paymentMethod,
    b.senderPhone,
    b.trxId,
    b.paidAmount,
    b.utmSource || 'direct',
    b.utmMedium || '',
    b.utmCampaign || '',
    b.note || '',
  ]);

  const csvContent =
    '\uFEFF' + [headers, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `quran-shikhi-leads-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
