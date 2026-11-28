export interface YouTubeChannelLookupResult {
  found: boolean;
  source: 'YOUTUBE_DATA_API' | 'MANUAL_FALLBACK';
  channelId: string | null;
  channelName: string;
  channelHandle: string;
  channelUrl: string;
  description: string;
  thumbnailUrl: string | null;
  subscribersCount: number;
  videosCount: number;
  viewsCount: number;
  apiMessage?: string;
}

interface CacheEntry {
  expiresAt: number;
  data: YouTubeChannelLookupResult;
}

const channelCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes cache per MVP.pdf §22

export function getYouTubeIntegrationStatus() {
  const hasApiKey = Boolean(process.env.YOUTUBE_API_KEY && process.env.YOUTUBE_API_KEY.trim());
  const hasOAuth = Boolean(
    process.env.GOOGLE_CLIENT_ID &&
      process.env.GOOGLE_CLIENT_ID.trim() &&
      process.env.GOOGLE_CLIENT_SECRET &&
      process.env.GOOGLE_CLIENT_SECRET.trim()
  );
  return {
    youtubeDataApiConfigured: hasApiKey,
    googleOAuthConfigured: hasOAuth,
    paystackConfigured: Boolean(process.env.PAYSTACK_SECRET_KEY && process.env.PAYSTACK_SECRET_KEY.trim()),
    mode: hasApiKey ? 'LIVE_YOUTUBE_API' : 'MANUAL_AND_PROOF_FALLBACK',
    cacheEntries: channelCache.size,
  };
}

function parseHandleOrChannelFromInput(raw: string): {
  handle: string;
  channelId: string | null;
  normalizedUrl: string;
  inferredName: string;
} {
  const trimmed = raw.trim();
  let handle = '';
  let channelId: string | null = null;

  const handleMatch = trimmed.match(/@([a-zA-Z0-9_.-]+)/);
  const channelIdMatch = trimmed.match(/youtube\.com\/channel\/(UC[a-zA-Z0-9_-]+)/i);
  const bareUcMatch = trimmed.match(/^(UC[a-zA-Z0-9_-]{16,})$/);

  if (channelIdMatch) {
    channelId = channelIdMatch[1];
  } else if (bareUcMatch) {
    channelId = bareUcMatch[1];
  }

  if (handleMatch) {
    handle = `@${handleMatch[1]}`;
  } else if (!trimmed.includes('/') && !channelId) {
    const clean = trimmed.replace(/^@/, '').replace(/\s+/g, '');
    handle = `@${clean || 'creator'}`;
  } else {
    const parts = trimmed.replace(/\/+$/, '').split('/');
    const last = parts[parts.length - 1] || 'creator';
    handle = last.startsWith('@') ? last : `@${last.replace(/[^a-zA-Z0-9_.-]/g, '') || 'creator'}`;
  }

  const normalizedUrl = channelId
    ? `https://www.youtube.com/channel/${channelId}`
    : `https://www.youtube.com/${handle}`;

  const rawLabel = handle.replace(/^@/, '').replace(/[-_.]+/g, ' ');
  const inferredName = rawLabel
    .split(' ')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');

  return {
    handle,
    channelId,
    normalizedUrl,
    inferredName: inferredName || 'Creator Channel',
  };
}

/**
 * Looks up a YouTube channel via YouTube Data API v3 when YOUTUBE_API_KEY is set,
 * or degrades gracefully to structured manual extraction (MVP.pdf §22: app never breaks if API unavailable).
 */
export async function lookupYouTubeChannel(input: string): Promise<YouTubeChannelLookupResult> {
  const cacheKey = input.trim().toLowerCase();
  const cached = channelCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const parsed = parseHandleOrChannelFromInput(input);
  const apiKey = process.env.YOUTUBE_API_KEY?.trim();

  if (apiKey) {
    try {
      const param = parsed.channelId
        ? `id=${encodeURIComponent(parsed.channelId)}`
        : `forHandle=${encodeURIComponent(parsed.handle.replace(/^@/, ''))}`;
      const url = `https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&${param}&key=${encodeURIComponent(apiKey)}`;
      const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
      if (response.ok) {
        const json: any = await response.json();
        const item = json?.items?.[0];
        if (item) {
          const result: YouTubeChannelLookupResult = {
            found: true,
            source: 'YOUTUBE_DATA_API',
            channelId: item.id,
            channelName: item.snippet?.title || parsed.inferredName,
            channelHandle: item.snippet?.customUrl || parsed.handle,
            channelUrl: `https://www.youtube.com/${item.snippet?.customUrl || `channel/${item.id}`}`,
            description: item.snippet?.description || '',
            thumbnailUrl: item.snippet?.thumbnails?.medium?.url || null,
            subscribersCount: Number(item.statistics?.subscriberCount || 0),
            videosCount: Number(item.statistics?.videoCount || 0),
            viewsCount: Number(item.statistics?.viewCount || 0),
          };
          channelCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: result });
          return result;
        }
      }
    } catch {
      // Fall through cleanly to manual fallback per §22
    }
  }

  const fallback: YouTubeChannelLookupResult = {
    found: true,
    source: 'MANUAL_FALLBACK',
    channelId: parsed.channelId,
    channelName: parsed.inferredName,
    channelHandle: parsed.handle,
    channelUrl: parsed.normalizedUrl,
    description: '',
    thumbnailUrl: null,
    subscribersCount: 0,
    videosCount: 0,
    viewsCount: 0,
    apiMessage: apiKey
      ? 'Channel not returned by YouTube API; using manual verification path.'
      : 'YouTube Data API key not configured yet — channel queued on manual/admin verification path.',
  };
  return fallback;
}

export function buildGoogleOAuthUrl(stateToken: string): string | null {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const baseOrigin =
    process.env.PUBLIC_APP_URL?.trim() ||
    process.env.RENDER_EXTERNAL_URL?.trim() ||
    (process.env.RAILWAY_PUBLIC_DOMAIN
      ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN.trim()}`
      : 'http://localhost:3000');
  const redirectUri =
    process.env.GOOGLE_REDIRECT_URI?.trim() ||
    `${baseOrigin.replace(/\/+$/, '')}/api/youtube/oauth/callback`;
  if (!clientId) return null;

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile https://www.googleapis.com/auth/youtube.readonly',
    access_type: 'offline',
    prompt: 'consent',
    state: stateToken,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}
