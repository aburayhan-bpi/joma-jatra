import {
  AutoNotificationEventKey,
  NotificationAudience,
  NotificationChannel,
  NotificationStyle,
  UserRole,
} from "@/types/backend";
import {
  IAutoNotificationRule,
  INotificationActionButton,
  INotificationCampaignStats,
  INotificationPreferences,
} from "@/types/global";
import crypto from "node:crypto";
import mongoose from "mongoose";
import { after } from "next/server";
import { sendNotification, setVapidDetails } from "web-push";
import { AuthUser } from "../../core/auth-guard";
import { badRequest, forbidden, notFound } from "../../core/app-error";
import { connectDB } from "../../core/db";
import { sendEmail } from "../../shared/email";
import { buildCustomNotificationEmail } from "../../shared/email-templates";
import { formatYearMonth, toObjectId } from "../../shared/normalize";
import {
  buildPaginationMeta,
  escapeRegex,
  PaginationQuery,
} from "../../shared/pagination";
import { logActivity } from "../activity-logs/activity-log.service";
import { DepositModel } from "../deposits/deposit.model";
import { DEFAULT_SITE_CONFIG } from "@/lib/site-config";
import { UserModel } from "../members/user.model";
import { getSiteConfigCachedOrDirect } from "../system/site-config.service";
import { SystemSettingsModel } from "../system/system-settings.model";
import {
  INotificationCampaignDocument,
  INotificationRecipientSubdoc,
  NotificationCampaignModel,
} from "./notification-campaign.model";
import { PushSubscriptionModel } from "./push-subscription.model";

export const DEFAULT_NOTIFICATION_PREFS: INotificationPreferences = {
  allowApprovals: true,
  allowTransactions: true,
  allowCharges: true,
  allowMilestones: true,
  allowAnnouncements: true,
};

export const DEFAULT_AUTO_NOTIFICATION_RULES: IAutoNotificationRule[] = [
  {
    key: "DEPOSIT_SUBMITTED",
    label: "Deposit Pending Approval",
    description: "Push managers when a member submits a deposit request",
    enabled: true,
    titleTemplate: "New Deposit Request ({amount} BDT)",
    bodyTemplate: "{name} submitted {amount} BDT for {month}. Tap to verify & approve.",
  },
  {
    key: "DEPOSIT_REVIEWED",
    label: "Deposit Approved / Rejected",
    description: "Notify member as soon as Cashier/Admin reviews their deposit",
    enabled: true,
    titleTemplate: "Deposit {status} ({amount} BDT)",
    bodyTemplate: "Your {month} deposit of {amount} BDT was {status}.",
  },
  {
    key: "RETURN_REQUESTED",
    label: "Return / Withdrawal Pending",
    description: "Push Cashier/Admin when a return request awaits disbursement",
    enabled: true,
    titleTemplate: "Return Request ({amount} BDT)",
    bodyTemplate: "{name} requested a return of {amount} BDT. Tap to review.",
  },
  {
    key: "RETURN_REVIEWED",
    label: "Return Paid / Rejected",
    description: "Notify member when return payout is completed or declined",
    enabled: true,
    titleTemplate: "Return {status} ({amount} BDT)",
    bodyTemplate: "Your return request of {amount} BDT has been {status}.",
  },
  {
    key: "ACCOUNT_CHARGE",
    label: "Account Charge / Fee Allocated",
    description: "Notify active members when a pro-rata or fee allocation applies",
    enabled: true,
    titleTemplate: "Group Account Charge ({amount} BDT)",
    bodyTemplate: "A charge of {amount} BDT was recorded and allocated transparently.",
  },
  {
    key: "GROUP_MISSION",
    label: "Shared Group Mission Updated",
    description: "Notify active friends when a shared tour/mission goal is updated",
    enabled: true,
    titleTemplate: "Group Mission: {title}",
    bodyTemplate: "New collective target set at {amount} BDT! Check Overview progress.",
  },
  {
    key: "SECURITY_ALERT",
    label: "Account Security Changes",
    description: "Notify user on Admin password reset, role change, or email update",
    enabled: true,
    titleTemplate: "JomaJatra Security Update",
    bodyTemplate: "{name}: {action}. Check your account details if needed.",
  },
];

function getVapidConfig() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || "";
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim() || "";
  const subject =
    process.env.VAPID_SUBJECT?.trim() ||
    (process.env.SMTP_USER?.trim()
      ? `mailto:${process.env.SMTP_USER.trim()}`
      : "mailto:jomajatra@gmail.com");
  const configured = Boolean(publicKey && privateKey);
  if (configured) {
    setVapidDetails(subject, publicKey, privateKey);
  }
  return { configured, publicKey, privateKey, subject };
}

function getAckHmacSecret(): string {
  return (
    process.env.VAPID_PRIVATE_KEY?.trim() ||
    process.env.JWT_ACCESS_SECRET?.trim() ||
    process.env.JWT_SECRET?.trim() ||
    "jomajatra-push-ack-secret"
  );
}

/**
 * Generates a tamper-proof HMAC token embedded inside Service Worker push payloads
 * so devices can confirm SHOWN / CLICKED events without exposing user JWTs to SW.
 */
export function signNotificationAckToken(
  campaignId: string,
  userId: string,
): string {
  return crypto
    .createHmac("sha256", getAckHmacSecret())
    .update(`${campaignId}:${userId}`)
    .digest("hex");
}

export function verifyNotificationAckToken(
  campaignId: string,
  userId: string,
  token: string,
): boolean {
  if (!token) return false;
  const expectedBuf = Buffer.from(
    signNotificationAckToken(campaignId, userId),
    "utf8",
  );
  const tokenBuf = Buffer.from(token, "utf8");
  if (tokenBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, tokenBuf);
}

/**
 * Ensures the JSON payload fits comfortably inside RFC 8291 Web Push (4 KB) limits,
 * even for multi-byte UTF-8 languages (e.g., Bengali) and long banner URLs.
 */
function buildSafePushPayloadJson(payload: {
  title: string;
  body: string;
  image?: string;
  [key: string]: unknown;
}): string {
  const MAX_BYTES = 3800;
  let candidate = { ...payload };
  let serialized = JSON.stringify(candidate);
  if (Buffer.byteLength(serialized, "utf8") <= MAX_BYTES) {
    return serialized;
  }

  // First drop optional banner image if URL makes payload too large
  if (candidate.image) {
    const { image: _droppedImage, ...withoutImage } = candidate;
    void _droppedImage;
    candidate = withoutImage;
    serialized = JSON.stringify(candidate);
    if (Buffer.byteLength(serialized, "utf8") <= MAX_BYTES) {
      return serialized;
    }
  }

  // Iteratively trim body until UTF-8 byte length fits under 3800 bytes
  let bodyStr = String(candidate.body || "");
  while (
    bodyStr.length > 20 &&
    Buffer.byteLength(serialized, "utf8") > MAX_BYTES
  ) {
    bodyStr = bodyStr.slice(0, Math.max(20, Math.floor(bodyStr.length * 0.75)));
    candidate = { ...candidate, body: `${bodyStr}…` };
    serialized = JSON.stringify(candidate);
  }
  return serialized;
}

function getVibratePattern(style: NotificationStyle, silent: boolean) {
  if (silent) return undefined;
  switch (style) {
    case "URGENT":
      return [220, 100, 220, 100, 280];
    case "CELEBRATION":
      return [120, 60, 180];
    case "NUDGE":
      return [100, 80, 100];
    default:
      return [140];
  }
}

function computeCampaignStats(
  recipients: INotificationRecipientSubdoc[],
): INotificationCampaignStats {
  const stats: INotificationCampaignStats = {
    totalTargets: recipients.length,
    pushDispatched: 0,
    pushShown: 0,
    pushClicked: 0,
    pushNoDevice: 0,
    pushFailed: 0,
    emailSent: 0,
    emailFailed: 0,
  };

  for (const r of recipients) {
    if (r.pushStatus === "DISPATCHED") stats.pushDispatched += 1;
    else if (r.pushStatus === "SHOWN") {
      stats.pushDispatched += 1;
      stats.pushShown += 1;
    } else if (r.pushStatus === "CLICKED") {
      stats.pushDispatched += 1;
      stats.pushShown += 1;
      stats.pushClicked += 1;
    } else if (r.pushStatus === "NO_DEVICE") {
      stats.pushNoDevice += 1;
    } else if (r.pushStatus === "FAILED") {
      stats.pushFailed += 1;
    }

    if (r.emailStatus === "SENT") stats.emailSent += 1;
    else if (r.emailStatus === "FAILED") stats.emailFailed += 1;
  }

  return stats;
}

function serializeCampaign(
  doc: INotificationCampaignDocument | Record<string, unknown>,
  includeRecipients = false,
) {
  const raw = doc as Record<string, unknown> & {
    _id: mongoose.Types.ObjectId;
    recipients?: INotificationRecipientSubdoc[];
    targetUserIds?: mongoose.Types.ObjectId[];
    lastSentAt?: Date | null;
    deletedAt?: Date | null;
    createdAt?: Date;
    updatedAt?: Date;
  };
  const recipients = Array.isArray(raw.recipients) ? raw.recipients : [];
  return {
    id: raw._id.toString(),
    title: raw.title,
    body: raw.body,
    style: raw.style,
    badgeText: raw.badgeText || "",
    iconEmoji: raw.iconEmoji || "",
    imageUrl: raw.imageUrl || "",
    clickUrl: raw.clickUrl || "/dashboard",
    actions: raw.actions || [],
    audience: raw.audience,
    targetUserIds: (raw.targetUserIds || []).map((id) => id.toString()),
    channel: raw.channel,
    requireInteraction: Boolean(raw.requireInteraction),
    silent: Boolean(raw.silent),
    sentBy: raw.sentBy || null,
    sentByRole: raw.sentByRole,
    dispatchCount: Number(raw.dispatchCount || 1),
    lastSentAt: raw.lastSentAt ? new Date(raw.lastSentAt).toISOString() : null,
    stats: computeCampaignStats(recipients),
    ...(includeRecipients
      ? {
          recipients: recipients.map((r) => ({
            userId: r.userId.toString(),
            name: r.name,
            email: r.email,
            role: r.role,
            pushStatus: r.pushStatus,
            emailStatus: r.emailStatus,
            devicesTargeted: r.devicesTargeted,
            pushAcceptedCount: r.pushAcceptedCount,
            pushShownAt: r.pushShownAt
              ? new Date(r.pushShownAt).toISOString()
              : null,
            clickedAt: r.clickedAt
              ? new Date(r.clickedAt).toISOString()
              : null,
            emailSentAt: r.emailSentAt
              ? new Date(r.emailSentAt).toISOString()
              : null,
            lastError: r.lastError || null,
          })),
        }
      : {}),
    isDeleted: Boolean(raw.isDeleted),
    deletedAt: raw.deletedAt ? new Date(raw.deletedAt).toISOString() : null,
    createdAt: raw.createdAt ? new Date(raw.createdAt).toISOString() : "",
    updatedAt: raw.updatedAt ? new Date(raw.updatedAt).toISOString() : "",
  };
}

export async function getNotificationConfig(actor: AuthUser) {
  await connectDB();
  const vapid = getVapidConfig();
  const smtpConfigured = Boolean(
    process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS,
  );

  const [devices, userDoc] = await Promise.all([
    PushSubscriptionModel.find({
      userId: toObjectId(actor.id, "actorId"),
      isActive: true,
    })
      .sort({ updatedAt: -1 })
      .lean(),
    UserModel.findById(toObjectId(actor.id, "actorId"))
      .select("notificationPrefs")
      .lean(),
  ]);

  return {
    vapidConfigured: vapid.configured,
    vapidPublicKey: vapid.publicKey,
    smtpConfigured,
    myDevices: devices.map((d) => ({
      id: d._id.toString(),
      endpoint: d.endpoint,
      deviceLabel: d.deviceLabel,
      platform: d.platform,
      isActive: d.isActive,
      lastSuccessAt: d.lastSuccessAt?.toISOString() ?? null,
      lastError: d.lastError ?? null,
      createdAt: d.createdAt.toISOString(),
    })),
    myPreferences: {
      ...DEFAULT_NOTIFICATION_PREFS,
      ...(userDoc?.notificationPrefs || {}),
    },
  };
}

export async function upsertPushSubscription(
  actor: AuthUser,
  input: {
    endpoint: string;
    keys: { p256dh: string; auth: string };
    deviceLabel: string;
    platform: "desktop" | "mobile";
  },
  userAgent = "",
) {
  await connectDB();

  const userObjId = toObjectId(actor.id, "actorId");
  const sub = await PushSubscriptionModel.findOneAndUpdate(
    { endpoint: input.endpoint },
    {
      $set: {
        userId: userObjId,
        keys: input.keys,
        deviceLabel: input.deviceLabel,
        platform: input.platform,
        userAgent: userAgent.slice(0, 290),
        isActive: true,
        lastError: null,
      },
    },
    { upsert: true, new: true },
  ).lean();

  return {
    id: sub._id.toString(),
    endpoint: sub.endpoint,
    deviceLabel: sub.deviceLabel,
    platform: sub.platform,
    isActive: sub.isActive,
    lastSuccessAt: sub.lastSuccessAt?.toISOString() ?? null,
    lastError: sub.lastError ?? null,
    createdAt: sub.createdAt.toISOString(),
  };
}

export async function removePushSubscription(
  actor: AuthUser,
  input: { endpoint?: string; subscriptionId?: string },
) {
  await connectDB();
  const userObjId = toObjectId(actor.id, "actorId");

  const filter: Record<string, unknown> = { userId: userObjId };
  if (input.subscriptionId) {
    filter._id = toObjectId(input.subscriptionId, "subscriptionId");
  } else if (input.endpoint) {
    filter.endpoint = input.endpoint;
  } else {
    throw badRequest("Provide subscriptionId or endpoint to unsubscribe");
  }

  const res = await PushSubscriptionModel.deleteOne(filter);
  return { removed: (res.deletedCount || 0) > 0 };
}

export async function updateMyNotificationPrefs(
  actor: AuthUser,
  input: Partial<INotificationPreferences>,
) {
  await connectDB();
  const user = await UserModel.findById(toObjectId(actor.id, "actorId"));
  if (!user || user.isDeleted) {
    throw notFound("User not found");
  }

  const nextPrefs: INotificationPreferences = {
    ...DEFAULT_NOTIFICATION_PREFS,
    ...(user.notificationPrefs || {}),
    ...input,
  };
  user.notificationPrefs = nextPrefs;
  await user.save();

  return nextPrefs;
}

async function sendWebPushToSubscriptions(
  subs: Array<{
    _id: mongoose.Types.ObjectId;
    endpoint: string;
    keys: { p256dh: string; auth: string };
  }>,
  payloadJson: string,
  ttlSeconds = 86400,
) {
  const vapid = getVapidConfig();
  if (!vapid.configured) {
    return {
      acceptedCount: 0,
      errorMessage: "VAPID keys not configured on server",
    };
  }

  let acceptedCount = 0;
  let lastError: string | null = null;

  await Promise.allSettled(
    subs.map(async (sub) => {
      try {
        await sendNotification(
          {
            endpoint: sub.endpoint,
            keys: sub.keys,
          },
          payloadJson,
          { TTL: ttlSeconds, timeout: 6000 },
        );
        acceptedCount += 1;
        await PushSubscriptionModel.updateOne(
          { _id: sub._id },
          { $set: { lastSuccessAt: new Date(), lastError: null } },
        );
      } catch (err: unknown) {
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        const msg = err instanceof Error ? err.message : "Push delivery failed";
        lastError = msg;

        // Prune expired/revoked endpoints automatically, and deactivate permanent VAPID/auth failures
        if (statusCode === 404 || statusCode === 410) {
          await PushSubscriptionModel.deleteOne({ _id: sub._id });
        } else if (statusCode === 401 || statusCode === 403 || statusCode === 400) {
          await PushSubscriptionModel.updateOne(
            { _id: sub._id },
            { $set: { isActive: false, lastError: msg.slice(0, 200) } },
          );
        } else {
          await PushSubscriptionModel.updateOne(
            { _id: sub._id },
            { $set: { lastError: msg.slice(0, 200) } },
          );
        }
      }
    }),
  );

  return { acceptedCount, errorMessage: lastError };
}

async function getPushBrandContext(): Promise<{
  brandName: string;
  iconUrl: string;
}> {
  try {
    const cfg = await getSiteConfigCachedOrDirect();
    const brandName =
      cfg.shortName?.trim() || cfg.siteName?.trim() || DEFAULT_SITE_CONFIG.siteName;
    const iconUrl =
      cfg.iconLogoUrl && cfg.iconLogoUrl !== DEFAULT_SITE_CONFIG.iconLogoUrl
        ? cfg.iconLogoUrl
        : "/icons/icon-192x192.png";
    return { brandName, iconUrl };
  } catch {
    return {
      brandName: DEFAULT_SITE_CONFIG.siteName,
      iconUrl: "/icons/icon-192x192.png",
    };
  }
}

export async function sendTestPushToSelf(actor: AuthUser) {
  await connectDB();
  const vapid = getVapidConfig();
  if (!vapid.configured) {
    throw badRequest(
      "VAPID keys are not configured yet on the server (.env / Vercel).",
    );
  }

  const subs = await PushSubscriptionModel.find({
    userId: toObjectId(actor.id, "actorId"),
    isActive: true,
  }).lean();

  if (subs.length === 0) {
    throw badRequest(
      "No active push subscription found for this account. Click Enable Push on This Device first.",
    );
  }

  const pushBrand = await getPushBrandContext();
  const payload = JSON.stringify({
    title: `🔔 ${pushBrand.brandName} Test Push Works!`,
    body: `Hi ${actor.name}, real-time notifications are active on this device even when the tab is closed.`,
    icon: pushBrand.iconUrl,
    badge: pushBrand.iconUrl,
    tag: "jomajatra-test-push",
    url: "/dashboard/notifications",
    vibrate: [140, 60, 140],
  });

  const { acceptedCount, errorMessage } = await sendWebPushToSubscriptions(
    subs,
    payload,
    300,
  );
  if (acceptedCount === 0) {
    throw badRequest(
      errorMessage || "Could not deliver test push to your subscribed device(s).",
    );
  }

  return {
    devicesTargeted: subs.length,
    acceptedCount,
  };
}

type TargetUserLean = {
  _id: mongoose.Types.ObjectId;
  name: string;
  email: string;
  role: UserRole;
  notificationPrefs?: Partial<INotificationPreferences>;
};

async function resolveTargetUsers(
  audience: NotificationAudience,
  customUserIds: string[] = [],
): Promise<TargetUserLean[]> {
  const baseFilter = { status: "ACTIVE" as const, isDeleted: false };

  if (audience === "MANAGERS") {
    return UserModel.find({
      ...baseFilter,
      role: { $in: ["ADMIN", "CASHIER"] },
    })
      .select("name email role notificationPrefs")
      .lean<TargetUserLean[]>();
  }

  if (audience === "MEMBERS_ONLY") {
    return UserModel.find({ ...baseFilter, role: "MEMBER" })
      .select("name email role notificationPrefs")
      .lean<TargetUserLean[]>();
  }

  if (audience === "CUSTOM_USERS") {
    const oids = customUserIds.map((id) => toObjectId(id, "targetUserId"));
    return UserModel.find({ ...baseFilter, _id: { $in: oids } })
      .select("name email role notificationPrefs")
      .lean<TargetUserLean[]>();
  }

  const allActive = await UserModel.find(baseFilter)
    .select("name email role notificationPrefs")
    .lean<TargetUserLean[]>();

  if (audience === "UNPAID_THIS_MONTH") {
    const currentMonth = formatYearMonth(new Date());
    const paidIds = await DepositModel.distinct("memberId", {
      month: currentMonth,
      status: "APPROVED",
      isDeleted: false,
    });
    const paidSet = new Set(paidIds.map((id) => id.toString()));
    return allActive.filter((u) => !paidSet.has(u._id.toString()));
  }

  return allActive;
}

async function dispatchCampaignRecipients(params: {
  campaign: INotificationCampaignDocument;
  actor: AuthUser;
  origin?: string;
  resendMode: "ALL" | "FAILED_ONLY" | "SINGLE_USER";
  singleUserId?: string;
}) {
  const { campaign, actor, origin, resendMode, singleUserId } = params;
  const campaignId = campaign._id.toString();

  let targetUsers: TargetUserLean[];

  if (resendMode === "ALL") {
    targetUsers = await resolveTargetUsers(
      campaign.audience,
      campaign.targetUserIds.map((id) => id.toString()),
    );
  } else if (resendMode === "SINGLE_USER" && singleUserId) {
    targetUsers = await UserModel.find({
      _id: toObjectId(singleUserId, "targetUserId"),
      status: "ACTIVE" as const,
      isDeleted: false,
    })
      .select("name email role notificationPrefs")
      .lean<TargetUserLean[]>();
  } else {
    // FAILED_ONLY targets recipients whose push failed/no_device or email failed
    const shouldPushCheck =
      campaign.channel === "PUSH" || campaign.channel === "BOTH";
    const shouldEmailCheck =
      campaign.channel === "EMAIL" || campaign.channel === "BOTH";
    const retryIds = campaign.recipients
      .filter(
        (r) =>
          (shouldPushCheck &&
            (r.pushStatus === "FAILED" || r.pushStatus === "NO_DEVICE")) ||
          (shouldEmailCheck && r.emailStatus === "FAILED"),
      )
      .map((r) => r.userId);
    targetUsers =
      retryIds.length > 0
        ? await UserModel.find({
            _id: { $in: retryIds },
            status: "ACTIVE" as const,
            isDeleted: false,
          })
            .select("name email role notificationPrefs")
            .lean<TargetUserLean[]>()
        : [];
  }

  if (targetUsers.length === 0) {
    return { campaign, sentTargets: 0 };
  }

  const userIds = targetUsers.map((u) => u._id);
  const allSubs = await PushSubscriptionModel.find({
    userId: { $in: userIds },
    isActive: true,
  }).lean();

  const subsByUser = new Map<string, typeof allSubs>();
  for (const s of allSubs) {
    const key = s.userId.toString();
    const list = subsByUser.get(key) || [];
    list.push(s);
    subsByUser.set(key, list);
  }

  const shouldPush =
    campaign.channel === "PUSH" || campaign.channel === "BOTH";
  const shouldEmail =
    campaign.channel === "EMAIL" || campaign.channel === "BOTH";

  const recipientMap = new Map<string, INotificationRecipientSubdoc>();
  if (resendMode !== "ALL") {
    for (const existing of campaign.recipients) {
      recipientMap.set(existing.userId.toString(), existing);
    }
  }

  const pushBrand = shouldPush ? await getPushBrandContext() : null;

  await Promise.allSettled(
    targetUsers.map(async (targetUser) => {
      const uid = targetUser._id.toString();
      const allowAnnouncements =
        targetUser.notificationPrefs?.allowAnnouncements ?? true;
      const existing = recipientMap.get(uid);

      let pushStatus = existing?.pushStatus || "SKIPPED";
      let devicesTargeted = existing?.devicesTargeted || 0;
      let pushAcceptedCount = existing?.pushAcceptedCount || 0;
      let pushShownAt = existing?.pushShownAt ?? null;
      let clickedAt = existing?.clickedAt ?? null;
      let emailStatus = existing?.emailStatus || "SKIPPED";
      let emailSentAt = existing?.emailSentAt ?? null;
      let pushError: string | null = null;
      let emailError: string | null = null;

      // On FAILED_ONLY, only retry push if push actually failed or had no device
      const retryPushNeeded =
        resendMode !== "FAILED_ONLY" ||
        !existing ||
        existing.pushStatus === "FAILED" ||
        existing.pushStatus === "NO_DEVICE";

      if (shouldPush && retryPushNeeded) {
        if (!allowAnnouncements) {
          pushStatus = "SKIPPED";
          devicesTargeted = 0;
          pushAcceptedCount = 0;
          pushShownAt = null;
          clickedAt = null;
        } else {
          const userSubs = subsByUser.get(uid) || [];
          devicesTargeted = userSubs.length;
          if (userSubs.length === 0) {
            pushStatus = "NO_DEVICE";
            pushAcceptedCount = 0;
            pushShownAt = null;
            clickedAt = null;
          } else {
            const ackToken = signNotificationAckToken(campaignId, uid);
            const pushPayload = buildSafePushPayloadJson({
              campaignId,
              userId: uid,
              ackToken,
              title: `${campaign.iconEmoji ? `${campaign.iconEmoji} ` : ""}${campaign.title}`,
              body: campaign.body,
              badgeText: campaign.badgeText,
              icon: pushBrand?.iconUrl || "/icons/icon-192x192.png",
              badge: pushBrand?.iconUrl || "/icons/icon-192x192.png",
              image: campaign.imageUrl || undefined,
              tag: `jj-campaign-${campaignId}`,
              url: campaign.clickUrl || "/dashboard",
              actions: (campaign.actions || []).slice(0, 2),
              requireInteraction: Boolean(campaign.requireInteraction),
              silent: Boolean(campaign.silent),
              vibrate: getVibratePattern(campaign.style, Boolean(campaign.silent)),
            });

            const res = await sendWebPushToSubscriptions(userSubs, pushPayload);
            pushAcceptedCount = res.acceptedCount;
            if (res.acceptedCount > 0) {
              pushStatus = "DISPATCHED";
              pushShownAt = null;
              clickedAt = null;
            } else {
              pushStatus = "FAILED";
              pushError = res.errorMessage;
            }
          }
        }
      }

      // On FAILED_ONLY, only retry email if email actually failed previously
      const retryEmailNeeded =
        resendMode !== "FAILED_ONLY" ||
        !existing ||
        existing.emailStatus === "FAILED";

      if (shouldEmail && retryEmailNeeded && targetUser.email) {
        try {
          const mailSent = await sendEmail({
            to: targetUser.email,
            ...buildCustomNotificationEmail({
              recipientName: targetUser.name,
              title: campaign.title,
              body: campaign.body,
              style: campaign.style,
              badgeText: campaign.badgeText,
              iconEmoji: campaign.iconEmoji,
              imageUrl: campaign.imageUrl,
              clickUrl: campaign.clickUrl,
              actions: campaign.actions,
              senderName: actor.name,
              appBaseUrl: origin,
            }),
          });
          if (mailSent) {
            emailStatus = "SENT";
            emailSentAt = new Date();
          } else {
            emailStatus = "FAILED";
            emailError = "SMTP email service not configured";
          }
        } catch (err) {
          emailStatus = "FAILED";
          emailError = err instanceof Error ? err.message : "Email send failed";
        }
      }

      const lastError = pushError || emailError || null;

      const updatedRecipientDoc: INotificationRecipientSubdoc = {
        userId: targetUser._id,
        name: targetUser.name,
        email: targetUser.email,
        role: targetUser.role,
        pushStatus,
        emailStatus,
        devicesTargeted,
        pushAcceptedCount,
        pushShownAt,
        clickedAt,
        emailSentAt,
        lastError,
      };
      recipientMap.set(uid, updatedRecipientDoc);

      if (resendMode === "SINGLE_USER") {
        const now = new Date();
        const updatedExisting = await NotificationCampaignModel.updateOne(
          { _id: campaign._id, "recipients.userId": targetUser._id },
          {
            $set: {
              "recipients.$": updatedRecipientDoc,
              lastSentAt: now,
            },
          },
        );
        if (updatedExisting.matchedCount === 0) {
          await NotificationCampaignModel.updateOne(
            { _id: campaign._id },
            {
              $push: { recipients: updatedRecipientDoc },
              $set: { lastSentAt: now },
            },
          );
        }
      }
    }),
  );

  if (resendMode !== "SINGLE_USER") {
    campaign.recipients = Array.from(recipientMap.values());
    campaign.lastSentAt = new Date();
    await campaign.save();
  }
  return { campaign, sentTargets: targetUsers.length };
}

export async function createAndSendCampaign(
  actor: AuthUser,
  input: {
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
  },
  origin?: string,
) {
  await connectDB();

  const campaign = await NotificationCampaignModel.create({
    title: input.title,
    body: input.body,
    style: input.style,
    badgeText: input.badgeText || "",
    iconEmoji: input.iconEmoji || "",
    imageUrl: input.imageUrl || "",
    clickUrl: input.clickUrl || "/dashboard",
    actions: (input.actions || []).slice(0, 2),
    audience: input.audience,
    targetUserIds: (input.targetUserIds || []).map((id) =>
      toObjectId(id, "targetUserId"),
    ),
    channel: input.channel,
    requireInteraction: Boolean(input.requireInteraction),
    silent: Boolean(input.silent),
    sentBy: toObjectId(actor.id, "actorId"),
    sentByRole: actor.role,
    dispatchCount: 1,
    lastSentAt: new Date(),
    recipients: [],
  });

  await dispatchCampaignRecipients({
    campaign,
    actor,
    origin,
    resendMode: "ALL",
  });

  const stats = computeCampaignStats(campaign.recipients);
  await logActivity({
    entityType: "NOTIFICATION",
    entityId: campaign._id,
    action: "CREATED",
    summary: `${actor.name} (${actor.role}) sent "${campaign.title}" to ${stats.totalTargets} user(s) via ${campaign.channel}`,
    performedBy: actor.id,
  });

  const populated = await NotificationCampaignModel.findById(campaign._id)
    .populate("sentBy", "name email role")
    .lean();

  return serializeCampaign(populated || campaign.toObject(), true);
}

export async function listNotificationCampaigns(params: {
  actor: AuthUser;
  pagination: PaginationQuery;
  style?: string;
  audience?: string;
  onlyDeleted?: boolean;
}) {
  await connectDB();
  const { actor, pagination, style, audience, onlyDeleted } = params;

  // Cashiers only manage non-deleted operational notifications; Admin can inspect Trash
  const showDeleted = actor.role === "ADMIN" && Boolean(onlyDeleted);
  const filter: Record<string, unknown> = { isDeleted: showDeleted };

  if (style) filter.style = style;
  if (audience) filter.audience = audience;
  if (pagination.search) {
    const regex = new RegExp(escapeRegex(pagination.search), "i");
    filter.$or = [{ title: regex }, { body: regex }, { badgeText: regex }];
  }

  const [items, total] = await Promise.all([
    NotificationCampaignModel.find(filter)
      .sort({ lastSentAt: -1, createdAt: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .populate("sentBy", "name email role")
      .lean(),
    NotificationCampaignModel.countDocuments(filter),
  ]);

  return {
    items: items.map((doc) => serializeCampaign(doc, false)),
    meta: buildPaginationMeta(total, pagination.page, pagination.limit),
  };
}

export async function getNotificationCampaignDetails(
  id: string,
  actor?: AuthUser,
) {
  await connectDB();
  const filter: Record<string, unknown> = { _id: toObjectId(id, "campaignId") };
  if (actor && actor.role !== "ADMIN") {
    filter.isDeleted = false;
  }
  const doc = await NotificationCampaignModel.findOne(filter)
    .populate("sentBy", "name email role")
    .lean();

  if (!doc) {
    throw notFound("Notification campaign not found");
  }
  return serializeCampaign(doc, true);
}

export async function updateAndMaybeResendCampaign(
  actor: AuthUser,
  id: string,
  input: {
    title?: string;
    body?: string;
    style?: NotificationStyle;
    badgeText?: string;
    iconEmoji?: string;
    imageUrl?: string;
    clickUrl?: string;
    actions?: INotificationActionButton[];
    audience?: NotificationAudience;
    targetUserIds?: string[];
    channel?: NotificationChannel;
    requireInteraction?: boolean;
    silent?: boolean;
    resendMode?: "NONE" | "ALL" | "FAILED_ONLY" | "SINGLE_USER";
    targetUserId?: string;
  },
  origin?: string,
) {
  await connectDB();
  const campaign = await NotificationCampaignModel.findOne({
    _id: toObjectId(id, "campaignId"),
    isDeleted: false,
  });
  if (!campaign) {
    throw notFound("Notification campaign not found");
  }

  // RBAC: Admin can edit/resend any campaign; Cashier can edit/resend their own or non-Admin ones
  if (
    actor.role === "CASHIER" &&
    campaign.sentBy.toString() !== actor.id &&
    campaign.sentByRole === "ADMIN"
  ) {
    throw forbidden("Only Admin can modify or resend Admin-created notifications");
  }

  if (input.title !== undefined) campaign.title = input.title;
  if (input.body !== undefined) campaign.body = input.body;
  if (input.style !== undefined) campaign.style = input.style;
  if (input.badgeText !== undefined) campaign.badgeText = input.badgeText;
  if (input.iconEmoji !== undefined) campaign.iconEmoji = input.iconEmoji;
  if (input.imageUrl !== undefined) campaign.imageUrl = input.imageUrl;
  if (input.clickUrl !== undefined) campaign.clickUrl = input.clickUrl;
  if (input.actions !== undefined) {
    campaign.actions = input.actions.slice(0, 2);
  }
  if (input.audience !== undefined) campaign.audience = input.audience;
  if (input.targetUserIds !== undefined) {
    campaign.targetUserIds = input.targetUserIds.map((uid) =>
      toObjectId(uid, "targetUserId"),
    );
  }
  if (input.channel !== undefined) campaign.channel = input.channel;
  if (input.requireInteraction !== undefined) {
    campaign.requireInteraction = input.requireInteraction;
  }
  if (input.silent !== undefined) campaign.silent = input.silent;

  const resendMode = input.resendMode || "NONE";
  let didDispatch = resendMode === "NONE";

  if (resendMode === "SINGLE_USER" && input.targetUserId) {
    // Save any campaign field edits before atomic recipient dispatch
    if (campaign.isModified()) {
      await campaign.save();
    }
    const result = await dispatchCampaignRecipients({
      campaign,
      actor,
      origin,
      resendMode,
      singleUserId: input.targetUserId,
    });
    if (result.sentTargets > 0) {
      await NotificationCampaignModel.updateOne(
        { _id: campaign._id },
        { $inc: { dispatchCount: 1 } },
      );
      didDispatch = true;
    }
  } else if (resendMode !== "NONE") {
    if (campaign.isModified()) {
      await campaign.save();
    }
    const result = await dispatchCampaignRecipients({
      campaign,
      actor,
      origin,
      resendMode,
      singleUserId: input.targetUserId,
    });
    if (result.sentTargets > 0) {
      await NotificationCampaignModel.updateOne(
        { _id: campaign._id },
        { $inc: { dispatchCount: 1 } },
      );
      didDispatch = true;
    }
  } else {
    await campaign.save();
  }

  if (didDispatch) {
    await logActivity({
      entityType: "NOTIFICATION",
      entityId: campaign._id,
      action: "UPDATED",
      summary:
        resendMode === "NONE"
          ? `${actor.name} updated notification "${campaign.title}"`
          : `${actor.name} resent (${resendMode}) notification "${campaign.title}"`,
      performedBy: actor.id,
    });
  }

  const populated = await NotificationCampaignModel.findById(campaign._id)
    .populate("sentBy", "name email role")
    .lean();
  return serializeCampaign(populated || campaign.toObject(), true);
}

export async function softDeleteCampaign(actor: AuthUser, id: string) {
  await connectDB();
  const campaign = await NotificationCampaignModel.findOne({
    _id: toObjectId(id, "campaignId"),
    isDeleted: false,
  });
  if (!campaign) {
    throw notFound("Notification campaign not found");
  }

  if (
    actor.role === "CASHIER" &&
    campaign.sentBy.toString() !== actor.id
  ) {
    throw forbidden("Cashier can only remove notifications they created");
  }

  campaign.isDeleted = true;
  campaign.deletedAt = new Date();
  campaign.deletedBy = toObjectId(actor.id, "actorId");
  await campaign.save();

  await logActivity({
    entityType: "NOTIFICATION",
    entityId: campaign._id,
    action: "DELETED",
    summary: `${actor.name} moved notification "${campaign.title}" to Trash`,
    performedBy: actor.id,
  });

  return { id: campaign._id.toString(), isDeleted: true };
}

export async function restoreCampaign(actor: AuthUser, id: string) {
  await connectDB();
  const campaign = await NotificationCampaignModel.findOne({
    _id: toObjectId(id, "campaignId"),
    isDeleted: true,
  });
  if (!campaign) {
    throw notFound("Deleted notification campaign not found");
  }

  campaign.isDeleted = false;
  campaign.deletedAt = null;
  campaign.deletedBy = null;
  await campaign.save();

  await logActivity({
    entityType: "NOTIFICATION",
    entityId: campaign._id,
    action: "RESTORED",
    summary: `${actor.name} restored notification "${campaign.title}" from Trash`,
    performedBy: actor.id,
  });

  const populated = await NotificationCampaignModel.findById(campaign._id)
    .populate("sentBy", "name email role")
    .lean();
  return serializeCampaign(populated || campaign.toObject(), false);
}

/**
 * Records device acknowledgement ("SHOWN" / "CLICKED") from Service Worker push events.
 */
export async function acknowledgePushDelivery(input: {
  campaignId: string;
  userId: string;
  ackToken: string;
  event: "SHOWN" | "CLICKED";
}) {
  if (
    !verifyNotificationAckToken(input.campaignId, input.userId, input.ackToken)
  ) {
    throw forbidden("Invalid notification acknowledgement signature");
  }

  await connectDB();
  const now = new Date();
  const userObjId = toObjectId(input.userId, "userId");
  const campaignObjId = toObjectId(input.campaignId, "campaignId");

  const updateFields: Record<string, unknown> =
    input.event === "CLICKED"
      ? {
          "recipients.$.pushStatus": "CLICKED",
          "recipients.$.clickedAt": now,
        }
      : {
          "recipients.$.pushShownAt": now,
        };

  // Preserve CLICKED status if already clicked before a delayed SHOWN ack arrives
  if (input.event === "SHOWN") {
    await NotificationCampaignModel.updateOne(
      {
        _id: campaignObjId,
        recipients: {
          $elemMatch: {
            userId: userObjId,
            pushStatus: { $in: ["DISPATCHED", "FAILED", "NO_DEVICE"] },
          },
        },
      },
      {
        $set: {
          "recipients.$.pushStatus": "SHOWN",
          "recipients.$.pushShownAt": now,
        },
      },
    );
  } else {
    await NotificationCampaignModel.updateOne(
      { _id: campaignObjId, "recipients.userId": userObjId },
      { $set: updateFields },
    );
  }

  return { recorded: true };
}

export async function listMyNotificationInbox(
  actor: AuthUser,
  pagination: PaginationQuery,
) {
  await connectDB();
  const actorObjId = toObjectId(actor.id, "actorId");

  const filter: Record<string, unknown> = {
    isDeleted: false,
    "recipients.userId": actorObjId,
  };
  if (pagination.search) {
    const regex = new RegExp(escapeRegex(pagination.search), "i");
    filter.$or = [{ title: regex }, { body: regex }, { badgeText: regex }];
  }

  const [docs, total] = await Promise.all([
    NotificationCampaignModel.find(filter)
      .select({
        title: 1,
        body: 1,
        style: 1,
        badgeText: 1,
        iconEmoji: 1,
        imageUrl: 1,
        clickUrl: 1,
        actions: 1,
        sentBy: 1,
        lastSentAt: 1,
        createdAt: 1,
        recipients: { $elemMatch: { userId: actorObjId } },
      })
      .sort({ lastSentAt: -1, createdAt: -1 })
      .skip(pagination.skip)
      .limit(pagination.limit)
      .populate("sentBy", "name email role")
      .lean(),
    NotificationCampaignModel.countDocuments(filter),
  ]);

  const items = docs.map((doc) => {
    const rec = (doc.recipients || [])[0];
    return {
      id: doc._id.toString(),
      title: doc.title,
      body: doc.body,
      style: doc.style,
      badgeText: doc.badgeText || "",
      iconEmoji: doc.iconEmoji || "",
      imageUrl: doc.imageUrl || "",
      clickUrl: doc.clickUrl || "/dashboard",
      actions: doc.actions || [],
      sentBy: (doc.sentBy as unknown) || null,
      sentAt: (doc.lastSentAt || doc.createdAt).toISOString(),
      pushStatus: rec?.pushStatus || "SKIPPED",
      emailStatus: rec?.emailStatus || "SKIPPED",
      pushShownAt: rec?.pushShownAt ? rec.pushShownAt.toISOString() : null,
      clickedAt: rec?.clickedAt ? rec.clickedAt.toISOString() : null,
    };
  });

  return {
    items,
    meta: buildPaginationMeta(total, pagination.page, pagination.limit),
  };
}

export async function getAutoNotificationRules(): Promise<
  IAutoNotificationRule[]
> {
  await connectDB();
  const settings = await SystemSettingsModel.findOne({ key: "backup_policy" })
    .select("autoNotificationRules")
    .lean();
  const savedMap = new Map(
    (settings?.autoNotificationRules || []).map((r) => [r.key, r]),
  );

  return DEFAULT_AUTO_NOTIFICATION_RULES.map((def) => {
    const saved = savedMap.get(def.key);
    return saved
      ? {
          ...def,
          enabled: saved.enabled,
          titleTemplate: saved.titleTemplate || def.titleTemplate,
          bodyTemplate: saved.bodyTemplate || def.bodyTemplate,
        }
      : def;
  });
}

export async function updateAutoNotificationRules(
  actor: AuthUser,
  rules: Array<{
    key: AutoNotificationEventKey;
    enabled: boolean;
    titleTemplate: string;
    bodyTemplate: string;
  }>,
) {
  await connectDB();
  let settings = await SystemSettingsModel.findOne({ key: "backup_policy" });
  if (!settings) {
    settings = await SystemSettingsModel.create({ key: "backup_policy" });
  }

  const currentMap = new Map(
    (await getAutoNotificationRules()).map((r) => [r.key, r]),
  );
  for (const incoming of rules) {
    const prev = currentMap.get(incoming.key);
    if (prev) {
      currentMap.set(incoming.key, {
        ...prev,
        enabled: incoming.enabled,
        titleTemplate: incoming.titleTemplate,
        bodyTemplate: incoming.bodyTemplate,
      });
    }
  }

  settings.autoNotificationRules = Array.from(currentMap.values()).map((r) => ({
    key: r.key,
    enabled: r.enabled,
    titleTemplate: r.titleTemplate,
    bodyTemplate: r.bodyTemplate,
  }));
  settings.updatedBy = toObjectId(actor.id, "actorId");
  await settings.save();

  await logActivity({
    entityType: "NOTIFICATION",
    entityId: settings._id,
    action: "UPDATED",
    summary: `${actor.name} updated automatic push notification rules`,
    performedBy: actor.id,
  });

  return Array.from(currentMap.values());
}

function interpolateTemplate(
  template: string,
  vars: Record<string, string | number>,
): string {
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    vars[key] !== undefined ? String(vars[key]) : "",
  );
}

/**
 * Non-blocking automatic Web Push dispatcher for domain events (Deposit, Return,
 * Charge, Group Mission, Security). Honors both Admin rule toggles and User preferences.
 */
export async function dispatchAutoEventPush(params: {
  eventKey: AutoNotificationEventKey;
  recipientUserIds: Array<string | mongoose.Types.ObjectId>;
  vars: Record<string, string | number>;
  clickUrl?: string;
}): Promise<void> {
  const run = async () => {
    try {
      const vapid = getVapidConfig();
      if (!vapid.configured || params.recipientUserIds.length === 0) {
        return;
      }

      await connectDB();
      const rules = await getAutoNotificationRules();
      const rule = rules.find((r) => r.key === params.eventKey);
      if (!rule || !rule.enabled) {
        return;
      }

      const prefFieldMap: Record<
        AutoNotificationEventKey,
        keyof INotificationPreferences
      > = {
        DEPOSIT_SUBMITTED: "allowApprovals",
        RETURN_REQUESTED: "allowApprovals",
        DEPOSIT_REVIEWED: "allowTransactions",
        RETURN_REVIEWED: "allowTransactions",
        ACCOUNT_CHARGE: "allowCharges",
        GROUP_MISSION: "allowMilestones",
        SECURITY_ALERT: "allowAnnouncements",
      };
      const prefField = prefFieldMap[params.eventKey];

      const targetIds = params.recipientUserIds.map((id) =>
        typeof id === "string" ? toObjectId(id, "userId") : id,
      );

      const eligibleUsers = await UserModel.find({
        _id: { $in: targetIds },
        status: "ACTIVE",
        isDeleted: false,
      })
        .select("_id notificationPrefs")
        .lean();

      const allowedIds = eligibleUsers
        .filter((u) => {
          const prefs = {
            ...DEFAULT_NOTIFICATION_PREFS,
            ...(u.notificationPrefs || {}),
          };
          return prefs[prefField] !== false;
        })
        .map((u) => u._id);

      if (allowedIds.length === 0) {
        return;
      }

      const subs = await PushSubscriptionModel.find({
        userId: { $in: allowedIds },
        isActive: true,
      }).lean();

      if (subs.length === 0) {
        return;
      }

      const pushBrand = await getPushBrandContext();
      let renderedTitle = interpolateTemplate(rule.titleTemplate, params.vars);
      let renderedBody = interpolateTemplate(rule.bodyTemplate, params.vars);
      if (pushBrand.brandName !== DEFAULT_SITE_CONFIG.siteName) {
        renderedTitle = renderedTitle.replace(/\bJomaJatra\b/g, pushBrand.brandName);
        renderedBody = renderedBody.replace(/\bJomaJatra\b/g, pushBrand.brandName);
      }

      const payload = buildSafePushPayloadJson({
        title: renderedTitle,
        body: renderedBody,
        icon: pushBrand.iconUrl,
        badge: pushBrand.iconUrl,
        tag: `jj-event-${params.eventKey.toLowerCase()}`,
        url: params.clickUrl || "/dashboard",
        vibrate:
          params.eventKey === "SECURITY_ALERT" ? [200, 100, 200] : [130],
      });

      await sendWebPushToSubscriptions(subs, payload);
    } catch (err) {
      console.warn("[JomaJatra Push] Auto event push skipped:", err);
    }
  };

  // Schedule with Next.js after() so Vercel Serverless keeps the function alive until push finishes
  try {
    after(run);
  } catch {
    await run();
  }
}
