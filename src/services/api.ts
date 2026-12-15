import axios from 'axios';
import * as FileSystem from 'expo-file-system/legacy';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { secureCachePath } from './secureFileCache';
import { API_BASE_URL } from '../config/env';
import { clearSession, getRefreshToken, getToken, updateStoredUser } from './storage';
import { notifySessionInvalid } from './session';
import { cachedGet, invalidateCachedGet } from './requestCache';
import type {
  DurationPlanCard,
  ApiResponse,
  ExpenseCategoryReportRow,
  FlatNumberFormat,
  LoginData,
  LoginAccountOption,
  OnboardingOpenFlat,
  SocietyInventoryFlat,
  OnboardingSocietyOption,
  EmailLoginVerifyResult,
  MaintenanceSettings,
  MonthlyMaintenanceReportRow,
  NavModule,
  PaymentModeReport,
  PendingMaintenanceMember,
  RecentExpense,
  ReportSummary,
  SocietyContractRow,
  SocietyContractTypeOption,
  MemberUploadResult,
  MemberExcelValidation,
  SocietyMember,
  DirectoryEntry,
  MemberVehicleRecord,
  FamilyMemberPayload,
  VehiclePayload,
  MemberFamilyMember,
  SocietySubscriptionStatus,
  PublicSubscriptionPlan,
  UpgradeQuote,
  AdditionalMembersQuote,
  UpdateMemberPayload,
  ReportEmailPayload,
  ReportEmailResult,
  ReportDownloadPayload,
  SocietyOverview,
  SocietyBankDetails,
  OpeningBalances,
  OpeningDuesValidation,
  MaintenancePaymentSubmission,
  MemberPaymentPage,
  MemberOverview,
  GuestPassInput,
  GateVehicle,
  BlacklistEntry,
  DailyHelper,
  HelperVisit,
  HelperMonth,
  SosAlert,
  FlatTenancy,
  FlatTenancyInput,
  MemberMaintenanceDue,
  OnlineMaintenanceConfirmation,
  OnlineMaintenanceOrder,
  OnlinePaymentsStatus,
  MemberMaintenanceCheckout,
  MemberProfile,
  ChatThread,
  ChatThreadQuery,
  ChatMessage,
  ChatGroupSummary,
  PollDetail,
  PollSummary,
  ComplaintDetail,
  ComplaintSummary,
  AppNotification,
  NotificationPage,
  VisitorSummary,
  VisitorDetail,
  VisitorHistoryPage,
  GateKeeperDashboard,
  ChairmanVisitorDashboard,
  GateKeeperAssignment,
  ResidentSearchResult,
} from '../types/api';
import type {
  CreateSocietyEventPayload,
  EventCategoryOption,
  EventContributionRow,
  EventEntryAction,
  EventEntryPayload,
  EventPaymentMethod,
  EventReportType,
  EventTransaction,
  MemberEventDetail,
  MyEventContribution,
  SocietyEventDetail,
  SocietyEventListItem,
} from '../types/api';
import type { NotificationAudience } from '../utils/notificationAudience';
import { encryptPasswordForLogin } from '../crypto/rsaEncrypt';
import { attachGlobalLoadingInterceptors } from './globalApiLoading';
import { isEmailNotVerifiedError, requestMemberProfileNavigation } from './memberProfileNavigation';

/** Identifies society mobile app to the API. */
export const MOBILE_CLIENT_TYPE = 'MOBILE';

/**
 * v20+: tells the server this app renews a short login with a renewal token. Older apps do not send it and keep
 * the long login, so nobody is signed out by the change.
 */
const APP_HEADERS = {
  'Content-Type': 'application/json',
  'X-Client-Type': MOBILE_CLIENT_TYPE,
  'X-Auth-Refresh': '1',
};

const client = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: APP_HEADERS,
});

const publicClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: APP_HEADERS,
});

/** One renewal at a time: requests that hit an expired login while renewing wait for the same result. */
let renewing: Promise<string | null> | null = null;

async function renewLogin(): Promise<string | null> {
  if (!renewing) {
    renewing = (async () => {
      const refreshToken = await getRefreshToken();
      if (!refreshToken) return null;
      try {
        const { data } = await publicClient.post<ApiResponse<LoginData>>('/auth/mobile/refresh', { refreshToken });
        const next = data.data;
        if (!next?.token) return null;
        await updateStoredUser(next);
        return next.token;
      } catch {
        return null;
      }
    })().finally(() => {
      renewing = null;
    });
  }
  return renewing;
}

attachGlobalLoadingInterceptors(client);
attachGlobalLoadingInterceptors(publicClient);

client.interceptors.request.use(async (config) => {
  const token = await getToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

client.interceptors.response.use(
  (response) => response,
  async (error) => {
    if (axios.isAxiosError(error)) {
      if (error.response?.status === 401) {
        const url = error.config?.url ?? '';
        const original = error.config as (typeof error.config & { _renewed?: boolean }) | undefined;
        // The short login ended: renew it silently once and repeat the request.
        if (original && !original._renewed && !url.includes('/auth/login') && !url.includes('/auth/mobile/refresh')) {
          const token = await renewLogin();
          if (token) {
            original._renewed = true;
            original.headers = original.headers ?? {};
            (original.headers as Record<string, string>).Authorization = `Bearer ${token}`;
            return client.request(original);
          }
        }
        if (!url.includes('/auth/login')) {
          await clearSession();
          notifySessionInvalid();
        }
      } else if (isEmailNotVerifiedError(error)) {
        requestMemberProfileNavigation();
      }
    }
    return Promise.reject(error);
  }
);

const SOCIETY_STAFF_ROLES = new Set(['CHAIRMAN', 'TREASURER', 'USER', 'AUDITOR']);
const SOCIETY_APP_ROLES = new Set([...SOCIETY_STAFF_ROLES, 'MEMBER', 'GATEKEEPER']);

export function isSocietyStaffRole(role: string): boolean {
  return SOCIETY_STAFF_ROLES.has((role ?? '').toUpperCase());
}

export function isMemberRole(role: string): boolean {
  return (role ?? '').toUpperCase() === 'MEMBER';
}

export function isGateKeeperRole(role: string): boolean {
  return (role ?? '').toUpperCase() === 'GATEKEEPER';
}

export function isTreasurerRole(role: string): boolean {
  return (role ?? '').toUpperCase() === 'TREASURER';
}

/** Society staff or flat member — both use the mobile app. */
export function isSocietyRole(role: string): boolean {
  return SOCIETY_APP_ROLES.has((role ?? '').toUpperCase());
}

async function getData<T>(
  url: string,
  options?: { skipGlobalLoader?: boolean; timeoutMs?: number }
): Promise<T> {
  const { data } = await client.get<ApiResponse<T>>(url, {
    timeout: options?.timeoutMs,
    headers: options?.skipGlobalLoader ? { 'X-Skip-Global-Loader': '1' } : undefined,
  });
  return data.data;
}

/** Public catalog — no auth required. */
export async function fetchPublicPlans(): Promise<PublicSubscriptionPlan[]> {
  const { data } = await publicClient.get<ApiResponse<PublicSubscriptionPlan[]>>('/subscription-plans');
  return (data.data ?? []).filter((p) => p.active);
}

function assertMobileLoginData(payload: LoginData): LoginData {
  const role = (payload.role ?? '').toUpperCase();
  if (role === 'PRODUCT_OWNER') {
    throw new Error('This account type cannot sign in on the mobile app.');
  }
  if (!isSocietyRole(role)) {
    throw new Error('This account cannot sign in. Contact your society office for help.');
  }
  if (!payload.societyId) {
    throw new Error('No society linked to this account.');
  }
  return payload;
}

export type EmailLoginRequestResult = {
  message: string;
  expiresInMinutes: number;
  /** Seconds before another code can be requested. */
  resendAfterSeconds?: number;
  sandbox?: boolean;
  sandboxOtp?: string;
};

/** Trimmed, lower-case email, matching how the server looks accounts up. */
export function normalizeLoginEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function requestEmailLoginOtp(email: string): Promise<EmailLoginRequestResult> {
  const { data } = await client.post<ApiResponse<EmailLoginRequestResult>>('/auth/login/request-email-otp', {
    email: normalizeLoginEmail(email),
    clientType: MOBILE_CLIENT_TYPE,
  });
  return data.data;
}

export async function verifyEmailLoginOtp(email: string, otp: string): Promise<EmailLoginVerifyResult> {
  const { data } = await client.post<ApiResponse<EmailLoginVerifyResult>>('/auth/login/verify-email-otp', {
    email: normalizeLoginEmail(email),
    otp: otp.trim(),
    clientType: MOBILE_CLIENT_TYPE,
  });
  const payload = data.data;
  if (payload.onboardingRequired || payload.selectionRequired) {
    return payload;
  }
  return assertMobileLoginData(payload as LoginData) as EmailLoginVerifyResult;
}

export async function completeEmailLoginOtp(
  email: string,
  selectionToken: string,
  account: Pick<LoginAccountOption, 'memberId' | 'userId' | 'societyId'>
): Promise<LoginData> {
  const { data } = await client.post<ApiResponse<LoginData>>('/auth/login/complete-email-otp', {
    email: normalizeLoginEmail(email),
    selectionToken: selectionToken.trim(),
    memberId: account.memberId,
    userId: account.userId,
    societyId: account.societyId,
    clientType: MOBILE_CLIENT_TYPE,
  });
  return assertMobileLoginData(data.data);
}

/** Security staff: registered phone number and the password the chairman set. */
export async function loginAsGuard(phone: string, password: string): Promise<LoginData> {
  const { data } = await client.post<ApiResponse<LoginData>>('/auth/login/guard', {
    phone: phone.trim(),
    encryptedPassword: encryptPasswordForLogin(password),
    clientType: MOBILE_CLIENT_TYPE,
  });
  return assertMobileLoginData(data.data);
}

export async function previewFlatNumbers(payload: {
  totalFlats: number;
  totalBuildings: number;
  flatNumberFormat: FlatNumberFormat;
  flatsPerFloor?: number;
  flatNumbers?: string[];
}): Promise<{ total: number; flatNumbers: string[] }> {
  const { data } = await client.post<ApiResponse<{ total: number; flatNumbers: string[] }>>(
    '/auth/onboarding/preview-flats',
    payload
  );
  return data.data;
}

export async function lookupOnboardingJoinCode(code: string): Promise<OnboardingSocietyOption & { joinCode: string }> {
  const normalized = code.trim().replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const { data } = await client.get<ApiResponse<OnboardingSocietyOption & { joinCode: string }>>(
    `/auth/onboarding/join-code/${encodeURIComponent(normalized)}`
  );
  return data.data;
}

export async function listOnboardingOpenFlats(joinCode: string): Promise<OnboardingOpenFlat[]> {
  const normalized = joinCode.trim().replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const { data } = await client.get<ApiResponse<OnboardingOpenFlat[]>>(
    `/auth/onboarding/join-code/${encodeURIComponent(normalized)}/open-flats`
  );
  return data.data ?? [];
}

export async function createSocietyMobile(payload: {
  /** Contact mobile number for the society (sign-in is by email). */
  phone: string;
  selectionToken: string;
  societyName: string;
  totalFlats: number;
  totalBuildings: number;
  flatNumberFormat: FlatNumberFormat;
  flatsPerFloor?: number;
  flatNumbers?: string[];
  /** Optional shops (e.g. "A-101"); a shop may share its number with a flat. */
  shopNumbers?: string[];
  chairmanFlatNumber?: string;
  chairmanName: string;
  email: string;
  societyAddress?: string;
}): Promise<LoginData> {
  const { data } = await client.post<ApiResponse<LoginData>>('/auth/onboarding/create-society', {
    ...payload,
    clientType: MOBILE_CLIENT_TYPE,
  });
  return assertMobileLoginData(data.data);
}

export async function joinSocietyMobile(payload: {
  /** Verified login email. */
  email: string;
  /** Contact mobile number (sign-in is by email). */
  phone: string;
  selectionToken: string;
  societyId: string;
  flatId: string;
  memberName: string;
  /** The society's join code (required by the server). */
  joinCode: string;
}): Promise<LoginData> {
  const { data } = await client.post<ApiResponse<LoginData>>('/auth/onboarding/join-society', {
    ...payload,
    clientType: MOBILE_CLIENT_TYPE,
  });
  return assertMobileLoginData(data.data);
}

export async function fetchClaimableFlats(): Promise<OnboardingOpenFlat[]> {
  const { data } = await client.get<ApiResponse<OnboardingOpenFlat[]>>('/society/members/claimable-flats');
  return data.data ?? [];
}

/** Chairman / treasurer: add vacant shop units, e.g. ["A-101", "A-102"] (stored as "SHOP A-101"). */
export async function addSocietyShops(shopNumbers: string[]): Promise<SocietyInventoryFlat[]> {
  const { data } = await client.post<ApiResponse<SocietyInventoryFlat[]>>('/society/members/shops', { shopNumbers });
  return data.data ?? [];
}

export async function fetchSocietyInventoryFlats(): Promise<SocietyInventoryFlat[]> {
  const { data } = await client.get<ApiResponse<SocietyInventoryFlat[]>>('/society/members/flats');
  return data.data ?? [];
}

export async function linkMemberFlat(flatId: string): Promise<LoginData['memberProfile']> {
  const { data } = await client.post<ApiResponse<LoginData['memberProfile']>>('/society/members/link-flat', {
    flatId,
  });
  return data.data;
}

export async function refreshLoginSession(): Promise<LoginData> {
  const { data } = await client.get<ApiResponse<LoginData>>('/auth/session');
  return assertMobileLoginData(data.data);
}

export async function createAdditionalSocietyMobile(payload: {
  societyName: string;
  totalFlats: number;
  totalBuildings: number;
  flatNumberFormat: FlatNumberFormat;
  flatsPerFloor?: number;
  flatNumbers?: string[];
  /** Optional shops (e.g. "A-101"); a shop may share its number with a flat. */
  shopNumbers?: string[];
  chairmanFlatNumber?: string;
  chairmanName: string;
  email: string;
  societyAddress?: string;
}): Promise<LoginData> {
  const { data } = await client.post<ApiResponse<LoginData>>('/auth/society/create-additional', {
    ...payload,
    clientType: MOBILE_CLIENT_TYPE,
  });
  return assertMobileLoginData(data.data);
}

export async function requestLoginOtp(email: string): Promise<{ message: string; expiresInMinutes: number }> {
  const { data } = await client.post<ApiResponse<{ message: string; expiresInMinutes: number }>>(
    '/auth/login/request-otp',
    { email: email.trim().toLowerCase(), clientType: MOBILE_CLIENT_TYPE }
  );
  return data.data;
}

export async function verifyLoginOtp(email: string, otp: string): Promise<LoginData> {
  const { data } = await client.post<ApiResponse<LoginData>>('/auth/login/verify-otp', {
    email: email.trim().toLowerCase(),
    otp: otp.trim(),
    clientType: MOBILE_CLIENT_TYPE,
  });
  return assertMobileLoginData(data.data);
}

/** @deprecated Use requestLoginOtp + verifyLoginOtp */
export async function login(email: string, password: string): Promise<LoginData> {
  const encryptedPassword = encryptPasswordForLogin(password);
  const { data } = await client.post<ApiResponse<LoginData>>('/auth/login', {
    email: email.trim().toLowerCase(),
    encryptedPassword,
    clientType: MOBILE_CLIENT_TYPE,
  });
  return assertMobileLoginData(data.data);
}

export const fetchSocietyModules = () => getData<NavModule[]>('/modules/society');
export const fetchTreasurerModules = () => getData<NavModule[]>('/modules/treasurer');
export const fetchMemberModules = () => getData<NavModule[]>('/modules/member');
export const fetchGatekeeperModules = () => getData<NavModule[]>('/modules/gatekeeper');
/** Features in the society's plan and the screens it locks. */
export const fetchPlanAccess = () => getData<import('./planAccess').PlanAccess>('/modules/plan-access');
export const fetchOverview = () =>
  cachedGet('overview:society', () => getData<SocietyOverview>('/society/dashboard/overview'));
export const fetchMemberOverview = () =>
  cachedGet('overview:member', () => getData<MemberOverview>('/member/overview'));
export const fetchMemberMaintenanceDue = () =>
  cachedGet('maintenance:due', () => getData<MemberMaintenanceDue>('/member/maintenance/due'));
export const fetchGateKeeperDashboard = () =>
  cachedGet('overview:gatekeeper', () => getData<GateKeeperDashboard>('/gatekeeper/dashboard'));
export const fetchMemberMaintenanceHistory = () =>
  getData<RecentExpense[]>('/member/maintenance');

/** "I have paid": transaction details plus the mandatory payment screenshot. */
export async function submitMaintenancePayment(input: {
  paymentMethod: string;
  referenceNo: string;
  paidOn: string;
  note?: string;
  /** Optional when paid by UPI with the 12-digit reference. */
  screenshot?: { uri: string; fileName: string; mimeType: string } | null;
  /** v21: pay this many months from the current month (1, 3, 6 or 12). */
  monthsAhead?: number;
}): Promise<MaintenancePaymentSubmission> {
  const formData = new FormData();
  formData.append('paymentMethod', input.paymentMethod);
  if (input.monthsAhead && input.monthsAhead > 1) formData.append('monthsAhead', String(input.monthsAhead));
  formData.append('referenceNo', input.referenceNo);
  formData.append('paidOn', input.paidOn);
  if (input.note) formData.append('note', input.note);
  if (input.screenshot) {
    formData.append('screenshot', {
      uri: input.screenshot.uri,
      name: input.screenshot.fileName,
      type: input.screenshot.mimeType,
    } as unknown as Blob);
  }
  const { data } = await client.post<ApiResponse<MaintenancePaymentSubmission>>('/member/maintenance/payments', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 120000,
  });
  invalidateCachedGet('maintenance:');
  invalidateCachedGet('overview:member');
  return data.data;
}

/** Pay online (Cashfree): opens a checkout for exactly what is due; the money settles to the society's account. */
/** v21: the amount for paying {@code monthsAhead} months (not cached). */
export const fetchMemberMaintenanceDueAhead = (monthsAhead: number) =>
  getData<MemberMaintenanceDue>(`/member/maintenance/due?monthsAhead=${monthsAhead}`);

export async function createOnlineMaintenanceOrder(): Promise<OnlineMaintenanceOrder> {
  const { data } = await client.post<ApiResponse<OnlineMaintenanceOrder>>('/member/maintenance/online-order');
  return data.data;
}

/** After the checkout closes: the server checks the order with Cashfree and records it if paid. */
export async function confirmOnlineMaintenanceOrder(orderId: string): Promise<OnlineMaintenanceConfirmation> {
  const { data } = await client.post<ApiResponse<OnlineMaintenanceConfirmation>>(
    `/member/maintenance/online-order/${encodeURIComponent(orderId)}/confirm`
  );
  invalidateCachedGet('maintenance:');
  invalidateCachedGet('overview:member');
  return data.data;
}

export const memberPaymentScreenshotPath = (id: string) => `/member/maintenance/payments/${id}/screenshot`;
export const officePaymentScreenshotPath = (id: string) => `/society/member-payments/${id}/screenshot`;

/** Society office: submitted maintenance payments (status PENDING_REVIEW, APPROVED or REJECTED). */
export async function fetchMemberPayments(params: { status?: string; page?: number; size?: number }): Promise<MemberPaymentPage> {
  const { data } = await client.get<ApiResponse<MemberPaymentPage>>('/society/member-payments', { params });
  return data.data;
}

export async function approveMemberPayment(id: string): Promise<MaintenancePaymentSubmission> {
  const { data } = await client.post<ApiResponse<MaintenancePaymentSubmission>>(`/society/member-payments/${id}/approve`);
  return data.data;
}

export async function rejectMemberPayment(id: string, reason: string): Promise<MaintenancePaymentSubmission> {
  const { data } = await client.post<ApiResponse<MaintenancePaymentSubmission>>(`/society/member-payments/${id}/reject`, { reason });
  return data.data;
}

export async function downloadMemberMaintenanceReceipt(expenseId: string): Promise<string> {
  const token = await getToken();
  const url = `${API_BASE_URL}/member/maintenance/${expenseId}/receipt`;
  const filename = `maintenance-receipt-${expenseId}.pdf`;
  const fileUri = await secureCachePath(filename);

  const result = await FileSystem.downloadAsync(url, fileUri, {
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      'X-Client-Type': MOBILE_CLIENT_TYPE,
    },
  });

  if (result.status < 200 || result.status >= 300) {
    throw new Error('Unable to download receipt. Please try again.');
  }

  return result.uri;
}

export async function changeFirstLoginPassword(newPassword: string): Promise<void> {
  const encryptedNewPassword = encryptPasswordForLogin(newPassword);
  await client.post<ApiResponse<{ message: string }>>('/auth/first-login/change-password', {
    encryptedNewPassword,
  });
}

export async function requestPasswordResetOtp(email: string): Promise<{ message: string; expiresInMinutes: number }> {
  const { data } = await publicClient.post<ApiResponse<{ message: string; expiresInMinutes: number }>>(
    '/auth/forgot-password/request-otp',
    { email: email.trim().toLowerCase() }
  );
  return data.data;
}

export async function verifyPasswordResetOtp(
  email: string,
  otp: string
): Promise<{ message: string; resetToken: string }> {
  const { data } = await publicClient.post<ApiResponse<{ message: string; resetToken: string }>>(
    '/auth/forgot-password/verify-otp',
    { email: email.trim().toLowerCase(), otp: otp.trim() }
  );
  return data.data;
}

export async function resetPasswordWithToken(
  email: string,
  resetToken: string,
  newPassword: string
): Promise<void> {
  const encryptedNewPassword = encryptPasswordForLogin(newPassword);
  await publicClient.post<ApiResponse<{ message: string }>>('/auth/forgot-password/reset', {
    email: email.trim().toLowerCase(),
    resetToken,
    encryptedNewPassword,
  });
}

export async function confirmChangePassword(resetToken: string, newPassword: string): Promise<void> {
  const encryptedNewPassword = encryptPasswordForLogin(newPassword);
  await client.post<ApiResponse<{ message: string }>>('/auth/change-password/confirm', {
    resetToken,
    encryptedNewPassword,
  });
}

export async function requestChangePasswordOtp(): Promise<{
  message: string;
  expiresInMinutes: number;
  email: string;
}> {
  const { data } = await client.post<ApiResponse<{ message: string; expiresInMinutes: number; email: string }>>(
    '/auth/change-password/request-otp',
    {}
  );
  return data.data;
}

export async function verifyChangePasswordOtp(
  otp: string
): Promise<{ message: string; resetToken: string }> {
  const { data } = await client.post<ApiResponse<{ message: string; resetToken: string }>>(
    '/auth/change-password/verify-otp',
    { otp: otp.trim() }
  );
  return data.data;
}

export const fetchRecentExpenses = () => getData<RecentExpense[]>('/society/dashboard/recent-expenses');
export const fetchExpenseHistory = () => getData<RecentExpense[]>('/expenses');
/** One page (from 0) of maintenance history, newest first. */
export const fetchMaintenanceHistory = (page: number, size: number) =>
  getData<RecentExpense[]>(`/expenses/maintenance?page=${page}&size=${size}`);
/** One page (from 0) of income and expense entries, newest first. */
export const fetchLedgerHistory = (page: number, size: number) =>
  getData<RecentExpense[]>(`/expenses/ledger?page=${page}&size=${size}`);

/** Cancels a wrongly recorded expense, income or maintenance entry (office managers only). */
export async function reverseEntry(expenseId: string, reason: string): Promise<void> {
  await client.post<ApiResponse<unknown>>(`/expenses/${expenseId}/reverse`, { reason });
}
export const fetchMaintenancePending = () =>
  getData<PendingMaintenanceMember[]>('/expenses/maintenance/pending');
export const fetchMembers = () => getData<SocietyMember[]>('/society/members');
export const fetchRegisteredMembers = () => getData<SocietyMember[]>('/society/members/registered');
export const fetchSocietyJoinCode = () =>
  getData<{ societyId: string; societyName: string; joinCode: string }>('/society/join-code');
export const fetchMemberDirectory = () => getData<DirectoryEntry[]>('/member/directory');

/** v21 family logins: people who sign in with their own email for this flat. */
export type HouseholdLogin = {
  id: string;
  name: string;
  email: string;
  relationship?: string | null;
  status: string;
  addedAt?: string;
  flatNumber?: string;
  household?: 'OWNER' | 'TENANT';
};
export type MyHousehold = {
  limit: number;
  flatNumber?: string;
  canManage: boolean;
  isFamily: boolean;
  household?: 'OWNER' | 'TENANT';
  members: HouseholdLogin[];
};
export const fetchMyHousehold = () => getData<MyHousehold>('/member/household');
export async function addHouseholdLogin(payload: { name: string; email: string; relationship?: string }): Promise<HouseholdLogin> {
  const { data } = await client.post<ApiResponse<HouseholdLogin>>('/member/household', payload);
  return data.data;
}
export async function removeHouseholdLogin(id: string): Promise<void> {
  await client.delete(`/member/household/${id}`);
}

export const fetchMemberFamilyMembers = () =>
  getData<MemberFamilyMember[]>('/member/family-members');

export async function createMemberFamilyMember(payload: FamilyMemberPayload): Promise<MemberFamilyMember> {
  const { data } = await client.post<ApiResponse<MemberFamilyMember>>('/member/family-members', payload);
  return data.data;
}

export async function updateMemberFamilyMember(
  id: string,
  payload: FamilyMemberPayload
): Promise<MemberFamilyMember> {
  const { data } = await client.put<ApiResponse<MemberFamilyMember>>(`/member/family-members/${id}`, payload);
  return data.data;
}

export async function deleteMemberFamilyMember(id: string): Promise<void> {
  await client.delete(`/member/family-members/${id}`);
}

export const fetchMemberVehicles = () => getData<MemberVehicleRecord[]>('/member/vehicles');

export async function createMemberVehicle(payload: VehiclePayload): Promise<MemberVehicleRecord> {
  const { data } = await client.post<ApiResponse<MemberVehicleRecord>>('/member/vehicles', payload);
  return data.data;
}

export async function updateMemberVehicle(id: string, payload: VehiclePayload): Promise<MemberVehicleRecord> {
  const { data } = await client.put<ApiResponse<MemberVehicleRecord>>(`/member/vehicles/${id}`, payload);
  return data.data;
}

export async function deleteMemberVehicle(id: string): Promise<void> {
  await client.delete(`/member/vehicles/${id}`);
}

export const fetchSubscriptionStatus = (options?: {
  skipGlobalLoader?: boolean;
  timeoutMs?: number;
}) => getData<SocietySubscriptionStatus>('/society/subscription/status', options);

export interface DurationPlanCheckout {
  societyId: string;
  months: number;
  flatCount: number;
  amount: number;
  quote: DurationPlanCard;
  period?: { startsAt: string; endsAt: string };
  payment: {
    required?: boolean;
    activated?: boolean;
    status?: string;
    amountInr?: number;
    gstAmount?: number;
    keyId?: string;
    orderId?: string;
    /** Auto-renew mandate id; present instead of orderId when the plan renews automatically. */
    subscriptionId?: string;
    autoRenew?: boolean;
    amount?: number;
    currency?: string;
    planName?: string;
    message?: string;
  };
}

/** Starts checkout for a 3/6/9/12 month plan. The server prices it; the app only shows the result. */
export async function createDurationPlanCheckout(planId: string): Promise<DurationPlanCheckout> {
  const { data } = await client.post<ApiResponse<DurationPlanCheckout>>('/society/subscription/duration/checkout', { planId });
  return data.data;
}

export async function verifySubscriptionPayment(payload: {
  societyId: string;
  razorpayOrderId?: string;
  razorpaySubscriptionId?: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}): Promise<{ status: string; validUntil?: string; planName?: string; autoRenew?: boolean }> {
  const { data } = await client.post<
    ApiResponse<{ status: string; validUntil?: string; planName?: string; autoRenew?: boolean }>
  >('/payments/verify', payload);
  return data.data;
}

/** Stops automatic renewal; the current paid period continues. */
export async function cancelSubscriptionAutoRenew(): Promise<SocietySubscriptionStatus> {
  const { data } = await client.post<ApiResponse<SocietySubscriptionStatus>>('/society/subscription/auto-renew/cancel', {});
  return data.data;
}

export const fetchSocietySubscriptionPlans = () =>
  getData<PublicSubscriptionPlan[]>('/society/subscription/plans');

export async function quoteSubscriptionUpgrade(
  planId: string,
  targetAdditionalMemberSlots?: number
): Promise<UpgradeQuote> {
  const { data } = await client.post<ApiResponse<UpgradeQuote>>('/society/subscription/upgrade/quote', {
    planId,
    targetAdditionalMemberSlots: targetAdditionalMemberSlots ?? null,
  });
  return data.data;
}

export async function quoteAdditionalMembers(count: number): Promise<AdditionalMembersQuote> {
  const { data } = await client.post<ApiResponse<AdditionalMembersQuote>>(
    '/society/subscription/additional-members/quote',
    { count }
  );
  return data.data;
}

export interface AddMemberPayload {
  name: string;
  email: string;
  flatNumber: string;
  phone: string;
  customMaintenanceAmount: number | null;
}

export async function addMember(payload: AddMemberPayload): Promise<SocietyMember> {
  const { data } = await client.post<ApiResponse<SocietyMember>>('/society/members', payload);
  return data.data;
}

export async function validateMembersExcel(
  fileUri: string,
  fileName: string,
  mimeType: string | null
): Promise<MemberExcelValidation> {
  const formData = new FormData();
  formData.append('file', {
    uri: fileUri,
    name: fileName,
    type: mimeType ?? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  } as unknown as Blob);

  const { data } = await client.post<ApiResponse<MemberExcelValidation>>(
    '/society/members/validate-excel',
    formData,
    {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 120000,
    }
  );
  return data.data;
}

export async function uploadMembersExcel(
  fileUri: string,
  fileName: string,
  mimeType: string | null
): Promise<MemberUploadResult> {
  const formData = new FormData();
  formData.append('file', {
    uri: fileUri,
    name: fileName,
    type: mimeType ?? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  } as unknown as Blob);

  const { data } = await client.post<ApiResponse<MemberUploadResult>>(
    '/society/members/upload',
    formData,
    {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 120000,
    }
  );
  return data.data;
}

export async function updateMember(id: string, payload: UpdateMemberPayload): Promise<SocietyMember> {
  const { data } = await client.put<ApiResponse<SocietyMember>>(`/society/members/${id}`, payload);
  return data.data;
}
export const fetchContracts = () => getData<SocietyContractRow[]>('/society/contracts');

export interface CreateContractPayload {
  contractType: string;
  vendorName: string | null;
  referenceNote: string | null;
  startDate: string;
  endDate: string;
  contractValue: number | null;
}

export async function createContract(payload: CreateContractPayload): Promise<SocietyContractRow> {
  const { data } = await client.post<ApiResponse<SocietyContractRow>>('/society/contracts', payload);
  return data.data;
}
export const fetchMaintenanceSettings = () =>
  getData<MaintenanceSettings>('/society/settings/maintenance');

export async function updateMaintenanceSettings(
  payload: Omit<MaintenanceSettings, 'configured'>
): Promise<MaintenanceSettings> {
  const { data } = await client.put<ApiResponse<MaintenanceSettings>>(
    '/society/settings/maintenance',
    payload
  );
  return data.data;
}

/** Asks for the signed-in account (and its personal data) to be deleted; support completes it within 30 days. */
export async function requestAccountDeletion(reason?: string): Promise<{ message: string; alreadyRequested: boolean }> {
  const { data } = await client.post<ApiResponse<{ message: string; alreadyRequested: boolean }>>(
    '/auth/account/delete-request',
    { reason: reason ?? '' }
  );
  return data.data;
}

export const fetchOpeningBalances = () => getData<OpeningBalances>('/society/opening-balances');

export async function saveOpeningBalances(payload: {
  asOfDate: string;
  openingCashBalance: string;
  openingBankBalance: string;
}): Promise<OpeningBalances> {
  const { data } = await client.put<ApiResponse<OpeningBalances>>('/society/opening-balances', payload);
  invalidateCachedGet('overview:');
  return data.data;
}

export async function saveOpeningDue(memberId: string, openingDue: string, note: string): Promise<OpeningBalances> {
  const { data } = await client.put<ApiResponse<OpeningBalances>>(`/society/opening-balances/dues/${memberId}`, { openingDue, note });
  return data.data;
}

function excelForm(fileUri: string, fileName: string, mimeType: string | null): FormData {
  const formData = new FormData();
  formData.append('file', {
    uri: fileUri,
    name: fileName,
    type: mimeType ?? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  } as unknown as Blob);
  return formData;
}

export async function validateOpeningDuesExcel(fileUri: string, fileName: string, mimeType: string | null): Promise<OpeningDuesValidation> {
  const { data } = await client.post<ApiResponse<OpeningDuesValidation>>('/society/opening-balances/dues/validate-excel',
    excelForm(fileUri, fileName, mimeType), { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 });
  return data.data;
}

export async function uploadOpeningDuesExcel(fileUri: string, fileName: string, mimeType: string | null): Promise<OpeningBalances & { imported: number }> {
  const { data } = await client.post<ApiResponse<OpeningBalances & { imported: number }>>('/society/opening-balances/dues/upload',
    excelForm(fileUri, fileName, mimeType), { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 });
  return data.data;
}

/** Downloads the sample sheet (flatNumber, openingDue, note) to the cache and returns its local path. */
export async function downloadOpeningDuesSample(): Promise<string> {
  const token = await getToken();
  const target = await secureCachePath('opening-dues-sample.xlsx');
  const result = await FileSystem.downloadAsync(`${API_BASE_URL}/society/opening-balances/dues/sample-excel`, target, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (result.status !== 200) throw new Error('Could not download the sample file');
  return result.uri;
}

/** v21 bulk import for existing flats. */
export type BulkImportKind = 'vehicles' | 'areas';
export type BulkImportRow = { rowNumber: number; flatNumber?: string; valid: boolean; errors: string[] } & Record<string, unknown>;
export type BulkImportResult = { total: number; valid: number; invalid: number; rows: BulkImportRow[]; imported?: number };

export async function downloadBulkImportSample(kind: BulkImportKind): Promise<string> {
  const token = await getToken();
  const target = await secureCachePath(`${kind}-import-sample.xlsx`);
  const result = await FileSystem.downloadAsync(`${API_BASE_URL}/society/imports/${kind}/sample-excel`, target, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (result.status !== 200) throw new Error('Could not download the sample file');
  return result.uri;
}

export async function checkBulkImport(kind: BulkImportKind, fileUri: string, fileName: string, mimeType: string | null): Promise<BulkImportResult> {
  const { data } = await client.post<ApiResponse<BulkImportResult>>(`/society/imports/${kind}/check`,
    excelForm(fileUri, fileName, mimeType), { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 });
  return data.data;
}

export async function runBulkImport(kind: BulkImportKind, fileUri: string, fileName: string, mimeType: string | null): Promise<BulkImportResult> {
  const { data } = await client.post<ApiResponse<BulkImportResult>>(`/society/imports/${kind}/upload`,
    excelForm(fileUri, fileName, mimeType), { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120000 });
  return data.data;
}

export const fetchOnlinePaymentsStatus = () => getData<OnlinePaymentsStatus>('/society/settings/online-payments');

/** Chairman: register the society's saved bank account with Cashfree so members can pay online. */
export async function setupOnlinePayments(payload: { pan: string; phone: string; email?: string }): Promise<OnlinePaymentsStatus> {
  const { data } = await client.post<ApiResponse<OnlinePaymentsStatus>>('/society/settings/online-payments/setup', payload, {
    timeout: 60000,
  });
  return data.data;
}

export async function refreshOnlinePayments(): Promise<OnlinePaymentsStatus> {
  const { data } = await client.post<ApiResponse<OnlinePaymentsStatus>>('/society/settings/online-payments/refresh');
  return data.data;
}

export const fetchSocietyBankDetails = () => getData<SocietyBankDetails>('/society/settings/bank-details');

export async function updateSocietyBankDetails(payload: {
  accountHolderName: string;
  bankName: string;
  bankBranch?: string;
  ifsc: string;
  accountNumber?: string;
  upiId?: string;
  paymentInstructions?: string;
}): Promise<SocietyBankDetails> {
  const { data } = await client.put<ApiResponse<SocietyBankDetails>>('/society/settings/bank-details', payload);
  return data.data;
}

/** Chairman: upload or replace the society payment QR. Members are notified of every change. */
export async function uploadSocietyPaymentQr(photo: { uri: string; fileName: string; mimeType: string }): Promise<SocietyBankDetails> {
  const formData = new FormData();
  formData.append('file', { uri: photo.uri, name: photo.fileName, type: photo.mimeType } as unknown as Blob);
  const { data } = await client.post<ApiResponse<SocietyBankDetails>>('/society/settings/bank-details/qr', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 60000,
  });
  return data.data;
}

export async function removeSocietyPaymentQr(): Promise<SocietyBankDetails> {
  const { data } = await client.delete<ApiResponse<SocietyBankDetails>>('/society/settings/bank-details/qr');
  return data.data;
}

/** QR image path for the signed-in user (member screen or society office); the version busts the image cache. */
/** v26: a UPI QR with the society's UPI ID, this flat's amount due and its note (made by the server). */
export function memberUpiQrPath(monthsAhead?: number, amount?: number): string {
  return `/member/maintenance/upi-qr?monthsAhead=${monthsAhead ?? 1}&v=${encodeURIComponent(String(amount ?? 0))}`;
}

export function societyPaymentQrPath(portal: 'member' | 'society', updatedAt?: string | null): string {
  const base = portal === 'member' ? '/member/maintenance/payment-qr' : '/society/settings/bank-details/qr';
  return `${base}?v=${encodeURIComponent(updatedAt ?? '0')}`;
}

export const fetchContractTypes = () =>
  getData<SocietyContractTypeOption[]>('/society/settings/contract-types');

export async function addContractType(payload: {
  label: string;
  code?: string | null;
}): Promise<SocietyContractTypeOption> {
  const { data } = await client.post<ApiResponse<SocietyContractTypeOption>>(
    '/society/settings/contract-types',
    { label: payload.label, code: payload.code ?? null }
  );
  return data.data;
}

export async function deleteContractType(id: string): Promise<void> {
  await client.delete<ApiResponse<null>>(`/society/settings/contract-types/${id}`);
}
function rangeQuery(range?: import('../types/api').ReportRange): string {
  const params: string[] = [];
  if (range?.from) params.push(`from=${encodeURIComponent(range.from)}`);
  if (range?.to) params.push(`to=${encodeURIComponent(range.to)}`);
  return params.length ? `?${params.join('&')}` : '';
}

export const fetchReportSummary = (range?: import('../types/api').ReportRange) =>
  getData<ReportSummary>(`/society/dashboard/reports/summary${rangeQuery(range)}`);
export const fetchReportMonthlyMaintenance = () =>
  getData<MonthlyMaintenanceReportRow[]>('/society/dashboard/reports/monthly-maintenance');
export const fetchReportExpenseCategories = (range?: import('../types/api').ReportRange) =>
  getData<ExpenseCategoryReportRow[]>(`/society/dashboard/reports/expense-categories${rangeQuery(range)}`);
export const fetchReportPaymentModes = (range?: import('../types/api').ReportRange) =>
  getData<PaymentModeReport>(`/society/dashboard/reports/payment-modes${rangeQuery(range)}`);

export function fetchBook(mode: 'CASH' | 'BANK' | 'ALL', range?: import('../types/api').ReportRange) {
  const q = rangeQuery(range);
  return getData<import('../types/api').BookReport>(
    `/society/dashboard/reports/book${q ? `${q}&` : '?'}mode=${mode}`
  );
}

export const fetchFlatStatement = (memberId: string) =>
  getData<import('../types/api').FlatStatement>(`/society/dashboard/reports/flat-statement/${memberId}`);

export const fetchFinancialYears = () => getData<import('../types/api').FinancialYears>('/society/years');
export const fetchReceiptsPayments = (fy: number) =>
  getData<import('../types/api').ReceiptsPayments>(`/society/years/${fy}/receipts-payments`);
export const fetchIncomeExpenditure = (fy: number) =>
  getData<import('../types/api').IncomeExpenditure>(`/society/years/${fy}/income-expenditure`);

export async function closeFinancialYear(fy: number): Promise<import('../types/api').FinancialYears> {
  const { data } = await client.post<ApiResponse<import('../types/api').FinancialYears>>(`/society/years/${fy}/close`);
  return data.data;
}

export async function reopenFinancialYear(fy: number, reason: string): Promise<import('../types/api').FinancialYears> {
  const { data } = await client.post<ApiResponse<import('../types/api').FinancialYears>>(`/society/years/${fy}/reopen`, {
    reason,
  });
  return data.data;
}

export const fetchBills = (month?: string) =>
  getData<import('../types/api').BillsMonth>(`/society/bills${month ? `?month=${month}` : ''}`);

export async function generateBills(month: string) {
  const { data } = await client.post<ApiResponse<import('../types/api').BillsMonth>>(`/society/bills/generate?month=${month}`, undefined, {
    timeout: 120000,
  });
  return data.data;
}

export async function regenerateBill(billId: string) {
  const { data } = await client.post<ApiResponse<import('../types/api').BillRow>>(`/society/bills/${billId}/regenerate`);
  return data.data;
}

export const fetchMyBills = () => getData<import('../types/api').BillRow[]>('/member/bills');

export const fetchCharges = () => getData<import('../types/api').ChargeList>('/society/charges');

export async function createCharge(body: Record<string, unknown>) {
  const { data } = await client.post<ApiResponse<import('../types/api').ChargeList>>('/society/charges', body);
  return data.data;
}

export async function updateCharge(chargeId: string, body: Record<string, unknown>) {
  const { data } = await client.put<ApiResponse<import('../types/api').ChargeList>>(`/society/charges/${chargeId}`, body);
  return data.data;
}

export async function endCharge(chargeId: string) {
  const { data } = await client.delete<ApiResponse<import('../types/api').ChargeList>>(`/society/charges/${chargeId}`);
  return data.data;
}

export const fetchMeterReadings = (chargeId: string, month: string) =>
  getData<import('../types/api').MeterReadingSheet>(`/society/charges/${chargeId}/readings?month=${month}`);

export async function saveMeterReadings(chargeId: string, month: string, readings: { memberId: string; reading: string }[]) {
  const { data } = await client.put<ApiResponse<import('../types/api').MeterReadingSheet>>(
    `/society/charges/${chargeId}/readings?month=${month}`,
    { readings }
  );
  return data.data;
}

export const fetchFlatAreas = () => getData<import('../types/api').FlatAreaRow[]>('/society/charges/areas');

export async function saveFlatAreas(areas: { memberId: string; areaSqft: string }[]) {
  const { data } = await client.put<ApiResponse<import('../types/api').FlatAreaRow[]>>('/society/charges/areas', { areas });
  return data.data;
}

export async function uploadBankStatement(file: { uri: string; name: string; mimeType?: string | null }) {
  const formData = new FormData();
  formData.append('file', { uri: file.uri, name: file.name, type: file.mimeType || 'application/octet-stream' } as unknown as Blob);
  const { data } = await client.post<ApiResponse<import('../types/api').BankStatementDetail>>('/society/bank-statements', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
    timeout: 60000,
  });
  return data.data;
}

export const fetchBankStatements = () =>
  getData<import('../types/api').BankStatementSummary[]>('/society/bank-statements');

export const fetchBankStatement = (statementId: string) =>
  getData<import('../types/api').BankStatementDetail>(`/society/bank-statements/${statementId}`);

export async function approveMatchedBankLines(statementId: string) {
  const { data } = await client.post<ApiResponse<import('../types/api').BankStatementDetail>>(
    `/society/bank-statements/${statementId}/approve-matched`,
    undefined,
    { timeout: 120000 }
  );
  return data.data;
}

/** v26: record an unmatched bank credit as maintenance for a flat; the line then shows as recorded. */
export async function recordBankLine(
  statementId: string,
  lineId: string,
  body: { memberId: string; collectBalance?: boolean; fromMonth?: string; toMonth?: string | null }
) {
  const { data } = await client.post<ApiResponse<import('../types/api').BankStatementDetail>>(
    `/society/bank-statements/${statementId}/lines/${lineId}/record`,
    body
  );
  return data.data;
}

/** v26: a flat's private pay link (made on first use), for residents without the app. */
export const fetchPayLink = (memberId: string) =>
  getData<import('../types/api').PayLink>(`/society/pay-links/${memberId}`);

export async function resetPayLink(memberId: string) {
  const { data } = await client.post<ApiResponse<import('../types/api').PayLink>>(`/society/pay-links/${memberId}/reset`);
  return data.data;
}

export const fetchNoticeReads = (noticeId: string) =>
  getData<import('../types/api').NoticeReadStatus>(`/society/notices/${noticeId}/reads`);

export async function remindNoticeUnread(noticeId: string): Promise<{ reminded: number }> {
  const { data } = await client.post<ApiResponse<{ reminded: number }>>(`/society/notices/${noticeId}/remind`);
  return data.data;
}

export const fetchOfficeTeam = () => getData<import('../types/api').OfficeTeam>('/society/team');

export async function addTeamMember(payload: { name: string; email: string; role: string }) {
  const { data } = await client.post<ApiResponse<import('../types/api').OfficeTeam>>('/society/team', payload);
  return data.data;
}

export async function changeTeamRole(userId: string, role: string) {
  const { data } = await client.put<ApiResponse<import('../types/api').OfficeTeam>>(`/society/team/${userId}/role`, { role });
  return data.data;
}

export async function setTeamMemberActive(userId: string, active: boolean) {
  const { data } = await client.put<ApiResponse<import('../types/api').OfficeTeam>>(`/society/team/${userId}/active`, { active });
  return data.data;
}

export const fetchActivityLog = (page = 0, module?: string) =>
  getData<{ content: import('../types/api').ActivityRow[]; totalPages: number; number: number }>(
    `/society/activity?page=${page}&size=30${module ? `&module=${encodeURIComponent(module)}` : ''}`
  );

export async function rateComplaint(complaintId: string, rating: number, comment?: string) {
  const { data } = await client.post<ApiResponse<import('../types/api').ComplaintDetail>>(
    `/member/complaints/${complaintId}/rate`,
    { rating, comment: comment || undefined }
  );
  return data.data;
}

export async function waiveLateFee(expenseId: string, reason: string) {
  const { data } = await client.post<ApiResponse<{ waived: number; remainingDueAmount: number }>>(
    `/expenses/${expenseId}/waive-late-fee`,
    { reason }
  );
  return data.data;
}

export const fetchLedgerCategories = () =>
  getData<{ expense: import('../types/api').LedgerCategoryOption[]; income: import('../types/api').LedgerCategoryOption[] }>(
    '/expenses/categories'
  );

/** Downloads a PDF from a GET endpoint into the app cache; returns where it was saved. */
export async function downloadPdfToDevice(path: string, fallbackName: string): Promise<{ uri: string; filename: string }> {
  const response = await client.get<ArrayBuffer>(path, { responseType: 'arraybuffer' });
  const disposition = response.headers['content-disposition'];
  const filename = parseContentDispositionFilename(typeof disposition === 'string' ? disposition : null) ?? fallbackName;
  const fileUri = await secureCachePath(filename);
  await FileSystem.writeAsStringAsync(fileUri, uint8ArrayToBase64(new Uint8Array(response.data)), {
    encoding: FileSystem.EncodingType.Base64,
  });
  return { uri: fileUri, filename };
}
export const fetchReportMemberPending = () =>
  getData<PendingMaintenanceMember[]>('/society/dashboard/reports/member-pending');

export async function sendPendingReminder(memberId: string): Promise<void> {
  await client.post<ApiResponse<null>>('/expenses/maintenance/pending/reminder', { memberId });
}

export type PaymentType = 'CASH' | 'ONLINE';

export interface AddMaintenancePayload {
  /** v21: UTR or cheque number; with it an online entry needs no screenshot. */
  referenceNo?: string;
  memberId: string;
  amount: number;
  description: string;
  expenseDate: string | null;
  paymentType: PaymentType;
  maintenanceFromMonth: string;
  maintenanceToMonth: string | null;
}

export interface LedgerDetails {
  /** Paid to (expense) or received from (income). */
  payee?: string;
  voucherNo?: string;
  referenceNo?: string;
}

export interface AddExpensePayload extends LedgerDetails {
  category: string;
  amount: number;
  description: string;
  expenseDate: string | null;
  paymentType: PaymentType;
}

type PickedFile = { uri: string; fileName: string; mimeType: string };

async function postLedgerEntry(path: string, body: Record<string, unknown>, bill?: PickedFile | null): Promise<void> {
  if (!bill) {
    await client.post<ApiResponse<null>>(path, body);
    return;
  }
  const formData = new FormData();
  formData.append('payload', JSON.stringify(body));
  formData.append('bill', { uri: bill.uri, name: bill.fileName, type: bill.mimeType } as unknown as Blob);
  await client.post<ApiResponse<null>>(`${path}/with-bill`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
}

export async function addExpense(payload: AddExpensePayload, bill?: PickedFile | null): Promise<void> {
  await postLedgerEntry(
    '/expenses',
    {
      category: payload.category,
      amount: payload.amount,
      description: payload.description,
      expenseDate: payload.expenseDate,
      paymentType: payload.paymentType,
      payee: payload.payee || undefined,
      voucherNo: payload.voucherNo || undefined,
      referenceNo: payload.referenceNo || undefined,
    },
    bill
  );
}

export interface AddOtherIncomePayload extends LedgerDetails {
  category: string;
  flatNumber: string | null;
  amount: number;
  description: string;
  expenseDate: string | null;
  paymentType: PaymentType;
}

export async function addOtherIncome(payload: AddOtherIncomePayload, receipt?: PickedFile | null): Promise<void> {
  await postLedgerEntry(
    '/expenses/income',
    {
      category: payload.category,
      flatNumber: payload.flatNumber,
      amount: payload.amount,
      description: payload.description,
      expenseDate: payload.expenseDate,
      paymentType: payload.paymentType,
      payee: payload.payee || undefined,
      voucherNo: payload.voucherNo || undefined,
      referenceNo: payload.referenceNo || undefined,
    },
    receipt
  );
}

export async function addMaintenance(
  payload: AddMaintenancePayload & { collectBalance?: boolean },
  paymentScreenshot?: { uri: string; fileName: string; mimeType: string } | null
): Promise<void> {
  const body = {
    memberId: payload.memberId,
    amount: payload.amount,
    description: payload.description,
    expenseDate: payload.expenseDate,
    paymentType: payload.paymentType,
    maintenanceFromMonth: payload.maintenanceFromMonth,
    maintenanceToMonth: payload.maintenanceToMonth,
    collectBalance: payload.collectBalance,
    referenceNo: payload.referenceNo || undefined,
  };
  if (!paymentScreenshot) {
    await client.post<ApiResponse<null>>('/expenses/maintenance', body);
    return;
  }
  // Online payments need proof: send the details as a 'payload' field plus the screenshot file.
  const formData = new FormData();
  formData.append('payload', JSON.stringify(body));
  formData.append('paymentScreenshot', {
    uri: paymentScreenshot.uri,
    name: paymentScreenshot.fileName,
    type: paymentScreenshot.mimeType,
  } as unknown as Blob);
  await client.post<ApiResponse<null>>('/expenses/maintenance', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
}

export async function sendReportsEmail(payload: ReportEmailPayload): Promise<ReportEmailResult> {
  const { data } = await client.post<ApiResponse<ReportEmailResult>>(
    '/society/dashboard/reports/email',
    payload
  );
  return data.data;
}

export async function downloadReportsToDevice(
  payload: ReportDownloadPayload
): Promise<{ uri: string; filename: string; mimeType: string }> {
  const response = await client.post<ArrayBuffer>('/society/dashboard/reports/download', payload, {
    responseType: 'arraybuffer',
  });
  const disposition = response.headers['content-disposition'];
  const filename =
    parseContentDispositionFilename(typeof disposition === 'string' ? disposition : null) ??
    'society-reports.zip';
  const mimeType =
    typeof response.headers['content-type'] === 'string'
      ? response.headers['content-type']
      : filename.endsWith('.pdf')
        ? 'application/pdf'
        : 'application/zip';
  const fileUri = await secureCachePath(filename);
  const base64 = uint8ArrayToBase64(new Uint8Array(response.data));
  await FileSystem.writeAsStringAsync(fileUri, base64, {
    encoding: FileSystem.EncodingType.Base64,
  });
  return { uri: fileUri, filename, mimeType };
}

function parseContentDispositionFilename(header: string | null): string | null {
  if (!header) {
    return null;
  }
  const utf8Match = header.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim());
    } catch {
      return utf8Match[1].trim();
    }
  }
  const plainMatch = header.match(/filename="?([^";]+)"?/i);
  return plainMatch?.[1]?.trim() ?? null;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function fetchChatGroups(memberPortal: boolean): Promise<ChatGroupSummary[]> {
  const url = memberPortal ? '/member/chat/groups' : '/society/chat/groups';
  return getData<ChatGroupSummary[]>(url);
}

export const CHAT_MESSAGE_PAGE_SIZE = 25;

export function fetchGroupChatThread(
  memberPortal: boolean,
  groupId: string,
  query: ChatThreadQuery = {}
): Promise<ChatThread> {
  const params = new URLSearchParams();
  if (query.limit != null) params.set('limit', String(query.limit));
  if (query.before) params.set('before', query.before);
  if (query.after) params.set('after', query.after);
  const suffix = params.toString() ? `?${params.toString()}` : '';
  const url = memberPortal
    ? `/member/chat/groups/${groupId}${suffix}`
    : `/society/chat/groups/${groupId}${suffix}`;
  return getData<ChatThread>(url);
}

export async function createChatGroup(name: string, memberIds: string[]): Promise<ChatGroupSummary> {
  const { data } = await client.post<ApiResponse<ChatGroupSummary>>('/society/chat/groups', {
    name,
    memberIds,
  });
  return data.data;
}

export function fetchChatGroupMembers(groupId: string): Promise<SocietyMember[]> {
  return getData<SocietyMember[]>(`/society/chat/groups/${groupId}/members`);
}

export async function addChatGroupMembers(
  groupId: string,
  memberIds: string[]
): Promise<ChatGroupSummary> {
  const { data } = await client.post<ApiResponse<ChatGroupSummary>>(
    `/society/chat/groups/${groupId}/members`,
    { memberIds }
  );
  return data.data;
}

export async function sendGroupChatMessage(
  memberPortal: boolean,
  groupId: string,
  body: string
): Promise<ChatMessage> {
  const url = memberPortal
    ? `/member/chat/groups/${groupId}/messages`
    : `/society/chat/groups/${groupId}/messages`;
  const { data } = await client.post<ApiResponse<ChatMessage>>(url, { body });
  return data.data;
}

export async function sendGroupChatMessageWithPhoto(
  memberPortal: boolean,
  groupId: string,
  body: string,
  photoUri: string,
  fileName: string,
  mimeType: string
): Promise<ChatMessage> {
  const url = memberPortal
    ? `/member/chat/groups/${groupId}/messages`
    : `/society/chat/groups/${groupId}/messages`;
  const formData = new FormData();
  if (body.trim()) {
    formData.append('body', body.trim());
  }
  formData.append('photo', {
    uri: photoUri,
    name: fileName,
    type: mimeType,
  } as unknown as Blob);
  const { data } = await client.post<ApiResponse<ChatMessage>>(url, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data.data;
}

export async function createGroupChatPoll(
  groupId: string,
  question: string,
  options: string[],
  expiresInMinutes?: number
): Promise<ChatMessage> {
  const { data } = await client.post<ApiResponse<ChatMessage>>(`/society/chat/groups/${groupId}/polls`, {
    question,
    options,
    expiresInMinutes,
  });
  return data.data;
}

export async function markGroupChatRead(memberPortal: boolean, groupId: string): Promise<void> {
  const url = memberPortal
    ? `/member/chat/groups/${groupId}/read`
    : `/society/chat/groups/${groupId}/read`;
  await client.post<ApiResponse<unknown>>(url);
}

export async function registerDevicePushToken(
  expoPushToken: string,
  platform: string
): Promise<void> {
  await client.post<ApiResponse<unknown>>('/devices/push-token', {
    expoPushToken,
    platform,
  });
}

export async function unregisterDevicePushToken(expoPushToken?: string): Promise<void> {
  await client.delete<ApiResponse<unknown>>('/devices/push-token', {
    data: expoPushToken ? { expoPushToken } : {},
  });
}

export function fetchPolls(memberPortal: boolean): Promise<PollSummary[]> {
  const url = memberPortal ? '/member/polls' : '/society/polls';
  return getData<PollSummary[]>(url);
}

export function fetchPollDetail(memberPortal: boolean, pollId: string): Promise<PollDetail> {
  const url = memberPortal ? `/member/polls/${pollId}` : `/society/polls/${pollId}`;
  return getData<PollDetail>(url);
}

export async function createPoll(payload: {
  question: string;
  options: string[];
  allMembers: boolean;
  memberIds: string[];
  expiresInMinutes?: number;
}): Promise<PollDetail> {
  const { data } = await client.post<ApiResponse<PollDetail>>('/society/polls', payload);
  return data.data;
}

export async function voteOnPoll(pollId: string, optionId: string): Promise<PollDetail> {
  const { data } = await client.post<ApiResponse<PollDetail>>(`/member/polls/${pollId}/vote`, {
    optionId,
  });
  return data.data;
}

export async function closePoll(pollId: string): Promise<PollDetail> {
  const { data } = await client.post<ApiResponse<PollDetail>>(`/society/polls/${pollId}/close`, {});
  return data.data;
}

export async function sharePollResults(
  pollId: string,
  payload: { allMembers: boolean; memberIds: string[] }
): Promise<PollDetail> {
  const { data } = await client.post<ApiResponse<PollDetail>>(
    `/society/polls/${pollId}/share-results`,
    payload
  );
  return data.data;
}

export function fetchComplaints(memberPortal: boolean): Promise<ComplaintSummary[]> {
  const url = memberPortal ? '/member/complaints' : '/society/complaints';
  return getData<ComplaintSummary[]>(url);
}

export function fetchComplaintDetail(memberPortal: boolean, complaintId: string): Promise<ComplaintDetail> {
  const url = memberPortal ? `/member/complaints/${complaintId}` : `/society/complaints/${complaintId}`;
  return getData<ComplaintDetail>(url);
}

export async function createComplaint(payload: {
  subject: string;
  description: string;
  category: string;
  photos?: { uri: string; fileName: string; mimeType: string }[];
}): Promise<ComplaintDetail> {
  const photos = payload.photos?.filter(Boolean) ?? [];
  if (photos.length > 0) {
    const formData = new FormData();
    formData.append('subject', payload.subject);
    formData.append('description', payload.description);
    formData.append('category', payload.category);
    photos.forEach((photo) => {
      formData.append('photos', {
        uri: photo.uri,
        name: photo.fileName,
        type: photo.mimeType,
      } as unknown as Blob);
    });
    const { data } = await client.post<ApiResponse<ComplaintDetail>>('/member/complaints', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data.data;
  }
  const { data } = await client.post<ApiResponse<ComplaintDetail>>('/member/complaints', {
    subject: payload.subject,
    description: payload.description,
    category: payload.category,
  });
  return data.data;
}

export function fetchComplaintAssignees(): Promise<import('../types/api').ComplaintAssignees> {
  return getData<import('../types/api').ComplaintAssignees>('/society/complaints/assignees');
}

export async function updateComplaint(
  complaintId: string,
  payload: {
    status: string;
    chairmanNote?: string;
    /** Send both to change the assignee ('' for nobody). */
    assignedStaffId?: string;
    assignedUserId?: string;
    /** YYYY-MM-DD, or '' to clear. */
    dueDate?: string;
  }
): Promise<ComplaintDetail> {
  const { data } = await client.post<ApiResponse<ComplaintDetail>>(
    `/society/complaints/${complaintId}/update`,
    payload
  );
  return data.data;
}

export function fetchRules(memberPortal: boolean): Promise<import('../types/api').RuleSummary[]> {
  const url = memberPortal ? '/member/rules' : '/society/rules';
  return getData<import('../types/api').RuleSummary[]>(url);
}

export function fetchAboutSociety(memberPortal: boolean): Promise<import('../types/api').SocietyProfile> {
  const url = memberPortal ? '/member/about-society' : '/society/about-society';
  return getData<import('../types/api').SocietyProfile>(url);
}

export function fetchRuleDetail(memberPortal: boolean, ruleId: string): Promise<import('../types/api').RuleDetail> {
  const url = memberPortal ? `/member/rules/${ruleId}` : `/society/rules/${ruleId}`;
  return getData<import('../types/api').RuleDetail>(url);
}

export async function createRule(payload: {
  subject: string;
  description: string;
}): Promise<import('../types/api').RuleDetail> {
  const { data } = await client.post<ApiResponse<import('../types/api').RuleDetail>>('/society/rules', payload);
  return data.data;
}

export function fetchNotices(memberPortal: boolean): Promise<import('../types/api').NoticeSummary[]> {
  const url = memberPortal ? '/member/notices' : '/society/notices';
  return getData<import('../types/api').NoticeSummary[]>(url);
}

export function fetchNoticeDetail(
  memberPortal: boolean,
  noticeId: string
): Promise<import('../types/api').NoticeDetail> {
  const url = memberPortal ? `/member/notices/${noticeId}` : `/society/notices/${noticeId}`;
  return getData<import('../types/api').NoticeDetail>(url);
}

export async function createNotice(payload: {
  subject: string;
  description: string;
}): Promise<import('../types/api').NoticeDetail> {
  const { data } = await client.post<ApiResponse<import('../types/api').NoticeDetail>>('/society/notices', payload);
  return data.data;
}

export function fetchAmenityBookings(memberPortal: boolean): Promise<import('../types/api').AmenityBookingSummary[]> {
  const url = memberPortal ? '/member/amenity-bookings' : '/society/amenity-bookings';
  return getData<import('../types/api').AmenityBookingSummary[]>(url);
}

export function fetchAmenityBookingDetail(
  memberPortal: boolean,
  bookingId: string
): Promise<import('../types/api').AmenityBookingDetail> {
  const url = memberPortal
    ? `/member/amenity-bookings/${bookingId}`
    : `/society/amenity-bookings/${bookingId}`;
  return getData<import('../types/api').AmenityBookingDetail>(url);
}

export async function createAmenityBooking(payload: {
  amenityType: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  notes?: string;
}): Promise<import('../types/api').AmenityBookingDetail> {
  const { data } = await client.post<ApiResponse<import('../types/api').AmenityBookingDetail>>(
    '/member/amenity-bookings',
    payload
  );
  return data.data;
}

export async function cancelAmenityBooking(
  memberPortal: boolean,
  bookingId: string
): Promise<import('../types/api').AmenityBookingDetail> {
  const url = memberPortal
    ? `/member/amenity-bookings/${bookingId}/cancel`
    : `/society/amenity-bookings/${bookingId}/cancel`;
  const { data } = await client.post<ApiResponse<import('../types/api').AmenityBookingDetail>>(url, {});
  return data.data;
}

function audienceQuery(audience?: NotificationAudience | null): string {
  return audience ? `&audience=${encodeURIComponent(audience)}` : '';
}

export function fetchNotificationsPage(
  limit = 21,
  offset = 0,
  audience?: NotificationAudience | null
): Promise<NotificationPage> {
  return getData<NotificationPage>(
    `/notifications?limit=${limit}&offset=${offset}${audienceQuery(audience)}`
  );
}

export function fetchUnreadNotificationCount(
  audience?: NotificationAudience | null
): Promise<number> {
  return getData<{ unreadCount: number }>(`/notifications/unread-count${audience ? `?audience=${encodeURIComponent(audience)}` : ''}`).then(
    (payload) => payload.unreadCount ?? 0
  );
}

export async function markNotificationRead(notificationId: string): Promise<AppNotification> {
  const { data } = await client.post<ApiResponse<AppNotification>>(
    `/notifications/${notificationId}/read`
  );
  return data.data;
}

export async function markNotificationReadByTarget(params: {
  groupId?: string;
  pollId?: string;
  complaintId?: string;
  amenityBookingId?: string;
  ruleId?: string;
  noticeId?: string;
  visitorId?: string;
}): Promise<AppNotification> {
  const { data } = await client.post<ApiResponse<AppNotification>>('/notifications/read-by-target', null, {
    params,
  });
  return data.data;
}

export async function markAllNotificationsRead(
  audience?: NotificationAudience | null
): Promise<number> {
  const { data } = await client.post<ApiResponse<{ markedRead: number; unreadCount: number }>>(
    `/notifications/read-all${audience ? `?audience=${encodeURIComponent(audience)}` : ''}`
  );
  return data.data?.unreadCount ?? 0;
}

export async function fetchMemberProfile(): Promise<MemberProfile> {
  return getData<MemberProfile>('/member/profile');
}

export async function updateMemberProfile(payload: {
  firstName: string;
  lastName: string;
}): Promise<MemberProfile> {
  const { data } = await client.put<ApiResponse<MemberProfile>>('/member/profile', payload);
  return data.data;
}

export async function requestMemberEmailVerificationOtp(): Promise<{
  message: string;
  email: string;
  expiresInMinutes: number;
  token?: string;
}> {
  const { data } = await client.post<
    ApiResponse<{ message: string; email: string; expiresInMinutes: number; token?: string }>
  >('/member/profile/request-email-verification-otp');
  return data.data;
}

export async function completeMemberEmail(email: string): Promise<{
  message: string;
  email: string;
  expiresInMinutes: number;
  token?: string;
}> {
  const { data } = await client.post<
    ApiResponse<{ message: string; email: string; expiresInMinutes: number; token?: string }>
  >('/member/profile/complete-email', { email });
  return data.data;
}

export async function verifyMemberEmailOtp(otp: string): Promise<{
  message: string;
  emailVerified: boolean;
  profileCompletionRequired?: boolean;
  email?: string;
  token?: string;
}> {
  const { data } = await client.post<
    ApiResponse<{
      message: string;
      emailVerified: boolean;
      profileCompletionRequired?: boolean;
      email?: string;
      token?: string;
    }>
  >('/member/profile/verify-email-otp', { otp });
  return data.data;
}

// --- Visitor & Gate Keeper ---

export async function fetchChairmanVisitorDashboard(): Promise<ChairmanVisitorDashboard> {
  return cachedGet('overview:chairman-visitor', () =>
    getData<ChairmanVisitorDashboard>('/society/visitor-dashboard')
  );
}

export async function createDelivery(payload: {
  company: string;
  deliveryType: string;
  mobileNumber: string;
  deliveryPersonName?: string;
  memberIds: string[];
  remarks?: string;
}): Promise<{ deliveryBatchId: string; entries: VisitorDetail[] }> {
  const { data } = await client.post<ApiResponse<{ deliveryBatchId: string; entries: VisitorDetail[] }>>(
    '/gatekeeper/deliveries',
    payload
  );
  return data.data;
}

export function fetchDeliveryRegister(office: boolean, date?: string): Promise<import('../types/api').DeliveryRegister> {
  const path = office ? '/society/deliveries' : '/gatekeeper/deliveries';
  return getData<import('../types/api').DeliveryRegister>(date ? `${path}?date=${encodeURIComponent(date)}` : path);
}

export async function keepParcelAtGate(visitorId: string): Promise<VisitorDetail> {
  const { data } = await client.put<ApiResponse<VisitorDetail>>(`/gatekeeper/deliveries/${visitorId}/keep-at-gate`);
  return data.data;
}

export async function handOverParcel(visitorId: string, collectedBy: string): Promise<VisitorDetail> {
  const { data } = await client.put<ApiResponse<VisitorDetail>>(`/gatekeeper/deliveries/${visitorId}/hand-over`, {
    collectedBy,
  });
  return data.data;
}

export async function searchResidentsForVisitor(q: string): Promise<ResidentSearchResult[]> {
  return getData<ResidentSearchResult[]>(`/gatekeeper/visitors/residents/search${q ? `?q=${encodeURIComponent(q)}` : ''}`);
}

export async function createVisitorEntry(
  payload: {
    visitorName: string;
    mobileNumber: string;
    vehicleNumber?: string;
    visitorCount?: number;
    purpose: string;
    flatNumber: string;
    residentMemberId: string;
    expectedDurationMinutes?: number;
    remarks?: string;
  },
  photo?: { uri: string; fileName: string; mimeType: string } | null
): Promise<VisitorDetail> {
  if (photo) {
    const formData = new FormData();
    formData.append('visitorName', payload.visitorName);
    formData.append('mobileNumber', payload.mobileNumber);
    if (payload.vehicleNumber) formData.append('vehicleNumber', payload.vehicleNumber);
    formData.append('visitorCount', String(payload.visitorCount ?? 1));
    formData.append('purpose', payload.purpose);
    formData.append('flatNumber', payload.flatNumber);
    formData.append('residentMemberId', payload.residentMemberId);
    if (payload.expectedDurationMinutes != null) {
      formData.append('expectedDurationMinutes', String(payload.expectedDurationMinutes));
    }
    if (payload.remarks) formData.append('remarks', payload.remarks);

    const safeName = (photo.fileName || `visitor-${Date.now()}.jpg`).replace(/\s+/g, '_');
    const mimeType =
      photo.mimeType && photo.mimeType.startsWith('image/') ? photo.mimeType : 'image/jpeg';
    formData.append('photo', {
      uri: photo.uri,
      name: /\.(jpe?g|png|webp)$/i.test(safeName) ? safeName : `${safeName}.jpg`,
      type: mimeType,
    } as unknown as Blob);

    const { data } = await client.post<ApiResponse<VisitorDetail>>(
      '/gatekeeper/visitors/with-photo',
      formData,
      {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 120000,
      }
    );
    return data.data;
  }

  const { data } = await client.post<ApiResponse<VisitorDetail>>('/gatekeeper/visitors', payload);
  return data.data;
}

export async function fetchPendingVisitors(): Promise<VisitorSummary[]> {
  return getData<VisitorSummary[]>('/gatekeeper/visitors/pending');
}

export async function fetchGateKeeperVisitorHistory(params?: {
  status?: string;
  search?: string;
  residentMemberId?: string;
  from?: string;
  to?: string;
  page?: number;
  size?: number;
}): Promise<VisitorHistoryPage> {
  const query = new URLSearchParams();
  if (params?.status) query.set('status', params.status);
  if (params?.search) query.set('search', params.search);
  if (params?.residentMemberId) query.set('residentMemberId', params.residentMemberId);
  if (params?.from) query.set('from', params.from);
  if (params?.to) query.set('to', params.to);
  if (params?.page != null) query.set('page', String(params.page));
  if (params?.size != null) query.set('size', String(params.size));
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return getData<VisitorHistoryPage>(`/gatekeeper/visitors/history${suffix}`);
}

export async function fetchChairmanVisitorHistory(params?: {
  status?: string;
  search?: string;
  residentMemberId?: string;
  from?: string;
  to?: string;
  page?: number;
  size?: number;
}): Promise<VisitorHistoryPage> {
  const query = new URLSearchParams();
  if (params?.status) query.set('status', params.status);
  if (params?.search) query.set('search', params.search);
  if (params?.residentMemberId) query.set('residentMemberId', params.residentMemberId);
  if (params?.from) query.set('from', params.from);
  if (params?.to) query.set('to', params.to);
  if (params?.page != null) query.set('page', String(params.page));
  if (params?.size != null) query.set('size', String(params.size));
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return getData<VisitorHistoryPage>(`/society/visitors/history${suffix}`);
}

export async function checkInVisitor(visitorId: string): Promise<VisitorDetail> {
  const { data } = await client.put<ApiResponse<VisitorDetail>>(`/gatekeeper/visitors/${visitorId}/check-in`);
  return data.data;
}

export async function checkOutVisitor(visitorId: string): Promise<VisitorDetail> {
  const { data } = await client.put<ApiResponse<VisitorDetail>>(`/gatekeeper/visitors/${visitorId}/check-out`);
  return data.data;
}

export async function fetchMemberPendingVisitors(): Promise<VisitorSummary[]> {
  const page = await getData<VisitorHistoryPage>('/member/visitors/pending');
  return page.items ?? [];
}

export async function fetchMemberVisitorHistory(params?: {
  status?: string;
  search?: string;
  from?: string;
  to?: string;
  page?: number;
  size?: number;
}): Promise<VisitorHistoryPage> {
  const query = new URLSearchParams();
  if (params?.status) query.set('status', params.status);
  if (params?.search) query.set('search', params.search);
  if (params?.from) query.set('from', params.from);
  if (params?.to) query.set('to', params.to);
  if (params?.page != null) query.set('page', String(params.page));
  if (params?.size != null) query.set('size', String(params.size));
  const suffix = query.toString() ? `?${query.toString()}` : '';
  return getData<VisitorHistoryPage>(`/member/visitors/history${suffix}`);
}

export async function fetchMemberVisitorDetail(visitorId: string): Promise<VisitorDetail> {
  return getData<VisitorDetail>(`/member/visitors/${visitorId}`);
}

export async function approveVisitor(visitorId: string): Promise<VisitorDetail> {
  const { data } = await client.put<ApiResponse<VisitorDetail>>(`/member/visitors/${visitorId}/approve`);
  return data.data;
}

export async function rejectVisitor(visitorId: string, reason?: string): Promise<VisitorDetail> {
  const { data } = await client.put<ApiResponse<VisitorDetail>>(`/member/visitors/${visitorId}/reject`, { reason });
  return data.data;
}

export async function addGuestPass(input: GuestPassInput): Promise<VisitorSummary> {
  const { data } = await client.post<ApiResponse<VisitorSummary>>('/member/visitors', input);
  return data.data;
}

export async function cancelGuestPass(visitorId: string): Promise<VisitorDetail> {
  const { data } = await client.put<ApiResponse<VisitorDetail>>(`/member/visitors/${visitorId}/cancel`);
  return data.data;
}

// ---------------- v22 gate ----------------

/** Guard lets a guest in with the 6-digit code the resident shared. */
export async function checkInByCode(code: string): Promise<VisitorDetail> {
  const { data } = await client.post<ApiResponse<VisitorDetail>>('/gatekeeper/visitors/check-in-by-code', { code });
  return data.data;
}

export const searchGateVehicles = (q: string) =>
  getData<GateVehicle[]>(`/gatekeeper/vehicles/search?q=${encodeURIComponent(q)}`);

export const checkGateBlacklist = (mobile: string) =>
  getData<{ blocked: boolean; name?: string | null; reason?: string | null }>(
    `/gatekeeper/blacklist/check?mobile=${encodeURIComponent(mobile)}`,
    { skipGlobalLoader: true }
  );

export const fetchHelperByCode = (code: string) => getData<DailyHelper>(`/gatekeeper/helpers/by-code/${encodeURIComponent(code)}`);

export async function markHelperIn(code: string): Promise<HelperVisit> {
  const { data } = await client.post<ApiResponse<HelperVisit>>('/gatekeeper/helpers/in', { code });
  return data.data;
}

export async function markHelperOut(code: string): Promise<HelperVisit> {
  const { data } = await client.post<ApiResponse<HelperVisit>>('/gatekeeper/helpers/out', { code });
  return data.data;
}

export const fetchHelpersInside = () => getData<HelperVisit[]>('/gatekeeper/helpers/inside', { skipGlobalLoader: true });

/** Open SOS alerts for the guard, or every recent alert for the office. */
export const fetchSosAlerts = (scope: 'gate' | 'office') =>
  getData<SosAlert[]>(scope === 'gate' ? '/gatekeeper/sos' : '/society/sos', { skipGlobalLoader: true });

export async function respondSos(scope: 'gate' | 'office', id: string): Promise<SosAlert> {
  const { data } = await client.post<ApiResponse<SosAlert>>(`/${scope === 'gate' ? 'gatekeeper' : 'society'}/sos/${id}/respond`);
  return data.data;
}

export async function closeSos(scope: 'gate' | 'office', id: string): Promise<SosAlert> {
  const { data } = await client.post<ApiResponse<SosAlert>>(`/${scope === 'gate' ? 'gatekeeper' : 'society'}/sos/${id}/close`);
  return data.data;
}

export const fetchBlacklist = () => getData<BlacklistEntry[]>('/society/blacklist');

export async function addBlacklist(input: { mobileNumber?: string; name?: string; reason: string }): Promise<BlacklistEntry> {
  const { data } = await client.post<ApiResponse<BlacklistEntry>>('/society/blacklist', input);
  return data.data;
}

export async function removeBlacklist(id: string): Promise<void> {
  await client.delete(`/society/blacklist/${id}`);
}

export const fetchOfficeHelpers = () => getData<DailyHelper[]>('/society/helpers');

export async function createStaffGatePass(staffId: string): Promise<DailyHelper> {
  const { data } = await client.post<ApiResponse<DailyHelper>>(`/society/helpers/staff/${staffId}`);
  return data.data;
}

export async function removeOfficeHelper(id: string): Promise<void> {
  await client.delete(`/society/helpers/${id}`);
}

export const fetchMyHelpers = () => getData<DailyHelper[]>('/member/helpers');

export async function addMyHelper(input: { name: string; workType: string; mobileNumber?: string }): Promise<DailyHelper> {
  const { data } = await client.post<ApiResponse<DailyHelper>>('/member/helpers', input);
  return data.data;
}

export async function removeMyHelper(id: string): Promise<void> {
  await client.delete(`/member/helpers/${id}`);
}

export const fetchHelperMonth = (id: string, month?: string) =>
  getData<HelperMonth>(`/member/helpers/${id}/attendance${month ? `?month=${month}` : ''}`);

export async function raiseSos(note?: string): Promise<SosAlert> {
  const { data } = await client.post<ApiResponse<SosAlert>>('/member/sos', { note });
  return data.data;
}

export const fetchMySos = () => getData<SosAlert[]>('/member/sos', { skipGlobalLoader: true });

export async function cancelMySos(id: string): Promise<SosAlert> {
  const { data } = await client.post<ApiResponse<SosAlert>>(`/member/sos/${id}/cancel`);
  return data.data;
}

export async function fetchExpectedGuests(): Promise<VisitorSummary[]> {
  return getData<VisitorSummary[]>('/gatekeeper/visitors/expected');
}

export async function fetchFlatTenancies(): Promise<FlatTenancy[]> {
  return getData<FlatTenancy[]>('/society/flat-tenancies');
}

export async function addFlatTenancy(input: FlatTenancyInput): Promise<FlatTenancy> {
  const { data } = await client.post<ApiResponse<FlatTenancy>>('/society/flat-tenancies', input);
  return data.data;
}

export async function endFlatTenancy(tenancyId: string): Promise<FlatTenancy & { guestPassesEnded?: number }> {
  const { data } = await client.put<ApiResponse<FlatTenancy & { guestPassesEnded?: number }>>(
    `/society/flat-tenancies/${tenancyId}/end`
  );
  return data.data;
}

export async function fetchGateKeeperAssignments(): Promise<GateKeeperAssignment[]> {
  return getData<GateKeeperAssignment[]>('/society/gatekeepers');
}

export async function assignGateKeeper(payload: {
  name: string;
  phone: string;
  /** Sign-in password for the guard (they choose their own on first sign-in). */
  password: string;
}): Promise<GateKeeperAssignment> {
  const { data } = await client.post<ApiResponse<GateKeeperAssignment>>('/society/gatekeeper/assign', {
    name: payload.name,
    phone: payload.phone,
    encryptedPassword: encryptPasswordForLogin(payload.password),
  });
  return data.data;
}

export async function removeGateKeeper(assignmentId: string): Promise<void> {
  await client.delete(`/society/gatekeeper/remove/${assignmentId}`);
}

export async function setGateKeeperActive(assignmentId: string, active: boolean): Promise<GateKeeperAssignment> {
  const { data } = await client.put<ApiResponse<GateKeeperAssignment>>(
    `/society/gatekeeper/${assignmentId}/active`,
    { active }
  );
  return data.data;
}

export async function resetGateKeeperPassword(assignmentId: string, password: string): Promise<void> {
  await client.post(`/society/gatekeeper/${assignmentId}/reset-password`, {
    encryptedPassword: encryptPasswordForLogin(password),
  });
}

// ---------------------------------------------------------------- Society events & festivals

/** Staff / committee: event cards with totals. */
export async function fetchSocietyEvents(): Promise<{ events: SocietyEventListItem[]; canCreate: boolean }> {
  return getData<{ events: SocietyEventListItem[]; canCreate: boolean }>('/society/events');
}

/** Members: event cards with society totals + own contribution. */
export async function fetchMemberEvents(): Promise<SocietyEventListItem[]> {
  const data = await getData<{ events: SocietyEventListItem[] }>('/member/events');
  return data.events ?? [];
}

export async function fetchSocietyEventDetail(eventId: string): Promise<SocietyEventDetail> {
  return getData<SocietyEventDetail>(`/society/events/${eventId}`);
}

export async function fetchMemberEventDetail(eventId: string): Promise<MemberEventDetail> {
  return getData<MemberEventDetail>(`/member/events/${eventId}`);
}

export async function createSocietyEvent(payload: CreateSocietyEventPayload): Promise<SocietyEventDetail> {
  const { data } = await client.post<ApiResponse<SocietyEventDetail>>('/society/events', payload);
  return data.data;
}

export async function closeSocietyEvent(eventId: string, notifyMembers: boolean): Promise<SocietyEventDetail> {
  const { data } = await client.post<ApiResponse<SocietyEventDetail>>(`/society/events/${eventId}/close`, {
    notifyMembers,
  });
  return data.data;
}

export async function reopenSocietyEvent(eventId: string): Promise<SocietyEventDetail> {
  const { data } = await client.post<ApiResponse<SocietyEventDetail>>(`/society/events/${eventId}/reopen`, {});
  return data.data;
}

export async function fetchEventContributions(
  eventId: string
): Promise<{ contributionRequired: boolean; items: EventContributionRow[] }> {
  return getData<{ contributionRequired: boolean; items: EventContributionRow[] }>(
    `/society/events/${eventId}/contributions`
  );
}

export async function setEventContributionAmount(
  eventId: string,
  payload: { amount: number; applyTo: 'ALL_FLATS' | 'OCCUPIED_FLATS' | 'SELECTED'; flatIds?: string[] }
): Promise<{ updatedCount: number }> {
  const { data } = await client.put<ApiResponse<{ updatedCount: number }>>(
    `/society/events/${eventId}/contributions`,
    { mode: 'BULK', overwrite: true, ...payload }
  );
  return data.data;
}

export async function fetchEventTransactions(
  eventId: string,
  query: { view?: string; search?: string; page?: number; size?: number } = {}
): Promise<{ content: EventTransaction[]; totalElements: number; totalPages: number; number: number }> {
  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  });
  const suffix = params.toString() ? `?${params.toString()}` : '';
  return getData(`/society/events/${eventId}/transactions${suffix}`);
}

export async function recordEventEntry(
  eventId: string,
  payload: EventEntryPayload,
  receipts: { uri: string; fileName: string; mimeType: string }[] = []
): Promise<EventTransaction> {
  const url = `/society/events/${eventId}/transactions`;
  if (receipts.length === 0) {
    const { data } = await client.post<ApiResponse<EventTransaction>>(url, payload);
    return data.data;
  }
  const formData = new FormData();
  Object.entries(payload).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') formData.append(key, String(value));
  });
  receipts.forEach((file) => {
    formData.append('files', { uri: file.uri, name: file.fileName, type: file.mimeType } as unknown as Blob);
  });
  const { data } = await client.post<ApiResponse<EventTransaction>>(url, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data.data;
}

export async function eventEntryAction(
  eventId: string,
  txnId: string,
  action: EventEntryAction,
  extra: { reason?: string; paymentMethod?: EventPaymentMethod; referenceNo?: string } = {}
): Promise<EventTransaction> {
  const { data } = await client.post<ApiResponse<EventTransaction>>(
    `/society/events/${eventId}/transactions/${txnId}/action`,
    { action, ...extra }
  );
  return data.data;
}

export async function remindPendingEventContributions(
  eventId: string
): Promise<{ sentCount: number; skippedNoAppCount: number; skippedRecentlyRemindedCount: number }> {
  const { data } = await client.post<
    ApiResponse<{ sentCount: number; skippedNoAppCount: number; skippedRecentlyRemindedCount: number }>
  >(`/society/events/${eventId}/reminders`, {});
  return data.data;
}

export async function fetchEventCategories(): Promise<{ income: EventCategoryOption[]; expense: EventCategoryOption[] }> {
  return getData<{ income: EventCategoryOption[]; expense: EventCategoryOption[] }>(
    '/society/settings/event-categories'
  );
}

type MemberEventPayment = NonNullable<MyEventContribution['payments']>[number];

/** Member "I have paid" with UPI / bank reference and optional screenshot. */
export async function submitMemberEventPayment(
  eventId: string,
  payload: { amount: number; paymentMethod: EventPaymentMethod; referenceNo: string; txnDate?: string; note?: string },
  proof?: { uri: string; fileName: string; mimeType: string } | null
): Promise<MemberEventPayment> {
  const url = `/member/events/${eventId}/payments`;
  if (!proof) {
    const { data } = await client.post<ApiResponse<MemberEventPayment>>(url, payload);
    return data.data;
  }
  const formData = new FormData();
  Object.entries(payload).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') formData.append(key, String(value));
  });
  formData.append('proof', { uri: proof.uri, name: proof.fileName, type: proof.mimeType } as unknown as Blob);
  const { data } = await client.post<ApiResponse<MemberEventPayment>>(url, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data.data;
}

async function downloadToCache(path: string, fallbackName: string): Promise<{ uri: string; mimeType: string }> {
  const response = await client.get<ArrayBuffer>(path, { responseType: 'arraybuffer' });
  const disposition = response.headers['content-disposition'];
  const filename =
    parseContentDispositionFilename(typeof disposition === 'string' ? disposition : null) ?? fallbackName;
  const contentType = response.headers['content-type'];
  const mimeType = typeof contentType === 'string' ? contentType.split(';')[0] : 'application/pdf';
  const fileUri = await secureCachePath(filename);
  await FileSystem.writeAsStringAsync(fileUri, uint8ArrayToBase64(new Uint8Array(response.data)), {
    encoding: FileSystem.EncodingType.Base64,
  });
  return { uri: fileUri, mimeType };
}

/** PDF report saved to cache (staff: any type; members: summary only). */
export async function downloadEventReport(
  eventId: string,
  type: EventReportType,
  memberScope: boolean
): Promise<{ uri: string; mimeType: string }> {
  const path = memberScope ? `/member/events/${eventId}/report` : `/society/events/${eventId}/report?type=${type}`;
  return downloadToCache(path, `event-${type.toLowerCase()}.pdf`);
}

export async function downloadEventReceipt(
  eventId: string,
  txnId: string,
  index: number
): Promise<{ uri: string; mimeType: string }> {
  return downloadToCache(
    `/society/events/${eventId}/transactions/${txnId}/attachments/${index}`,
    `receipt-${txnId.slice(0, 8)}-${index + 1}`
  );
}

export { isEmailNotVerifiedError };

export { API_BASE_URL };

/** Shared HTTP client (auth + client-type headers) for feature service modules. */
export { client as apiClient };

export type AppVersionInfo = { minVersionCode: number; storeUrl: string };

/** Public: the oldest Android build the backend still supports. */
export async function fetchAppVersionInfo(): Promise<AppVersionInfo> {
  const { data } = await publicClient.get<AppVersionInfo>('/health/app-version', {
    timeout: 8000,
    headers: { 'X-Skip-Global-Loader': '1' },
  });
  return data;
}

/** Cancels this account's sign-in tokens on the server (all devices). Never throws: logout must always work. */
export async function revokeServerSession(): Promise<void> {
  try {
    await client.post('/auth/mobile/logout', {}, { timeout: 8000, headers: { 'X-Skip-Global-Loader': '1' } });
  } catch {
    // Offline or token already invalid: the local session is cleared anyway.
  }
}

// ---- v25: plan flat count (chairman asks with an email code; committee can report) ----

function deviceHeaders(): Record<string, string> {
  const model = [Device.manufacturer, Device.modelName, Device.osName, Device.osVersion].filter(Boolean).join(' ');
  const version = Constants.expoConfig?.version ?? '';
  const code = Constants.expoConfig?.android?.versionCode;
  return {
    'X-Device-Model': model.slice(0, 120),
    'X-App-Version': `${version}${code ? ` (${code})` : ''}`,
  };
}

export const fetchFlatCount = () =>
  getData<import('../types/api').FlatCountStatus>('/society/subscription/flat-count');

export async function startFlatCountChange(newCount: number, reason: string) {
  const { data } = await client.post<ApiResponse<import('../types/api').FlatCountStart>>(
    '/society/subscription/flat-count/requests',
    { newCount, reason },
    { headers: deviceHeaders() },
  );
  return data.data;
}

export async function confirmFlatCountChange(requestId: string, code: string) {
  const { data } = await client.post<ApiResponse<import('../types/api').FlatCountChange>>(
    `/society/subscription/flat-count/requests/${requestId}/confirm`,
    { code },
  );
  return data.data;
}

export async function cancelFlatCountChange(requestId: string) {
  const { data } = await client.post<ApiResponse<import('../types/api').FlatCountChange>>(
    `/society/subscription/flat-count/requests/${requestId}/cancel`,
  );
  return data.data;
}

export async function disputeFlatCountChange(requestId: string, note: string) {
  const { data } = await client.post<ApiResponse<import('../types/api').FlatCountChange>>(
    `/society/subscription/flat-count/requests/${requestId}/dispute`,
    { note },
  );
  return data.data;
}
