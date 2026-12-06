import { DEFAULT_SITE_CONFIG, normalizeSiteConfig } from "@/lib/site-config";
import { ISiteConfig, IUpdateSiteConfigPayload } from "@/types/global";
import { revalidatePath, revalidateTag, unstable_cache } from "next/cache";
import { badRequest, forbidden } from "../../core/app-error";
import { AuthUser } from "../../core/auth-guard";
import { connectDB } from "../../core/db";
import { toObjectId } from "../../shared/normalize";
import { logActivity } from "../activity-logs/activity-log.service";
import { SystemSettingsModel } from "./system-settings.model";

const SITE_CONFIG_CACHE_TAG = "site-config";

export function invalidateSiteConfigCache() {
  try {
    revalidateTag(SITE_CONFIG_CACHE_TAG, { expire: 0 });
    revalidatePath("/", "layout");
    revalidatePath("/manifest.webmanifest");
  } catch {
    // Ignore outside Next.js server request context (e.g. unit tests)
  }
}

/**
 * Fetches normalized public site configuration directly from MongoDB.
 */
export async function getPublicSiteConfig(): Promise<ISiteConfig> {
  try {
    await connectDB();
    const doc = await SystemSettingsModel.findOne({ key: "backup_policy" })
      .select("siteConfig")
      .lean();
    return normalizeSiteConfig(doc?.siteConfig);
  } catch {
    // Never crash metadata/manifest or login bootstrap if DB is temporarily unreachable
    return { ...DEFAULT_SITE_CONFIG };
  }
}

/**
 * Cached server helper for Next.js generateMetadata() and manifest().
 * Revalidated immediately whenever an Admin saves or resets site configuration.
 */
export const getCachedSiteConfig = unstable_cache(
  async (): Promise<ISiteConfig> => getPublicSiteConfig(),
  ["joma-jatra-site-config"],
  { tags: [SITE_CONFIG_CACHE_TAG], revalidate: 300 },
);

/**
 * Safely returns cached site config inside Next.js App Router runtime,
 * falling back to direct DB read outside Next.js (e.g. unit tests or CLI scripts).
 */
export async function getSiteConfigCachedOrDirect(): Promise<ISiteConfig> {
  try {
    return await getCachedSiteConfig();
  } catch {
    return getPublicSiteConfig();
  }
}

/**
 * Shared guard enforced on new deposit & return creation when Audit Freeze is enabled.
 */
export async function assertSubmissionsNotFrozen(actorRole?: string) {
  const config = await getPublicSiteConfig();
  if (!config.auditFreezeEnabled) return;

  const baseReason =
    config.auditFreezeReason || DEFAULT_SITE_CONFIG.auditFreezeReason;
  throw forbidden(
    actorRole === "ADMIN"
      ? `${baseReason} (Disable Audit Freeze in System -> Site Config to resume entries.)`
      : baseReason,
  );
}

/**
 * Updates site configuration (Admin only), logs before/after diff, and invalidates Next cache.
 */
export async function updateSiteConfig(
  actor: AuthUser,
  input: IUpdateSiteConfigPayload,
): Promise<ISiteConfig> {
  await connectDB();

  const settings = await SystemSettingsModel.findOneAndUpdate(
    { key: "backup_policy" },
    { $setOnInsert: { key: "backup_policy" } },
    { upsert: true, new: true },
  );

  const before = normalizeSiteConfig(settings.siteConfig);
  const next = normalizeSiteConfig({
    ...before,
    ...input,
  });

  if (next.announcementEnabled && !next.announcementText.trim()) {
    throw badRequest(
      "Please enter an announcement message before enabling the banner",
    );
  }

  await SystemSettingsModel.updateOne(
    { _id: settings._id },
    {
      $set: {
        siteConfig: next,
        updatedBy: toObjectId(actor.id, "actorId"),
      },
    },
    { runValidators: true },
  );

  await logActivity({
    entityType: "SYSTEM",
    entityId: settings._id,
    action: "UPDATED",
    summary: `${actor.name} updated site configuration (${next.siteName})`,
    changes: {
      before: {
        siteName: before.siteName,
        earlyBirdCutoffDay: before.earlyBirdCutoffDay,
        announcementEnabled: before.announcementEnabled,
        auditFreezeEnabled: before.auditFreezeEnabled,
      },
      after: {
        siteName: next.siteName,
        earlyBirdCutoffDay: next.earlyBirdCutoffDay,
        announcementEnabled: next.announcementEnabled,
        auditFreezeEnabled: next.auditFreezeEnabled,
      },
    },
    performedBy: actor.id,
  });

  invalidateSiteConfigCache();
  return next;
}

/**
 * Restores all site configuration values back to JomaJatra factory defaults.
 */
export async function resetSiteConfig(actor: AuthUser): Promise<ISiteConfig> {
  await connectDB();

  const settings = await SystemSettingsModel.findOneAndUpdate(
    { key: "backup_policy" },
    { $setOnInsert: { key: "backup_policy" } },
    { upsert: true, new: true },
  );

  const before = normalizeSiteConfig(settings.siteConfig);
  const next = { ...DEFAULT_SITE_CONFIG };

  await SystemSettingsModel.updateOne(
    { _id: settings._id },
    {
      $set: {
        siteConfig: next,
        updatedBy: toObjectId(actor.id, "actorId"),
      },
    },
    { runValidators: true },
  );

  await logActivity({
    entityType: "SYSTEM",
    entityId: settings._id,
    action: "RESTORED",
    summary: `${actor.name} reset site configuration back to JomaJatra defaults`,
    changes: {
      before: { siteName: before.siteName, auditFreezeEnabled: before.auditFreezeEnabled },
      after: { siteName: next.siteName, auditFreezeEnabled: next.auditFreezeEnabled },
    },
    performedBy: actor.id,
  });

  invalidateSiteConfigCache();
  return next;
}
