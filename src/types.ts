/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface Profile {
  id: string;
  name: string;
  email: string;
  role: string;
  avatarUrl?: string;
}

export interface Organization {
  id: string;
  name: string;
  type: string;
  country: string;
  district?: string;
  primaryObjective: string;
  monthlyBudget: string;
  monthlyBudgetSle: number | null;
  subscriberType: import('./domain/subscriptions/subscriberTypes').SubscriberType;
  city: string;
  website: string;
  phone: string;
  whatsapp: string;
  description: string;
  audienceScope: string;
  subscriberDetails: Record<string, string>;
  isBuyer: boolean;
  isSupplier: boolean;
  buyerVerified: boolean;
  supplierVerifiedUntil: string | null;
  status: 'active' | 'suspended' | 'recovery_pending' | 'closed' | 'purged';
  statusReason: string | null;
  recoverableUntil: string | null;
}

export interface Campaign {
  id: string;
  name: string;
  description: string;
  objective: string;
  status: 'Draft' | 'Planning' | 'Approved' | 'Scheduled' | 'Active' | 'Completed' | 'Failed';
  totalBudget: number;
  startDate: string;
  endDate: string;
  channels: string[];
  district?: string;
  diasporaMarket?: string;
}



export interface MediaAsset {
  id: string;
  folder: string;
  fileName: string;
  storagePath: string;
  fileSize: number | null;
  mimeType: string | null;
  createdAt: string;
}

