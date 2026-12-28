// Builds the YouTube destinations used by the Daily Actions assignments.
// Channel and video links are creator-supplied data, so anything that is not a
// real YouTube address is rejected rather than opened.

const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be']);

function parseYouTubeUrl(raw?: string | null): URL | null {
  const value = String(raw || '').trim();
  if (!value) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (!YOUTUBE_HOSTS.has(url.hostname.toLowerCase())) return null;
    url.protocol = 'https:';
    return url;
  } catch {
    return null;
  }
}

/** The creator's channel, with YouTube's own "Confirm channel subscription" prompt. */
export function youtubeSubscribeUrl(channelUrl?: string | null): string | null {
  const url = parseYouTubeUrl(channelUrl);
  if (!url || url.hostname === 'youtu.be') return null;
  url.searchParams.set('sub_confirmation', '1');
  return url.toString();
}

/** The creator's latest logged video when there is one, otherwise their channel's Videos tab. */
export function youtubeWatchUrl(videoUrl?: string | null, channelUrl?: string | null): string | null {
  const video = parseYouTubeUrl(videoUrl);
  if (video) return video.toString();

  const channel = parseYouTubeUrl(channelUrl);
  if (!channel) return null;
  const path = channel.pathname.replace(/\/+$/, '');
  if (path && !path.endsWith('/videos')) channel.pathname = `${path}/videos`;
  return channel.toString();
}
