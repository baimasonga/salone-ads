import { supabase } from './supabaseClient';
import { uploadScannedFile } from './fileSecurity';
import { campaignStatusFromDb } from '../domain/workflows/campaignStatus';
import type { Organization, Campaign, MediaAsset } from '../types';
import { isSubscriberType, type SubscriberType } from '../domain/subscriptions/subscriberTypes';

export interface OrgBundle {
  organization: Organization;
  campaigns: Campaign[];
}

export interface OnboardingInput {
  orgName: string;
  orgType: string;
  country: string;
  district: string;
  city: string;
  website: string;
  phone: string;
  whatsapp: string;
  description: string;
  primaryObjective: string;
  audienceScope: string;
  monthlyBudgetSle: number | null;
  subscriberType: SubscriberType;
  subscriberDetails: Record<string, string>;
}

// --- row -> app type mappers (DB is snake_case, app types are camelCase) ---

function mapOrganization(row: any): Organization {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    country: row.country,
    district: row.district ?? undefined,
    primaryObjective: row.primary_objective ?? '',
    monthlyBudget: row.monthly_budget ?? '',
    monthlyBudgetSle: row.monthly_budget_sle === null || row.monthly_budget_sle === undefined ? null : Number(row.monthly_budget_sle),
    subscriberType: isSubscriberType(row.subscriber_type) ? row.subscriber_type : 'free',
    city: row.city ?? '',
    website: row.website ?? '',
    phone: row.phone ?? '',
    whatsapp: row.whatsapp ?? '',
    description: row.description ?? '',
    audienceScope: row.audience_scope ?? '',
    subscriberDetails: row.subscriber_details && typeof row.subscriber_details === 'object' ? row.subscriber_details : {},
    isBuyer: !!row.is_buyer,
    isSupplier: !!row.is_supplier,
    buyerVerified: !!row.buyer_verified,
    supplierVerifiedUntil: row.supplier_verified_until ?? null,
    status: row.status ?? 'active',
    statusReason: row.status_reason ?? null,
    recoverableUntil: row.recoverable_until ?? null,
  };
}

function mapCampaign(row: any): Campaign {
  const locations: string[] = row.location_targets ?? [];
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? '',
    objective: row.objective ?? '',
    status: campaignStatusFromDb(row.status),
    totalBudget: Number(row.total_budget) || 0,
    startDate: row.start_date ?? '',
    endDate: row.end_date ?? '',
    channels: row.channels ?? [],
    district: locations.find((location) => !location.toLowerCase().includes('diaspora')),
    diasporaMarket: locations.find((location) => location.toLowerCase().includes('diaspora')),
  };
}

function unwrap<T>({ data, error }: { data: T | null; error: any }): T {
  if (error) throw error;
  if (data === null) throw new Error('No data returned from Supabase.');
  return data;
}

const CAMPAIGN_CHANNELS = ['manohub', 'facebook', 'instagram', 'whatsapp', 'tiktok', 'youtube', 'linkedin', 'x'];

function normalizeCampaignChannels(channels: string[]): string[] {
  const normalized = channels.map((channel) => {
    const value = channel.toLowerCase();
    if (value.includes('facebook')) return 'facebook';
    if (value.includes('instagram')) return 'instagram';
    if (value.includes('whatsapp')) return 'whatsapp';
    if (value.includes('tiktok')) return 'tiktok';
    if (value.includes('youtube')) return 'youtube';
    if (value.includes('linkedin')) return 'linkedin';
    if (value === 'x' || value.includes('twitter')) return 'x';
    return 'manohub';
  }).filter((channel) => CAMPAIGN_CHANNELS.includes(channel));
  return Array.from(new Set(normalized.length > 0 ? normalized : ['manohub']));
}

function normalizeCampaignObjective(objective: string): 'awareness' | 'traffic' | 'leads' | 'sales' {
  const value = objective.toLowerCase();
  if (value.includes('sale') || value.includes('booking')) return 'sales';
  if (value.includes('lead') || value.includes('enquir')) return 'leads';
  if (value.includes('traffic')) return 'traffic';
  return 'awareness';
}

// --- fetchers ---

const ACTIVE_ORG_STORAGE_PREFIX = 'manohub.activeOrganization';

function activeOrgStorageKey(userId: string): string {
  return `${ACTIVE_ORG_STORAGE_PREFIX}.${userId}`;
}

export function getStoredActiveOrganizationId(userId: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(activeOrgStorageKey(userId));
  } catch {
    return null;
  }
}

export function storeActiveOrganizationId(userId: string, orgId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(activeOrgStorageKey(userId), orgId);
  } catch {
    // Private browsing or a storage policy can disable localStorage. The
    // verified organization remains active for the current session.
  }
}

export async function fetchMyOrganizations(): Promise<Organization[]> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return [];

  const { data, error } = await supabase
    .from('organization_members')
    .select('organizations(*)')
    .eq('user_id', user.id)
    .order('created_at', { ascending: true });
  if (error) throw error;

  return (data ?? [])
    .map((membership: any) => membership.organizations)
    .filter(Boolean)
    .map(mapOrganization);
}

export async function fetchMyOrganization(preferredOrgId?: string | null): Promise<Organization | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const organizations = await fetchMyOrganizations();
  if (organizations.length === 0) return null;

  const requestedId = preferredOrgId || getStoredActiveOrganizationId(user.id);
  const selected = organizations.find((org) => org.id === requestedId) ?? organizations[0];
  storeActiveOrganizationId(user.id, selected.id);
  return selected;
}

export async function fetchMyPlatformRole(): Promise<'user' | 'researcher' | 'admin'> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return 'user';
  const { data, error } = await supabase.from('profiles').select('platform_role').eq('id', user.id).maybeSingle();
  if (error) throw error;
  return (data?.platform_role as 'user' | 'researcher' | 'admin') ?? 'user';
}

export async function fetchOrgBundle(orgId: string): Promise<OrgBundle> {
  const [orgRes, campaignsRes] = await Promise.all([
    supabase.from('organizations').select('*').eq('id', orgId).single(),
    supabase.from('ad_campaigns').select('*').eq('org_id', orgId).order('created_at', { ascending: false }),
  ]);

  if (orgRes.error) throw orgRes.error;
  if (campaignsRes.error) throw campaignsRes.error;

  return {
    organization: mapOrganization(orgRes.data),
    campaigns: (campaignsRes.data ?? []).map(mapCampaign),
  };
}

// --- mutations ---

export async function createOrganization(input: OnboardingInput): Promise<Organization> {
  const { data, error } = await supabase.rpc('create_subscriber_organization', {
    org_name: input.orgName,
    org_type: input.orgType,
    org_country: input.country,
    org_district: input.district,
    org_city: input.city,
    org_website: input.website,
    org_phone: input.phone,
    org_whatsapp: input.whatsapp,
    org_description: input.description,
    org_primary_objective: input.primaryObjective,
    org_audience_scope: input.audienceScope,
    org_monthly_budget_sle: input.monthlyBudgetSle,
    subscriber_type: input.subscriberType,
    subscriber_details: input.subscriberDetails,
  });
  if (error) throw error;
  return mapOrganization(data);
}

export async function updateOrganizationProfile(input: Organization): Promise<Organization> {
  const { data, error } = await supabase.rpc('update_subscriber_organization_profile', {
    p_org_id: input.id,
    p_name: input.name,
    p_type: input.type,
    p_country: input.country,
    p_district: input.district ?? '',
    p_city: input.city,
    p_website: input.website,
    p_phone: input.phone,
    p_whatsapp: input.whatsapp,
    p_description: input.description,
    p_primary_objective: input.primaryObjective,
    p_audience_scope: input.audienceScope,
    p_monthly_budget_sle: input.monthlyBudgetSle,
    p_subscriber_details: input.subscriberDetails,
  });
  if (error) throw error;
  return mapOrganization(data);
}

export async function fetchMyProfile(): Promise<{ fullName: string; email: string }> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Sign in to view your profile.');
  const { data, error } = await supabase.from('profiles').select('full_name,email').eq('id', user.id).single();
  if (error) throw error;
  return { fullName: data.full_name ?? '', email: data.email ?? user.email ?? '' };
}

export async function updateMyProfile(fullName: string): Promise<void> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error('Sign in to update your profile.');
  const { error } = await supabase.from('profiles').update({ full_name: fullName.trim() }).eq('id', user.id);
  if (error) throw error;
  await supabase.auth.updateUser({ data: { full_name: fullName.trim() } });
}

export async function createCampaign(
  orgId: string,
  input: Pick<Campaign, 'name' | 'description' | 'objective' | 'totalBudget' | 'startDate' | 'endDate' | 'channels' | 'district' | 'diasporaMarket'>
): Promise<Campaign> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Sign in to create a campaign.');

  const row = unwrap(
    await supabase
      .from('ad_campaigns')
      .insert({
        org_id: orgId,
        created_by: user.id,
        name: input.name,
        description: input.description,
        objective: normalizeCampaignObjective(input.objective),
        status: 'draft',
        total_budget: input.totalBudget,
        start_date: input.startDate,
        end_date: input.endDate,
        channels: normalizeCampaignChannels(input.channels),
        location_targets: [input.district, input.diasporaMarket].filter(Boolean),
      })
      .select('*')
      .single()
  );
  return mapCampaign(row);
}

export async function deleteCampaign(id: string): Promise<void> {
  const { error } = await supabase.from('ad_campaigns').delete().eq('id', id);
  if (error) throw error;
}

// Real per-campaign activity counts (content pieces drafted, tracking
// links attached, total clicks across those links) -- computed from the
// new campaign_id linkage rather than shown as empty/fabricated numbers.
// --- Media Library (admin-only, mirrors the private-documents storage pattern) ---

const MEDIA_ASSET_MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10MB, same ceiling as tender documents.
const MEDIA_ASSETS_BUCKET = 'media-assets';

function mapMediaAsset(row: any): MediaAsset {
  return {
    id: row.id,
    folder: row.folder,
    fileName: row.file_name,
    storagePath: row.storage_path,
    fileSize: row.file_size ?? null,
    mimeType: row.mime_type ?? null,
    createdAt: row.created_at,
  };
}

export async function uploadMediaAsset(orgId: string, file: File, folder: string): Promise<MediaAsset> {
  if (file.size > MEDIA_ASSET_MAX_SIZE_BYTES) {
    throw new Error('File is too large — please keep media assets under 10MB.');
  }
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error('Sign in to upload media assets.');

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = await uploadScannedFile(file, file.type.startsWith('image/') ? 'image' : 'document', MEDIA_ASSETS_BUCKET, `${orgId}/${Date.now()}-${safeName}`);

  const { data, error } = await supabase
    .from('media_assets')
    .insert({
      org_id: orgId,
      folder: folder || 'General',
      file_name: file.name,
      storage_path: storagePath,
      file_size: file.size,
      mime_type: file.type || null,
      uploaded_by: user.id,
    })
    .select('id, folder, file_name, storage_path, file_size, mime_type, created_at')
    .single();
  if (error) {
    await supabase.storage.from(MEDIA_ASSETS_BUCKET).remove([storagePath]);
    throw error;
  }
  return mapMediaAsset(data);
}

export * from './searchDiscoveryApi';
