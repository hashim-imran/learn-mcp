import type { ClientMetadataResourceFetch } from "@better-auth/oauth-provider";

const PRIVATE_HOST_PATTERNS = [
  /^localhost$/i,
  /\.local$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /^169\.254\./,
  /^0\./,
  /^\[?::1\]?$/i,
  /^\[?fe80:/i,
  /^\[?fc00:/i,
  /^\[?fd00:/i,
];

function assertSafeMetadataUrl(urlString: string): URL {
  const parsed = new URL(urlString);
  if (parsed.protocol !== "https:") {
    throw new Error(`CIMD metadata URL must use HTTPS: ${parsed.protocol}`);
  }
  if (parsed.username || parsed.password) {
    throw new Error("CIMD metadata URL must not contain credentials");
  }
  const host = parsed.hostname.toLowerCase();
  if (PRIVATE_HOST_PATTERNS.some((re) => re.test(host))) {
    throw new Error(`CIMD metadata URL targets a disallowed host: ${host}`);
  }
  return parsed;
}

/**
 * Fetches OAuth Client ID Metadata Documents (CIMD) at the Worker boundary:
 * - Enforces HTTPS and rejects private/loopback/special-use hostnames
 * - Refuses HTTP redirects (`redirect: "manual"` + explicit 3xx rejection)
 * - Preserves `304 Not Modified` and conditional cache headers cleanly
 */
export const createCimdFetcher = (
  baseFetch: typeof fetch = fetch,
): ClientMetadataResourceFetch => {
  return async (input, init) => {
    const rawUrl =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;

    const safeUrl = assertSafeMetadataUrl(rawUrl);

    const response = await baseFetch(safeUrl.toString(), {
      ...init,
      redirect: "manual",
    });

    if (response.status >= 300 && response.status < 400 && response.status !== 304) {
      throw new Error(
        `CIMD metadata fetch refused redirect (${response.status}) from ${safeUrl.origin}`,
      );
    }

    return response;
  };
};

export const fetchClientMetadataResource = createCimdFetcher();
