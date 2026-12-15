import type { components } from '@/lib/api/schema';

type Schemas = components['schemas'];

export type OrganizationStatus = Schemas['OrganizationStatus'];
export type OrganizationListItem = Schemas['OrganizationListItem'];
export type OrganizationPage = Schemas['OrganizationPage'];
export type OrganizationDetail = Schemas['OrganizationDetail'];
export type OrganizationCreateRequest = Schemas['OrganizationCreateRequest'];
export type OrganizationUpdateRequest = Schemas['OrganizationUpdateRequest'];
export type InvitationSummary = Schemas['InvitationSummary'];
export type InvitationPage = Schemas['InvitationPage'];
export type InvitationStatus = Schemas['InvitationStatus'];
export type EmailDeliveryStatus = Schemas['EmailDeliveryStatus'];
export type AuditEvent = Schemas['AuditEvent'];
export type AuditEventPage = Schemas['AuditEventPage'];
export type PageMetadata = Schemas['PageMetadata'];
export type Locale = Schemas['Locale'];

export const ORGANIZATION_STATUSES: readonly OrganizationStatus[] = [
  'TRIAL',
  'ACTIVE',
  'SUSPENDED',
  'ARCHIVED',
];

export const ORGANIZATION_SORTS = [
  'createdAt,desc',
  'createdAt,asc',
  'legalNameFr,asc',
  'legalNameFr,desc',
  'planExpiresOn,asc',
  'planExpiresOn,desc',
] as const;

export type OrganizationSort = (typeof ORGANIZATION_SORTS)[number];

export type OrganizationListQuery = {
  status: OrganizationStatus[];
  q: string | null;
  page: number;
  size: number;
  sort: OrganizationSort;
};

/** Audit action codes written in F-004 (filter options; any other code is still displayed). */
export const AUDIT_ACTIONS = [
  'organization.created',
  'organization.updated',
  'organization.statusChanged',
  'invitation.sent',
  'invitation.resent',
  'invitation.revoked',
  'invitation.emailFailed',
  'invitation.accountRequested',
  'invitation.accepted',
  'platform.access',
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

/** Audit filters as typed in the form (plain dates, Tunis calendar). */
export type AuditFilters = {
  organizationId: string | null;
  action: AuditAction | null;
  fromDate: string | null;
  toDate: string | null;
  page: number;
};

/** Audit API query (`from` inclusive, `to` exclusive instants). */
export type AuditQuery = {
  organizationId: string | null;
  action: string | null;
  from: string | null;
  to: string | null;
  page: number;
  size: number;
};

/** Link returned once by create/resend (never stored, never logged). */
export type IssuedInvitation = {
  invitationUrl: string;
  emailDelivery: EmailDeliveryStatus;
  email: string;
};
