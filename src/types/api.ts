export interface ApiResponse<T> {
  message: string;
  data: T;
  timestamp: string;
}

/** A 3/6/9/12 month plan priced by the server for this society's flats (prices for the whole period). */
export interface DurationPlanCard {
  id: string;
  planId: string;
  name: string;
  months: number;
  label: string;
  flatCount: number;
  includedFlats: number;
  extraFlats: number;
  pricePerFlat: number;
  extraFlatPrice: number;
  baseAmount: number;
  extraFlatAmount: number;
  subtotal: number;
  gstPercent: number;
  gstAmount: number;
  total: number;
  /** Same as total (kept for older screens). */
  amount: number;
  monthlyEquivalent: number;
  trialDays: number;
  graceDays: number;
  /** When the paid period would start/end if bought now. */
  startsAt?: string;
  endsAt?: string;
}

/** Pricing snapshot stored with the society's last plan purchase. */
export interface SubscriptionPurchase {
  planCode: string;
  months: number;
  flatCount: number;
  includedFlats: number;
  extraFlats: number;
  pricePerFlat: number;
  extraFlatPrice: number;
  baseAmount: number;
  extraFlatAmount: number;
  subtotal: number;
  gstPercent: number;
  gstAmount: number;
  total: number;
  periodStart?: string | null;
  periodEnd?: string | null;
  paidAt?: string | null;
}

/** TRIAL, ACTIVE, EXPIRING (last days), GRACE_PERIOD, EXPIRED, PENDING. */
export type SubscriptionLifecycle = 'TRIAL' | 'ACTIVE' | 'EXPIRING' | 'GRACE_PERIOD' | 'EXPIRED' | 'PENDING' | string;

export interface SocietySubscriptionStatus {
  status: string;
  canAccessApp: boolean;
  renewRequired: boolean;
  needsPlanPurchase?: boolean;
  onTrial?: boolean;
  message?: string;
  portalUrl?: string;
  planId?: string;
  planName?: string;
  planCode?: string;
  price?: number;
  pricePerFlat?: number;
  flatCount?: number;
  trialDaysConfigured?: number;
  durationPlans?: DurationPlanCard[];
  billingMonths?: number;
  billingCycle?: string;
  memberLimit?: number;
  additionalMemberPrice?: number;
  additionalMemberSlots?: number;
  currentMemberCount?: number;
  effectiveMemberLimit?: number;
  unlimitedMembers?: boolean;
  membersRemaining?: number;
  daysUsed?: number;
  daysRemaining?: number;
  validUntil?: string | null;
  paidAt?: string | null;
  /** True while a Razorpay mandate renews the plan automatically. */
  autoRenew?: boolean;
  /** ACTIVE, PENDING (charge failed, retrying), HALTED, CANCELLED, COMPLETED; null when never set up. */
  autoRenewStatus?: string | null;
  nextChargeAt?: string | null;
  nextChargeAmount?: number | null;
  periodStart?: string | null;
  lifecycleStatus?: SubscriptionLifecycle;
  graceDays?: number;
  graceEndsAt?: string | null;
  graceDaysRemaining?: number;
  inGracePeriod?: boolean;
  expiringSoon?: boolean;
  lastPurchase?: SubscriptionPurchase;
}

export interface PlanPriceBreakdown {
  basePrice: number;
  includedMemberLimit: number;
  additionalMemberSlots: number;
  additionalMemberPrice: number;
  additionalMembersTotal: number;
  fullPeriodTotal: number;
}

export interface UpgradeQuote {
  currentPlanName: string;
  newPlanName: string;
  amountDue: number;
  billingCycle?: string;
  creditFromCurrentPlan?: number;
  chargeForNewPlan?: number;
  daysUsed?: number;
  daysRemaining?: number;
  unusedTimeRatio?: number;
  targetAdditionalMemberSlots?: number;
  newPriceBreakdown?: PlanPriceBreakdown;
  minimumChargeApplied?: boolean;
}

export interface AdditionalMembersQuote {
  additionalMembers: number;
  pricePerMember: number;
  amountDue: number;
  newEffectiveLimit: number;
}

export interface PublicSubscriptionPlan {
  additionalMemberPrice?: number;
  id: string;
  code: string;
  name: string;
  description: string;
  billingCycle: 'MONTHLY' | 'YEARLY';
  price: number;
  memberLimit: number;
  active: boolean;
}

export interface LoginAccountOption {
  memberId: string | null;
  userId: string;
  societyId: string;
  societyName: string;
  role: string;
  email: string;
  flatNumber: string;
  displayName: string;
}

export type FlatNumberFormat = 'FLOOR' | 'SEQUENTIAL' | 'CUSTOM' | 'EXPLICIT';

export type EmailLoginVerifyResult =
  | ({ selectionRequired: false; onboardingRequired?: false } & LoginData)
  | {
      selectionRequired: true;
      onboardingRequired?: false;
      selectionToken: string;
      accounts: LoginAccountOption[];
    }
  | {
      onboardingRequired: true;
      selectionRequired?: false;
      selectionToken: string;
      accounts?: LoginAccountOption[];
    };

export interface OnboardingSocietyOption {
  societyId: string;
  societyName: string;
  totalFlats?: number | null;
  totalBuildings?: number | null;
  openFlats: number;
}

export interface OnboardingOpenFlat {
  flatId: string;
  flatNumber: string;
  /** Present when a reserved (unlinked) member already exists for claim flows. */
  memberId?: string | null;
}

/** Society flat inventory row for office dropdowns (add/edit member, income, etc.). */
export interface SocietyInventoryFlat {
  flatId: string;
  flatNumber: string;
  status?: string | null;
  available: boolean;
  memberId?: string | null;
}

export interface LoginData {
  token: string;
  /** v20: renewal token for the short login; stored in its own secure key, never inside the user record. */
  refreshToken?: string;
  role: string;
  societyId: string | null;
  firstLogin: boolean;
  userId: string;
  activeMemberId?: string | null;
  subscription?: SocietySubscriptionStatus;
  memberProfile?: {
    memberId: string;
    flatNumber: string;
    name: string;
    email: string;
  };
  canSwitchToMemberView?: boolean;
  email?: string;
  emailVerified?: boolean;
  /** True when member must capture/verify email before using the app. */
  profileCompletionRequired?: boolean;
  /** True when stored email is a phone-login placeholder, not a real inbox. */
  emailNeedsCapture?: boolean;
  firstName?: string;
  lastName?: string;
}

export interface MemberProfile {
  memberId: string;
  firstName: string;
  lastName: string;
  fullName: string;
  email: string;
  flatNumber: string;
  phone: string;
  emailVerified: boolean;
  emailVerificationRequired: boolean;
  profileCompletionRequired?: boolean;
  emailNeedsCapture?: boolean;
  societyName: string;
}

export interface NavModule {
  code: string;
  title: string;
  routePath: string;
  icon: string;
  sortOrder: number;
}

export interface SocietyOverview {
  societyId: string;
  societyName: string;
  totalIncome: number;
  totalMaintenanceIncome?: number;
  totalOtherIncome?: number;
  totalExpenses: number;
  /** Opening cash in hand plus cash received minus cash paid since the start date. */
  cashOnHand: number;
  /** Opening bank balance plus online money in minus online money out since the start date. */
  bankBalance?: number;
  /** Start date of the society's books in the app; null until opening balances are set. */
  openingBalanceDate?: string | null;
  expenseCount: number;
  totalUsers: number;
  /** The fields below are absent on servers older than v19. */
  totalOutstanding?: number;
  /** null when the society's plan has no Complaints. */
  openComplaints?: number | null;
  /** null when the society's plan has no Visitors. */
  todayVisitors?: number | null;
  thisMonth?: MonthTotals;
  lastMonth?: MonthTotals;
}

export interface MonthTotals {
  /** YYYY-MM */
  month: string;
  income: number;
  expenses: number;
  net: number;
}

export interface OpeningDueRow {
  memberId: string;
  flatNumber: string;
  memberName: string;
  openingDue: number;
  note: string;
  /** Maintenance was already recorded after this due, so it can no longer be changed. */
  locked: boolean;
}

export interface OpeningBalances {
  asOfDate: string | null;
  openingCashBalance: number;
  openingBankBalance: number;
  configured: boolean;
  updatedAt?: string | null;
  canEdit: boolean;
  totalOpeningDues: number;
  openingDuesStillPending: number;
  memberDues: OpeningDueRow[];
}

export interface OpeningDuesValidation {
  summary: { total: number; valid: number; invalid: number; totalOpeningDues: number; canImport: boolean };
  rows: { rowNumber: number; flatNumber: string; memberName: string; openingDue: number; note: string; valid: boolean; errors: string[] }[];
}

export interface MemberOverview {
  societyId: string;
  societyName: string;
  memberId: string;
  memberName: string;
  flatNumber: string;
  email: string;
  phone: string;
  lastPaymentAmount: number;
  lastPaymentDate: string | null;
  totalDueAmount: number;
  remainingDueAmount: number;
  paymentType: string;
  /** The society has added the bank details members pay into. */
  bankDetailsConfigured?: boolean;
  payableAmount?: number;
  /** Something is due and the member can submit a payment with a screenshot. */
  canSubmitPayment?: boolean;
  maintenanceFromMonth?: string;
  maintenanceToMonth?: string;
  paymentUnavailableMessage?: string;
  /** OWNER, OWNER_RENTED_OUT (owner while a tenant lives there) or TENANT. */
  occupancy?: 'OWNER' | 'OWNER_RENTED_OUT' | 'TENANT';
  canManageGuests?: boolean;
  maintenanceVisible?: boolean;
  rentalStartDate?: string;
  rentalEndDate?: string;
}

/** Bank account members pay maintenance into (set by the chairman). */
export interface SocietyBankDetails {
  configured: boolean;
  accountHolderName: string;
  bankName: string;
  bankBranch: string;
  accountNumber: string;
  ifsc: string;
  upiId: string;
  paymentInstructions: string;
  /** The chairman uploaded the society's payment QR (UPI / bank). */
  hasQrCode?: boolean;
  qrUpdatedAt?: string | null;
  updatedAt?: string | null;
  /** Office view only: true for the chairman. */
  canEdit?: boolean;
}

export type MaintenancePaymentStatus =
  | 'PENDING_REVIEW'
  | 'APPROVED'
  | 'REJECTED'
  // online (Cashfree) checkout not finished; the server normally hides these
  | 'GATEWAY_PENDING'
  | 'GATEWAY_FAILED'
  // older online payments, kept as history
  | 'PENDING'
  | 'COMPLETED'
  | 'FAILED'
  | 'REFUND_REQUIRED';

export type MaintenancePaymentMethod = 'UPI' | 'BANK_TRANSFER' | 'CHEQUE' | 'OTHER' | 'ONLINE';

/** A maintenance payment a member submitted with a screenshot (or an older online payment). */
export interface MaintenancePaymentSubmission {
  id: string;
  memberId: string;
  memberName: string;
  flatNumber: string;
  maintenanceFromMonth: string;
  maintenanceToMonth: string;
  amount: number;
  paymentMethod?: MaintenancePaymentMethod | null;
  referenceNo?: string | null;
  paidOn?: string | null;
  memberNote?: string | null;
  hasScreenshot: boolean;
  status: MaintenancePaymentStatus;
  /** v21: FOUND in an uploaded bank statement, NOT_FOUND although a statement covers the date, or NO_STATEMENT. */
  bankCheck?: 'FOUND' | 'NOT_FOUND' | 'NO_STATEMENT';
  /** v26: APP, or LINK when sent from the flat's pay link. */
  source?: 'APP' | 'LINK';
  rejectionReason?: string | null;
  reviewedByName?: string | null;
  reviewedAt?: string | null;
  expenseId?: string | null;
  /** Paid online through Cashfree (settled to the society's account). */
  online?: boolean;
  gatewayOrderId?: string | null;
  gatewayPaymentId?: string | null;
  createdAt: string;
}

export interface MemberMaintenanceDue {
  alreadyPaid: boolean;
  alreadyPaidMessage: string;
  monthlyMaintenanceAmount: number;
  carryForwardDue: number;
  penaltyAmount: number;
  /** v20: GST included in the payable amount; missing from older servers. */
  gstAmount?: number;
  /** v21: maintenance and each charge for one month. */
  breakdown?: AmountLine[];
  /** v21: months paid from the current month (1 = normal), and the advance discount taken. */
  monthsAhead?: number;
  discountAmount?: number;
  advance?: {
    options: number[];
    available: boolean;
    reason?: string | null;
    discount6?: number | null;
    discount12?: number | null;
  };
  totalDueAmount: number;
  payableAmount: number;
  maintenanceFromMonth: string;
  maintenanceToMonth: string;
  description: string;
  bankDetails: SocietyBankDetails;
  hasPendingSubmission: boolean;
  canSubmit: boolean;
  submitUnavailableMessage?: string;
  submissions: MaintenancePaymentSubmission[];
  /** v26: UPI note with the flat code (shows in the society's bank statement), and a UPI link / QR with amount + note. */
  upiNote?: string;
  upiLink?: string | null;
  upiQrAvailable?: boolean;
  /** Online payment through Cashfree, when the society has turned it on. */
  onlinePayment?: { available: boolean; provider?: string; message?: string };
}

/** Checkout opened for exactly what is due; the app opens checkoutUrl in the browser. */
export interface OnlineMaintenanceOrder {
  orderId: string;
  amount: number;
  description: string;
  checkoutUrl: string | null;
}

export interface OnlineMaintenanceConfirmation extends MaintenancePaymentSubmission {
  paid: boolean;
  stillPending: boolean;
}

/** Society office: online maintenance payments (Cashfree Easy Split to the society's own account). */
export interface OnlinePaymentsStatus {
  gatewayAvailable: boolean;
  bankDetailsSaved: boolean;
  societyPan?: string | null;
  canEdit: boolean;
  status: 'NOT_SET_UP' | 'PENDING' | 'ACTIVE' | 'FAILED';
  onlinePaymentsOn: boolean;
  gatewayStatus?: string | null;
  accountLast4?: string | null;
  ifsc?: string | null;
  bankChangedSinceSetup?: boolean;
  lastError?: string | null;
  verifiedAt?: string | null;
}

export interface MemberPaymentPage {
  items: MaintenancePaymentSubmission[];
  page: number;
  size: number;
  totalItems: number;
  totalPages: number;
  canReview?: boolean;
}

export interface MemberMaintenanceCheckout {
  required: boolean;
  paymentId: string;
  amountInr: number;
  description: string;
  maintenanceFromMonth: string;
  maintenanceToMonth: string;
  keyId?: string;
  orderId?: string;
  /** Auto-renew mandate (Razorpay Subscriptions); Checkout uses it instead of orderId. */
  subscriptionId?: string;
  amount?: number;
  currency?: string;
  societyName?: string;
  memberName?: string;
  flatNumber?: string;
  message?: string;
  prefill?: {
    name?: string;
    email?: string;
    contact?: string;
  };
}

export interface RecentExpense {
  expenseId: string;
  entryType?: 'INCOME' | 'EXPENSE';
  category: string;
  memberName?: string;
  memberEmail?: string;
  flatNumber?: string;
  description: string;
  amount: number;
  expenseDate: string | null;
  maintenanceFromMonth?: string;
  maintenanceToMonth?: string;
  paymentType?: string;
  monthlyMaintenanceAmount?: number;
  carryForwardDue?: number;
  penaltyAmount?: number;
  totalDueAmount?: number;
  remainingDueAmount?: number;
  createdAt: string | null;
  /** v20 ledger details; older servers leave these out. */
  receiptNo?: string;
  waivedAmount?: number;
  waiverReason?: string;
  payee?: string;
  voucherNo?: string;
  referenceNo?: string;
  hasAttachment?: boolean;
}

export interface PendingMaintenanceMember {
  memberId: string;
  memberName: string;
  memberEmail: string;
  flatNumber: string;
  lastPaidAmount: number;
  totalDueAmount: number;
  remainingDueAmount: number;
  lastPaymentDate: string | null;
  lastPaymentType: string;
  /** v20 defaulter details; older servers leave these out. */
  unpaidMonths?: number;
  oldestUnpaidMonth?: string | null;
  daysOverdue?: number;
  ageGroup?: 'NOT_DUE' | '0-30' | '31-60' | '61-90' | '90+';
}

export interface MaintenanceSettings {
  defaultMaintenanceAmount: number;
  /** Monthly maintenance for shops; null / empty = shops pay the default amount. */
  shopMaintenanceAmount?: number | null;
  maintenancePenaltyGraceDay: number;
  maintenancePenaltyAmount: number;
  allowCustomMemberMaintenance: boolean;
  /** v20: FIXED late fee per month, or INTEREST % a year. Older servers leave these out. */
  lateFeeMode?: 'FIXED' | 'INTEREST';
  lateInterestRate?: number | null;
  gstEnabled?: boolean;
  gstRate?: number;
  gstThreshold?: number;
  /** v21: optional early-payment discount (%) for 6 and 12 months ahead. */
  advanceDiscount6?: number | null;
  advanceDiscount12?: number | null;
  /** v21: numbered monthly bills on the 1st (off unless turned on). */
  billingEnabled?: boolean;
  /** v21: maintenance per sq ft for flats with an area (null = not used). */
  maintenanceSqftRate?: number | null;
  configured: boolean;
}

export interface ReportSummary {
  totalMaintenanceCollected: number;
  totalOtherIncome?: number;
  totalExpenseOutflow: number;
  netBalance: number;
  totalPenaltyCollected: number;
  totalPending: number;
  /** v20, only when a date range was asked for. */
  from?: string | null;
  to?: string;
  openingBalance?: number;
  closingBalance?: number;
}

/** Inclusive dates (YYYY-MM-DD); both empty means lifetime. */
export interface ReportRange {
  from?: string;
  to?: string;
}

export interface BookRow {
  expenseId: string;
  date: string;
  particulars: string;
  category: string;
  mode: 'CASH' | 'BANK';
  voucherNo?: string | null;
  referenceNo?: string | null;
  in: number;
  out: number;
  balance: number;
}

export interface BookReport {
  mode: 'CASH' | 'BANK' | 'ALL';
  from: string | null;
  to: string;
  openingBalance: number;
  totalIn: number;
  totalOut: number;
  closingBalance: number;
  rows: BookRow[];
}

export interface FlatStatementRow {
  date: string | null;
  particulars: string;
  charge: number;
  paid: number;
  mode?: string | null;
  referenceNo?: string | null;
  balance: number;
}

export interface FlatStatement {
  memberId: string;
  flatNumber: string;
  memberName: string;
  totalCharged: number;
  totalPaid: number;
  closingBalance: number;
  outstanding: number;
  rows: FlatStatementRow[];
}

export interface BillRow {
  billId: string;
  billNo: string;
  month: string;
  flatNumber: string;
  memberName: string;
  issueDate: string;
  dueDate: string;
  monthAmount: number;
  gstAmount: number;
  arrears: number;
  total: number;
  status: 'PAID' | 'PARTLY_PAID' | 'UNPAID';
  lateFeeNote?: string | null;
  lines?: AmountLine[];
}

export interface BillsMonth {
  month: string;
  enabled: boolean;
  canManage: boolean;
  count: number;
  billed: number;
  counts: Record<'PAID' | 'PARTLY_PAID' | 'UNPAID', number>;
  bills: BillRow[];
}

export type ChargeMethod = 'FIXED' | 'PER_SQFT' | 'PER_VEHICLE' | 'METERED' | 'PERCENT_OF_MAINTENANCE';
export type ChargeTarget = 'ALL' | 'FLATS' | 'SHOPS' | 'RENTED' | 'SELECTED';

export interface ChargeHeadRow {
  chargeId: string;
  name: string;
  kind: 'MONTHLY' | 'ONE_TIME';
  method: ChargeMethod;
  rate: number;
  twoWheelerRate?: number | null;
  appliesTo: ChargeTarget;
  selectedMemberIds: string[];
  fromMonth: string;
  untilMonth?: string | null;
  gstApplicable: boolean;
  description: string;
  running: boolean;
  ended: boolean;
}

export interface ChargeList {
  charges: ChargeHeadRow[];
  canManage: boolean;
  thisMonth: string;
}

export interface MeterReadingSheet {
  chargeId: string;
  name: string;
  rate: number;
  month: string;
  rows: { memberId: string; flatNumber: string; name: string; previous: number | null; current: number | null; units: number | null; amount: number | null }[];
}

export interface FlatAreaRow {
  memberId: string;
  flatNumber: string;
  name: string;
  areaSqft: number | null;
}

export interface AmountLine {
  name: string;
  amount: number;
  note?: string;
}

export type BankLineStatus = 'MATCHED' | 'AMOUNT_DIFFERS' | 'ALREADY_RECORDED' | 'UNKNOWN' | 'APPROVED';

export interface BankStatementLine {
  lineId: string;
  date: string;
  amount: number;
  narration?: string | null;
  reference?: string | null;
  utr?: string | null;
  status: BankLineStatus;
  paymentId?: string;
  flatNumber?: string;
  memberName?: string;
  submittedAmount?: number;
  /** v26: recorded for a flat straight from this line. */
  recordedFlat?: string;
  recordedBy?: string;
  recordedAt?: string;
  /** v26: flat found from the UPI note (flat code) in the narration. */
  suggestedMemberId?: string;
  suggestedFlat?: string;
  suggestedName?: string;
}

/** v26: a flat's private pay link. */
export interface PayLink {
  memberId: string;
  flatNumber: string;
  memberName: string;
  url: string;
  createdAt?: string | null;
  shareText: string;
}

export interface BankStatementDetail {
  statementId: string;
  fileName?: string | null;
  from: string | null;
  to: string | null;
  creditCount: number;
  newCount: number;
  alreadyUploaded: number;
  totalCredits: number;
  counts: Record<BankLineStatus, number>;
  lines: BankStatementLine[];
  notInBank: { paymentId: string; flatNumber: string; memberName: string; amount: number; referenceNo: string; paidOn: string | null }[];
  approvedNow?: number;
  failed?: string[];
}

export interface BankStatementSummary {
  statementId: string;
  fileName?: string | null;
  from: string | null;
  to: string | null;
  creditCount: number;
  newCount: number;
  uploadedByName?: string | null;
  uploadedAt: string;
}

export interface NoticeReadStatus {
  noticeId: string;
  recipients: number;
  read: number;
  unread: { name: string; flatNumber: string; tenant: boolean }[];
  lastRemindedAt?: string | null;
}

export interface TeamMember {
  userId: string;
  name: string;
  email: string;
  role: 'CHAIRMAN' | 'TREASURER' | 'USER' | 'AUDITOR';
  roleLabel: string;
  active: boolean;
  invitePending: boolean;
  isMe: boolean;
}

export interface OfficeTeam {
  members: TeamMember[];
  canManage: boolean;
  roles: { value: string; label: string }[];
}

export interface ActivityRow {
  id: string;
  module: string;
  action: string;
  actorName?: string | null;
  amount?: number | null;
  summary?: string | null;
  createdAt: string;
}

export interface FinancialYearRow {
  fyStart: number;
  label: string;
  from: string;
  to: string;
  ended: boolean;
  closed: boolean;
  closedAt?: string | null;
  closedByName?: string | null;
  reopenedAt?: string | null;
  reopenedByName?: string | null;
  reopenReason?: string | null;
}

export interface FinancialYears {
  years: FinancialYearRow[];
  canClose: boolean;
  canReopen: boolean;
}

export interface StatementHead {
  head: string;
  amount: number;
}

export interface ReceiptsPayments {
  label: string;
  from: string;
  to: string;
  openingCash: number;
  openingBank: number;
  receipts: StatementHead[];
  totalReceipts: number;
  payments: StatementHead[];
  totalPayments: number;
  closingCash: number;
  closingBank: number;
}

export interface IncomeExpenditure {
  label: string;
  from: string;
  to: string;
  maintenanceBilled: number;
  lateFeesBilled: number;
  gstBilled: number;
  otherIncome: StatementHead[];
  totalIncome: number;
  expenditure: StatementHead[];
  totalExpenditure: number;
  surplus: number;
  billedStillUnpaid: number;
  note: string;
}

export interface LedgerCategoryOption {
  value: string;
  label: string;
}

export interface MonthlyMaintenanceReportRow {
  month: string;
  collected: number;
  penalty: number;
  totalDue: number;
  pending: number;
}

export interface ExpenseCategoryReportRow {
  category: string;
  amount: number;
  /** v20: "Bank charges". */
  label?: string;
}

export interface PaymentModeReport {
  cashIn: number;
  onlineIn: number;
  cashOut: number;
  onlineOut: number;
}

export interface SocietyMember {
  id: string;
  name: string;
  email: string;
  flatNumber: string;
  phone: string;
  customMaintenanceAmount?: number;
  createdAt: string | null;
  lastLoginAt?: string | null;
  ownershipLabel?: string;
  isTreasurer?: boolean;
}

export interface DirectoryEntry {
  id: string;
  name: string;
  flatNumber: string;
  phone: string;
  email?: string;
  lastLoginAt?: string | null;
  ownershipLabel?: string;
  isTreasurer?: boolean;
}

export type FamilyRelationship = 'SPOUSE' | 'CHILD' | 'PARENT' | 'OTHER';
export type MemberVehicleType = 'TWO_WHEELER' | 'FOUR_WHEELER' | 'OTHER';

export interface MemberFamilyMember {
  id: string;
  name: string;
  relationship: FamilyRelationship;
  phone?: string | null;
  age?: number | null;
  adult: boolean;
  createdAt: string;
}

export interface MemberVehicleRecord {
  id: string;
  vehicleType: MemberVehicleType;
  registrationNumber: string;
  makeModel?: string | null;
  color?: string | null;
  parkingSlot?: string | null;
  createdAt: string;
}

export interface FamilyMemberPayload {
  name: string;
  relationship: FamilyRelationship;
  phone?: string;
  age?: number;
  adult?: boolean;
}

export interface VehiclePayload {
  vehicleType: MemberVehicleType;
  registrationNumber: string;
  makeModel?: string;
  color?: string;
  parkingSlot?: string;
}

export interface MemberUploadResult {
  added: number;
  skipped: number;
  duplicates: number;
}

export interface MemberExcelValidationRow {
  rowNumber: number;
  name: string;
  email: string;
  flatNumber: string;
  phone: string;
  customMaintenanceAmount: number;
  valid: boolean;
  errors: string[];
}

export interface MemberExcelValidation {
  summary: {
    total: number;
    valid: number;
    invalid: number;
    canImport: boolean;
  };
  rows: MemberExcelValidationRow[];
}

export interface UpdateMemberPayload {
  name: string;
  flatNumber: string;
  phone: string;
  customMaintenanceAmount: number | null;
}

export interface SocietyContractRow {
  id: string;
  contractType: string;
  vendorName: string;
  referenceNote: string;
  startDate: string;
  endDate: string;
  contractValue: number;
  weekBeforeExpiryReminderSent: boolean;
  createdAt: string;
}

export interface SocietyContractTypeOption {
  id: string;
  code: string;
  label: string;
  sortOrder: number;
}

export interface ReportEmailPayload {
  sendToAllMembers: boolean;
  memberIds: string[];
  customEmails: string[];
  includeAllReports: boolean;
  reportTypes: string[];
}

export interface ReportDownloadPayload {
  includeAllReports: boolean;
  reportTypes: string[];
}

export interface ReportEmailResult {
  sentCount: number;
  reportCount: number;
  recipients: string[];
}

export interface ChatMessage {
  id: string;
  body: string;
  messageType?: 'TEXT' | 'POLL' | 'IMAGE';
  pollId?: string;
  poll?: PollDetail;
  attachmentUrl?: string;
  localPreviewUri?: string;
  sentAt: string;
  readAt: string | null;
  senderUserId: string;
  senderName: string;
  senderRole: string;
  senderFlat?: string;
  mine: boolean;
  /** Client-only optimistic fields (not from API). */
  clientId?: string;
  localStatus?: 'sending' | 'sent' | 'failed';
}

export interface ChatGroupSummary {
  conversationId: string;
  groupName: string;
  societyName?: string;
  lastMessagePreview?: string | null;
  lastMessageAt?: string | null;
  unreadCount: number;
  memberCount: number;
}

export interface ChatThread {
  conversationId: string | null;
  groupName?: string;
  societyName?: string;
  peerName: string;
  unreadCount: number;
  firstUnreadMessageId?: string | null;
  hasMoreOlder?: boolean;
  memberCount?: number;
  messages: ChatMessage[];
}

export interface ChatThreadQuery {
  limit?: number;
  before?: string;
  after?: string;
}

export interface PollOption {
  optionId: string;
  label: string;
  sortOrder: number;
  voteCount?: number;
  percentage?: number;
  voters?: { userId: string; name: string; votedAt: string }[];
}

export interface PollSummary {
  pollId: string;
  question: string;
  status: 'ACTIVE' | 'CLOSED';
  allMembers: boolean;
  createdAt: string;
  closedAt: string | null;
  expiresAt?: string | null;
  expired?: boolean;
  totalVotes: number;
  participantCount: number;
  hasVoted: boolean;
  canVote: boolean;
  showResults: boolean;
  createdByName?: string;
}

export interface PollDetail extends PollSummary {
  myVoteOptionId?: string;
  options: PollOption[];
  sharedToCount?: number;
}

export interface ComplaintSummary {
  complaintId: string;
  subject: string;
  category: string;
  status: string;
  createdAt: string;
  resolvedAt: string | null;
  memberName?: string;
  flatNumber?: string;
  /** v20: "Ramesh (Plumber)"; older servers leave these out. */
  assignedTo?: string | null;
  /** v20: 1 to 5 stars once resolved. */
  rating?: number | null;
  canRate?: boolean;
  dueDate?: string | null;
  overdue?: boolean;
}

export interface ComplaintHistoryEntry {
  action: 'CREATED' | 'STATUS' | 'ASSIGNED' | 'DUE_DATE' | 'NOTE' | string;
  fromStatus?: string | null;
  toStatus?: string | null;
  detail?: string | null;
  note?: string | null;
  byName?: string | null;
  createdAt: string;
}

export interface ComplaintDetail extends ComplaintSummary {
  description: string;
  chairmanNote?: string | null;
  memberId?: string;
  attachments?: { index: number; url: string; memberUrl?: string }[];
  ratingComment?: string | null;
  /** v20, office only. */
  assignedStaffId?: string | null;
  assignedStaffPhone?: string | null;
  assignedUserId?: string | null;
  allowedStatuses?: string[];
  /** v20: every change, oldest first. */
  history?: ComplaintHistoryEntry[];
}

export interface ComplaintAssignees {
  staff: { id: string; name: string; designation?: string | null; phone?: string | null }[];
  committee: { id: string; name: string; role: string }[];
}

export interface RuleSummary {
  ruleId: string;
  subject: string;
  description: string;
  createdAt: string;
  createdByName?: string;
}

export type RuleDetail = RuleSummary;

export interface NoticeSummary {
  noticeId: string;
  subject: string;
  description: string;
  createdAt: string;
  createdByName?: string;
}

export type NoticeDetail = NoticeSummary;

export interface SocietyProfile {
  societyId: string;
  name: string;
  address: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  aboutDescription: string | null;
  yearEstablished: number | null;
  totalFlats: number | null;
  totalBlocks: number | null;
  registrationNumber: string | null;
  amenitiesSummary: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
}

export interface AmenityBookingSummary {
  bookingId: string;
  amenityType: string;
  amenityLabel: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  status: string;
  createdAt: string;
  notes?: string | null;
  memberName?: string;
  flatNumber?: string;
  memberId?: string;
  mine?: boolean;
}

export type AmenityBookingDetail = AmenityBookingSummary;

export interface AppNotification {
  notificationId: string;
  type: string;
  title: string;
  subtitle: string;
  body: string;
  audienceRole?: 'CHAIRMAN' | 'MEMBER' | 'GATEKEEPER';
  groupId?: string;
  pollId?: string;
  complaintId?: string;
  amenityBookingId?: string;
  ruleId?: string;
  noticeId?: string;
  visitorId?: string;
  eventId?: string;
  meetingId?: string;
  tharavId?: string;
  societyId?: string;
  read: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPage {
  items: AppNotification[];
  hasMore: boolean;
  nextOffset: number;
}

export interface VisitorSummary {
  id: string;
  visitorName: string;
  mobileNumber: string;
  flatNumber: string;
  residentName: string;
  vehicleNumber?: string | null;
  visitorCount: number;
  purpose: string;
  status: string;
  photoPath?: string | null;
  photoUrl?: string | null;
  memberPhotoUrl?: string | null;
  createdAt: string;
  approvedAt?: string | null;
  entryTime?: string | null;
  exitTime?: string | null;
  ownerName?: string | null;
  currentTenantName?: string | null;
  addedByName?: string | null;
  addedByResident?: boolean;
  guestRelationship?: string | null;
  validFrom?: string | null;
  validUntil?: string | null;
  /** v20 deliveries; older servers leave these out. */
  visitType?: 'VISITOR' | 'DELIVERY';
  deliveryCompany?: string | null;
  deliveryType?: string | null;
  deliveryBatchId?: string | null;
  parcelStatus?: 'AT_GATE' | 'COLLECTED' | null;
  parcelKeptAt?: string | null;
  collectedByName?: string | null;
  collectedAt?: string | null;
  keptByName?: string | null;
  handedOverByName?: string | null;
  /** False when nobody in the flat uses the app (the guard calls instead). */
  residentOnApp?: boolean;
  /** v22: 6-digit gate code of an unused guest pass; only the flat's household gets it. */
  entryCode?: string | null;
}

export interface DeliveryRegister {
  date: string;
  count: number;
  couriers: number;
  atGateCount: number;
  items: VisitorSummary[];
  atGate: VisitorSummary[];
}

export interface VisitorDetail extends VisitorSummary {
  expectedDurationMinutes?: number | null;
  remarks?: string | null;
  rejectionReason?: string | null;
  approvalExpiresAt?: string | null;
  residentMemberId?: string;
  durationMinutes?: number;
}

export interface VisitorHistoryPage {
  items: VisitorSummary[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface GateKeeperDashboard {
  societyName?: string;
  todayTotal: number;
  pendingApproval: number;
  approved: number;
  rejected: number;
  recent: VisitorSummary[];
}

export interface ChairmanVisitorDashboard {
  todayTotal: number;
  approved: number;
  rejected: number;
  pending: number;
  checkedIn: number;
  recentLogs: VisitorSummary[];
}

export interface GateKeeperAssignment {
  id: string;
  userId: string;
  displayName: string;
  phone: string;
  active: boolean;
  assignedAt: string;
}

export interface ResidentSearchResult {
  memberId: string;
  flatNumber: string;
  name: string;
  phone?: string | null;
  /** v20: false when nobody in the flat uses the app. */
  residentOnApp?: boolean;
}

// ---------------------------------------------------------------- Society events & festivals

export type SocietyEventType = 'FESTIVAL' | 'EVENT' | 'FUNCTION' | 'SPORTS' | 'CULTURAL' | 'OTHER';
export type SocietyEventPhase = 'UPCOMING' | 'ONGOING' | 'ENDED' | 'CLOSED' | 'CANCELLED';
export type EventEntryKind = 'CONTRIBUTION' | 'INCOME' | 'EXPENSE';
export type EventEntryStatus = 'CONFIRMED' | 'PENDING_VERIFICATION' | 'PENDING_APPROVAL' | 'UNPAID' | 'REJECTED';
export type EventPaymentMethod = 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'CHEQUE' | 'OTHER';
export type EventContributionStatus = 'PAID' | 'PARTIAL' | 'PENDING' | 'EXEMPT';
export type EventEntryAction = 'APPROVE' | 'REJECT' | 'VERIFY' | 'MARK_PAID' | 'VOID';
export type EventReportType = 'SUMMARY' | 'FLATS' | 'EXPENSES' | 'STATEMENT';

export interface SocietyEventTotals {
  collected: number;
  contributionCollected: number;
  otherIncome: number;
  spent: number;
  balance: number;
  expected: number;
  pendingContribution: number;
  flatCount: number;
  paidCount: number;
  partialCount: number;
  pendingCount: number;
  exemptCount: number;
  collectionProgress: number;
  expenseCount?: number;
}

export interface SocietyEventInfo {
  eventId: string;
  name: string;
  eventType: SocietyEventType;
  customTypeLabel?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  description?: string | null;
  status: 'PLANNED' | 'CLOSED' | 'CANCELLED';
  phase: SocietyEventPhase;
  contributionRequired: boolean;
  defaultContributionAmount?: number | null;
  showContributorList: boolean;
  closedAt?: string | null;
}

export interface MyEventContribution {
  contributionId: string;
  flatNumber: string;
  expected: number;
  paid: number;
  pendingVerification: number;
  remaining: number;
  status: EventContributionStatus;
  payments?: {
    transactionId: string;
    amount: number;
    txnDate: string;
    paymentMethod?: EventPaymentMethod | null;
    referenceNo?: string | null;
    status: EventEntryStatus | 'VOID';
    reviewNote?: string | null;
  }[];
}

/** Staff list rows carry totals at top level; member rows also carry `myContribution`. */
export interface SocietyEventListItem extends SocietyEventInfo, SocietyEventTotals {
  needsAttentionCount?: number;
  myContribution?: MyEventContribution | null;
  canManage?: boolean;
}

export interface EventCategoryAmount {
  categoryCode: string;
  label: string;
  amount: number;
}

export interface EventBudgetLine {
  categoryCode: string;
  label: string;
  budget: number;
  used: number;
  remaining: number;
  usedPercent: number;
  alert: 'OK' | 'NEAR' | 'OVER';
}

export interface EventTransaction {
  transactionId: string;
  kind: EventEntryKind;
  direction: 'IN' | 'OUT';
  categoryCode?: string | null;
  categoryLabel: string;
  amount: number;
  txnDate: string;
  paymentMethod?: EventPaymentMethod | null;
  referenceNo?: string | null;
  partyName?: string | null;
  description?: string | null;
  status: EventEntryStatus;
  reviewNote?: string | null;
  flatId?: string;
  flatNumber?: string;
  payerName?: string | null;
  recordedByName?: string | null;
  voided: boolean;
  voidReason?: string | null;
  attachmentCount: number;
  canEdit: boolean;
  canVoid: boolean;
  canApprove: boolean;
  canVerify: boolean;
  canMarkPaid: boolean;
  budgetWarning?: string;
}

export interface SocietyEventDetail extends SocietyEventInfo {
  totals: SocietyEventTotals;
  workQueue: {
    billsToPay: number;
    pendingApprovalCount: number;
    pendingApprovalAmount: number;
    toVerifyCount: number;
    toVerifyAmount: number;
    expenseCount: number;
  };
  permissions: {
    isStaff: boolean;
    isCommittee: boolean;
    canEdit: boolean;
    canRecord: boolean;
    canApprove: boolean;
    canManageCommittee: boolean;
    canClose: boolean;
    canCancel: boolean;
    canReopen: boolean;
  };
  committee: { memberId: string; name: string; flatNumber: string }[];
  incomeByCategory: EventCategoryAmount[];
  expenseByCategory: EventCategoryAmount[];
  budget: {
    total: number;
    used: number;
    remaining: number;
    unbudgetedSpend: number;
    usedPercent: number;
    items: EventBudgetLine[];
  };
  recentTransactions: EventTransaction[];
  topPending: {
    contributionId: string;
    flatNumber: string;
    memberName?: string | null;
    remaining: number;
  }[];
}

export interface MemberEventDetail extends SocietyEventInfo {
  totals: SocietyEventTotals;
  incomeByCategory: EventCategoryAmount[];
  expenseByCategory: EventCategoryAmount[];
  expenses: { txnDate: string; categoryLabel: string; paidTo?: string | null; description?: string | null; amount: number }[];
  myContribution: MyEventContribution | null;
  committee: { name: string; flatNumber: string }[];
  contributorList?: { flatNumber: string; status: EventContributionStatus }[];
  canManage: boolean;
  canSubmitPayment: boolean;
}

export interface EventContributionRow {
  contributionId: string;
  flatId: string;
  flatNumber: string;
  memberName?: string | null;
  expected: number;
  paid: number;
  pendingVerification: number;
  remaining: number;
  status: EventContributionStatus;
}

export interface EventCategoryOption {
  id: string;
  kind: 'INCOME' | 'EXPENSE';
  code: string;
  label: string;
}

export interface CreateSocietyEventPayload {
  name: string;
  eventType: SocietyEventType;
  startDate?: string | null;
  endDate?: string | null;
  description?: string | null;
  contributionRequired: boolean;
  defaultContributionAmount?: number | null;
  applyDefaultTo?: 'ALL_FLATS' | 'OCCUPIED_FLATS' | 'SELECTED';
  copyFromEventId?: string | null;
  notifyMembers?: boolean;
}

export interface EventEntryPayload {
  kind: EventEntryKind;
  amount: number;
  txnDate?: string;
  paymentMethod?: EventPaymentMethod | null;
  referenceNo?: string | null;
  description?: string | null;
  flatId?: string;
  categoryCode?: string;
  partyName?: string | null;
  paid?: boolean;
  confirmDuplicate?: boolean;
}

/** Guest added in advance by the resident (owner or active tenant). */
export interface GuestPassInput {
  /** v22: DELIVERY for an expected delivery (company needed, mobile optional). */
  kind?: 'GUEST' | 'DELIVERY';
  deliveryCompany?: string;
  deliveryType?: string;
  guestName?: string;
  mobileNumber?: string;
  relationship?: string;
  purpose?: string;
  visitorCount?: number;
  vehicleNumber?: string;
  validFrom: string;
  validUntil: string;
}

/** v22 gate types. */
export interface GateVehicle {
  registrationNumber: string;
  vehicleType: string;
  makeModel?: string | null;
  color?: string | null;
  parkingSlot?: string | null;
  flatNumber: string;
  ownerName: string;
}

export interface BlacklistEntry {
  id: string;
  mobileNumber?: string | null;
  name?: string | null;
  reason: string;
  addedByName?: string | null;
  createdAt: string;
}

export interface DailyHelper {
  id: string;
  name: string;
  mobileNumber?: string | null;
  workType: string;
  flatNumber?: string | null;
  societyStaff: boolean;
  passCode?: string;
  inside?: boolean;
}

export interface HelperVisit {
  id: string;
  helperId: string;
  name: string;
  workType: string;
  flatNumber?: string | null;
  workDate: string;
  inTime: string;
  outTime?: string | null;
}

export interface HelperMonth {
  helper: DailyHelper;
  month: string;
  daysPresent: number;
  visits: HelperVisit[];
}

export interface SosAlert {
  id: string;
  flatNumber: string;
  raisedByName?: string | null;
  note?: string | null;
  status: 'OPEN' | 'RESPONDING' | 'CLOSED';
  respondedByName?: string | null;
  respondedAt?: string | null;
  closedAt?: string | null;
  createdAt: string;
}

export interface FlatTenancy {
  id: string;
  flatMemberId: string;
  flatNumber: string;
  ownerName: string;
  tenantName: string;
  tenantPhone: string;
  tenantEmail: string;
  startDate: string;
  endDate: string;
  /** ACTIVE, UPCOMING, EXPIRED or ENDED */
  status: string;
  endedAt?: string | null;
}

export interface FlatTenancyInput {
  flatMemberId: string;
  tenantName: string;
  tenantPhone: string;
  tenantEmail: string;
  startDate: string;
  endDate: string;
}

/** v25: one change to the flat count the plan is billed for. */
export interface FlatCountChange {
  id: string;
  kind: 'INCREASE' | 'DECREASE';
  source: 'REQUEST' | 'LIST';
  status: 'PENDING' | 'APPLIED' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | string;
  oldCount: number;
  newCount: number;
  reason: string | null;
  requestedAt: string;
  approvableAt: string | null;
  decidedAt: string | null;
  adminNote: string | null;
  disputed: boolean;
  prorataAmount: number | null;
  prorataDays: number | null;
  prorataMonthDays: number | null;
  prorataStatus: string | null;
  prorataNote: string | null;
  requestedBy: string | null;
  canCancel: boolean;
  canDispute: boolean;
}

export interface FlatCountStatus {
  billedFlats: number;
  listedFlats: number;
  members: number;
  canRequest: boolean;
  canDispute: boolean;
  chairmanEmail: string | null;
  openRequest: FlatCountChange | null;
  history: FlatCountChange[];
}

export interface FlatCountStart {
  requestId: string;
  sentTo: string | null;
  expiresInMinutes: number;
  kind: 'INCREASE' | 'DECREASE';
  oldCount: number;
  newCount: number;
  sandboxCode?: string;
}
