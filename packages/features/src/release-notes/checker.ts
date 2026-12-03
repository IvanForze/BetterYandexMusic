import type { PlatformBridge } from '@bym/platform';
import {
  BYM_VERSION,
  GITHUB_LATEST_API_URL,
  GITHUB_RELEASES_URL,
  UPDATE_CACHE_KEY,
  UPDATE_CHECK_INTERVAL_MS,
  type UpdateInfo,
  compareSemver,
  isSafeGithubUrl,
} from './data.ts';

interface CachedUpdatePayload {
  checkedAt: number;
  currentVersion: string;
  info: UpdateInfo;
}

interface GithubLatestRelease {
  tag_name?: string;
  html_url?: string;
  name?: string;
  body?: string;
  published_at?: string;
}

async function fetchLatestRelease(platform: PlatformBridge): Promise<GithubLatestRelease | null> {
  try {
    const res = await platform.net.fetch({
      url: GITHUB_LATEST_API_URL,
      headers: { Accept: 'application/vnd.github.v3+json' },
      timeoutMs: 8_000,
    });
    if (res.ok && res.body) {
      return JSON.parse(res.body) as GithubLatestRelease;
    }
  } catch {
    // Fall back to direct fetch if proxy is unavailable
  }

  try {
    const resp = await fetch(GITHUB_LATEST_API_URL, {
      headers: { Accept: 'application/vnd.github.v3+json' },
    });
    if (!resp.ok) return null;
    return (await resp.json()) as GithubLatestRelease;
  } catch {
    return null;
  }
}

export async function checkBymUpdates(
  platform: PlatformBridge,
  force = false,
): Promise<UpdateInfo | null> {
  const now = Date.now();

  if (!force) {
    try {
      const raw = localStorage.getItem(UPDATE_CACHE_KEY);
      if (raw) {
        const cached = JSON.parse(raw) as CachedUpdatePayload;
        if (
          cached?.info &&
          cached.currentVersion === BYM_VERSION &&
          now - cached.checkedAt < UPDATE_CHECK_INTERVAL_MS
        ) {
          return cached.info;
        }
      }
    } catch {
      // Ignore malformed cache
    }
  }

  const data = await fetchLatestRelease(platform);
  if (!data) return null;

  const latestVersion = (data.tag_name ?? '').replace(/^v/i, '');
  if (!latestVersion) return null;

  const htmlUrl =
    data.html_url && isSafeGithubUrl(data.html_url) ? data.html_url : GITHUB_RELEASES_URL;

  const info: UpdateInfo = {
    hasUpdate: compareSemver(latestVersion, BYM_VERSION) > 0,
    latestVersion,
    htmlUrl,
    name: data.name ?? `Релиз v${latestVersion}`,
    body: data.body ?? '',
    publishedAt: data.published_at,
  };

  try {
    const payload: CachedUpdatePayload = {
      checkedAt: now,
      currentVersion: BYM_VERSION,
      info,
    };
    localStorage.setItem(UPDATE_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage write errors
  }

  return info;
}
