import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Download,
  Search,
  Copy,
  Check,
  Trash2,
  Megaphone,
  ClipboardList,
  CheckCircle2,
  PhoneCall,
  Clock,
  Link2,
  Users,
  ShieldCheck,
  LogOut,
  Plus,
  UserCheck,
  UserX,
  Lock,
  Loader2,
  AlertCircle,
  Save,
  Activity,
  Zap,
} from 'lucide-react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  BOOTSTRAPPED_OWNER_EMAIL,
  OperationType,
  db,
  emailToAdminId,
  handleFirestoreError,
} from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import {
  StoredBooking,
  buildCampaignUrl,
  exportBookingsToCsv,
} from '../utils/campaignTracking';
import {
  DEFAULT_TRACKING_SETTINGS,
  GA4_ID_REGEX,
  GTM_ID_REGEX,
  META_PIXEL_REGEX,
  TrackingSettings,
  applyTrackingSettings,
  sendTestPixelEvent,
} from '../utils/pixelTracking';

interface AdminDashboardModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface AdminRecord {
  id: string;
  email: string;
  displayName: string;
  role: 'super_admin' | 'admin' | 'agency';
  active: boolean;
  addedByEmail: string;
}

interface CloudBooking extends Omit<StoredBooking, 'id' | 'createdAt'> {
  docId: string;
  createdAtIso: string;
  adminNote?: string;
  verifiedByEmail?: string;
}

interface CampaignRecord {
  id: string;
  label: string;
  source: string;
  medium: string;
  campaign: string;
  content: string;
  url: string;
  createdByEmail: string;
}

type FilterType = 'all' | 'enroll' | 'trial' | 'pending' | 'verified' | 'contacted';

const ROLE_LABELS: Record<'super_admin' | 'admin' | 'agency', string> = {
  super_admin: 'সুপার অ্যাডমিন',
  admin: 'অ্যাডমিন',
  agency: 'এজেন্সি / মার্কেটিং',
};

const ROLE_BADGE_CLASSES: Record<'super_admin' | 'admin' | 'agency', string> = {
  super_admin: 'bg-amber-100 text-amber-900 border-amber-300',
  admin: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  agency: 'bg-indigo-100 text-indigo-900 border-indigo-300',
};

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const AdminDashboardModal: React.FC<AdminDashboardModalProps> = ({ isOpen, onClose }) => {
  const {
    user,
    authReady,
    role,
    roleLoading,
    isAuthorizedTeam,
    isAdminOrSuper,
    isSuperAdmin,
    signInWithGoogle,
    signOut,
  } = useAuth();

  const [activeTab, setActiveTab] = useState<'leads' | 'campaign' | 'pixel' | 'admins'>('leads');
  const [authError, setAuthError] = useState('');
  const [signingIn, setSigningIn] = useState(false);

  // Cloud Data States
  const [bookings, setBookings] = useState<CloudBooking[]>([]);
  const [bookingsLoading, setBookingsLoading] = useState(false);
  const [campaigns, setCampaigns] = useState<CampaignRecord[]>([]);
  const [admins, setAdmins] = useState<AdminRecord[]>([]);

  // Filters & Editing
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<FilterType>('all');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [savingNoteId, setSavingNoteId] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState('');
  const [actionError, setActionError] = useState('');

  // Campaign Builder Form
  const [campLabel, setCampLabel] = useState('ফেসবুক ভিডিও ক্যাম্পেইন');
  const [source, setSource] = useState('facebook');
  const [medium, setMedium] = useState('paid_social');
  const [campaign, setCampaign] = useState('kids_quran_offer');
  const [content, setContent] = useState('video_ad_1');
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [savingCampaign, setSavingCampaign] = useState(false);

  // Add Admin Form
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<'agency' | 'admin' | 'super_admin'>('agency');
  const [savingAdmin, setSavingAdmin] = useState(false);

  // Pixel & Tracking Settings State
  const [trackingForm, setTrackingForm] = useState<TrackingSettings>({ ...DEFAULT_TRACKING_SETTINGS });
  const [trackingLoaded, setTrackingLoaded] = useState(false);
  const [savingTracking, setSavingTracking] = useState(false);

  const showToast = (msg: string, isErr = false) => {
    if (isErr) {
      setActionError(msg);
      setActionMsg('');
      setTimeout(() => setActionError(''), 4000);
    } else {
      setActionMsg(msg);
      setActionError('');
      setTimeout(() => setActionMsg(''), 3500);
    }
  };

  // Subscribe to Bookings when modal is open and user is authorized team
  useEffect(() => {
    if (!isOpen || !authReady || !user || !isAuthorizedTeam) return;
    setBookingsLoading(true);
    const path = 'bookings';
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(100));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: CloudBooking[] = snapshot.docs.map((d) => {
          const data = d.data();
          const createdTs = data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : new Date().toISOString();
          return {
            docId: d.id,
            refId: String(data.refId || d.id),
            mode: data.mode === 'enroll' ? 'enroll' : 'trial',
            status: data.status || 'pending',
            childName: String(data.childName || ''),
            childAge: String(data.childAge || ''),
            parentName: String(data.parentName || ''),
            phone: String(data.phone || ''),
            teacherGender: String(data.teacherGender || ''),
            selectedCourse: String(data.selectedCourse || ''),
            selectedPlan: String(data.selectedPlan || ''),
            admissionFee: String(data.admissionFee || ''),
            preferredTime: String(data.preferredTime || ''),
            note: String(data.note || ''),
            paymentMethod: String(data.paymentMethod || 'none'),
            senderPhone: String(data.senderPhone || ''),
            trxId: String(data.trxId || ''),
            paidAmount: String(data.paidAmount || ''),
            utmSource: String(data.utmSource || ''),
            utmMedium: String(data.utmMedium || ''),
            utmCampaign: String(data.utmCampaign || ''),
            utmContent: String(data.utmContent || ''),
            fbclid: String(data.fbclid || ''),
            adminNote: data.adminNote ? String(data.adminNote) : '',
            verifiedByEmail: data.verifiedByEmail ? String(data.verifiedByEmail) : '',
            createdAtIso: createdTs,
          };
        });
        setBookings(list);
        setBookingsLoading(false);
      },
      (error) => {
        setBookingsLoading(false);
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
    return unsubscribe;
  }, [isOpen, authReady, user, isAuthorizedTeam]);

  // Subscribe to Campaigns
  useEffect(() => {
    if (!isOpen || !authReady || !user || !isAuthorizedTeam) return;
    const path = 'campaigns';
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(50));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: CampaignRecord[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            label: String(data.label || ''),
            source: String(data.source || ''),
            medium: String(data.medium || ''),
            campaign: String(data.campaign || ''),
            content: String(data.content || ''),
            url: String(data.url || ''),
            createdByEmail: String(data.createdByEmail || ''),
          };
        });
        setCampaigns(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
    return unsubscribe;
  }, [isOpen, authReady, user, isAuthorizedTeam]);

  // Subscribe to Admins (only admin & super_admin)
  useEffect(() => {
    if (!isOpen || !authReady || !user || !isAdminOrSuper) return;
    const path = 'admins';
    const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(50));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: AdminRecord[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            email: String(data.email || ''),
            displayName: String(data.displayName || ''),
            role:
              data.role === 'super_admin' || data.role === 'admin' || data.role === 'agency'
                ? data.role
                : 'agency',
            active: data.active !== false,
            addedByEmail: String(data.addedByEmail || ''),
          };
        });
        setAdmins(list);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
    return unsubscribe;
  }, [isOpen, authReady, user, isAdminOrSuper]);

  // Load Pixel & Tracking settings when modal opens
  useEffect(() => {
    if (!isOpen || !authReady || !user || !isAuthorizedTeam) return;
    const path = 'settings/tracking';
    getDoc(doc(db, 'settings', 'tracking'))
      .then((snap) => {
        if (snap.exists()) {
          const d = snap.data();
          const updatedTs = d.updatedAt?.toDate ? d.updatedAt.toDate().toISOString() : undefined;
          const savedPixelId = String(d.metaPixelId || '').trim();
          setTrackingForm({
            metaPixelEnabled: savedPixelId ? Boolean(d.metaPixelEnabled) : DEFAULT_TRACKING_SETTINGS.metaPixelEnabled,
            metaPixelId: savedPixelId || DEFAULT_TRACKING_SETTINGS.metaPixelId,
            gaMeasurementId: String(d.gaMeasurementId || ''),
            gtmContainerId: String(d.gtmContainerId || ''),
            trackWhatsappClicks: d.trackWhatsappClicks !== false,
            trackCourseViews: d.trackCourseViews !== false,
            updatedByEmail: d.updatedByEmail ? String(d.updatedByEmail) : undefined,
            updatedAtIso: updatedTs,
          });
        }
        setTrackingLoaded(true);
      })
      .catch((error) => {
        setTrackingLoaded(true);
        handleFirestoreError(error, OperationType.GET, path);
      });
  }, [isOpen, authReady, user, isAuthorizedTeam]);

  const handleSaveTracking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.email || !isAuthorizedTeam) return;

    const cleanPixelId = trackingForm.metaPixelId.trim();
    const cleanGaId = trackingForm.gaMeasurementId.trim().toUpperCase();
    const cleanGtmId = trackingForm.gtmContainerId.trim().toUpperCase();

    if (cleanPixelId && !META_PIXEL_REGEX.test(cleanPixelId)) {
      showToast('Meta Pixel ID শুধু ১০–২০ সংখ্যার হতে হবে (কোনো অক্ষর বা স্পেস নয়)।', true);
      return;
    }
    if (trackingForm.metaPixelEnabled && !cleanPixelId) {
      showToast('পিক্সেল চালু করতে আগে সঠিক Meta Pixel ID লিখুন।', true);
      return;
    }
    if (cleanGaId && !GA4_ID_REGEX.test(cleanGaId)) {
      showToast('GA4 Measurement ID-এর ফরম্যাট সঠিক নয় (উদাহরণ: G-XXXXXXXXXX)।', true);
      return;
    }
    if (cleanGtmId && !GTM_ID_REGEX.test(cleanGtmId)) {
      showToast('GTM Container ID-এর ফরম্যাট সঠিক নয় (উদাহরণ: GTM-XXXXXXX)।', true);
      return;
    }

    setSavingTracking(true);
    const path = 'settings/tracking';
    try {
      await setDoc(doc(db, 'settings', 'tracking'), {
        metaPixelEnabled: trackingForm.metaPixelEnabled,
        metaPixelId: cleanPixelId,
        gaMeasurementId: cleanGaId,
        gtmContainerId: cleanGtmId,
        trackWhatsappClicks: trackingForm.trackWhatsappClicks,
        trackCourseViews: trackingForm.trackCourseViews,
        updatedByEmail: user.email.trim().toLowerCase(),
        updatedAt: serverTimestamp(),
      });
      const nextSettings: TrackingSettings = {
        ...trackingForm,
        metaPixelId: cleanPixelId,
        gaMeasurementId: cleanGaId,
        gtmContainerId: cleanGtmId,
        updatedByEmail: user.email.trim().toLowerCase(),
        updatedAtIso: new Date().toISOString(),
      };
      setTrackingForm(nextSettings);
      applyTrackingSettings(nextSettings);
      showToast('পিক্সেল ও ট্র্যাকিং সেটিংস সফলভাবে সেভ ও চালু করা হয়েছে!');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    } finally {
      setSavingTracking(false);
    }
  };

  const handleTestPixel = () => {
    const ok = sendTestPixelEvent();
    if (ok) {
      showToast('টেস্ট ইভেন্ট পাঠানো হয়েছে! Meta Events Manager → Test Events-এ দেখুন।');
    } else {
      showToast('আগে সঠিক Pixel ID দিয়ে চালু ও সেভ করুন, তারপর টেস্ট ইভেন্ট পাঠান।', true);
    }
  };

  const handleSignIn = async () => {
    setAuthError('');
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError('Google লগইন সম্পন্ন হয়নি। অনুগ্রহ করে পপ-আপ চালু রেখে আবার চেষ্টা করুন।');
      console.error(err);
    } finally {
      setSigningIn(false);
    }
  };

  const updateBookingStatus = async (
    docId: string,
    status: 'pending' | 'contacted' | 'verified'
  ) => {
    if (!isAdminOrSuper || !user?.email) return;
    const path = `bookings/${docId}`;
    try {
      await updateDoc(doc(db, 'bookings', docId), {
        status,
        verifiedByEmail: user.email.trim().toLowerCase(),
        updatedAt: serverTimestamp(),
      });
      showToast('স্ট্যাটাস সফলভাবে আপডেট হয়েছে।');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const saveBookingNote = async (docId: string) => {
    if (!isAdminOrSuper || !user?.email) return;
    const noteText = (noteDrafts[docId] ?? '').trim().slice(0, 500);
    setSavingNoteId(docId);
    const path = `bookings/${docId}`;
    try {
      await updateDoc(doc(db, 'bookings', docId), {
        adminNote: noteText,
        verifiedByEmail: user.email.trim().toLowerCase(),
        updatedAt: serverTimestamp(),
      });
      showToast('অ্যাডমিন নোট সংরক্ষিত হয়েছে।');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    } finally {
      setSavingNoteId(null);
    }
  };

  const handleDeleteBooking = async (docId: string) => {
    if (!isAdminOrSuper) return;
    const path = `bookings/${docId}`;
    try {
      await deleteDoc(doc(db, 'bookings', docId));
      showToast('আবেদনটি মুছে ফেলা হয়েছে।');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const baseUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const generatedLink = buildCampaignUrl(baseUrl, source, medium, campaign, content);

  const handleCopyUrl = async (urlToCopy: string, key: string) => {
    try {
      await navigator.clipboard.writeText(urlToCopy);
      setCopiedUrl(key);
      setTimeout(() => setCopiedUrl(null), 2200);
    } catch {
      showToast('লিংক কপি করা যায়নি।', true);
    }
  };

  const handleSaveCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.email || !isAuthorizedTeam) return;
    const cleanLabel = campLabel.trim().slice(0, 120);
    const cleanSource = source.trim().toLowerCase().slice(0, 80);
    const cleanCampaign = campaign.trim().toLowerCase().slice(0, 120);
    if (!cleanLabel || !cleanSource || !cleanCampaign) {
      showToast('ক্যাম্পেইনের নাম, সোর্স ও ক্যাম্পেইন আইডি দিন।', true);
      return;
    }

    setSavingCampaign(true);
    const path = 'campaigns';
    try {
      await addDoc(collection(db, path), {
        label: cleanLabel,
        source: cleanSource,
        medium: medium.trim().toLowerCase().slice(0, 80),
        campaign: cleanCampaign,
        content: content.trim().toLowerCase().slice(0, 120),
        url: generatedLink.slice(0, 500),
        createdByUid: user.uid,
        createdByEmail: user.email.trim().toLowerCase().slice(0, 160),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast('ক্যাম্পেইন লিংক ডাটাবেসে সংরক্ষিত হয়েছে!');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    } finally {
      setSavingCampaign(false);
    }
  };

  const handleDeleteCampaign = async (id: string) => {
    const path = `campaigns/${id}`;
    try {
      await deleteDoc(doc(db, 'campaigns', id));
      showToast('ক্যাম্পেইন লিংক মুছে ফেলা হয়েছে।');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSuperAdmin || !user?.email) return;

    const cleanEmail = newAdminEmail.trim().toLowerCase();
    const cleanName = newAdminName.trim().slice(0, 100);

    if (!EMAIL_REGEX.test(cleanEmail)) {
      showToast('অনুগ্রহ করে সঠিক Gmail ঠিকানা লিখুন।', true);
      return;
    }
    if (!cleanName) {
      showToast('অ্যাডমিন বা এজেন্সির নাম লিখুন।', true);
      return;
    }
    if (cleanEmail === BOOTSTRAPPED_OWNER_EMAIL) {
      showToast('এই ইমেইলটি ইতিমধ্যেই প্রধান সুপার অ্যাডমিন হিসেবে সুরক্ষিত।', true);
      return;
    }

    setSavingAdmin(true);
    const adminId = emailToAdminId(cleanEmail);
    const path = `admins/${adminId}`;
    try {
      await setDoc(doc(db, 'admins', adminId), {
        email: cleanEmail,
        displayName: cleanName,
        role: newAdminRole,
        active: true,
        addedByEmail: user.email.trim().toLowerCase(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNewAdminEmail('');
      setNewAdminName('');
      showToast(`সফলভাবে ${cleanEmail}-কে ${ROLE_LABELS[newAdminRole]} হিসেবে যোগ করা হয়েছে!`);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleToggleAdminActive = async (record: AdminRecord) => {
    if (!isSuperAdmin || record.email.toLowerCase() === BOOTSTRAPPED_OWNER_EMAIL) return;
    const path = `admins/${record.id}`;
    try {
      await updateDoc(doc(db, 'admins', record.id), {
        active: !record.active,
        updatedAt: serverTimestamp(),
      });
      showToast(record.active ? 'অ্যাক্সেস সাময়িকভাবে বন্ধ করা হয়েছে।' : 'অ্যাক্সেস পুনরায় চালু করা হয়েছে।');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const handleChangeAdminRole = async (
    record: AdminRecord,
    nextRole: 'super_admin' | 'admin' | 'agency'
  ) => {
    if (!isSuperAdmin || record.email.toLowerCase() === BOOTSTRAPPED_OWNER_EMAIL) return;
    const path = `admins/${record.id}`;
    try {
      await updateDoc(doc(db, 'admins', record.id), {
        role: nextRole,
        updatedAt: serverTimestamp(),
      });
      showToast(`রোল পরিবর্তন করে ${ROLE_LABELS[nextRole]} করা হয়েছে।`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
  };

  const handleDeleteAdmin = async (record: AdminRecord) => {
    if (!isSuperAdmin || record.email.toLowerCase() === BOOTSTRAPPED_OWNER_EMAIL) return;
    const path = `admins/${record.id}`;
    try {
      await deleteDoc(doc(db, 'admins', record.id));
      showToast(`${record.email}-কে অ্যাডমিন তালিকা থেকে বাদ দেওয়া হয়েছে।`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const filteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bookings.filter((b) => {
      const status = b.status || 'pending';
      if (filter === 'enroll' && b.mode !== 'enroll') return false;
      if (filter === 'trial' && b.mode !== 'trial') return false;
      if (filter === 'pending' && status !== 'pending') return false;
      if (filter === 'verified' && status !== 'verified') return false;
      if (filter === 'contacted' && status !== 'contacted') return false;

      if (!q) return true;
      return (
        b.childName.toLowerCase().includes(q) ||
        b.parentName.toLowerCase().includes(q) ||
        b.phone.toLowerCase().includes(q) ||
        b.trxId.toLowerCase().includes(q) ||
        b.refId.toLowerCase().includes(q) ||
        (b.utmCampaign || '').toLowerCase().includes(q) ||
        (b.utmSource || '').toLowerCase().includes(q)
      );
    });
  }, [bookings, searchQuery, filter]);

  const stats = useMemo(() => {
    const total = bookings.length;
    const enrollCount = bookings.filter((b) => b.mode === 'enroll').length;
    const trialCount = bookings.filter((b) => b.mode === 'trial').length;
    const verifiedCount = bookings.filter((b) => b.status === 'verified').length;
    return { total, enrollCount, trialCount, verifiedCount };
  }, [bookings]);

  const campaignLeadCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const b of bookings) {
      const key = (b.utmCampaign || '').trim().toLowerCase();
      if (key) {
        map[key] = (map[key] || 0) + 1;
      }
    }
    return map;
  }, [bookings]);

  const handleExportCsv = () => {
    const rows: StoredBooking[] = filteredBookings.map((b, idx) => ({
      id: idx + 1,
      refId: b.refId,
      mode: b.mode,
      status: b.status,
      childName: b.childName,
      childAge: b.childAge,
      parentName: b.parentName,
      phone: b.phone,
      teacherGender: b.teacherGender,
      selectedCourse: b.selectedCourse,
      selectedPlan: b.selectedPlan,
      admissionFee: b.admissionFee,
      preferredTime: b.preferredTime,
      note: b.adminNote ? `${b.note || ''} [Admin: ${b.adminNote}]` : b.note,
      paymentMethod: b.paymentMethod,
      senderPhone: b.senderPhone,
      trxId: b.trxId,
      paidAmount: b.paidAmount,
      createdAt: b.createdAtIso,
      utmSource: b.utmSource,
      utmMedium: b.utmMedium,
      utmCampaign: b.utmCampaign,
      utmContent: b.utmContent,
      fbclid: b.fbclid,
    }));
    exportBookingsToCsv(rows);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/75 backdrop-blur-sm">
      <div className="bg-white rounded-3xl w-full max-w-5xl max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="px-5 sm:px-7 py-4 sm:py-5 bg-slate-900 text-white flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-lg sm:text-xl font-black font-display flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
              <span className="truncate">কুরআন শিখি — অ্যাডমিন ও এজেন্সি প্যানেল</span>
            </h3>
            {user && isAuthorizedTeam && (
              <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-300">
                <span className="truncate">{user.email}</span>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 font-bold">
                  {role !== 'none' ? ROLE_LABELS[role] : ''}
                </span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {user && (
              <button
                type="button"
                onClick={signOut}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                title="লগআউট"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">লগআউট</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label="বন্ধ করুন"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Auth Gates */}
        {!authReady || roleLoading ? (
          <div className="flex-1 flex flex-col items-center justify-center p-12 gap-3 text-slate-600">
            <Loader2 className="w-8 h-8 animate-spin text-emerald-600" />
            <p className="text-sm font-bold">নিরাপদ লগইন যাচাই করা হচ্ছে...</p>
          </div>
        ) : !user ? (
          <div className="flex-1 flex items-center justify-center p-6 sm:p-10 bg-[#F8FAF9]">
            <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 shadow-lg p-7 sm:p-8 text-center space-y-5">
              <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                <Lock className="w-8 h-8" />
              </div>
              <div className="space-y-1.5">
                <h4 className="text-2xl font-black text-slate-900 font-display">
                  অ্যাডমিন ও এজেন্সি লগইন
                </h4>
                <p className="text-sm text-slate-600 leading-relaxed">
                  শুধুমাত্র অনুমোদিত <strong>Gmail</strong> অ্যাকাউন্ট দিয়েই ভর্তি আবেদন, পেমেন্ট তথ্য ও ক্যাম্পেইন ড্যাশবোর্ডে প্রবেশ করা যাবে।
                </p>
              </div>

              {authError && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs font-bold text-red-700 flex items-center gap-2 text-left">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{authError}</span>
                </div>
              )}

              <button
                type="button"
                disabled={signingIn}
                onClick={handleSignIn}
                className="w-full py-3.5 px-5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-70 text-white font-black text-base rounded-2xl shadow-lg flex items-center justify-center gap-2.5 transition-all cursor-pointer"
              >
                {signingIn ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <ShieldCheck className="w-5 h-5" />
                )}
                <span>Google (Gmail) দিয়ে লগইন করুন</span>
              </button>

              <p className="text-xs text-slate-500 leading-relaxed">
                প্রধান অ্যাডমিন: <span className="font-mono font-bold text-slate-700">{BOOTSTRAPPED_OWNER_EMAIL}</span>
                <br />
                লগইন করার পর “অ্যাডমিন ও এজেন্সি” ট্যাব থেকে অন্যদের Gmail যুক্ত করতে পারবেন।
              </p>
            </div>
          </div>
        ) : !isAuthorizedTeam ? (
          <div className="flex-1 flex items-center justify-center p-6 sm:p-10 bg-[#F8FAF9]">
            <div className="max-w-md w-full bg-white rounded-3xl border border-amber-200 shadow-lg p-7 sm:p-8 text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
                <UserX className="w-8 h-8" />
              </div>
              <h4 className="text-xl font-black text-slate-900">
                এই অ্যাকাউন্টে অ্যাডমিন অ্যাক্সেস নেই
              </h4>
              <p className="text-sm text-slate-600 leading-relaxed">
                আপনি <strong className="font-mono text-slate-900">{user.email}</strong> দিয়ে লগইন করেছেন, কিন্তু এই Gmail ঠিকানাটি এখনো অনুমোদিত তালিকায় যুক্ত করা হয়নি।
              </p>
              <p className="text-xs text-slate-500 bg-slate-50 p-3 rounded-xl border border-slate-200">
                অনুগ্রহ করে প্রধান অ্যাডমিন (<strong>{BOOTSTRAPPED_OWNER_EMAIL}</strong>)-কে আপনার Gmail ঠিকানাটি অ্যাডমিন প্যানেলে যোগ করতে বলুন।
              </p>
              <button
                type="button"
                onClick={signOut}
                className="w-full py-3 bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold rounded-xl cursor-pointer"
              >
                অন্য Gmail দিয়ে চেষ্টা করুন
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Tabs Bar */}
            <div className="px-5 sm:px-7 pt-4 pb-2.5 bg-[#F8FAF9] border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex flex-wrap p-1 bg-white rounded-xl border border-slate-200 shadow-2xs gap-0.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('leads')}
                  className={`px-3.5 py-2 text-xs sm:text-sm font-bold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'leads'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ClipboardList className="w-4 h-4" />
                  <span>ভর্তি ও লিড ({stats.total})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('campaign')}
                  className={`px-3.5 py-2 text-xs sm:text-sm font-bold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'campaign'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Megaphone className="w-4 h-4" />
                  <span>ক্যাম্পেইন লিংক ({campaigns.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('pixel')}
                  className={`px-3.5 py-2 text-xs sm:text-sm font-bold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                    activeTab === 'pixel'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Activity className="w-4 h-4" />
                  <span>পিক্সেল ও ট্র্যাকিং</span>
                  {trackingForm.metaPixelEnabled && trackingForm.metaPixelId && (
                    <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                  )}
                </button>
                {isAdminOrSuper && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('admins')}
                    className={`px-3.5 py-2 text-xs sm:text-sm font-bold rounded-lg transition-all flex items-center gap-1.5 cursor-pointer ${
                      activeTab === 'admins'
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Users className="w-4 h-4" />
                    <span>অ্যাডমিন ও এজেন্সি</span>
                  </button>
                )}
              </div>

              {activeTab === 'leads' && bookings.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="px-4 py-2 text-xs sm:text-sm font-bold bg-slate-900 hover:bg-slate-800 text-white rounded-xl flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <Download className="w-4 h-4 text-emerald-400" />
                  <span>CSV ডাউনলোড</span>
                </button>
              )}
            </div>

            {/* Feedback Banner */}
            {(actionMsg || actionError) && (
              <div
                className={`px-5 sm:px-7 py-2.5 text-xs sm:text-sm font-bold border-b ${
                  actionError
                    ? 'bg-red-50 text-red-700 border-red-200'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-200'
                }`}
              >
                {actionError || actionMsg}
              </div>
            )}

            {/* Main Body */}
            <div className="flex-1 overflow-y-auto p-5 sm:p-7 bg-[#F8FAF9]">
              {activeTab === 'leads' && (
                <div className="space-y-5">
                  {role === 'agency' && (
                    <div className="bg-indigo-50 border border-indigo-200 rounded-xl px-4 py-2.5 text-xs sm:text-sm text-indigo-900 font-medium">
                      আপনি <strong>এজেন্সি / মার্কেটিং</strong> অ্যাকাউন্ট হিসেবে লগইন করেছেন। আপনি সব লাইভ লিড, ক্যাম্পেইন সোর্স ও CSV ডাউনলোড করতে পারবেন; তবে পেমেন্ট যাচাই ও মুছে ফেলার ক্ষমতা শুধুমাত্র একাডেমির অ্যাডমিনের কাছে সংরক্ষিত।
                    </div>
                  )}

                  {/* KPI Strip */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="bg-white p-4 rounded-2xl border border-slate-200">
                      <div className="text-xs font-bold text-slate-500">মোট লাইভ আবেদন</div>
                      <div className="text-2xl font-black text-slate-900 mt-1 tabular-nums">{stats.total}</div>
                    </div>
                    <div className="bg-white p-4 rounded-2xl border border-emerald-200">
                      <div className="text-xs font-bold text-emerald-700">ভর্তি আবেদন</div>
                      <div className="text-2xl font-black text-emerald-800 mt-1 tabular-nums">{stats.enrollCount}</div>
                    </div>
                    <div className="bg-white p-4 rounded-2xl border border-amber-200">
                      <div className="text-xs font-bold text-amber-700">ফ্রি ট্রায়াল</div>
                      <div className="text-2xl font-black text-amber-800 mt-1 tabular-nums">{stats.trialCount}</div>
                    </div>
                    <div className="bg-white p-4 rounded-2xl border border-slate-200">
                      <div className="text-xs font-bold text-slate-500">পেমেন্ট যাচাইকৃত</div>
                      <div className="text-2xl font-black text-emerald-700 mt-1 tabular-nums">{stats.verifiedCount}</div>
                    </div>
                  </div>

                  {/* Search & Filter */}
                  <div className="flex flex-col sm:flex-row gap-3">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="নাম, মোবাইল, TrxID, রেফারেন্স বা ক্যাম্পেইন দিয়ে খুঁজুন..."
                        className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-300 rounded-xl focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 outline-none"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(
                        [
                          ['all', 'সব'],
                          ['enroll', 'ভর্তি'],
                          ['trial', 'ট্রায়াল'],
                          ['pending', 'পেন্ডিং'],
                          ['contacted', 'যোগাযোগকৃত'],
                          ['verified', 'যাচাইকৃত'],
                        ] as [FilterType, string][]
                      ).map(([key, label]) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setFilter(key)}
                          className={`px-3 py-2 text-xs font-bold rounded-xl border transition-colors cursor-pointer ${
                            filter === key
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {bookingsLoading ? (
                    <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
                      <Loader2 className="w-7 h-7 animate-spin text-emerald-600 mx-auto" />
                      <p className="text-sm font-bold text-slate-600 mt-2">লাইভ আবেদন লোড হচ্ছে...</p>
                    </div>
                  ) : filteredBookings.length === 0 ? (
                    <div className="bg-white rounded-2xl border border-dashed border-slate-300 p-10 text-center space-y-2">
                      <ClipboardList className="w-10 h-10 text-slate-300 mx-auto" />
                      <p className="text-base font-bold text-slate-700">এখনো কোনো আবেদন পাওয়া যায়নি</p>
                      <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
                        যে কোনো ভিজিটর মোবাইল বা কম্পিউটার থেকে ভর্তি বা ফ্রি ট্রায়াল ফরম পূরণ করলেই তা সাথে সাথে রিয়েল-টাইমে এখানে দেখা যাবে।
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {filteredBookings.map((item) => {
                        const status = item.status || 'pending';
                        const draftValue = noteDrafts[item.docId] ?? item.adminNote ?? '';
                        return (
                          <div
                            key={item.docId}
                            className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-2xs space-y-3"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-xs font-black text-emerald-900 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-lg">
                                    {item.refId}
                                  </span>
                                  <span
                                    className={`text-xs font-bold px-2.5 py-0.5 rounded-lg ${
                                      item.mode === 'enroll'
                                        ? 'bg-emerald-600 text-white'
                                        : 'bg-amber-100 text-amber-900 border border-amber-300'
                                    }`}
                                  >
                                    {item.mode === 'enroll' ? 'ভর্তি আবেদন' : 'ফ্রি ট্রায়াল'}
                                  </span>
                                  <span
                                    className={`text-xs font-bold px-2.5 py-0.5 rounded-lg border ${
                                      status === 'verified'
                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                        : status === 'contacted'
                                        ? 'bg-blue-50 text-blue-800 border-blue-300'
                                        : 'bg-amber-50 text-amber-800 border-amber-300'
                                    }`}
                                  >
                                    {status === 'verified'
                                      ? 'যাচাইকৃত'
                                      : status === 'contacted'
                                      ? 'যোগাযোগ হয়েছে'
                                      : 'পেন্ডিং'}
                                  </span>
                                  {(item.utmSource || item.utmCampaign) && (
                                    <span className="text-xs font-bold bg-indigo-50 text-indigo-800 border border-indigo-200 px-2.5 py-0.5 rounded-lg">
                                      সোর্স: {item.utmSource || 'ad'}
                                      {item.utmCampaign ? ` / ${item.utmCampaign}` : ''}
                                    </span>
                                  )}
                                </div>
                                <h4 className="text-base sm:text-lg font-extrabold text-slate-900 mt-1.5">
                                  {item.childName} ({item.childAge}) — {item.selectedCourse}
                                </h4>
                                <p className="text-xs sm:text-sm text-slate-600">
                                  অভিভাবক: <strong>{item.parentName}</strong> · মোবাইল:{' '}
                                  <span className="font-mono font-bold text-slate-900">{item.phone}</span> ·{' '}
                                  {item.preferredTime}
                                </p>
                              </div>
                              <div className="text-right text-xs text-slate-500">
                                {new Date(item.createdAtIso).toLocaleString('bn-BD')}
                              </div>
                            </div>

                            {item.mode === 'enroll' && (
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs sm:text-sm">
                                <div>
                                  <span className="text-slate-500">মাধ্যম:</span>{' '}
                                  <strong className="text-slate-900">{item.paymentMethod}</strong>
                                </div>
                                <div>
                                  <span className="text-slate-500">প্রেরক / TrxID:</span>{' '}
                                  <strong className="font-mono text-emerald-900">
                                    {item.senderPhone} ({item.trxId})
                                  </strong>
                                </div>
                                <div>
                                  <span className="text-slate-500">পরিমাণ:</span>{' '}
                                  <strong className="text-slate-900">{item.paidAmount}</strong>
                                </div>
                              </div>
                            )}

                            {item.note && (
                              <div className="text-xs text-slate-700 bg-slate-50 px-3 py-2 rounded-lg border border-slate-100">
                                <strong>অভিভাবকের মন্তব্য:</strong> {item.note}
                              </div>
                            )}

                            {isAdminOrSuper && (
                              <div className="space-y-2.5 pt-1 border-t border-slate-100">
                                <div className="flex flex-col sm:flex-row gap-2">
                                  <input
                                    type="text"
                                    value={draftValue}
                                    onChange={(e) =>
                                      setNoteDrafts((prev) => ({
                                        ...prev,
                                        [item.docId]: e.target.value,
                                      }))
                                    }
                                    placeholder="অ্যাডমিন নোট লিখুন (যেমন: পেমেন্ট চেক করা হয়েছে, রাত ৮টায় ক্লাস)"
                                    className="flex-1 px-3 py-1.5 text-xs sm:text-sm border border-slate-200 rounded-lg focus:border-emerald-600 outline-none"
                                  />
                                  <button
                                    type="button"
                                    disabled={savingNoteId === item.docId}
                                    onClick={() => saveBookingNote(item.docId)}
                                    className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-xs font-bold rounded-lg inline-flex items-center justify-center gap-1 cursor-pointer shrink-0"
                                  >
                                    <Save className="w-3.5 h-3.5" />
                                    <span>নোট সেভ</span>
                                  </button>
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => updateBookingStatus(item.docId, 'pending')}
                                      className={`px-3 py-1.5 text-xs font-bold rounded-lg border flex items-center gap-1 cursor-pointer ${
                                        status === 'pending'
                                          ? 'bg-amber-500 text-white border-amber-500'
                                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                      }`}
                                    >
                                      <Clock className="w-3.5 h-3.5" />
                                      <span>পেন্ডিং</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => updateBookingStatus(item.docId, 'contacted')}
                                      className={`px-3 py-1.5 text-xs font-bold rounded-lg border flex items-center gap-1 cursor-pointer ${
                                        status === 'contacted'
                                          ? 'bg-blue-600 text-white border-blue-600'
                                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                      }`}
                                    >
                                      <PhoneCall className="w-3.5 h-3.5" />
                                      <span>যোগাযোগ হয়েছে</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => updateBookingStatus(item.docId, 'verified')}
                                      className={`px-3 py-1.5 text-xs font-bold rounded-lg border flex items-center gap-1 cursor-pointer ${
                                        status === 'verified'
                                          ? 'bg-emerald-600 text-white border-emerald-600'
                                          : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                                      }`}
                                    >
                                      <CheckCircle2 className="w-3.5 h-3.5" />
                                      <span>যাচাইকৃত</span>
                                    </button>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => handleDeleteBooking(item.docId)}
                                    className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                                    title="মুছে ফেলুন"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'campaign' && (
                <div className="space-y-6 max-w-3xl mx-auto">
                  <form
                    onSubmit={handleSaveCampaign}
                    className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4 shadow-2xs"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                        <Link2 className="w-5 h-5" />
                      </div>
                      <div>
                        <h4 className="text-base sm:text-lg font-extrabold text-slate-900">
                          নতুন ক্যাম্পেইন ট্র্যাকিং লিংক তৈরি ও সংরক্ষণ
                        </h4>
                        <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                          এজেন্সির ফেসবুক বা ইউটিউব বিজ্ঞাপনে এই লিংক ব্যবহার করলে প্রতিটি ভর্তির সাথে ক্যাম্পেইনের নাম অটো যুক্ত হবে।
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          ক্যাম্পেইনের শিরোনাম
                        </label>
                        <input
                          type="text"
                          value={campLabel}
                          onChange={(e) => setCampLabel(e.target.value)}
                          placeholder="যেমন: রমজান ফেসবুক ভিডিও অ্যাড"
                          className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:border-emerald-600 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          প্ল্যাটফর্ম (utm_source)
                        </label>
                        <input
                          type="text"
                          value={source}
                          onChange={(e) => setSource(e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:border-emerald-600 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          মাধ্যম (utm_medium)
                        </label>
                        <input
                          type="text"
                          value={medium}
                          onChange={(e) => setMedium(e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:border-emerald-600 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          ক্যাম্পেইন আইডি (utm_campaign)
                        </label>
                        <input
                          type="text"
                          value={campaign}
                          onChange={(e) => setCampaign(e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:border-emerald-600 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          অ্যাড কন্টেন্ট (utm_content)
                        </label>
                        <input
                          type="text"
                          value={content}
                          onChange={(e) => setContent(e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:border-emerald-600 outline-none"
                        />
                      </div>
                    </div>

                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-2.5">
                      <div className="text-xs font-bold text-emerald-900">প্রস্তুতকৃত লিংক:</div>
                      <div className="bg-white border border-emerald-200 rounded-lg px-3 py-2 font-mono text-xs text-slate-800 break-all">
                        {generatedLink}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleCopyUrl(generatedLink, 'builder')}
                          className="px-4 py-2 bg-white border border-emerald-400 hover:bg-emerald-50 text-emerald-900 text-xs sm:text-sm font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {copiedUrl === 'builder' ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                          <span>{copiedUrl === 'builder' ? 'কপি হয়েছে!' : 'লিংক কপি করুন'}</span>
                        </button>
                        <button
                          type="submit"
                          disabled={savingCampaign}
                          className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold rounded-xl inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          {savingCampaign ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                          <span>সংরক্ষণ করুন</span>
                        </button>
                      </div>
                    </div>
                  </form>

                  {/* Saved Campaigns */}
                  <div className="space-y-2.5">
                    <h5 className="text-sm font-extrabold text-slate-800">সংরক্ষিত ক্যাম্পেইন লিংকসমূহ</h5>
                    {campaigns.length === 0 ? (
                      <p className="text-xs text-slate-500 bg-white border border-dashed border-slate-300 rounded-xl p-5 text-center">
                        এখনো কোনো ক্যাম্পেইন লিংক সংরক্ষণ করা হয়নি।
                      </p>
                    ) : (
                      campaigns.map((c) => {
                        const leadCount = campaignLeadCounts[c.campaign.toLowerCase()] || 0;
                        return (
                          <div
                            key={c.id}
                            className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-extrabold text-sm text-slate-900">{c.label}</span>
                                <span className="text-xs font-bold bg-indigo-50 text-indigo-800 border border-indigo-200 px-2 py-0.5 rounded-lg">
                                  লিড এসেছে: {leadCount} টি
                                </span>
                              </div>
                              <div className="font-mono text-xs text-slate-600 truncate">{c.url}</div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleCopyUrl(c.url, c.id)}
                                className="px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 text-xs font-bold rounded-lg inline-flex items-center gap-1 cursor-pointer"
                              >
                                {copiedUrl === c.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                                <span>{copiedUrl === c.id ? 'কপি' : 'কপি'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteCampaign(c.id)}
                                className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                                title="মুছে ফেলুন"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'admins' && isAdminOrSuper && (
                <div className="space-y-6 max-w-3xl mx-auto">
                  {isSuperAdmin && (
                    <form
                      onSubmit={handleAddAdmin}
                      className="bg-white rounded-2xl border-2 border-emerald-200 p-5 sm:p-6 space-y-4 shadow-2xs"
                    >
                      <div className="flex items-start gap-3">
                        <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                          <Plus className="w-5 h-5" />
                        </div>
                        <div>
                          <h4 className="text-base sm:text-lg font-extrabold text-slate-900">
                            নতুন অ্যাডমিন বা এজেন্সি যোগ করুন
                          </h4>
                          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                            এখানে যে Gmail ঠিকানা দেবেন, তিনি সেই Gmail দিয়ে লগইন করেই ড্যাশবোর্ড ব্যবহার করতে পারবেন।
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            Gmail ঠিকানা *
                          </label>
                          <input
                            type="email"
                            required
                            value={newAdminEmail}
                            onChange={(e) => setNewAdminEmail(e.target.value)}
                            placeholder="agency@gmail.com"
                            className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:border-emerald-600 outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            ব্যক্তি বা এজেন্সির নাম *
                          </label>
                          <input
                            type="text"
                            required
                            value={newAdminName}
                            onChange={(e) => setNewAdminName(e.target.value)}
                            placeholder="যেমন: ডিজিটাল মার্কেটিং এজেন্সি"
                            className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:border-emerald-600 outline-none"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-bold text-slate-700 mb-1">
                            অনুমতির ধরন (রোল)
                          </label>
                          <select
                            value={newAdminRole}
                            onChange={(e) =>
                              setNewAdminRole(e.target.value as 'agency' | 'admin' | 'super_admin')
                            }
                            className="w-full px-3.5 py-2.5 text-sm font-bold bg-white border border-slate-300 rounded-xl focus:border-emerald-600 outline-none"
                          >
                            <option value="agency">
                              এজেন্সি / মার্কেটিং (লিড দেখবে, CSV নেবে ও ক্যাম্পেইন লিংক তৈরি করবে)
                            </option>
                            <option value="admin">
                              অ্যাডমিন (লিড দেখবে, পেমেন্ট যাচাই করবে ও নোট আপডেট করবে)
                            </option>
                            <option value="super_admin">
                              সুপার অ্যাডমিন (সব ক্ষমতা + অন্যদের অ্যাডমিন বানাতে পারবে)
                            </option>
                          </select>
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={savingAdmin}
                        className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-black rounded-xl inline-flex items-center gap-2 cursor-pointer"
                      >
                        {savingAdmin ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserCheck className="w-4 h-4" />}
                        <span>অ্যাডমিন / এজেন্সি হিসেবে যোগ করুন</span>
                      </button>
                    </form>
                  )}

                  {/* Admins List */}
                  <div className="space-y-3">
                    <h5 className="text-sm font-extrabold text-slate-800">বর্তমান অনুমোদিত টিম সদস্যরা</h5>

                    {/* Protected Bootstrapped Owner */}
                    <div className="bg-amber-50/70 rounded-2xl border border-amber-200 p-4 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-extrabold text-sm text-slate-900">প্রধান মালিক (Owner)</span>
                          <span className="text-xs font-bold px-2.5 py-0.5 rounded-full border bg-amber-100 text-amber-900 border-amber-300">
                            সুপার অ্যাডমিন (সুরক্ষিত)
                          </span>
                        </div>
                        <div className="font-mono text-xs text-slate-700 mt-0.5">
                          {BOOTSTRAPPED_OWNER_EMAIL}
                        </div>
                      </div>
                      <span className="text-xs font-bold text-emerald-700 bg-emerald-100 px-3 py-1 rounded-full">
                        সক্রিয়
                      </span>
                    </div>

                    {admins.length === 0 ? (
                      <p className="text-xs text-slate-500 bg-white border border-dashed border-slate-300 rounded-xl p-5 text-center">
                        এখনো অতিরিক্ত কোনো অ্যাডমিন বা এজেন্সি যোগ করা হয়নি। উপরের ফরম থেকে এজেন্সির Gmail যোগ করুন।
                      </p>
                    ) : (
                      admins.map((member) => {
                        const isOwner = member.email.toLowerCase() === BOOTSTRAPPED_OWNER_EMAIL;
                        if (isOwner) return null;
                        return (
                          <div
                            key={member.id}
                            className={`bg-white rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                              member.active ? 'border-slate-200' : 'border-slate-200 opacity-65'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-extrabold text-sm text-slate-900">
                                  {member.displayName}
                                </span>
                                <span
                                  className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${ROLE_BADGE_CLASSES[member.role]}`}
                                >
                                  {ROLE_LABELS[member.role]}
                                </span>
                                {!member.active && (
                                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200">
                                    বন্ধ
                                  </span>
                                )}
                              </div>
                              <div className="font-mono text-xs text-slate-600 mt-0.5">
                                {member.email}
                              </div>
                            </div>

                            {isSuperAdmin && (
                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <select
                                  value={member.role}
                                  onChange={(e) =>
                                    handleChangeAdminRole(
                                      member,
                                      e.target.value as 'agency' | 'admin' | 'super_admin'
                                    )
                                  }
                                  className="px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg bg-white"
                                >
                                  <option value="agency">এজেন্সি</option>
                                  <option value="admin">অ্যাডমিন</option>
                                  <option value="super_admin">সুপার অ্যাডমিন</option>
                                </select>
                                <button
                                  type="button"
                                  onClick={() => handleToggleAdminActive(member)}
                                  className={`px-3 py-1.5 text-xs font-bold rounded-lg border cursor-pointer ${
                                    member.active
                                      ? 'border-amber-300 text-amber-800 hover:bg-amber-50'
                                      : 'border-emerald-300 text-emerald-800 hover:bg-emerald-50'
                                  }`}
                                >
                                  {member.active ? 'বন্ধ করুন' : 'চালু করুন'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteAdmin(member)}
                                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                                  title="তালিকা থেকে বাদ দিন"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'pixel' && (
                <div className="space-y-6 max-w-3xl mx-auto">
                  <form
                    onSubmit={handleSaveTracking}
                    className="bg-white rounded-2xl border-2 border-emerald-200 p-5 sm:p-6 space-y-5 shadow-2xs"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                          <Activity className="w-5 h-5" />
                        </div>
                        <div>
                          <h4 className="text-base sm:text-lg font-extrabold text-slate-900">
                            Meta (Facebook) Pixel ও অ্যানালিটিক্স সেটিংস
                          </h4>
                          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                            এখানে Pixel ID বসিয়ে সেভ করলেই কোনো কোড বদলানো ছাড়াই পুরো ওয়েবসাইটে স্বয়ংক্রিয়ভাবে ট্র্যাকিং চালু হয়ে যাবে।
                          </p>
                        </div>
                      </div>
                      <span
                        className={`text-xs font-extrabold px-3 py-1 rounded-full border ${
                          trackingForm.metaPixelEnabled && trackingForm.metaPixelId
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        }`}
                      >
                        {trackingForm.metaPixelEnabled && trackingForm.metaPixelId
                          ? 'পিক্সেল সক্রিয়'
                          : 'বন্ধ আছে'}
                      </span>
                    </div>

                    {!trackingLoaded ? (
                      <div className="py-6 text-center text-sm text-slate-500">
                        <Loader2 className="w-5 h-5 animate-spin inline mr-2 text-emerald-600" />
                        সেটিংস লোড হচ্ছে...
                      </div>
                    ) : (
                      <>
                        {/* Enable Toggle */}
                        <label className="flex items-center justify-between gap-4 p-4 rounded-xl bg-[#F8FAF9] border border-slate-200 cursor-pointer">
                          <div>
                            <div className="text-sm font-extrabold text-slate-900">
                              Meta (Facebook) Pixel চালু করুন
                            </div>
                            <div className="text-xs text-slate-600">
                              চালু থাকলে প্রতিটি ভিজিটর ও কনভার্সন ইভেন্ট আপনার Facebook Events Manager-এ যাবে।
                            </div>
                          </div>
                          <input
                            type="checkbox"
                            checked={trackingForm.metaPixelEnabled}
                            onChange={(e) =>
                              setTrackingForm((prev) => ({
                                ...prev,
                                metaPixelEnabled: e.target.checked,
                              }))
                            }
                            className="w-5 h-5 accent-emerald-600 cursor-pointer shrink-0"
                          />
                        </label>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="sm:col-span-2">
                            <label className="block text-xs font-bold text-slate-800 mb-1">
                              Meta (Facebook) Pixel ID / Dataset ID *
                            </label>
                            <input
                              type="text"
                              inputMode="numeric"
                              value={trackingForm.metaPixelId}
                              onChange={(e) =>
                                setTrackingForm((prev) => ({
                                  ...prev,
                                  metaPixelId: e.target.value.replace(/[^0-9]/g, '').slice(0, 24),
                                }))
                              }
                              placeholder="যেমন: 1234567890123456"
                              className="w-full px-3.5 py-2.5 text-sm font-mono font-bold border border-slate-300 rounded-xl focus:border-emerald-600 focus:ring-2 focus:ring-emerald-100 outline-none"
                            />
                            <p className="text-[11px] text-slate-500 mt-1">
                              Meta Events Manager → Data Sources থেকে শুধু সংখ্যার ID-টি কপি করে এখানে বসান।
                            </p>
                          </div>

                          <div>
                            <label className="block text-xs font-bold text-slate-800 mb-1">
                              Google Analytics 4 ID (ঐচ্ছিক)
                            </label>
                            <input
                              type="text"
                              value={trackingForm.gaMeasurementId}
                              onChange={(e) =>
                                setTrackingForm((prev) => ({
                                  ...prev,
                                  gaMeasurementId: e.target.value.trim().toUpperCase().slice(0, 24),
                                }))
                              }
                              placeholder="যেমন: G-ABC123DEF4"
                              className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-xl focus:border-emerald-600 outline-none"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-bold text-slate-800 mb-1">
                              Google Tag Manager ID (ঐচ্ছিক)
                            </label>
                            <input
                              type="text"
                              value={trackingForm.gtmContainerId}
                              onChange={(e) =>
                                setTrackingForm((prev) => ({
                                  ...prev,
                                  gtmContainerId: e.target.value.trim().toUpperCase().slice(0, 24),
                                }))
                              }
                              placeholder="যেমন: GTM-XXXXXXX"
                              className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-xl focus:border-emerald-600 outline-none"
                            />
                          </div>
                        </div>

                        {/* Optional event toggles */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                          <label className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 bg-white cursor-pointer text-xs font-bold text-slate-800">
                            <input
                              type="checkbox"
                              checked={trackingForm.trackWhatsappClicks}
                              onChange={(e) =>
                                setTrackingForm((prev) => ({
                                  ...prev,
                                  trackWhatsappClicks: e.target.checked,
                                }))
                              }
                              className="w-4 h-4 accent-emerald-600"
                            />
                            <span>WhatsApp ক্লিক ট্র্যাক করুন (Contact)</span>
                          </label>
                          <label className="flex items-center gap-2.5 p-3 rounded-xl border border-slate-200 bg-white cursor-pointer text-xs font-bold text-slate-800">
                            <input
                              type="checkbox"
                              checked={trackingForm.trackCourseViews}
                              onChange={(e) =>
                                setTrackingForm((prev) => ({
                                  ...prev,
                                  trackCourseViews: e.target.checked,
                                }))
                              }
                              className="w-4 h-4 accent-emerald-600"
                            />
                            <span>কোর্স নির্বাচন ট্র্যাক করুন (ViewContent)</span>
                          </label>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 pt-2">
                          <button
                            type="submit"
                            disabled={savingTracking}
                            className="px-6 py-3 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-black rounded-xl inline-flex items-center gap-2 cursor-pointer shadow-sm"
                          >
                            {savingTracking ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Save className="w-4 h-4" />
                            )}
                            <span>সেটিংস সেভ ও চালু করুন</span>
                          </button>

                          <button
                            type="button"
                            onClick={handleTestPixel}
                            className="px-5 py-3 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-sm font-bold rounded-xl inline-flex items-center gap-2 cursor-pointer"
                          >
                            <Zap className="w-4 h-4 text-amber-500" />
                            <span>টেস্ট ইভেন্ট পাঠান</span>
                          </button>
                        </div>

                        {trackingForm.updatedByEmail && (
                          <div className="text-xs text-slate-500 pt-2 border-t border-slate-100">
                            সর্বশেষ আপডেট: <strong className="font-mono">{trackingForm.updatedByEmail}</strong>
                            {trackingForm.updatedAtIso
                              ? ` · ${new Date(trackingForm.updatedAtIso).toLocaleString('bn-BD')}`
                              : ''}
                          </div>
                        )}
                      </>
                    )}
                  </form>

                  {/* Auto-tracked Events Overview */}
                  <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3">
                    <h5 className="text-sm font-extrabold text-slate-900">
                      যে ইভেন্টগুলো স্বয়ংক্রিয়ভাবে ট্র্যাক হবে:
                    </h5>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <span className="font-mono font-black text-emerald-800">PageView</span>
                        <p className="text-slate-600 mt-0.5">যেকোনো ভিজিটর ওয়েবসাইটে ঢুকলেই।</p>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <span className="font-mono font-black text-emerald-800">ViewContent</span>
                        <p className="text-slate-600 mt-0.5">যখন কেউ কোনো কোর্স বেছে নেয়।</p>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <span className="font-mono font-black text-emerald-800">InitiateCheckout</span>
                        <p className="text-slate-600 mt-0.5">ভর্তি ফরম ও পেমেন্ট উইন্ডো খুললে।</p>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <span className="font-mono font-black text-emerald-800">Lead</span>
                        <p className="text-slate-600 mt-0.5">ফ্রি ট্রায়াল ক্লাস ফরম সাবমিট করলে।</p>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <span className="font-mono font-black text-emerald-800">Purchase + CompleteRegistration</span>
                        <p className="text-slate-600 mt-0.5">ভর্তি ফি (৳৩০০ বা সম্পূর্ণ প্যাকেজ) সাবমিট করলে BDT ভ্যালুসহ।</p>
                      </div>
                      <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                        <span className="font-mono font-black text-emerald-800">Contact</span>
                        <p className="text-slate-600 mt-0.5">WhatsApp বাটনে ক্লিক করলে।</p>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
};
