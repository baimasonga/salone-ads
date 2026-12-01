import React, { useState, useEffect, useRef } from 'react';
import JSZip from 'jszip';
import { toPng } from 'html-to-image';
import { Link } from 'react-router-dom';
import type { AdvertFormat, AdvertTheme } from './AdvertCreative';
import { resolveDelegatedWorkspaceRoute } from './WorkspaceRouteResolver';
import { SubscriberAdvertisingWorkspace } from './SubscriberAdvertisingWorkspace';
import { AdminAdvertisingRequestQueue } from './AdminAdvertisingRequestQueue';
import { AdminAdvertCreativeEditor } from './AdminAdvertCreativeEditor';
import { useProcurementOverview } from '../modules/procurement/useProcurementOverview';
import { useTenderWorkspace } from '../modules/procurement/useTenderWorkspace';
import { TenderCreationForm } from '../modules/procurement/TenderCreationForm';
import { TenderManagementPanel } from '../modules/procurement/TenderManagementPanel';
import {
  BarChart2, Award, ShieldAlert, Search, Download, AlertCircle, Eye,
  FileSearch, ExternalLink, Sparkle, Trophy, Landmark, Megaphone, X,
  ArrowRight, MapPin,
} from 'lucide-react';
import type { Campaign, Organization } from '../types';
import {
  enableBuyerMode,
  fetchSectors,
  TaxonomyOption,
} from '../lib/procurement/opportunityApi';
import {
  enableSupplierMode,
  fetchSupplierProfile,
  saveSupplierProfile,
  submitVerificationRequest,
  fetchMyVerificationRequests,
  fetchVerificationQueue,
  approveVerification,
  rejectVerification,
  SupplierProfile,
  VerificationRequest,
  VerificationQueueItem,
} from '../lib/procurement/supplierVerificationApi';
import {
  fetchTeamMembers,
  fetchTeamMemberLimit,
  inviteTeamMember,
  removeTeamMember,
  TeamMember,
  submitAdvertisementRequest,
  fetchMyAdvertisements,
  fetchAllAdvertisementRequests,
  updateAdvertisementReport,
  AdvertisementRequest,
  AdvertisementCategory,
  fetchAllAdverts,
  createAdvert,
  updateAdvert,
  deleteAdvert,
  uploadAdvertCreative,
  uploadAdvertImage,
  fetchAdvertAnalyticsSummary,
  AdvertAnalyticsSummary,
  fetchAllCampaigns as fetchAllAdCampaigns,
  AdCampaign,
  aiPolishAdvertCopy,
  Advert,
} from '../lib/procurementApi';
import {
  fetchAdminAnalytics,
  fetchProcurementSearchInsights,
  type AdminAnalyticsSummary,
  type ProcurementSearchInsights,
} from '../lib/procurement/insightsApi';
import { hasFeature } from '../lib/procurement/entitlementAssistApi';
import {
  fetchPipeline,
  addToPipeline,
  updatePipelineRecord,
  removeFromPipeline,
  fetchSupplierSectorIds,
  setSupplierSectorIds,
  fetchRecommendedOpportunities,
  type PipelineRecord,
  type PipelineStage,
  type TenderRecommendation,
} from '../lib/procurement/bidPipelineApi';
import type { SubscriberAccessSummary } from './SubscriberOverview';
import type { PlatformStaffRole } from '../lib/platformStaffApi';

const AdminAdvertPublisherPanel = React.lazy(() =>
  import('./AdminAdvertPublisherPanel').then((module) => ({ default: module.AdminAdvertPublisherPanel })),
);
const BusinessDirectoryWorkspace = React.lazy(() =>
  import('../modules/marketing/BusinessDirectoryWorkspace').then((module) => ({ default: module.BusinessDirectoryWorkspace })),
);

interface WorkspacesProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  activeOrg: Organization;
  setActiveOrg: (organization: Organization) => void;
  subscriberAccess: SubscriberAccessSummary | null;
  currentUserId: string;
  isPlatformAdmin: boolean;
  isPlatformResearcher: boolean;
  platformStaffRole: PlatformStaffRole | null;
  campaigns: Campaign[];
}

export function Workspaces({
  activeTab,
  setActiveTab,
  activeOrg,
  setActiveOrg,
  subscriberAccess,
  currentUserId,
  isPlatformAdmin,
  isPlatformResearcher,
  platformStaffRole,
  campaigns,
}: WorkspacesProps) {

  // --- Team Members ---
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const [teamLimit, setTeamLimit] = useState<number | null>(null);
  const [teamEmail, setTeamEmail] = useState('');
  const [teamRole, setTeamRole] = useState<'admin' | 'member'>('member');
  const [teamFeedback, setTeamFeedback] = useState('');
  const [teamInviting, setTeamInviting] = useState(false);

  useEffect(() => {
    if (activeTab !== 'team') return;
    setTeamLoading(true);
    Promise.all([fetchTeamMembers(activeOrg.id), fetchTeamMemberLimit(activeOrg.id)])
      .then(([members, limit]) => {
        setTeamMembers(members);
        setTeamLimit(limit);
      })
      .catch((err: any) => setTeamFeedback(`Error: ${err.message || 'Could not load team.'}`))
      .finally(() => setTeamLoading(false));
  }, [activeTab, activeOrg.id]);

  const handleInviteTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamEmail) return;
    setTeamInviting(true);
    try {
      await inviteTeamMember(activeOrg.id, teamEmail, teamRole);
      const [members, limit] = await Promise.all([fetchTeamMembers(activeOrg.id), fetchTeamMemberLimit(activeOrg.id)]);
      setTeamMembers(members);
      setTeamLimit(limit);
      setTeamEmail('');
      setTeamFeedback('Team member added.');
    } catch (err: any) {
      setTeamFeedback(`Error: ${err.message || 'Could not invite team member.'}`);
    } finally {
      setTeamInviting(false);
      setTimeout(() => setTeamFeedback(''), 5000);
    }
  };

  const handleRemoveTeamMember = async (userId: string) => {
    if (!confirm('Remove this team member?')) return;
    const previous = teamMembers;
    setTeamMembers(teamMembers.filter((m) => m.userId !== userId));
    try {
      await removeTeamMember(activeOrg.id, userId);
    } catch (err: any) {
      setTeamMembers(previous);
      setTeamFeedback(`Error: ${err.message || 'Could not remove team member.'}`);
    }
  };

  // --- Tenders (Procurement) States ---
  const [enablingBuyer, setEnablingBuyer] = useState(false);
  const {
    opportunities: myOpportunities,
    setOpportunities: setMyOpportunities,
    loading: tendersLoading,
    feedback: tendersFeedback,
    setFeedback: setTendersFeedback,
    sectors: tenderSectors,
    countries: tenderCountries,
    districts: tenderDistricts,
    currencies: tenderCurrencies,
    opportunityTypes: tenderTypes,
    countryId: tenderCountryId,
    setCountryId: setTenderCountryId,
    districtId: tenderDistrictId,
    setDistrictId: setTenderDistrictId,
    canPublish: canPublishTenders,
    canViewDetails: canViewTenderDetails,
    savedSearches: viewerSavedSearches,
    removeSavedSearch: handleDeleteViewerSavedSearch,
  } = useTenderWorkspace({
    organizationId: activeOrg.id,
    enabled: activeTab === 'tenders',
  });

  const procurementOverview = useProcurementOverview({
    organizationId: activeOrg.id,
    enabled: activeTab === 'overview' && !isPlatformAdmin && activeOrg.subscriberType !== 'advertiser',
  });

  const handleEnableBuyerMode = async () => {
    setEnablingBuyer(true);
    try {
      const activated = await enableBuyerMode(activeOrg.id);
      if (activated) {
        window.location.reload();
      } else {
        setTendersFeedback('Publishing tenders requires a Publisher subscription. Upgrade your plan from Billing Invoices to enable it.');
        setEnablingBuyer(false);
      }
    } catch (err: any) {
      setTendersFeedback(`Error: ${err.message || 'Could not enable buyer mode.'}`);
      setEnablingBuyer(false);
    }
  };

  // --- Supplier Profile States ---
  const EMPTY_SUPPLIER: SupplierProfile = {
    tradingName: '', registrationNumber: '', taxIdentificationNumber: '', description: '',
    website: '', yearEstablished: null, employeeCount: '', geographicCoverage: '', certifications: '', majorClients: '',
  };
  const [supplierProfile, setSupplierProfile] = useState<SupplierProfile>(EMPTY_SUPPLIER);
  const [supplierLoading, setSupplierLoading] = useState(false);
  const [supplierSaving, setSupplierSaving] = useState(false);
  const [supplierFeedback, setSupplierFeedback] = useState('');
  const [enablingSupplier, setEnablingSupplier] = useState(false);
  const [myVerifications, setMyVerifications] = useState<VerificationRequest[]>([]);

  useEffect(() => {
    if (activeTab !== 'supplier-profile' || !activeOrg.isSupplier) return;
    setSupplierLoading(true);
    Promise.all([fetchSupplierProfile(activeOrg.id), fetchMyVerificationRequests(activeOrg.id)])
      .then(([profile, verifications]) => {
        setSupplierProfile(profile);
        setMyVerifications(verifications);
      })
      .catch((err: any) => setSupplierFeedback(`Error: ${err.message || 'Could not load supplier profile.'}`))
      .finally(() => setSupplierLoading(false));
  }, [activeTab, activeOrg.isSupplier, activeOrg.id]);

  const handleEnableSupplierMode = async () => {
    setEnablingSupplier(true);
    try {
      await enableSupplierMode(activeOrg.id);
      window.location.reload();
    } catch (err: any) {
      setSupplierFeedback(`Error: ${err.message || 'Could not enable supplier mode.'}`);
      setEnablingSupplier(false);
    }
  };

  const handleSaveSupplierProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSupplierSaving(true);
    try {
      await saveSupplierProfile(activeOrg.id, supplierProfile);
      setSupplierFeedback('Supplier profile saved.');
    } catch (err: any) {
      setSupplierFeedback(`Error: ${err.message || 'Could not save supplier profile.'}`);
    } finally {
      setSupplierSaving(false);
      setTimeout(() => setSupplierFeedback(''), 4000);
    }
  };

  const handleSubmitVerification = async () => {
    const notes = prompt('Anything you want the reviewer to know? (optional)') || '';
    try {
      await submitVerificationRequest(activeOrg.id, 'supplier', notes);
      setMyVerifications(await fetchMyVerificationRequests(activeOrg.id));
      setSupplierFeedback('Verification request submitted.');
    } catch (err: any) {
      setSupplierFeedback(`Error: ${err.message || 'Could not submit verification request.'}`);
    } finally {
      setTimeout(() => setSupplierFeedback(''), 4000);
    }
  };

  // --- Admin Verification Queue States ---
  const [verificationQueue, setVerificationQueue] = useState<VerificationQueueItem[]>([]);
  const [verificationQueueLoading, setVerificationQueueLoading] = useState(false);
  const [verificationFeedback, setVerificationFeedback] = useState('');

  useEffect(() => {
    if (activeTab !== 'admin-verification' || !isPlatformAdmin) return;
    setVerificationQueueLoading(true);
    fetchVerificationQueue()
      .then(setVerificationQueue)
      .catch((err: any) => setVerificationFeedback(`Error: ${err.message || 'Could not load verification queue.'}`))
      .finally(() => setVerificationQueueLoading(false));
  }, [activeTab, isPlatformAdmin]);

  const handleApproveVerification = async (item: VerificationQueueItem) => {
    const previous = verificationQueue;
    setVerificationQueue(verificationQueue.filter((v) => v.id !== item.id));
    try {
      await approveVerification(item.id, item.orgId, item.requestType as 'supplier' | 'buyer');
    } catch (err: any) {
      setVerificationQueue(previous);
      setVerificationFeedback(`Error: ${err.message || 'Could not approve verification.'}`);
    }
  };

  const handleRejectVerification = async (id: string) => {
    const note = prompt('Reason for rejecting this verification request:');
    if (!note) return;
    const previous = verificationQueue;
    setVerificationQueue(verificationQueue.filter((v) => v.id !== id));
    try {
      await rejectVerification(id, note);
    } catch (err: any) {
      setVerificationQueue(previous);
      setVerificationFeedback(`Error: ${err.message || 'Could not reject verification.'}`);
    }
  };

  // --- Advertiser subscriber: "My Adverts" + admin fulfillment queue ---
  const [canAdvertise, setCanAdvertise] = useState(false);
  const [myAdvertisements, setMyAdvertisements] = useState<AdvertisementRequest[]>([]);
  const [allAdvertisements, setAllAdvertisements] = useState<AdvertisementRequest[]>([]);
  const [advertisementsLoading, setAdvertisementsLoading] = useState(false);
  const [advertisementFeedback, setAdvertisementFeedback] = useState('');
  const [adCategory, setAdCategory] = useState<AdvertisementCategory>('business');
  const [adSubject, setAdSubject] = useState('');
  const [adDescription, setAdDescription] = useState('');
  const [adMediaUrl, setAdMediaUrl] = useState('');
  const [adUploading, setAdUploading] = useState(false);

  const handleUploadRequestPhoto = async (file: File | undefined) => {
    if (!file) return;
    setAdUploading(true);
    try {
      setAdMediaUrl(await uploadAdvertImage(file, 'photo'));
    } catch (err: any) {
      setAdvertisementFeedback(`Error: ${err?.message || 'Upload failed.'}`);
    } finally {
      setAdUploading(false);
    }
  };
  const [adSubmitting, setAdSubmitting] = useState(false);

  // Admin: published adverts shown on the public site (Hyderra is the source
  // of truth; the social post links back).
  const [publishedAdverts, setPublishedAdverts] = useState<Advert[]>([]);
  const [advAnalytics, setAdvAnalytics] = useState<AdvertAnalyticsSummary | null>(null);
  const [adCampaigns, setAdCampaigns] = useState<AdCampaign[]>([]);
  const [advCampaignId, setAdvCampaignId] = useState<string>(''); // publish-form assignment
  const [advEditingId, setAdvEditingId] = useState<string | null>(null); // editing an existing advert
  const [advRequestId, setAdvRequestId] = useState<string | null>(null); // publishing from a request
  const [advOrgId, setAdvOrgId] = useState<string | null>(null);

  // Load a subscriber advert request into the publisher form for review + publish.
  const loadRequestIntoPublisher = (req: AdvertisementRequest) => {
    setAdvEditingId(null);
    setAdvRequestId(req.id);
    setAdvOrgId(req.orgId);
    setAdvForm({
      title: req.subject, category: req.category, businessName: req.orgName || '',
      summary: req.description.length > 140 ? `${req.description.slice(0, 137)}…` : req.description,
      content: req.description, mediaUrl: req.mediaUrl || '', socialPlatform: 'Facebook',
      socialUrl: '', creativeUrl: '', accentColor: '#5d4ee0', logoUrl: '',
    });
    setAdvCampaignId('');
    setAdvertisementFeedback('Loaded into the publisher below — review and Publish.');
    document.getElementById('advert-publisher')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Load a published advert into the form to edit it.
  const loadAdvertForEdit = (adv: Advert) => {
    setAdvRequestId(null);
    setAdvOrgId(null);
    setAdvEditingId(adv.id);
    setAdvForm({
      title: adv.title, category: adv.category, businessName: adv.businessName,
      summary: adv.summary || '', content: adv.content, mediaUrl: adv.mediaUrl || '',
      socialPlatform: adv.socialPlatform || 'Facebook', socialUrl: adv.socialUrl || '',
      creativeUrl: adv.creativeUrl || '', accentColor: adv.accentColor || '#5d4ee0', logoUrl: adv.logoUrl || '',
    });
    setAdvFormat(adv.format);
    setAdvTheme(adv.theme);
    setAdvWithPhoto(adv.withPhoto);
    setAdvCampaignId(adv.campaignId || '');
    setAdvertisementFeedback('Editing this advert — make changes and Save.');
    document.getElementById('advert-publisher')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const cancelAdvertEdit = () => {
    setAdvEditingId(null);
    setAdvRequestId(null);
    setAdvOrgId(null);
    setAdvForm({ title: '', category: 'business', businessName: '', summary: '', content: '', mediaUrl: '', socialPlatform: 'Facebook', socialUrl: '', creativeUrl: '', accentColor: '#5d4ee0', logoUrl: '' });
    setAdvCampaignId('');
    setAdvertisementFeedback('');
  };

  const reloadAdCampaigns = async () => {
    try {
      setAdCampaigns(await fetchAllAdCampaigns());
    } catch { /* non-fatal */ }
  };

  const [advForm, setAdvForm] = useState({
    title: '', category: 'business', businessName: '', summary: '', content: '',
    mediaUrl: '', socialPlatform: 'Facebook', socialUrl: '', creativeUrl: '',
    accentColor: '#5d4ee0', logoUrl: '',
  });
  const [advSaving, setAdvSaving] = useState(false);
  const [advFormat, setAdvFormat] = useState<AdvertFormat>('square');
  const [advTheme, setAdvTheme] = useState<AdvertTheme>('dark');
  const [advWithPhoto, setAdvWithPhoto] = useState(true);
  const [advUploading, setAdvUploading] = useState<'photo' | 'logo' | null>(null);

  // Upload an advert photo/logo file and set its public URL on the form.
  const handleUploadAdvertImage = async (file: File | undefined, kind: 'photo' | 'logo') => {
    if (!file) return;
    setAdvUploading(kind);
    try {
      const url = await uploadAdvertImage(file, kind);
      setAdvForm((f) => ({ ...f, [kind === 'photo' ? 'mediaUrl' : 'logoUrl']: url }));
    } catch (err: any) {
      setAdvertisementFeedback(`Error: ${err?.message || 'Upload failed.'}`);
    } finally {
      setAdvUploading(null);
    }
  };

  // "Download the kit": render every format off-screen, capture each to PNG and
  // zip them so an advertiser gets all channel sizes in one download.
  const KIT_FORMATS: AdvertFormat[] = ['square', 'story', 'landscape', 'banner', 'editorial'];
  const kitRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [kitExporting, setKitExporting] = useState(false);
  const [sharePackId, setSharePackId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopyCaption = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((k) => (k === key ? null : k)), 1600);
    } catch {
      setAdvertisementFeedback('Error: could not copy to clipboard.');
    }
  };

  useEffect(() => {
    if (!kitExporting) return;
    let cancelled = false;
    (async () => {
      try {
        try { await (document as any).fonts?.ready; } catch { /* ignore */ }
        await new Promise((r) => setTimeout(r, 500));
        const zip = new JSZip();
        const slug = (advForm.title || 'advert').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'advert';
        for (const f of KIT_FORMATS) {
          const node = kitRefs.current[f];
          if (!node) continue;
          const dataUrl = await exportCreativePng(node);
          zip.file(`hyderra-${slug}-${f}.png`, dataUrl.split(',')[1], { base64: true });
        }
        const blob = await zip.generateAsync({ type: 'blob' });
        if (cancelled) return;
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `hyderra-${slug}-kit.zip`;
        a.click();
        URL.revokeObjectURL(a.href);
      } catch (err: any) {
        setAdvertisementFeedback(`Error: ${err?.message || 'Kit export failed.'}`);
      } finally {
        if (!cancelled) setKitExporting(false);
      }
    })();
    return () => { cancelled = true; };
  }, [kitExporting]);
  const [savingCreative, setSavingCreative] = useState(false);
  const [polishingCopy, setPolishingCopy] = useState(false);

  // AI polish: tighten the admin's advert subject/body into headline + body.
  const handlePolishAdvertCopy = async () => {
    if (!advForm.title.trim()) {
      setAdvertisementFeedback('Error: enter a subject/title first so AI has something to polish.');
      return;
    }
    setPolishingCopy(true);
    try {
      const { headline, body } = await aiPolishAdvertCopy({
        businessName: advForm.businessName, category: advForm.category,
        subject: advForm.title, description: advForm.summary || advForm.content,
      });
      setAdvForm((f) => ({ ...f, title: headline, summary: body }));
    } catch (err: any) {
      setAdvertisementFeedback(`Error: ${err?.message || 'AI polish failed.'}`);
    } finally {
      setPolishingCopy(false);
    }
  };
  const creativeRef = useRef<HTMLDivElement>(null);
  const ogRef = useRef<HTMLDivElement>(null);

  // Export a rendered creative node to a PNG data URL (2x).
  const exportCreativePng = (node: HTMLElement | null) =>
    node ? toPng(node, { pixelRatio: 2, cacheBust: true }) : Promise.reject(new Error('nothing to export'));

  // Download the auto-generated creative as a PNG for social / print use.
  const handleDownloadCreative = async () => {
    try {
      const dataUrl = await exportCreativePng(creativeRef.current);
      const name = (advForm.title || 'advert').toLowerCase().replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'advert';
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${name}-${advFormat}.png`;
      a.click();
    } catch (err: any) {
      setAdvertisementFeedback(`Error: could not export the creative (${err?.message || 'unknown'}).`);
    }
  };

  // Save the exported creative to storage and attach it to this advert (for
  // social hand-off). The public URL is stored on the advert as creative_url.
  const handleSaveCreativeForSocial = async () => {
    setSavingCreative(true);
    try {
      const dataUrl = await exportCreativePng(creativeRef.current);
      const url = await uploadAdvertCreative(dataUrl);
      setAdvForm((f) => ({ ...f, creativeUrl: url }));
      setAdvertisementFeedback('Creative saved — it will attach to the advert when you publish.');
    } catch (err: any) {
      setAdvertisementFeedback(`Error: could not save the creative (${err?.message || 'unknown'}).`);
    } finally {
      setSavingCreative(false);
    }
  };

  // Subscriber-side preview of their own advert as they fill the request form.
  const subCreativeRef = useRef<HTMLDivElement>(null);
  const [polishingSub, setPolishingSub] = useState(false);
  const handlePolishSubCopy = async () => {
    if (!adSubject.trim()) {
      setAdvertisementFeedback('Error: enter a subject first so AI has something to polish.');
      return;
    }
    setPolishingSub(true);
    try {
      const { headline, body } = await aiPolishAdvertCopy({ businessName: activeOrg.name, category: adCategory, subject: adSubject, description: adDescription });
      setAdSubject(headline);
      setAdDescription(body);
    } catch (err: any) {
      setAdvertisementFeedback(`Error: ${err?.message || 'AI polish failed.'}`);
    } finally {
      setPolishingSub(false);
    }
  };
  const handleDownloadSubCreative = async () => {
    try {
      const dataUrl = await exportCreativePng(subCreativeRef.current);
      const name = (adSubject || 'advert').toLowerCase().replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'advert';
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `${name}-${advFormat}.png`;
      a.click();
    } catch (err: any) {
      setAdvertisementFeedback(`Error: could not export the creative (${err?.message || 'unknown'}).`);
    }
  };

  useEffect(() => {
    if (activeTab !== 'advertising' || isPlatformAdmin) return;
    setAdvertisementsLoading(true);
    Promise.all([hasFeature(activeOrg.id, 'business_advertising'), fetchMyAdvertisements(activeOrg.id)])
      .then(([entitled, ads]) => {
        setCanAdvertise(entitled);
        setMyAdvertisements(ads);
      })
      .catch((err: any) => setAdvertisementFeedback(`Error: ${err.message || 'Could not load your adverts.'}`))
      .finally(() => setAdvertisementsLoading(false));
  }, [activeTab, activeOrg.id, isPlatformAdmin]);

  useEffect(() => {
    if (activeTab !== 'admin-advertising' || !isPlatformAdmin) return;
    setAdvertisementsLoading(true);
    Promise.all([
      fetchAllAdvertisementRequests(),
      fetchAllAdverts().catch(() => []),
      fetchAdvertAnalyticsSummary().catch(() => null),
      fetchAllAdCampaigns().catch(() => []),
    ])
      .then(([reqs, adverts, analytics, camps]) => {
        setAllAdvertisements(reqs);
        setPublishedAdverts(adverts);
        setAdvAnalytics(analytics);
        setAdCampaigns(camps);
      })
      .catch((err: any) => setAdvertisementFeedback(`Error: ${err.message || 'Could not load advertising requests.'}`))
      .finally(() => setAdvertisementsLoading(false));
  }, [activeTab, isPlatformAdmin]);

  const handlePublishAdvert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!advForm.title.trim() || !advForm.businessName.trim()) {
      setAdvertisementFeedback('Error: Advert title and business name are required.');
      return;
    }
    setAdvSaving(true);
    const selectedCampaign = advCampaignId ? adCampaigns.find((c) => c.id === advCampaignId) : undefined;
    try {
      // Guarantee an og:image for social unfurling: if no creative was saved,
      // capture the current preview and upload it before publishing.
      let creativeUrl = advForm.creativeUrl || null;
      if (!creativeUrl && creativeRef.current) {
        try {
          const dataUrl = await exportCreativePng(creativeRef.current);
          creativeUrl = await uploadAdvertCreative(dataUrl);
        } catch { /* non-fatal: publish without a saved creative */ }
      }
      // Always capture a social-optimal 1200×628 landscape card for the feed
      // unfurl (og:image), independent of the advert's own format.
      let ogImageUrl: string | null = null;
      if (ogRef.current) {
        try {
          const dataUrl = await exportCreativePng(ogRef.current);
          ogImageUrl = await uploadAdvertCreative(dataUrl);
        } catch { /* non-fatal: fall back to creative/media for og:image */ }
      }
      const startsAt = selectedCampaign?.startDate ? new Date(selectedCampaign.startDate).toISOString() : null;
      const endsAt = selectedCampaign?.endDate ? new Date(`${selectedCampaign.endDate}T23:59:59`).toISOString() : null;
      const fields = {
        title: advForm.title,
        category: advForm.category,
        businessName: advForm.businessName,
        summary: advForm.summary || null,
        content: advForm.content,
        mediaUrl: advForm.mediaUrl || null,
        socialPlatform: advForm.socialPlatform || null,
        socialUrl: advForm.socialUrl || null,
        creativeUrl,
        ogImageUrl: ogImageUrl || creativeUrl,
        accentColor: advForm.accentColor || null,
        logoUrl: advForm.logoUrl || null,
        theme: advTheme,
        format: advFormat,
        withPhoto: advWithPhoto,
        campaignId: advCampaignId || null,
        startsAt,
        endsAt,
      };
      if (advEditingId) {
        const updated = await updateAdvert(advEditingId, fields);
        setPublishedAdverts(publishedAdverts.map((a) => (a.id === updated.id ? updated : a)));
        setAdvertisementFeedback('Advert updated.');
      } else {
        const created = await createAdvert({ ...fields, status: 'live', requestId: advRequestId, orgId: advOrgId });
        setPublishedAdverts([created, ...publishedAdverts]);
        // Mark the originating request live so the subscriber sees progress.
        if (advRequestId) {
          try {
            await updateAdvertisementReport(advRequestId, { status: 'live' });
            setAllAdvertisements((prev) => prev.map((r) => (r.id === advRequestId ? { ...r, status: 'live' } : r)));
          } catch { /* non-fatal */ }
        }
        setAdvertisementFeedback('Advert published to the site.');
      }
      if (advCampaignId) void reloadAdCampaigns();
      void fetchAdvertAnalyticsSummary().then(setAdvAnalytics).catch(() => {});
      setAdvForm({ title: '', category: 'business', businessName: '', summary: '', content: '', mediaUrl: '', socialPlatform: 'Facebook', socialUrl: '', creativeUrl: '', accentColor: '#5d4ee0', logoUrl: '' });
      setAdvCampaignId('');
      setAdvEditingId(null);
      setAdvRequestId(null);
      setAdvOrgId(null);
    } catch (err: any) {
      setAdvertisementFeedback(`Error: ${err.message || 'Could not publish advert.'}`);
    } finally {
      setAdvSaving(false);
    }
  };

  const handleToggleAdvertStatus = async (adv: Advert) => {
    const next = adv.status === 'live' ? 'archived' : 'live';
    try {
      const updated = await updateAdvert(adv.id, { status: next });
      setPublishedAdverts(publishedAdverts.map((a) => (a.id === adv.id ? updated : a)));
    } catch (err: any) {
      setAdvertisementFeedback(`Error: ${err.message || 'Could not update advert.'}`);
    }
  };

  const handleDeleteAdvert = async (id: string) => {
    const prev = publishedAdverts;
    setPublishedAdverts(publishedAdverts.filter((a) => a.id !== id));
    try {
      await deleteAdvert(id);
    } catch {
      setPublishedAdverts(prev);
    }
  };

  const handleSubmitAdvertisement = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdSubmitting(true);
    try {
      const created = await submitAdvertisementRequest(activeOrg.id, { category: adCategory, subject: adSubject, description: adDescription, mediaUrl: adMediaUrl || null });
      setMyAdvertisements([created, ...myAdvertisements]);
      setAdSubject('');
      setAdDescription('');
      setAdMediaUrl('');
      setAdvertisementFeedback('Request submitted. Our team will design and run your advert.');
    } catch (err: any) {
      setAdvertisementFeedback(`Error: ${err.message || 'Could not submit request.'}`);
    } finally {
      setAdSubmitting(false);
      setTimeout(() => setAdvertisementFeedback(''), 5000);
    }
  };

  const handleUpdateAdvertisement = async (id: string, updates: Parameters<typeof updateAdvertisementReport>[1]) => {
    try {
      await updateAdvertisementReport(id, updates);
      setAllAdvertisements(await fetchAllAdvertisementRequests());
    } catch (err: any) {
      setAdvertisementFeedback(`Error: ${err.message || 'Could not update advert.'}`);
    }
  };

  // --- Supplier Pipeline States ---
  const [pipeline, setPipeline] = useState<PipelineRecord[]>([]);
  const [pipelineLoading, setPipelineLoading] = useState(false);
  const [pipelineFeedback, setPipelineFeedback] = useState('');
  const [recommended, setRecommended] = useState<TenderRecommendation[]>([]);
  const [canExport, setCanExport] = useState(false);

  const PIPELINE_STAGES: PipelineStage[] = ['saved', 'reviewing', 'interested', 'go', 'no_go', 'preparing', 'submitted', 'won', 'lost', 'withdrawn', 'archived'];

  useEffect(() => {
    if (activeTab !== 'pipeline') return;
    setPipelineLoading(true);
    Promise.all([fetchPipeline(activeOrg.id), fetchRecommendedOpportunities(activeOrg.id), hasFeature(activeOrg.id, 'data_export')])
      .then(([p, rec, exportAllowed]) => {
        setPipeline(p);
        setRecommended(rec);
        setCanExport(exportAllowed);
      })
      .catch((err: any) => setPipelineFeedback(`Error: ${err.message || 'Could not load pipeline.'}`))
      .finally(() => setPipelineLoading(false));
  }, [activeTab, activeOrg.id]);

  const handleAddToPipeline = async (opportunityId: string) => {
    try {
      await addToPipeline(activeOrg.id, opportunityId);
      setPipeline(await fetchPipeline(activeOrg.id));
    } catch (err: any) {
      setPipelineFeedback(`Error: ${err.message || 'Could not add to pipeline.'}`);
    }
  };

  const handleStageChange = async (record: PipelineRecord, stage: PipelineStage) => {
    const previous = pipeline;
    setPipeline(pipeline.map((p) => (p.id === record.id ? { ...p, stage } : p)));
    try {
      await updatePipelineRecord(record.id, { stage });
    } catch (err: any) {
      setPipeline(previous);
      setPipelineFeedback(`Error: ${err.message || 'Could not update stage.'}`);
    }
  };

  const handleUpdateBidValue = async (record: PipelineRecord) => {
    const value = prompt('Estimated bid value (Le):', record.bidValue?.toString() || '');
    if (value === null) return;
    try {
      await updatePipelineRecord(record.id, { bidValue: value ? Number(value) : null });
      setPipeline(await fetchPipeline(activeOrg.id));
    } catch (err: any) {
      setPipelineFeedback(`Error: ${err.message || 'Could not update bid value.'}`);
    }
  };

  const handleRemoveFromPipeline = async (id: string) => {
    if (!confirm('Remove this tender from your pipeline?')) return;
    const previous = pipeline;
    setPipeline(pipeline.filter((p) => p.id !== id));
    try {
      await removeFromPipeline(id);
    } catch {
      setPipeline(previous);
    }
  };

  const handleExportPipelineCsv = () => {
    const header = 'Title,Stage,Bid Value,Probability,Deadline\n';
    const rows = pipeline.map((p) =>
      [p.opportunityTitle, p.stage, p.bidValue ?? '', p.probability ?? '', p.submissionDeadline].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')
    );
    const blob = new Blob([header + rows.join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'pipeline-export.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  // --- Supplier Sector Tags (for recommendations) ---
  const [supplierSectorIds, setSupplierSectorIdsState] = useState<string[]>([]);
  const [allSectors, setAllSectors] = useState<TaxonomyOption[]>([]);

  useEffect(() => {
    if (activeTab !== 'supplier-profile' || !activeOrg.isSupplier) return;
    Promise.all([fetchSupplierSectorIds(activeOrg.id), fetchSectors()])
      .then(([ids, sectors]) => {
        setSupplierSectorIdsState(ids);
        setAllSectors(sectors);
      })
      .catch(() => {});
  }, [activeTab, activeOrg.isSupplier, activeOrg.id]);

  const toggleSupplierSector = async (sectorId: string) => {
    const next = supplierSectorIds.includes(sectorId) ? supplierSectorIds.filter((id) => id !== sectorId) : [...supplierSectorIds, sectorId];
    setSupplierSectorIdsState(next);
    try {
      await setSupplierSectorIds(activeOrg.id, next);
    } catch (err: any) {
      setSupplierFeedback(`Error: ${err.message || 'Could not update sectors.'}`);
    }
  };

  // --- Admin Analytics States ---
  const [analytics, setAnalytics] = useState<AdminAnalyticsSummary | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsFeedback, setAnalyticsFeedback] = useState('');
  const [sourcingTaskFeedback, setSourcingTaskFeedback] = useState('');
  const [sourcingTaskBusy, setSourcingTaskBusy] = useState('');
  const [searchInsights, setSearchInsights] = useState<ProcurementSearchInsights | null>(null);
  const [searchInsightDays, setSearchInsightDays] = useState<7 | 30 | 90>(30);

  useEffect(() => {
    if (activeTab !== 'admin-analytics' || !isPlatformAdmin) return;
    setAnalyticsLoading(true);
    setAnalyticsFeedback('');
    Promise.all([
      fetchAdminAnalytics(),
      fetchProcurementSearchInsights(searchInsightDays),
    ])
      .then(([platformAnalytics, procurementInsights]) => {
        setAnalytics(platformAnalytics);
        setSearchInsights(procurementInsights);
      })
      .catch((err: any) => setAnalyticsFeedback(`Error: ${err.message || 'Could not load analytics.'}`))
      .finally(() => setAnalyticsLoading(false));
  }, [activeTab, isPlatformAdmin, searchInsightDays]);

  const createGapTask = async (term: string, searches: number) => {
    setSourcingTaskBusy(term);
    setSourcingTaskFeedback('');
    try {
      const { createSourcingTaskFromGap } = await import('../lib/procurement/sourcingApi');
      await createSourcingTaskFromGap(term, searches >= 5 ? 'high' : searches >= 2 ? 'medium' : 'low');
      setSourcingTaskFeedback(`Sourcing task created for “${term}”. Assign it in Opportunity Ingestion.`);
    } catch (err: any) {
      setSourcingTaskFeedback(`Error: ${err.message || 'Could not create sourcing task.'}`);
    } finally {
      setSourcingTaskBusy('');
    }
  };

  // --- WORKSPACE RENDERING ---

  const delegatedRoute = resolveDelegatedWorkspaceRoute({
    activeTab,
    activeOrg,
    isPlatformAdmin,
    isPlatformResearcher,
    platformStaffRole,
    onNavigate: setActiveTab,
    onOrganizationUpdated: setActiveOrg,
    subscriberAccess,
    overview: procurementOverview,
    metrics: {
      activeCampaigns: campaigns.filter((campaign) => campaign.status === 'Active').length,
      upcomingCampaigns: campaigns.filter((campaign) => campaign.status === 'Approved' || campaign.status === 'Scheduled').length,
      planningCampaigns: campaigns.filter((campaign) => campaign.status === 'Draft' || campaign.status === 'Planning').length,
      completedCampaigns: campaigns.filter((campaign) => campaign.status === 'Completed').length,
    },
  });
  if (delegatedRoute !== undefined) return delegatedRoute;

  // TENDERS WORKSPACE (Procurement)
  if (activeTab === 'tenders') {
    if (isPlatformAdmin) {
      return (
        <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-xs text-sm text-slate-500">
          Publishing and managing tenders is subscriber tooling for Tender Publishers, not platform admins.
          Use Tender Review under Platform Admin to approve, correct, or reject subscriber-submitted tenders.
        </div>
      );
    }
    return (
      <div className="space-y-8 text-left">
        <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-xs">
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-display font-bold text-slate-900 text-lg flex items-center gap-2">
              <FileSearch className="h-5 w-5 text-emerald-600" /> Procurement Tenders
            </h3>
            <Link to="/tenders" target="_blank" className="text-xs font-mono text-emerald-600 hover:underline flex items-center gap-1">
              View public listings <ExternalLink className="h-3 w-3" />
            </Link>
          </div>
          <p className="text-xs text-slate-500">
            {activeOrg.isBuyer || canPublishTenders
              ? `Publish tender notices for ${activeOrg.name} and manage your published opportunities.`
              : canViewTenderDetails
              ? 'View full tender details and manage the alerts you receive for matching opportunities.'
              : 'Subscribe to view full tender details and get alerts — or upgrade to Publisher to post your own.'}
          </p>
        </div>

        {tendersFeedback && (
          <div className={`text-sm p-4 rounded-xl font-semibold ${tendersFeedback.startsWith('Error') ? 'bg-red-50 border border-red-200 text-red-700' : 'bg-emerald-50 border border-emerald-200 text-emerald-800'}`}>
            {tendersFeedback}
          </div>
        )}

        {!activeOrg.isBuyer && canPublishTenders ? (
          <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-xs text-center space-y-4">
            <p className="text-sm text-slate-600">
              Your plan includes tender publishing. Enable Buyer Mode for {activeOrg.name} to post procurement
              notices that are publicly searchable at /tenders.
            </p>
            <button
              onClick={handleEnableBuyerMode}
              disabled={enablingBuyer}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-6 py-2.5 rounded-xl text-sm transition-all cursor-pointer disabled:opacity-50"
            >
              {enablingBuyer ? 'Enabling…' : 'Enable Buyer Mode'}
            </button>
          </div>
        ) : !activeOrg.isBuyer && canViewTenderDetails ? (
          <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h4 className="font-display font-bold text-slate-900 text-sm">Your Saved Searches & Alerts</h4>
              <Link to="/tenders" target="_blank" className="text-xs font-semibold text-emerald-600 hover:underline flex items-center gap-1">
                Browse tenders <ExternalLink className="h-3 w-3" />
              </Link>
            </div>
            {viewerSavedSearches.length === 0 ? (
              <p className="text-sm text-slate-500">
                No saved searches yet. Browse public tenders and use "Save this search &amp; get alerts" to start
                receiving notifications for matching opportunities.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {viewerSavedSearches.map((s) => (
                  <span key={s.id} className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 text-xs px-3 py-1.5 rounded-lg">
                    <span>{s.name}</span>
                    <span className="font-mono text-[9px] uppercase text-emerald-700">{s.frequency}</span>
                    {!s.isActive && <span className="font-mono text-[9px] uppercase text-amber-700">Paused</span>}
                    <button onClick={() => handleDeleteViewerSavedSearch(s.id)} className="text-slate-400 hover:text-red-600 cursor-pointer">
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            <p className="text-xs text-slate-400 border-t border-slate-100 pt-3">
              Want to publish your own tenders? Upgrade to a Publisher plan from Billing Invoices.
            </p>
          </div>
        ) : !activeOrg.isBuyer ? (
          <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-xs text-center space-y-4">
            <p className="text-sm text-slate-600">
              Subscribe to a Viewer or Publisher plan to see full tender details and receive alerts for matching
              opportunities — or Publisher to publish your own tenders.
            </p>
            <Link to="/#pricing" target="_blank" className="inline-block bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-6 py-2.5 rounded-xl text-sm transition-all">
              View subscription plans
            </Link>
          </div>
        ) : (
          <>
            <TenderCreationForm
              organizationId={activeOrg.id}
              currentUserId={currentUserId}
              organizationName={activeOrg.name}
              sectors={tenderSectors}
              countries={tenderCountries}
              districts={tenderDistricts}
              currencies={tenderCurrencies}
              opportunityTypes={tenderTypes}
              countryId={tenderCountryId}
              onCountryChange={setTenderCountryId}
              districtId={tenderDistrictId}
              onDistrictChange={setTenderDistrictId}
              onCreated={(result) => setMyOpportunities((current) => [result.opportunity, ...current])}
              onFeedback={setTendersFeedback}
            />

            <TenderManagementPanel
              organizationId={activeOrg.id}
              opportunities={myOpportunities}
              setOpportunities={setMyOpportunities}
              loading={tendersLoading}
              onFeedback={setTendersFeedback}
            />
          </>
        )}
      </div>
    );
  }

  // ADMIN TENDER REVIEW WORKSPACE (platform admins only)
  // SUPPLIER PROFILE WORKSPACE
  if (activeTab === 'supplier-profile') {
    if (isPlatformAdmin) {
      return (
        <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-xs text-sm text-slate-500">
          Supplier profiles are subscriber tooling for Tender Publishers/Viewers, not platform admins.
        </div>
      );
    }
    return (
      <div className="space-y-8 text-left">
        <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-xs">
          <h3 className="font-display font-bold text-slate-900 text-lg flex items-center gap-2">
            <Award className="h-5 w-5 text-emerald-600" /> Supplier Profile
          </h3>
          <p className="text-xs text-slate-500 mt-1">Build a verifiable supplier profile so buyers can discover and invite {activeOrg.name} to bid.</p>
        </div>

        {supplierFeedback && (
          <div className={`text-sm p-4 rounded-xl font-semibold ${supplierFeedback.startsWith('Error') ? 'bg-red-50 border border-red-200 text-red-700' : 'bg-emerald-50 border border-emerald-200 text-emerald-800'}`}>
            {supplierFeedback}
          </div>
        )}

        {!activeOrg.isSupplier ? (
          <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-xs text-center space-y-4">
            <p className="text-sm text-slate-600">Enable Supplier Mode to create a profile and apply for verification.</p>
            <button
              onClick={handleEnableSupplierMode}
              disabled={enablingSupplier}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-6 py-2.5 rounded-xl text-sm transition-all cursor-pointer disabled:opacity-50"
            >
              {enablingSupplier ? 'Enabling…' : 'Enable Supplier Mode'}
            </button>
          </div>
        ) : supplierLoading ? (
          <p className="text-xs text-slate-400">Loading…</p>
        ) : (
          <>
            <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-xs">
              <div className="flex items-center justify-between mb-4">
                <h4 className="font-display font-bold text-slate-900 text-sm">Verification Status</h4>
                {activeOrg.supplierVerifiedUntil && new Date(activeOrg.supplierVerifiedUntil) > new Date() ? (
                  <span className="text-[9px] font-bold px-2 py-0.5 rounded-full uppercase bg-emerald-100 text-emerald-800">
                    Verified until {new Date(activeOrg.supplierVerifiedUntil).toLocaleDateString('en-GB')}
                  </span>
                ) : (
                  <span className="text-[9px] font-bold px-2 py-0.5 rounded-full uppercase bg-slate-100 text-slate-600">Not Verified</span>
                )}
              </div>
              <button onClick={handleSubmitVerification} className="text-xs font-semibold text-emerald-600 hover:underline cursor-pointer">
                Apply for Supplier Verification
              </button>
              {myVerifications.length > 0 && (
                <div className="mt-4 space-y-2">
                  {myVerifications.map((v) => (
                    <div key={v.id} className="border border-slate-100 rounded-lg p-3 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-700">{v.requestType} verification</span>
                        <span className="text-[9px] font-bold px-2 py-0.5 rounded-full uppercase bg-blue-100 text-blue-800">{v.status.replace('_', ' ')}</span>
                      </div>
                      {v.reviewerNote && <p className="text-red-600 mt-1">{v.reviewerNote}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-xs">
              <h4 className="font-display font-bold text-slate-900 text-sm mb-1">Sectors You Serve</h4>
              <p className="text-xs text-slate-500 mb-3">Drives your "Recommended For You" tender matches in the Pipeline tab.</p>
              <div className="flex flex-wrap gap-2">
                {allSectors.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => toggleSupplierSector(s.id)}
                    className={`text-xs px-3 py-1.5 rounded-full border cursor-pointer ${
                      supplierSectorIds.includes(s.id) ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-600 border-slate-200'
                    }`}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={handleSaveSupplierProfile} className="bg-white border border-slate-100 rounded-2xl p-6 shadow-xs space-y-4">
              <h4 className="font-display font-bold text-slate-900 text-sm">Company Details</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase">Trading Name</label>
                  <input type="text" value={supplierProfile.tradingName} onChange={(e) => setSupplierProfile({ ...supplierProfile, tradingName: e.target.value })}
                    className="mt-1 w-full border border-slate-200 rounded-xl p-2.5 bg-slate-50 text-sm focus:bg-white focus:outline-emerald-500" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase">Registration Number</label>
                  <input type="text" value={supplierProfile.registrationNumber} onChange={(e) => setSupplierProfile({ ...supplierProfile, registrationNumber: e.target.value })}
                    className="mt-1 w-full border border-slate-200 rounded-xl p-2.5 bg-slate-50 text-sm focus:bg-white focus:outline-emerald-500" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase">Tax ID</label>
                  <input type="text" value={supplierProfile.taxIdentificationNumber} onChange={(e) => setSupplierProfile({ ...supplierProfile, taxIdentificationNumber: e.target.value })}
                    className="mt-1 w-full border border-slate-200 rounded-xl p-2.5 bg-slate-50 text-sm focus:bg-white focus:outline-emerald-500" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase">Website</label>
                  <input type="text" value={supplierProfile.website} onChange={(e) => setSupplierProfile({ ...supplierProfile, website: e.target.value })}
                    className="mt-1 w-full border border-slate-200 rounded-xl p-2.5 bg-slate-50 text-sm focus:bg-white focus:outline-emerald-500" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase">Year Established</label>
                  <input type="number" value={supplierProfile.yearEstablished ?? ''} onChange={(e) => setSupplierProfile({ ...supplierProfile, yearEstablished: e.target.value ? Number(e.target.value) : null })}
                    className="mt-1 w-full border border-slate-200 rounded-xl p-2.5 bg-slate-50 text-sm focus:bg-white focus:outline-emerald-500" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase">Employees</label>
                  <input type="text" placeholder="e.g. 11-50" value={supplierProfile.employeeCount} onChange={(e) => setSupplierProfile({ ...supplierProfile, employeeCount: e.target.value })}
                    className="mt-1 w-full border border-slate-200 rounded-xl p-2.5 bg-slate-50 text-sm focus:bg-white focus:outline-emerald-500" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase">Company Description</label>
                <textarea rows={3} value={supplierProfile.description} onChange={(e) => setSupplierProfile({ ...supplierProfile, description: e.target.value })}
                  className="mt-1 w-full border border-slate-200 rounded-xl p-2.5 bg-slate-50 text-sm focus:bg-white focus:outline-emerald-500" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase">Geographic Coverage</label>
                <input type="text" placeholder="e.g. Western Area, Bo, Kenema" value={supplierProfile.geographicCoverage} onChange={(e) => setSupplierProfile({ ...supplierProfile, geographicCoverage: e.target.value })}
                  className="mt-1 w-full border border-slate-200 rounded-xl p-2.5 bg-slate-50 text-sm focus:bg-white focus:outline-emerald-500" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase">Certifications & Licences</label>
                <input type="text" value={supplierProfile.certifications} onChange={(e) => setSupplierProfile({ ...supplierProfile, certifications: e.target.value })}
                  className="mt-1 w-full border border-slate-200 rounded-xl p-2.5 bg-slate-50 text-sm focus:bg-white focus:outline-emerald-500" />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase">Major Clients / Past Projects</label>
                <input type="text" value={supplierProfile.majorClients} onChange={(e) => setSupplierProfile({ ...supplierProfile, majorClients: e.target.value })}
                  className="mt-1 w-full border border-slate-200 rounded-xl p-2.5 bg-slate-50 text-sm focus:bg-white focus:outline-emerald-500" />
              </div>
              <button type="submit" disabled={supplierSaving} className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-6 py-2.5 rounded-xl text-sm transition-all cursor-pointer disabled:opacity-50">
                {supplierSaving ? 'Saving…' : 'Save Supplier Profile'}
              </button>
            </form>
          </>
        )}
      </div>
    );
  }

  // ADMIN VERIFICATION REVIEW WORKSPACE (platform admins only)
  if (activeTab === 'admin-verification') {
    if (!isPlatformAdmin) {
      return (
        <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-xs text-sm text-slate-500">
          You do not have platform admin access.
        </div>
      );
    }
    return (
      <div className="space-y-8 text-left">
        <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-xs">
          <h3 className="font-display font-bold text-slate-900 text-lg flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-emerald-600" /> Verification Requests
          </h3>
          <p className="text-xs text-slate-500 mt-1">Review supplier and buyer verification applications.</p>
        </div>

        {verificationFeedback && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm p-4 rounded-xl">{verificationFeedback}</div>
        )}

        <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-xs">
          {verificationQueueLoading ? (
            <p className="text-xs text-slate-400">Loading…</p>
          ) : verificationQueue.length === 0 ? (
            <p className="text-xs text-slate-400">No pending verification requests.</p>
          ) : (
            <div className="space-y-4">
              {verificationQueue.map((v) => (
                <div key={v.id} className="border border-slate-100 rounded-xl p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="font-semibold text-slate-800 text-sm">{v.orgName}</h4>
                      <p className="text-xs text-slate-500 mt-0.5">{v.requestType} verification · Submitted {new Date(v.submittedAt).toLocaleDateString('en-GB')}</p>
                    </div>
                    <span className="text-[9px] font-bold px-2 py-0.5 rounded-full uppercase bg-blue-100 text-blue-800">{v.status.replace('_', ' ')}</span>
                  </div>
                  {v.notes && <p className="text-xs text-slate-600 bg-slate-50 rounded-lg p-2 mt-2">{v.notes}</p>}
                  <div className="flex items-center gap-4 mt-3">
                    <button onClick={() => handleApproveVerification(v)} className="text-xs font-semibold text-emerald-600 hover:underline cursor-pointer">Approve</button>
                    <button onClick={() => handleRejectVerification(v.id)} className="text-xs font-semibold text-red-600 hover:underline cursor-pointer">Reject</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // BID SUPPORT SERVICES WORKSPACE (buyers & suppliers)

  if (activeTab === 'advertising') {
    return <SubscriberAdvertisingWorkspace
      activeOrg={activeOrg} advertisementFeedback={advertisementFeedback}
      advertisementsLoading={advertisementsLoading} canAdvertise={canAdvertise} setActiveTab={setActiveTab}
      adCategory={adCategory} setAdCategory={setAdCategory} adSubject={adSubject} setAdSubject={setAdSubject}
      adDescription={adDescription} setAdDescription={setAdDescription} polishingSub={polishingSub}
      handlePolishSubCopy={handlePolishSubCopy} adUploading={adUploading} adMediaUrl={adMediaUrl}
      setAdMediaUrl={setAdMediaUrl} handleUploadRequestPhoto={handleUploadRequestPhoto}
      adSubmitting={adSubmitting} handleSubmitAdvertisement={handleSubmitAdvertisement}
      advFormat={advFormat} setAdvFormat={setAdvFormat} advTheme={advTheme} setAdvTheme={setAdvTheme}
      advWithPhoto={advWithPhoto} setAdvWithPhoto={setAdvWithPhoto} subCreativeRef={subCreativeRef}
      handleDownloadSubCreative={handleDownloadSubCreative} myAdvertisements={myAdvertisements}
    />;
  }
  // ADMIN ADVERTISING FULFILLMENT QUEUE
  if (activeTab === 'admin-advertising') {
    if (!isPlatformAdmin) {
      return <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-xs text-sm text-slate-500">You do not have platform admin access.</div>;
    }
    return (
      <div className="space-y-8 text-left">
        <AdminAdvertisingRequestQueue
          feedback={advertisementFeedback}
          loading={advertisementsLoading}
          requests={allAdvertisements}
          onUpdate={handleUpdateAdvertisement}
          onLoadIntoPublisher={loadRequestIntoPublisher}
        />
        <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-xs">
          <h3 className="font-display font-bold text-slate-900 text-lg flex items-center gap-2">
            <Megaphone className="h-5 w-5 text-emerald-600" /> Campaign Management
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            Campaign setup, channels, budgets, targeting, approvals, and schedules are managed in one place.
          </p>
          <button
            type="button"
            onClick={() => setActiveTab('campaign-builder')}
            className="mt-4 inline-flex items-center gap-2 bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700"
          >
            Open Campaign Management <ArrowRight className="h-4 w-4" />
          </button>
        </div>

        <React.Suspense fallback={<div className="rounded-2xl border border-slate-100 bg-white p-6 text-sm text-slate-500 shadow-xs">Loading advert publisher…</div>}>
          <AdminAdvertPublisherPanel
          analytics={advAnalytics}
          campaigns={adCampaigns}
          campaignId={advCampaignId}
          copiedKey={copiedKey}
          editingId={advEditingId}
          form={advForm}
          polishingCopy={polishingCopy}
          publishedAdverts={publishedAdverts}
          requestId={advRequestId}
          saving={advSaving}
          sharePackId={sharePackId}
          uploading={advUploading}
          onCampaignChange={setAdvCampaignId}
          onCancel={cancelAdvertEdit}
          onCopyCaption={handleCopyCaption}
          onDelete={handleDeleteAdvert}
          onEdit={loadAdvertForEdit}
          onFormChange={setAdvForm}
          onPolishCopy={handlePolishAdvertCopy}
          onSharePackChange={setSharePackId}
          onSubmit={handlePublishAdvert}
          onToggleStatus={handleToggleAdvertStatus}
          onUploadImage={handleUploadAdvertImage}
          creativeEditor={
            <AdminAdvertCreativeEditor
              form={advForm}
              format={advFormat}
              theme={advTheme}
              withPhoto={advWithPhoto}
              creativeRef={creativeRef}
              ogRef={ogRef}
              kitRefs={kitRefs}
              kitFormats={KIT_FORMATS}
              kitExporting={kitExporting}
              savingCreative={savingCreative}
              onFormatChange={setAdvFormat}
              onThemeChange={setAdvTheme}
              onWithPhotoChange={setAdvWithPhoto}
              onDownloadCreative={handleDownloadCreative}
              onSaveCreative={handleSaveCreativeForSocial}
              onKitExportChange={setKitExporting}
            />
          }
          />
        </React.Suspense>
      </div>
    );
  }

  // ADMIN SERVICE REQUESTS WORKSPACE

  // SUPPLIER PIPELINE WORKSPACE
  if (activeTab === 'pipeline') {
    if (isPlatformAdmin) {
      return (
        <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-xs text-sm text-slate-500">
          Tracking bid pipelines is subscriber tooling for Tender Publishers/Viewers, not platform admins.
        </div>
      );
    }
    const stageColor = (stage: PipelineStage) =>
      stage === 'won' ? 'bg-emerald-100 text-emerald-800' :
      stage === 'lost' || stage === 'withdrawn' ? 'bg-slate-200 text-slate-600' :
      stage === 'submitted' ? 'bg-blue-100 text-blue-800' :
      'bg-amber-100 text-amber-800';
    return (
      <div className="space-y-8 text-left">
        <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-xs flex items-center justify-between">
          <div>
            <h3 className="font-display font-bold text-slate-900 text-lg flex items-center gap-2">
              <BarChart2 className="h-5 w-5 text-emerald-600" /> My Bid Pipeline
            </h3>
            <p className="text-xs text-slate-500 mt-1">Private to {activeOrg.name} — never visible to buyers or other suppliers.</p>
          </div>
          {canExport && pipeline.length > 0 && (
            <button onClick={handleExportPipelineCsv} className="btn-geometric-secondary flex items-center gap-2 cursor-pointer text-xs">
              <Download className="h-3.5 w-3.5" /> Export CSV
            </button>
          )}
        </div>

        {pipelineFeedback && <div className="bg-red-50 border border-red-200 text-red-700 text-sm p-4 rounded-xl">{pipelineFeedback}</div>}

        {recommended.length > 0 && (
          <div className="bg-emerald-50 border border-emerald-100 rounded-2xl p-6">
            <h4 className="font-display font-bold text-emerald-900 text-sm mb-3 flex items-center gap-2"><Sparkle className="h-4 w-4" /> Recommended For You</h4>
            <p className="text-xs text-emerald-700 mb-3">Ranked from your supplier sectors, saved searches, followed buyers and prior bid activity.</p>
            <div className="space-y-2">
              {recommended.map((op) => (
                <div key={op.id} className="bg-white border border-emerald-100 rounded-xl p-3 flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <Link to={`/tenders/${op.slug}`} target="_blank" className="text-sm font-semibold text-slate-800 hover:underline">{op.title}</Link>
                    <p className="mt-1 truncate text-[11px] text-emerald-700">{op.recommendationScore}% match · {op.recommendationReasons.slice(0, 2).join(' · ')}</p>
                  </div>
                  <button onClick={() => handleAddToPipeline(op.id)} className="text-xs font-semibold text-emerald-600 hover:underline cursor-pointer shrink-0">Add to Pipeline</button>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-xs">
          {pipelineLoading ? (
            <p className="text-xs text-slate-400">Loading…</p>
          ) : pipeline.length === 0 ? (
            <p className="text-xs text-slate-400">Nothing in your pipeline yet. Save a tender from the public search page or add a recommended one above.</p>
          ) : (
            <div className="space-y-3">
              {pipeline.map((p) => (
                <div key={p.id} className="border border-slate-100 rounded-xl p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <Link to={`/tenders/${p.opportunitySlug}`} target="_blank" className="font-semibold text-slate-800 text-sm hover:underline">{p.opportunityTitle}</Link>
                      <p className="text-[10px] text-slate-400 font-mono mt-0.5">Deadline: {p.submissionDeadline ? new Date(p.submissionDeadline).toLocaleDateString('en-GB') : '—'}</p>
                    </div>
                    <button onClick={() => handleRemoveFromPipeline(p.id)} className="text-xs text-red-500 hover:underline cursor-pointer shrink-0">Remove</button>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 mt-3">
                    <select value={p.stage} onChange={(e) => handleStageChange(p, e.target.value as PipelineStage)}
                      className={`text-[10px] font-bold uppercase px-2 py-1 rounded-full border-0 cursor-pointer ${stageColor(p.stage)}`}>
                      {PIPELINE_STAGES.map((s) => <option key={s} value={s}>{s.replace('_', ' ')}</option>)}
                    </select>
                    <button onClick={() => handleUpdateBidValue(p)} className="text-xs text-slate-500 hover:underline cursor-pointer">
                      {p.bidValue ? `Le ${p.bidValue.toLocaleString()}` : 'Set bid value'}
                    </button>
                  </div>
                  {p.notes && <p className="text-xs text-slate-500 mt-2">{p.notes}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ADMIN ANALYTICS WORKSPACE
  if (activeTab === 'admin-analytics') {
    if (!isPlatformAdmin) {
      return <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-xs text-sm text-slate-500">You do not have platform admin access.</div>;
    }
    const StatBlock = ({ title, stats }: { title: string; stats: { label: string; count: number }[] }) => (
      <div className="bg-white border border-[#0F172A]">
        <h4 className="border-b border-[#0F172A] px-5 py-4 font-display font-extrabold text-slate-950 text-sm">{title}</h4>
        {stats.length === 0 ? <p className="text-xs text-slate-400">No data yet.</p> : (
          <div>
            {stats.map((s, i) => (
              <div key={i} className={`flex items-center justify-between px-5 py-3 text-xs ${i > 0 ? 'border-t border-slate-200' : ''}`}>
                <span className="text-slate-600">{s.label}</span>
                <span className="font-display text-lg font-extrabold text-slate-950">{s.count.toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    );
    return (
      <div className="space-y-5 text-left">
        <div className="border-b-2 border-[#0F172A] pb-5">
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.24em] text-emerald-700">Hyderra intelligence</span>
          <h3 className="mt-1 font-display text-3xl font-extrabold tracking-tight text-slate-950 flex items-center gap-3">
            <Landmark className="h-6 w-6 text-emerald-600" /> Platform Analytics
          </h3>
          <p className="mt-1 text-sm text-slate-500">A clear view of marketplace participation, opportunities and procurement activity.</p>
        </div>

        {analyticsFeedback && <div className="bg-red-50 border border-red-300 border-l-4 text-red-700 text-sm p-4">{analyticsFeedback}</div>}

        {analyticsLoading ? (
          <p className="text-xs text-slate-400">Loading…</p>
        ) : analytics ? (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-px border border-[#0F172A] bg-[#0F172A]">
              <div className="bg-white border-t-4 border-indigo-600 p-5">
                <span className="font-mono text-[9px] font-bold uppercase tracking-widest text-slate-500 block">Organizations</span>
                <span className="font-display font-extrabold text-4xl text-slate-950 block mt-3">{analytics.total_organizations.toLocaleString()}</span>
              </div>
              <div className="bg-white border-t-4 border-emerald-600 p-5">
                <span className="font-mono text-[9px] font-bold uppercase tracking-widest text-slate-500 block">Buyers</span>
                <span className="font-display font-extrabold text-4xl text-slate-950 block mt-3">{analytics.total_buyers.toLocaleString()}</span>
              </div>
              <div className="bg-white border-t-4 border-amber-500 p-5">
                <span className="font-mono text-[9px] font-bold uppercase tracking-widest text-slate-500 block">Suppliers</span>
                <span className="font-display font-extrabold text-4xl text-slate-950 block mt-3">{analytics.total_suppliers.toLocaleString()}</span>
              </div>
              <div className="bg-white border-t-4 border-fuchsia-600 p-5">
                <span className="font-mono text-[9px] font-bold uppercase tracking-widest text-slate-500 block">Verified Suppliers</span>
                <span className="font-display font-extrabold text-4xl text-emerald-700 block mt-3">{analytics.total_verified_suppliers.toLocaleString()}</span>
              </div>
            </div>

            {searchInsights && (() => {
              const maximumDailySearches = Math.max(1, ...searchInsights.dailyTrend.map((day) => day.searches));
              const locations = [...searchInsights.countryDemand, ...searchInsights.districtDemand]
                .sort((left, right) => right.searches - left.searches)
                .slice(0, 10);
              const DemandList = ({ rows, empty }: { rows: { label: string; searches: number }[]; empty: string }) => (
                rows.length === 0 ? <p className="p-5 text-xs text-slate-400">{empty}</p> : <div>
                  {rows.map((row, index) => <div key={`${row.label}-${index}`} className={`flex items-center justify-between px-5 py-3 text-xs ${index ? 'border-t border-slate-200' : ''}`}><span className="text-slate-600">{row.label}</span><span className="font-display text-lg font-extrabold text-slate-950">{row.searches.toLocaleString()}</span></div>)}
                </div>
              );
              return <section aria-label="Procurement search intelligence" className="border-2 border-[#0F172A] bg-white">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-[#0F172A] bg-[#0F172A] px-5 py-5 text-white">
                  <div><span className="font-mono text-[9px] font-bold uppercase tracking-[0.22em] text-cyan-300">Demand intelligence</span><h4 className="mt-1 flex items-center gap-2 font-display text-xl font-extrabold !text-white"><Search className="h-5 w-5 text-cyan-300" /> What users are looking for</h4><p className="mt-1 text-xs text-slate-300">Use real search demand to prioritise tender sourcing, sectors and locations.</p></div>
                  <div className="flex border border-slate-500">
                    {([7, 30, 90] as const).map((days) => <button key={days} type="button" aria-pressed={searchInsightDays === days} onClick={() => setSearchInsightDays(days)} className={`px-3 py-2 font-mono text-[10px] font-bold ${searchInsightDays === days ? 'bg-cyan-300 text-slate-950' : 'bg-slate-950 text-white'}`}>{days} DAYS</button>)}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-px bg-[#0F172A] lg:grid-cols-4">
                  {[
                    ['Search sessions', searchInsights.searches.toLocaleString(), `${searchInsights.uniqueSearchers} anonymous or signed-in visitors`, 'border-cyan-500'],
                    ['Zero-result rate', `${searchInsights.zeroResultRate}%`, `${searchInsights.zeroResultSearches} unmet searches`, 'border-red-500'],
                    ['Average results', searchInsights.averageResults.toLocaleString(), 'results returned per search', 'border-emerald-500'],
                    ['Content gaps', searchInsights.contentGaps.length.toLocaleString(), 'terms requiring sourcing', 'border-amber-500'],
                  ].map(([label, value, detail, accent]) => <div key={label} className={`border-t-4 ${accent} bg-white p-5`}><span className="font-mono text-[9px] font-bold uppercase tracking-widest text-slate-500">{label}</span><strong className="mt-2 block font-display text-3xl font-extrabold text-slate-950">{value}</strong><span className="mt-1 block text-[10px] text-slate-500">{detail}</span></div>)}
                </div>

                <div className="grid gap-4 border-t-2 border-[#0F172A] p-5 xl:grid-cols-[1.35fr_1fr]">
                  <div className="border border-slate-300 p-4">
                    <div className="flex items-center justify-between gap-3"><h5 className="font-display text-sm font-extrabold text-slate-950">Search demand trend</h5><span className="font-mono text-[9px] uppercase tracking-widest text-slate-400">{searchInsights.periodDays} days</span></div>
                    <div className="mt-5 flex h-36 items-end gap-1" aria-label="Daily search volume">
                      {searchInsights.dailyTrend.map((day) => <div key={day.date} title={`${day.date}: ${day.searches} searches, ${day.zeroResults} zero results`} className="group flex h-full min-w-0 flex-1 items-end"><div className="relative w-full bg-cyan-500 transition-colors group-hover:bg-cyan-600" style={{ height: `${Math.max(day.searches ? 8 : 2, (day.searches / maximumDailySearches) * 100)}%` }}><div className="absolute bottom-0 left-0 w-full bg-red-500" style={{ height: `${day.searches ? (day.zeroResults / day.searches) * 100 : 0}%` }} /></div></div>)}
                    </div>
                    <div className="mt-3 flex gap-4 font-mono text-[8px] uppercase tracking-wider text-slate-500"><span><i className="mr-1 inline-block h-2 w-2 bg-cyan-500" />Searches</span><span><i className="mr-1 inline-block h-2 w-2 bg-red-500" />No results</span></div>
                  </div>

                  <div className="border border-red-300 bg-red-50">
                    <h5 className="flex items-center gap-2 border-b border-red-300 px-5 py-4 font-display text-sm font-extrabold text-red-950"><AlertCircle className="h-4 w-4 text-red-600" /> Content gaps to address</h5>
                    {sourcingTaskFeedback && <p role="status" className={`border-b border-red-200 px-5 py-3 text-xs font-bold ${sourcingTaskFeedback.startsWith('Error:') ? 'text-red-800' : 'bg-emerald-50 text-emerald-800'}`}>{sourcingTaskFeedback}</p>}
                    {searchInsights.contentGaps.length === 0 ? <p className="p-5 text-xs text-red-700">No repeated zero-result terms in this period.</p> : <div>{searchInsights.contentGaps.map((gap, index) => <div key={gap.term} className={`px-5 py-3 ${index ? 'border-t border-red-200' : ''}`}><div className="flex items-center justify-between gap-3"><span className="text-xs font-bold text-red-950">{gap.term}</span><span className="font-mono text-[9px] font-bold text-red-700">{gap.searches} search{gap.searches === 1 ? '' : 'es'}</span></div><div className="mt-2 flex items-center justify-between gap-3"><p className="text-[10px] text-red-700">Source or publish relevant opportunities for this demand.</p><button type="button" disabled={sourcingTaskBusy === gap.term} onClick={() => void createGapTask(gap.term, gap.searches)} className="shrink-0 border border-red-800 bg-white px-2 py-1 font-mono text-[8px] font-bold uppercase text-red-900 disabled:opacity-50">{sourcingTaskBusy === gap.term ? 'Creating…' : 'Create task'}</button></div></div>)}</div>}
                  </div>
                </div>

                <div className="grid gap-px border-t-2 border-[#0F172A] bg-[#0F172A] md:grid-cols-3">
                  <div className="bg-white"><h5 className="border-b border-slate-300 px-5 py-4 font-display text-sm font-extrabold">Popular search terms</h5>{searchInsights.topTerms.length === 0 ? <p className="p-5 text-xs text-slate-400">Search terms will appear as demand grows.</p> : <div>{searchInsights.topTerms.map((term, index) => <div key={term.term} className={`px-5 py-3 ${index ? 'border-t border-slate-200' : ''}`}><div className="flex items-center justify-between gap-3"><span className="truncate text-xs text-slate-700">{term.term}</span><strong className="font-display text-base text-slate-950">{term.searches}</strong></div><p className="mt-1 text-[9px] text-slate-400">{term.averageResults} average results · {term.zeroResultRate}% unmet</p></div>)}</div>}</div>
                  <div className="bg-white"><h5 className="border-b border-slate-300 px-5 py-4 font-display text-sm font-extrabold">Demand by sector</h5><DemandList rows={searchInsights.sectorDemand} empty="Sector-filter demand will appear here." /></div>
                  <div className="bg-white"><h5 className="flex items-center gap-2 border-b border-slate-300 px-5 py-4 font-display text-sm font-extrabold"><MapPin className="h-4 w-4 text-fuchsia-600" /> Demand by location</h5><DemandList rows={locations} empty="Country and district demand will appear here." /></div>
                </div>
              </section>;
            })()}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <StatBlock title="Opportunities by Status" stats={analytics.opportunities_by_status} />
              <StatBlock title="Opportunities by Sector" stats={analytics.opportunities_by_sector} />
              <StatBlock title="Opportunities by District" stats={analytics.opportunities_by_district} />
              <StatBlock title="Most Followed Buyers" stats={analytics.most_followed_buyers} />
              <StatBlock title="Active Subscriptions by Plan" stats={analytics.subscriptions_by_plan} />
              <div className="bg-white border border-[#0F172A]">
                <h4 className="border-b border-[#0F172A] px-5 py-4 font-display font-extrabold text-slate-950 text-sm flex items-center gap-2"><Trophy className="h-4 w-4 text-fuchsia-600" /> Contract Awards by Sector</h4>
                {analytics.awards_by_sector.length === 0 ? <p className="text-xs text-slate-400">No awards recorded yet.</p> : (
                  <div>
                    {analytics.awards_by_sector.map((s, i) => (
                      <div key={i} className={`flex items-center justify-between px-5 py-3 text-xs ${i > 0 ? 'border-t border-slate-200' : ''}`}>
                        <span className="text-slate-600">{s.label} ({s.count})</span>
                        {s.total_value !== undefined && <span className="font-display text-base font-extrabold text-slate-950">Le {s.total_value.toLocaleString()}</span>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-white border border-[#0F172A]">
                <h4 className="border-b border-[#0F172A] px-5 py-4 font-display font-extrabold text-slate-950 text-sm flex items-center gap-2"><Eye className="h-4 w-4 text-indigo-600" /> Most Viewed Tenders</h4>
                <div>
                  {analytics.most_viewed.map((v, i) => (
                    <div key={i} className={`flex items-center justify-between px-5 py-3 text-xs ${i > 0 ? 'border-t border-slate-200' : ''}`}>
                      <Link to={`/tenders/${v.slug}`} target="_blank" className="text-slate-600 hover:underline truncate">{v.title}</Link>
                      <span className="font-display text-lg font-extrabold text-slate-950 shrink-0 ml-2">{v.value.toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div className="bg-white border border-[#0F172A]">
                <h4 className="border-b border-[#0F172A] px-5 py-4 font-display font-extrabold text-slate-950 text-sm flex items-center gap-2"><Award className="h-4 w-4 text-amber-600" /> Most Saved Tenders</h4>
                <div>
                  {analytics.most_saved.map((v, i) => (
                    <div key={i} className={`flex items-center justify-between px-5 py-3 text-xs ${i > 0 ? 'border-t border-slate-200' : ''}`}>
                      <Link to={`/tenders/${v.slug}`} target="_blank" className="text-slate-600 hover:underline truncate">{v.title}</Link>
                      <span className="font-display text-lg font-extrabold text-slate-950 shrink-0 ml-2">{v.value.toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        ) : null}
      </div>
    );
  }

  // 11. DIRECTORY WORKSPACE
  if (activeTab === 'directory') {
    return <React.Suspense fallback={<div role="status" className="p-6 text-sm text-slate-500">Loading business directory…</div>}><BusinessDirectoryWorkspace organization={activeOrg} /></React.Suspense>;
  }

  // 15. TEAM WORKSPACE
  if (activeTab === 'team') {
    return (
      <div className="space-y-8 text-left">
        <div className="bg-white border border-slate-100 rounded-2xl p-6 shadow-xs space-y-6">
          <h3 className="font-display font-bold text-slate-900 text-lg">Team Roles & Secure Invites</h3>
          <p className="text-xs text-slate-500">
            Add existing Hyderra users to {activeOrg.name}.
            {teamLimit !== null && ` Your plan allows up to ${teamLimit} team member${teamLimit === 1 ? '' : 's'}.`}
          </p>

          {teamFeedback && (
            <div className={`text-sm p-3.5 rounded-xl font-semibold ${teamFeedback.startsWith('Error') ? 'bg-red-50 border border-red-200 text-red-700' : 'bg-emerald-50 border border-emerald-200 text-emerald-800'}`}>
              {teamFeedback}
            </div>
          )}

          <form onSubmit={handleInviteTeam} className="flex flex-col sm:flex-row gap-4">
            <input
              type="email"
              required
              placeholder="colleague@example.com (must already have a Hyderra account)"
              value={teamEmail}
              onChange={(e) => setTeamEmail(e.target.value)}
              className="flex-1 border border-slate-200 rounded-xl p-2.5 bg-slate-50 text-sm focus:bg-white focus:outline-emerald-500"
            />
            <select
              value={teamRole}
              onChange={(e) => setTeamRole(e.target.value as 'admin' | 'member')}
              className="border border-slate-200 rounded-xl p-2.5 bg-slate-50 text-sm focus:bg-white focus:outline-emerald-500"
            >
              <option value="member">Member</option>
              <option value="admin">Admin</option>
            </select>
            <button type="submit" disabled={teamInviting} className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-6 py-2.5 rounded-xl text-sm cursor-pointer shrink-0 disabled:opacity-50">
              {teamInviting ? 'Adding…' : 'Add Member'}
            </button>
          </form>

          <div className="border-t border-slate-50 pt-6 space-y-4">
            <h4 className="font-display font-bold text-slate-800 text-sm">Active Workspace Membership</h4>
            {teamLoading ? (
              <p className="text-xs text-slate-400">Loading…</p>
            ) : (
              <div className="space-y-3 text-xs">
                {teamMembers.map((m) => (
                  <div key={m.userId} className="bg-slate-50 p-3 rounded-xl border border-slate-100 flex justify-between items-center">
                    <div>
                      <span className="font-bold text-slate-800">{m.fullName || m.email}</span>
                      <span className="text-[10px] text-slate-400 font-mono block">{m.email}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className={`font-bold px-2.5 py-0.5 rounded-full uppercase text-[10px] ${m.role === 'owner' ? 'bg-emerald-100 text-emerald-800' : 'bg-blue-100 text-blue-800'}`}>{m.role}</span>
                      {m.role !== 'owner' && (
                        <button onClick={() => handleRemoveTeamMember(m.userId)} className="text-red-500 hover:underline cursor-pointer">Remove</button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Fallback / Placeholder for tabs that didn't specify customized views
  return (
    <div className="bg-white border border-slate-100 rounded-2xl p-12 text-center text-slate-400">
      <AlertCircle className="h-12 w-12 mx-auto mb-4 text-slate-300" />
      <h3 className="font-display font-bold text-slate-600">Workspace Pending Initialization</h3>
      <p className="text-xs mt-2 max-w-sm mx-auto text-slate-500 leading-relaxed">
        This workspace ({activeTab}) is cataloged under upcoming milestone schedules.
      </p>
    </div>
  );
}
