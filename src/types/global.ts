import {
  ActivityAction,
  ActivityEntity,
  AutoNotificationEventKey,
  BackupTrigger,
  ChargeAllocationMode,
  ChargeAllocationSource,
  EmailDeliveryStatus,
  EntrySource,
  MemberDeactivateAction,
  NotificationAudience,
  NotificationChannel,
  NotificationStyle,
  PaymentAccountType,
  PaymentMethodType,
  PushDeliveryStatus,
  ReturnType,
  TransactionStatus,
  TransferFeeBearerType,
  UserRole,
  UserStatus,
} from "@/types/backend";

/* ==========================================================================
   1. CORE BASE & SHARED TYPES
   ========================================================================== */

export interface IMeta {
  page: number;
  limit: number;
  total: number;
  totalPage: number;
}

export interface IBaseResponse<T = void> {
  success: boolean;
  statusCode: number;
  message: string;
  meta?: IMeta;
  data?: T;
}

export interface ChildrenProps {
  children: React.ReactNode;
}

export interface IListQueryParams {
  page?: number;
  limit?: number;
  search?: string;
}

export interface IActorRef {
  _id?: string;
  id?: string;
  name: string;
  email?: string;
  phone?: string;
  role: UserRole;
  status?: UserStatus;
  isDeleted?: boolean;
}

export interface IPaymentAccountRef {
  _id?: string;
  id?: string;
  accountName: string;
  accountNumber: string;
  method: PaymentMethodType;
}

export interface IMemberFinancialSummary {
  totalDeposited: number;
  totalReturned: number;
  totalDonatedWaived: number;
  totalCharges: number;
  netBalance: number;
  pendingDepositsCount: number;
  pendingReturnsCount: number;
}

export interface ISoftDeleteResult {
  id: string;
  isDeleted: boolean;
}

export type ISoftDeleteResponse = IBaseResponse<ISoftDeleteResult>;

/* ==========================================================================
   2. AUTHENTICATION & SELF PROFILE TYPES
   ========================================================================== */

export interface IAuthUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  profileImage?: string;
  role: UserRole;
  status: UserStatus;
  joinedAt?: string;
  mustChangePassword?: boolean;
  personalMonthlyGoal?: number;
  hasActiveCashier?: boolean;
}

export interface IUserProfile extends IAuthUser {
  financialSummary: IMemberFinancialSummary;
}

export interface IBootstrapAdminPayload {
  name: string;
  email: string;
  phone?: string;
  password: string;
}

export interface ILoginPayload {
  email: string;
  password: string;
}

export interface IAuthTokenPayload {
  accessToken: string;
  refreshToken: string;
  user: IAuthUser;
}

export type ILoginResponse = IBaseResponse<IAuthTokenPayload>;
export type IBootstrapAdminResponse = IBaseResponse<IAuthTokenPayload>;
export type IRefreshTokenResponse = IBaseResponse<IAuthTokenPayload>;
export type ILogoutPayload = void;
export type ILogoutResponse = IBaseResponse<null>;
export type IGetProfileResponse = IBaseResponse<IUserProfile>;

export interface IUpdateSelfProfilePayload {
  name?: string;
  phone?: string;
  profileImage?: string;
  personalMonthlyGoal?: number;
}

export type IUpdateSelfProfileResponse = IBaseResponse<IUserProfile>;

export interface IChangePasswordPayload {
  currentPassword: string;
  newPassword: string;
}

export type IChangePasswordResponse = IBaseResponse<{
  updated: boolean;
  accessToken?: string;
  refreshToken?: string;
}>;

export interface IForgotPasswordPayload {
  email: string;
}

export type IForgotPasswordResponse = IBaseResponse<{ sent: boolean }>;

export interface IResendOTPReqBody {
  email: string;
}

export type IResendOTPBaseResponse = IBaseResponse<{ sent: boolean }>;

export interface IVerifyOTPPayload {
  email: string;
  otp: string;
}

export type IVerifyOTPResponse = IBaseResponse<{ resetToken: string }>;

export interface IResetPasswordPayload {
  resetToken: string;
  newPassword: string;
}

export type IResetPasswordResponse = IBaseResponse<{ reset: boolean }>;

// Compatibility aliases used by legacy verify-signup page
export interface IRegisterPayload {
  name: string;
  email: string;
  password: string;
}
export type IRegisterResponse = IBaseResponse<{ email: string }>;

/* ==========================================================================
   3. MEMBERS & MEMBER AUDIT TRAIL TYPES
   ========================================================================== */

export interface IMember {
  _id?: string;
  id: string;
  name: string;
  email: string;
  phone?: string;
  profileImage?: string;
  role: UserRole;
  status: UserStatus;
  joinedAt: string;
  leftAt?: string | null;
  leaveNote?: string | null;
  mustChangePassword?: boolean;
  isDeleted: boolean;
  deletedAt?: string | null;
  createdBy?: IActorRef | null;
  deletedBy?: IActorRef | null;
  financialSummary: IMemberFinancialSummary;
  unsettledPayable: number;
  statementToken?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface IMembersQuery extends IListQueryParams {
  status?: UserStatus | "";
  role?: UserRole | "";
  onlyDeleted?: boolean;
  includeDeleted?: boolean;
}

export interface ICreateMemberPayload {
  name: string;
  email: string;
  phone?: string;
  password: string;
  role?: UserRole;
  joinedAt?: string;
  profileImage?: string;
  mustChangePassword?: boolean;
}

export interface IUpdateMemberPayload {
  id: string;
  name?: string;
  email?: string;
  phone?: string;
  profileImage?: string;
  joinedAt?: string;
}

export interface IUpdateMemberResult extends IMember {
  selfUpdated?: boolean;
  accessToken?: string;
  refreshToken?: string;
}

export type IUpdateMemberResponse = IBaseResponse<IUpdateMemberResult>;

export interface IChangeMemberRolePayload {
  id: string;
  role: UserRole;
  previousAdminNextRole?: "CASHIER" | "MEMBER";
}

export interface IDeactivateMemberPayload {
  id: string;
  action: MemberDeactivateAction;
  leaveNote?: string;
  paymentAccountId?: string;
  paymentMethod?: PaymentMethodType;
  payoutFee?: number;
  recipientAccount?: string;
  trxId?: string;
  proofImage?: string;
}

export type IMembersResponse = IBaseResponse<IMember[]>;
export type IMemberResponse = IBaseResponse<IMember>;
export type IDeactivateMemberResponse = IBaseResponse<{
  member: IMember;
  settlementReturn: IDepositReturn | null;
}>;

export interface IMemberAuditTrailEntry {
  id: string;
  eventCategory: "DEPOSIT" | "RETURN" | "CHARGE" | "LIFECYCLE";
  eventType: string;
  action: string;
  summary: string;
  date: string;
  month: string | null;
  amount: number | null;
  payoutFee?: number;
  allocationMode?: ChargeAllocationMode;
  sharePercent?: number;
  memberBalanceSnapshot?: number;
  eligibleTotalSnapshot?: number;
  direction: "CREDIT" | "DEBIT" | "NEUTRAL";
  paymentMethod: string | null;
  paymentAccountName: string | null;
  trxId: string | null;
  receiptNo?: string | null;
  verificationSig?: string | null;
  transactionDate?: string | null;
  verifiedAt?: string | null;
  recipientAccount?: string | null;
  status: string | null;
  entrySource: string | null;
  proofImage: string | null;
  note: string | null;
  changes?: {
    before?: Record<string, unknown>;
    after?: Record<string, unknown>;
  } | null;
  performedBy: { id: string; name: string; role: string } | null;
  reviewedBy: { id: string; name: string; role: string } | null;
}

export interface IMemberAuditTrailQuery extends IListQueryParams {
  id: string;
  category?: "DEPOSIT" | "RETURN" | "CHARGE" | "LIFECYCLE" | "";
  status?: string;
  month?: string;
}

export type IMemberAuditTrailResponse = IBaseResponse<IMemberAuditTrailEntry[]>;

/* ==========================================================================
   4. PAYMENT ACCOUNTS TYPES
   ========================================================================== */

export interface IAccountBalanceBreakdown {
  accountId: string;
  totalInDeposits: number;
  totalOutReturns: number;
  totalTransferIn: number;
  totalTransferOut: number;
  totalTransferFees: number;
  totalStandaloneCharges: number;
  balance: number;
}

export interface IPaymentAccount {
  _id?: string;
  id: string;
  method: PaymentMethodType;
  accountName: string;
  accountNumber: string;
  accountType: PaymentAccountType;
  bankName?: string;
  branchName?: string;
  routingNumber?: string;
  note?: string;
  isActive: boolean;
  isDeleted: boolean;
  balance: number;
  balanceBreakdown?: IAccountBalanceBreakdown;
  createdBy?: IActorRef | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface IPaymentAccountsQuery extends IListQueryParams {
  method?: PaymentMethodType | "";
  isActive?: boolean;
  onlyDeleted?: boolean;
}

export interface ICreatePaymentAccountPayload {
  method: PaymentMethodType;
  accountName: string;
  accountNumber: string;
  accountType?: PaymentAccountType;
  bankName?: string;
  branchName?: string;
  routingNumber?: string;
  note?: string;
  isActive?: boolean;
}

export interface IUpdatePaymentAccountPayload
  extends Partial<ICreatePaymentAccountPayload> {
  id: string;
}

export type IPaymentAccountsResponse = IBaseResponse<IPaymentAccount[]>;
export type IPaymentAccountResponse = IBaseResponse<IPaymentAccount>;

/* ==========================================================================
   5. MONTHLY TARGETS TYPES
   ========================================================================== */

export interface IMonthlyTarget {
  id: string | null;
  month: string; // YYYY-MM
  hasTarget?: boolean;
  targetAmount: number;
  note?: string;
  collectedAmount: number;
  depositCount: number;
  remainingAmount: number;
  progressPercent: number;
  updatedBy?: IActorRef | null;
  updatedAt?: string | null;
}

export interface IUpsertMonthlyTargetPayload {
  month: string;
  targetAmount: number;
  note?: string;
}

export type IMonthlyTargetsResponse = IBaseResponse<IMonthlyTarget[]>;
export type IMonthlyTargetResponse = IBaseResponse<IMonthlyTarget>;

/* ==========================================================================
   6. DEPOSITS & PROOF UPLOAD TYPES
   ========================================================================== */

export interface IDeposit {
  _id?: string;
  id: string;
  memberId: IActorRef;
  amount: number;
  month: string;
  depositDate: string;
  paymentMethod: PaymentMethodType;
  paymentAccountId: IPaymentAccountRef;
  trxId?: string;
  receiptNo?: string | null;
  verificationSig?: string | null;
  proofImage?: string;
  note?: string;
  entrySource: EntrySource;
  status: TransactionStatus;
  rejectionReason?: string | null;
  createdBy?: IActorRef | null;
  reviewedBy?: IActorRef | null;
  reviewedAt?: string | null;
  isDeleted: boolean;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IDepositsQuery extends IListQueryParams {
  memberId?: string;
  month?: string;
  status?: TransactionStatus | "";
  paymentMethod?: PaymentMethodType | "";
  paymentAccountId?: string;
  fromDate?: string;
  toDate?: string;
  onlyDeleted?: boolean;
}

export interface ICreateDepositPayload {
  memberId?: string;
  amount: number;
  month?: string;
  depositDate?: string;
  paymentAccountId: string;
  paymentMethod?: PaymentMethodType;
  trxId?: string;
  proofImage?: string;
  note?: string;
}

export interface IUpdateDepositPayload {
  id: string;
  amount?: number;
  month?: string;
  depositDate?: string;
  paymentAccountId?: string;
  paymentMethod?: PaymentMethodType;
  trxId?: string;
  proofImage?: string;
  note?: string;
  editReason?: string;
}

export interface IReviewDepositPayload {
  id: string;
  status: "APPROVED" | "REJECTED";
  rejectionReason?: string;
}

export interface IBatchApproveDepositsPayload {
  ids: string[];
  status: "APPROVED";
}

export interface IBatchApproveDepositsData {
  approvedCount: number;
  skippedCount: number;
  totalApprovedAmount: number;
  approvedIds: string[];
  skipped: { id: string; reason: string }[];
}

export type IBatchApproveDepositsResponse =
  IBaseResponse<IBatchApproveDepositsData>;

export type IDepositsResponse = IBaseResponse<IDeposit[]>;
export type IDepositResponse = IBaseResponse<IDeposit>;

export interface IUploadProofData {
  url: string;
  publicId: string;
  width?: number;
  height?: number;
  format?: string;
  bytes?: number;
}

export type IUploadProofResponse = IBaseResponse<IUploadProofData>;

/* ==========================================================================
   7. RETURNS & SETTLEMENTS TYPES
   ========================================================================== */

export interface IDepositReturn {
  _id?: string;
  id: string;
  memberId: IActorRef;
  amount: number;
  payoutFee?: number;
  returnDate: string;
  paymentMethod?: PaymentMethodType | null;
  paymentAccountId?: IPaymentAccountRef | null;
  recipientAccount?: string;
  trxId?: string;
  receiptNo?: string | null;
  verificationSig?: string | null;
  proofImage?: string;
  reason?: string;
  returnType: ReturnType;
  entrySource: EntrySource;
  status: TransactionStatus;
  rejectionReason?: string | null;
  createdBy?: IActorRef | null;
  reviewedBy?: IActorRef | null;
  reviewedAt?: string | null;
  isDeleted: boolean;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface IReturnsQuery extends IListQueryParams {
  memberId?: string;
  status?: TransactionStatus | "";
  returnType?: ReturnType | "";
  paymentMethod?: PaymentMethodType | "";
  fromDate?: string;
  toDate?: string;
  onlyDeleted?: boolean;
}

export interface ICreateReturnPayload {
  memberId?: string;
  amount: number;
  returnDate?: string;
  paymentAccountId?: string;
  paymentMethod?: PaymentMethodType;
  payoutFee?: number;
  recipientAccount?: string;
  trxId?: string;
  proofImage?: string;
  reason?: string;
  returnType?: ReturnType;
}

export interface IUpdateReturnPayload {
  id: string;
  amount?: number;
  payoutFee?: number;
  recipientAccount?: string;
  reason?: string;
  paymentAccountId?: string;
  paymentMethod?: PaymentMethodType;
  trxId?: string;
  proofImage?: string;
}

export interface IReviewReturnPayload {
  id: string;
  status: "APPROVED" | "REJECTED";
  rejectionReason?: string;
  paymentAccountId?: string;
  paymentMethod?: PaymentMethodType;
  payoutFee?: number;
  trxId?: string;
  proofImage?: string;
}

export type IReturnsResponse = IBaseResponse<IDepositReturn[]>;
export type IReturnResponse = IBaseResponse<IDepositReturn>;

/* ==========================================================================
   8. TRANSFERS, CHARGES, ACTIVITY LOGS & DASHBOARD TYPES
   ========================================================================== */

export interface IChargeAllocationItem {
  id: string;
  sourceType: ChargeAllocationSource;
  allocationMode: ChargeAllocationMode;
  memberId: IActorRef | string;
  memberBalanceSnapshot: number;
  eligibleTotalSnapshot: number;
  sharePercent: number;
  allocatedAmount: number;
}

export interface IAccountTransfer {
  _id?: string;
  id: string;
  fromAccountId: IPaymentAccountRef;
  toAccountId: IPaymentAccountRef;
  amount: number;
  transferFee: number;
  feeBearerType?: TransferFeeBearerType;
  feeBearerMemberId?: IActorRef | null;
  allocations?: IChargeAllocationItem[];
  transferDate: string;
  trxId?: string;
  proofImage?: string;
  note?: string;
  createdBy?: IActorRef | null;
  isDeleted: boolean;
  createdAt: string;
}

export interface ITransfersQuery extends IListQueryParams {
  accountId?: string;
  onlyDeleted?: boolean;
}

export interface ICreateTransferPayload {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  transferFee?: number;
  feeBearerType?: TransferFeeBearerType;
  feeBearerMemberId?: string;
  transferDate?: string;
  trxId?: string;
  proofImage?: string;
  note?: string;
}

export type ITransfersResponse = IBaseResponse<IAccountTransfer[]>;
export type ITransferResponse = IBaseResponse<IAccountTransfer>;

export interface IAccountCharge {
  _id?: string;
  id: string;
  paymentAccountId: IPaymentAccountRef;
  amount: number;
  chargeDate: string;
  title: string;
  proofImage?: string;
  note?: string;
  allocations?: IChargeAllocationItem[];
  createdBy?: IActorRef | null;
  isDeleted: boolean;
  createdAt: string;
}

export interface IChargesQuery extends IListQueryParams {
  paymentAccountId?: string;
  onlyDeleted?: boolean;
}

export interface ICreateChargePayload {
  paymentAccountId: string;
  amount: number;
  title: string;
  chargeDate?: string;
  proofImage?: string;
  note?: string;
}

export type IChargesResponse = IBaseResponse<IAccountCharge[]>;
export type IChargeResponse = IBaseResponse<IAccountCharge>;

export interface IActivityLogItem {
  _id?: string;
  id: string;
  entityType: ActivityEntity;
  entityId?: string | null;
  targetMemberId?: IActorRef | null;
  action: ActivityAction;
  summary: string;
  amount?: number | null;
  proofImage?: string | null;
  changes?: {
    before?: Record<string, unknown>;
    after?: Record<string, unknown>;
  } | null;
  performedBy?: IActorRef | null;
  createdAt: string;
}

export interface IActivityLogsQuery extends IListQueryParams {
  entityType?: ActivityEntity | "";
  action?: ActivityAction | "";
  targetMemberId?: string;
}

export type IActivityLogsResponse = IBaseResponse<IActivityLogItem[]>;

export interface IGroupFundSummary {
  totalApprovedDeposits: number;
  totalApprovedPayoutReturns: number;
  totalDonatedWaivers: number;
  totalTransferFees: number;
  totalStandaloneCharges: number;
  totalCharges: number;
  totalAllocatedMemberCharges?: number;
  unallocatedLegacyCharges?: number;
  totalCashInHand: number;
  unsettledFormerMemberPayable: number;
  activeNetFund: number;
  activeMemberBalancesSum?: number;
  accountBalancesSum: number;
  reconciliationDifference: number;
  memberLedgerDifference?: number;
}

export interface IDashboardAccountBalance {
  id: string;
  method: PaymentMethodType;
  accountName: string;
  accountNumber: string;
  accountType: PaymentAccountType;
  isActive: boolean;
  balance: number;
}

export interface IGroupMission {
  title: string;
  targetAmount: number;
  deadline: string | null;
  currentSaved: number;
  remainingAmount: number;
  progressPercent: number;
}

export interface IUpdateGroupMissionPayload {
  title: string;
  targetAmount: number;
  deadline?: string | null;
}

export type IUpdateGroupMissionResponse = IBaseResponse<IGroupMission | null>;

export interface IDashboardSummary {
  fundSummary: IGroupFundSummary;
  currentMonth: IMonthlyTarget;
  groupMission?: IGroupMission | null;
  accountBalances: IDashboardAccountBalance[];
  methodBalances: { method: PaymentMethodType; balance: number }[];
  counts: {
    activeMembersCount: number;
    inactiveMembersCount: number;
    pendingDepositsCount: number;
    pendingReturnsCount: number;
  };
  mySavings: IMemberFinancialSummary & {
    currentMonthDeposited: number;
    personalGoalAchieved: number;
    personalMonthlyGoal: number;
    personalGoalRemaining: number;
    personalGoalProgressPercent: number;
    streakMonths?: number;
    hasDepositedCurrentMonth?: boolean;
    isEarlyBird?: boolean;
  };
  pendingQueue: {
    deposits: IDeposit[];
    returns: IDepositReturn[];
  } | null;
  latestDeposit?: {
    amount: number;
    depositDate: string;
  } | null;
}

export type IDashboardSummaryResponse = IBaseResponse<IDashboardSummary>;

export interface IMonthlyMatrixMonth {
  month: string;
  hasTarget: boolean;
  targetAmount: number;
  collectedAmount: number;
  depositCount: number;
  progressPercent: number;
}

export interface IMonthlyMatrixRow {
  id: string;
  name: string;
  email: string;
  profileImage?: string;
  role: UserRole;
  status: UserStatus;
  isDeleted: boolean;
  joinedAt: string;
  totalDeposited: number;
  totalReturned: number;
  totalDonatedWaived?: number;
  totalCharges?: number;
  netBalance: number;
  streakMonths?: number;
  isEarlyBird?: boolean;
  monthlyBreakdown: Record<string, { amount: number; count: number } | null>;
}

export interface IMonthlyMatrixData {
  months: IMonthlyMatrixMonth[];
  rows: IMonthlyMatrixRow[];
  statementToken?: string;
}

export interface IMonthlyMatrixQuery {
  year?: string;
  includeInactive?: boolean;
}

export type IMonthlyMatrixResponse = IBaseResponse<IMonthlyMatrixData>;

export interface IResetTestDataPayload {
  confirmText: string;
  includeMembers?: boolean;
}

export interface IResetTestDataResult {
  deposits: number;
  returns: number;
  transfers: number;
  charges: number;
  chargeAllocations?: number;
  monthlyTargets: number;
  paymentAccounts: number;
  activityLogs: number;
  members: number;
}

export type IResetTestDataResponse = IBaseResponse<IResetTestDataResult>;

export interface IResetMemberPasswordPayload {
  id: string;
  newPassword: string;
  mustChangePassword?: boolean;
  notifyByEmail?: boolean;
}

export interface IResetMemberPasswordResult {
  updated: boolean;
  selfUpdated: boolean;
  memberId: string;
  emailSent: boolean;
  accessToken?: string;
  refreshToken?: string;
}

export type IResetMemberPasswordResponse =
  IBaseResponse<IResetMemberPasswordResult>;

/* ==========================================================================
   SYSTEM MANAGEMENT, BACKUPS & RECOVERY TYPES (ADMIN ONLY)
   ========================================================================== */

export interface ISystemBackupCounts {
  users: number;
  paymentAccounts: number;
  deposits: number;
  depositReturns: number;
  accountTransfers: number;
  accountCharges: number;
  chargeAllocations: number;
  monthlyTargets: number;
  activityLogs: number;
}

export interface ISystemHealthTopology {
  client: {
    label: string;
    city: string | null;
    country: string | null;
    edgePop: string | null;
  };
  appServer: {
    platform: "Vercel" | "Local Node.js";
    environment: string;
    regionCode: string | null;
    regionLabel: string;
    cloudRegionKey: string | null;
    fluidCompute: boolean;
  };
  database: {
    provider: string;
    regionCode: string | null;
    regionLabel: string;
    nodesCount: number | null;
    isPrimary: boolean;
  };
  coLocated: boolean | null;
}

export interface ISystemHealthSummary {
  connected: boolean;
  latencyMs: number;
  dbName: string;
  maskedHost: string;
  collections: ISystemBackupCounts;
  storage: {
    dataSizeBytes: number | null;
    storageSizeBytes: number | null;
    indexSizeBytes: number | null;
  };
  cronConfigured: boolean;
  smtpConfigured: boolean;
  checkedAt: string;
  topology?: ISystemHealthTopology;
}

export interface ISystemBackupPolicy {
  autoBackupEnabled: boolean;
  retentionCount: number;
  emailBackupOnAuto: boolean;
  backupRecipientEmail: string;
  emailBackupEncryptionEnabled: boolean;
  hasEmailBackupPassphrase: boolean;
  lastAutoBackupAt?: string | null;
  lastAutoBackupStatus?: "SUCCESS" | "FAILED" | null;
  lastAutoBackupMessage?: string | null;
}

export interface ISystemOverviewData {
  health: ISystemHealthSummary;
  policy: ISystemBackupPolicy;
}

export type ISystemOverviewResponse = IBaseResponse<ISystemOverviewData>;
export type ISystemPolicyResponse = IBaseResponse<ISystemBackupPolicy>;

export interface IUpdateSystemPolicyPayload {
  autoBackupEnabled?: boolean;
  retentionCount?: number;
  emailBackupOnAuto?: boolean;
  backupRecipientEmail?: string;
  emailBackupEncryptionEnabled?: boolean;
  emailBackupPassphrase?: string;
}

export interface ISyncBackupsEmailPayload {
  onlyExtraEmails?: boolean;
}

export interface ISyncBackupsEmailResult {
  snapshotCount: number;
  recipients: string[];
  failedRecipients: string[];
  encrypted: boolean;
  totalKb: number;
  batches: number;
}

export type ISyncBackupsEmailResponse = IBaseResponse<ISyncBackupsEmailResult>;

export interface ISystemBackupRecord {
  id: string;
  title: string;
  trigger: BackupTrigger;
  format: string;
  schemaVersion: number;
  includeCredentials: boolean;
  checksumSha256: string;
  uncompressedBytes: number;
  compressedBytes: number;
  counts: ISystemBackupCounts;
  note?: string;
  createdBy?: IActorRef | null;
  isDeleted: boolean;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ISystemBackupsQuery extends IListQueryParams {
  trigger?: BackupTrigger | "";
  onlyDeleted?: boolean;
}

export type ISystemBackupsResponse = IBaseResponse<ISystemBackupRecord[]>;
export type ISystemBackupResponse = IBaseResponse<ISystemBackupRecord>;

export interface ICreateSystemBackupPayload {
  title?: string;
  note?: string;
  sendEmailCopy?: boolean;
}

export interface IExportSystemBackupPayload {
  mode: "live" | "saved";
  backupId?: string;
  includeCredentials?: boolean;
  adminPassword?: string;
  passphrase?: string;
  compressed?: boolean;
}

export interface IExportSystemBackupResult {
  filename: string;
  mimeType: string;
  encoding: "utf8" | "base64";
  content: string;
  checksumSha256: string;
  isEncrypted: boolean;
  includeCredentials: boolean;
  counts: ISystemBackupCounts;
}

export type IExportSystemBackupResponse =
  IBaseResponse<IExportSystemBackupResult>;

export interface IPreviewRestorePayload {
  source: "file" | "snapshot";
  rawContent?: string;
  backupId?: string;
  passphrase?: string;
}

export interface IPreviewRestoreResult {
  canRestore: boolean;
  format: string;
  schemaVersion: number;
  exportedAt: string;
  exportedBy?: { id?: string; name?: string } | null;
  includeCredentials: boolean;
  wasEncrypted: boolean;
  checksumSha256: string;
  backupCounts: ISystemBackupCounts;
  currentCounts: ISystemBackupCounts;
  warnings: string[];
  blockingErrors: string[];
}

export type IPreviewRestoreResponse = IBaseResponse<IPreviewRestoreResult>;

export interface IExecuteRestorePayload {
  source: "file" | "snapshot";
  rawContent?: string;
  backupId?: string;
  passphrase?: string;
  adminPassword: string;
  confirmText: string;
  createPreRestoreBackup?: boolean;
}

export interface IExecuteRestoreResult {
  restored: boolean;
  preRestoreBackupId?: string | null;
  restoredCounts: ISystemBackupCounts;
  checksumSha256: string;
  accessToken?: string;
  refreshToken?: string;
}

export type IExecuteRestoreResponse = IBaseResponse<IExecuteRestoreResult>;

/* ==========================================================================
   PUSH & CUSTOM NOTIFICATION TYPES
   ========================================================================== */

export interface INotificationActionButton {
  title: string;
  url: string;
}

export interface INotificationPreferences {
  allowApprovals: boolean;
  allowTransactions: boolean;
  allowCharges: boolean;
  allowMilestones: boolean;
  allowAnnouncements: boolean;
}

export interface IPushDeviceRecord {
  id: string;
  endpoint: string;
  deviceLabel: string;
  platform: "desktop" | "mobile";
  isActive: boolean;
  lastSuccessAt?: string | null;
  lastError?: string | null;
  createdAt: string;
}

export interface INotificationConfigData {
  vapidConfigured: boolean;
  vapidPublicKey: string;
  smtpConfigured: boolean;
  myDevices: IPushDeviceRecord[];
  myPreferences: INotificationPreferences;
}

export type INotificationConfigResponse =
  IBaseResponse<INotificationConfigData>;

export interface INotificationRecipientRecord {
  userId: string;
  name: string;
  email: string;
  role: UserRole;
  pushStatus: PushDeliveryStatus;
  emailStatus: EmailDeliveryStatus;
  devicesTargeted: number;
  pushAcceptedCount: number;
  pushShownAt?: string | null;
  clickedAt?: string | null;
  emailSentAt?: string | null;
  lastError?: string | null;
}

export interface INotificationCampaignStats {
  totalTargets: number;
  pushDispatched: number;
  pushShown: number;
  pushClicked: number;
  pushNoDevice: number;
  pushFailed: number;
  emailSent: number;
  emailFailed: number;
}

export interface INotificationCampaign {
  id: string;
  title: string;
  body: string;
  style: NotificationStyle;
  badgeText: string;
  iconEmoji: string;
  imageUrl: string;
  clickUrl: string;
  actions: INotificationActionButton[];
  audience: NotificationAudience;
  targetUserIds: string[];
  channel: NotificationChannel;
  requireInteraction: boolean;
  silent: boolean;
  sentBy?: IActorRef | null;
  sentByRole: UserRole;
  dispatchCount: number;
  lastSentAt?: string | null;
  stats: INotificationCampaignStats;
  recipients?: INotificationRecipientRecord[];
  isDeleted: boolean;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface INotificationCampaignPayload {
  title: string;
  body: string;
  style: NotificationStyle;
  badgeText?: string;
  iconEmoji?: string;
  imageUrl?: string;
  clickUrl?: string;
  actions?: INotificationActionButton[];
  audience: NotificationAudience;
  targetUserIds?: string[];
  channel: NotificationChannel;
  requireInteraction?: boolean;
  silent?: boolean;
}

export interface IUpdateNotificationCampaignPayload
  extends Partial<INotificationCampaignPayload> {
  id: string;
  resendMode?: "NONE" | "ALL" | "FAILED_ONLY" | "SINGLE_USER";
  targetUserId?: string;
}

export interface INotificationCampaignsQuery extends IListQueryParams {
  style?: NotificationStyle | "";
  audience?: NotificationAudience | "";
  onlyDeleted?: boolean;
}

export type INotificationCampaignResponse =
  IBaseResponse<INotificationCampaign>;
export type INotificationCampaignsResponse =
  IBaseResponse<INotificationCampaign[]>;

export interface INotificationInboxItem {
  id: string;
  title: string;
  body: string;
  style: NotificationStyle;
  badgeText: string;
  iconEmoji: string;
  imageUrl: string;
  clickUrl: string;
  actions: INotificationActionButton[];
  sentBy?: IActorRef | null;
  sentAt: string;
  pushStatus: PushDeliveryStatus;
  emailStatus: EmailDeliveryStatus;
  pushShownAt?: string | null;
  clickedAt?: string | null;
}

export type INotificationInboxResponse =
  IBaseResponse<INotificationInboxItem[]>;

export interface IAutoNotificationRule {
  key: AutoNotificationEventKey;
  label: string;
  description: string;
  enabled: boolean;
  titleTemplate: string;
  bodyTemplate: string;
}

export type IAutoNotificationRulesResponse =
  IBaseResponse<IAutoNotificationRule[]>;

export interface ISiteConfig {
  siteName: string;
  shortName: string;
  tagline: string;
  headerSubtitle: string;
  logoUrl: string;
  iconLogoUrl: string;
  supportEmail: string;
  earlyBirdCutoffDay: number;
  quickDepositAmounts: number[];
  announcementEnabled: boolean;
  announcementTone: "INFO" | "WARNING" | "URGENT";
  announcementText: string;
  auditFreezeEnabled: boolean;
  auditFreezeReason: string;
}

export type ISiteConfigResponse = IBaseResponse<ISiteConfig>;
export type IUpdateSiteConfigPayload = Partial<ISiteConfig>;

/* ==========================================================================
   11. TAMPER-PROOF RECEIPT & STATEMENT VERIFICATION TYPES
   ========================================================================== */

export type ReceiptVerifyVerdict =
  | "VERIFIED_SEALED"
  | "LEDGER_MATCH"
  | "LEDGER_MATCH_MASKED"
  | "TAMPERED_SEAL"
  | "NOT_FOUND";

export type StatementVerifyVerdict = "VERIFIED_STATEMENT" | "TAMPERED_SEAL";

export interface IVerifyReceiptResult {
  kind: "RECEIPT";
  verified: boolean;
  verdict: ReceiptVerifyVerdict;
  receiptNo: string;
  sealMatched: boolean | null;
  privacyMasked?: boolean;
  record?: {
    type: "DEPOSIT" | "RETURN" | "WAIVER";
    typeLabel: string;
    memberName: string;
    amount: number;
    payoutFee: number;
    netAmount: number;
    transactionDate: string;
    verifiedAt: string | null;
    month: string | null;
    paymentMethodLabel: string | null;
    verifiedByName: string | null;
    verifiedByRole: string | null;
  } | null;
}

export interface IVerifyStatementResult {
  kind: "STATEMENT";
  verified: boolean;
  verdict: StatementVerifyVerdict;
  seal: string | null;
  statementType?: "MEMBER_STATEMENT" | "MONTHLY_SHEET";
  issuedAt?: string;
  certifiedSummary?: {
    title: string;
    subtitle: string;
    totalDeposited: number;
    totalReturned: number;
    totalCharges: number;
    netBalance: number;
    memberCount?: number;
  };
  liveComparison?: {
    matchesLiveLedger: boolean;
    liveTotalDeposited?: number;
    liveTotalReturned?: number;
    liveTotalCharges?: number;
    liveNetBalance?: number;
    note: string;
  } | null;
}

export type IVerifyProofResult = IVerifyReceiptResult | IVerifyStatementResult;
export type IVerifyProofResponse = IBaseResponse<IVerifyProofResult>;
