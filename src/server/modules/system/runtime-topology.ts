import type { ISystemHealthTopology } from "@/types/global";

const VERCEL_REGION_INFO: Record<
  string,
  { label: string; cloudKey: string }
> = {
  bom1: { label: "Mumbai, India (ap-south-1)", cloudKey: "ap-south-1" },
  sin1: { label: "Singapore (ap-southeast-1)", cloudKey: "ap-southeast-1" },
  hkg1: { label: "Hong Kong (ap-east-1)", cloudKey: "ap-east-1" },
  hnd1: { label: "Tokyo, Japan (ap-northeast-1)", cloudKey: "ap-northeast-1" },
  kix1: { label: "Osaka, Japan (ap-northeast-3)", cloudKey: "ap-northeast-3" },
  icn1: { label: "Seoul, Korea (ap-northeast-2)", cloudKey: "ap-northeast-2" },
  syd1: { label: "Sydney, Australia (ap-southeast-2)", cloudKey: "ap-southeast-2" },
  dxb1: { label: "Dubai, UAE (me-central-1)", cloudKey: "me-central-1" },
  iad1: { label: "Washington, D.C. (us-east-1)", cloudKey: "us-east-1" },
  cle1: { label: "Cleveland, USA (us-east-2)", cloudKey: "us-east-2" },
  sfo1: { label: "San Francisco (us-west-1)", cloudKey: "us-west-1" },
  pdx1: { label: "Portland, USA (us-west-2)", cloudKey: "us-west-2" },
  yul1: { label: "Montreal, Canada (ca-central-1)", cloudKey: "ca-central-1" },
  gru1: { label: "Sao Paulo, Brazil (sa-east-1)", cloudKey: "sa-east-1" },
  lhr1: { label: "London, UK (eu-west-2)", cloudKey: "eu-west-2" },
  dub1: { label: "Dublin, Ireland (eu-west-1)", cloudKey: "eu-west-1" },
  cdg1: { label: "Paris, France (eu-west-3)", cloudKey: "eu-west-3" },
  fra1: { label: "Frankfurt, Germany (eu-central-1)", cloudKey: "eu-central-1" },
  arn1: { label: "Stockholm, Sweden (eu-north-1)", cloudKey: "eu-north-1" },
  cpt1: { label: "Cape Town, SA (af-south-1)", cloudKey: "af-south-1" },
};

const CLOUD_REGION_LABELS: Record<string, string> = {
  "ap-south-1": "Mumbai, India (ap-south-1)",
  "ap-southeast-1": "Singapore (ap-southeast-1)",
  "ap-east-1": "Hong Kong (ap-east-1)",
  "ap-northeast-1": "Tokyo, Japan (ap-northeast-1)",
  "ap-northeast-2": "Seoul, Korea (ap-northeast-2)",
  "ap-southeast-2": "Sydney, Australia (ap-southeast-2)",
  "me-central-1": "Dubai, UAE (me-central-1)",
  "us-east-1": "N. Virginia, USA (us-east-1)",
  "us-east-2": "Ohio, USA (us-east-2)",
  "us-west-1": "N. California, USA (us-west-1)",
  "us-west-2": "Oregon, USA (us-west-2)",
  "eu-west-1": "Ireland (eu-west-1)",
  "eu-west-2": "London, UK (eu-west-2)",
  "eu-central-1": "Frankfurt, Germany (eu-central-1)",
};

function safeDecodeCity(raw: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    return decodeURIComponent(trimmed);
  } catch {
    return trimmed;
  }
}

function parseVercelIdHeader(rawId: string | null): {
  edgePop: string | null;
  functionRegion: string | null;
} {
  if (!rawId) return { edgePop: null, functionRegion: null };
  const parts = rawId
    .split("::")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length >= 3) {
    return {
      edgePop: parts[0].split(":")[0] || null,
      functionRegion: parts[1] || null,
    };
  }
  if (parts.length === 2 && /^[a-z]{3}\d+$/i.test(parts[0])) {
    return {
      edgePop: parts[0],
      functionRegion: parts[0],
    };
  }
  return { edgePop: null, functionRegion: null };
}

function normalizeCloudRegion(raw?: string | null): string | null {
  if (!raw) return null;
  return raw.trim().toLowerCase().replace(/_/g, "-");
}

/**
 * Resolves live runtime client edge, App Server (Vercel/Local), and MongoDB topology
 * strictly from observed request headers, process env, and MongoDB `hello` metadata.
 */
export function resolveRuntimeTopology(params: {
  headers?: Headers | null;
  env?: Record<string, string | undefined>;
  helloDoc?: Record<string, unknown> | null;
  maskedHost: string;
}): ISystemHealthTopology {
  const headers = params.headers;
  const env = params.env || process.env;
  const helloDoc = params.helloDoc || null;

  const city = safeDecodeCity(headers?.get("x-vercel-ip-city") ?? null);
  const country = headers?.get("x-vercel-ip-country")?.trim() || null;
  const hostHeader = headers?.get("host")?.trim() || "";
  const { edgePop, functionRegion } = parseVercelIdHeader(
    headers?.get("x-vercel-id") ?? null,
  );

  const clientLabel = city
    ? country
      ? `${city}, ${country}`
      : city
    : country
      ? `Browser (${country})`
      : /localhost|127\.0\.0\.1/i.test(hostHeader)
        ? "Local Browser (localhost)"
        : "Connected Browser";

  const isVercel =
    env.VERCEL === "1" ||
    Boolean(env.VERCEL_REGION || env.VERCEL_URL || functionRegion);
  const regionCode =
    env.VERCEL_REGION?.trim() ||
    functionRegion ||
    (isVercel ? null : "localhost");
  const regionMeta = regionCode
    ? VERCEL_REGION_INFO[regionCode.toLowerCase()]
    : undefined;

  const appRegionLabel = regionMeta
    ? regionMeta.label
    : regionCode === "localhost"
      ? "Local Machine (Dev Server)"
      : regionCode || "Vercel Runtime";

  // Extract authentic MongoDB replica-set / cloud metadata returned by `hello`
  const rawTags =
    helloDoc &&
    typeof helloDoc.tags === "object" &&
    helloDoc.tags !== null &&
    !Array.isArray(helloDoc.tags)
      ? (helloDoc.tags as Record<string, unknown>)
      : null;

  const rawDbProvider =
    typeof rawTags?.provider === "string" && rawTags.provider.trim()
      ? rawTags.provider.trim()
      : params.maskedHost.includes("mongodb.net")
        ? "MongoDB Atlas"
        : "MongoDB";

  const rawDbRegionCode =
    typeof rawTags?.region === "string"
      ? normalizeCloudRegion(rawTags.region)
      : null;

  const hosts = Array.isArray(helloDoc?.hosts) ? helloDoc.hosts : null;
  const nodesCount = hosts ? hosts.length : null;
  const isPrimary = Boolean(
    helloDoc?.isWritablePrimary ?? helloDoc?.ismaster ?? false,
  );

  const dbRegionLabel = rawDbRegionCode
    ? CLOUD_REGION_LABELS[rawDbRegionCode] || rawDbRegionCode
    : nodesCount
      ? `Replica Set (${nodesCount} nodes)`
      : params.maskedHost;

  const cloudRegionKey = regionMeta?.cloudKey || null;
  const coLocated =
    cloudRegionKey && rawDbRegionCode
      ? cloudRegionKey === rawDbRegionCode
      : null;

  return {
    client: {
      label: clientLabel,
      city,
      country,
      edgePop,
    },
    appServer: {
      platform: isVercel ? "Vercel" : "Local Node.js",
      environment: env.VERCEL_ENV || env.NODE_ENV || "development",
      regionCode,
      regionLabel: appRegionLabel,
      cloudRegionKey,
      fluidCompute: isVercel,
    },
    database: {
      provider: rawDbProvider,
      regionCode: rawDbRegionCode,
      regionLabel: dbRegionLabel,
      nodesCount,
      isPrimary,
    },
    coLocated,
  };
}
