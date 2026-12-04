export interface LyricLine {
  timeSec: number;
  text: string;
}

export interface LyricsResult {
  synced: LyricLine[] | null;
  plain: string[] | null;
}

const lyricsCache = new Map<string, LyricsResult>();

function parseLrc(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  const regex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]\s*(.*)/;

  for (const rawLine of lrc.split(/\r?\n/)) {
    const match = rawLine.match(regex);
    if (!match) continue;
    const mins = Number(match[1]);
    const secs = Number(match[2]);
    const fracRaw = match[3] ?? '0';
    const frac = Number(fracRaw.padEnd(3, '0')) / 1000;
    const text = match[4].trim();
    if (!text) continue;
    lines.push({
      timeSec: mins * 60 + secs + frac,
      text,
    });
  }

  return lines.sort((a, b) => a.timeSec - b.timeSec);
}

function cleanTrackTitle(title: string): string {
  return title
    .replace(/\s*\(From\s*"[^"]*"\)/gi, '')
    .replace(/\s*\([^)]*(official|video|audio|lyrics|hd|4k)[^)]*\)/gi, '')
    .replace(/\s*\[[^\]]*\]/g, '')
    .trim();
}

export async function fetchLyrics(
  title: string,
  artist: string,
  durationSec?: number
): Promise<LyricsResult> {
  const cleanTitle = cleanTrackTitle(title);
  const cleanArtist = artist.split(',')[0].trim();
  const cacheKey = `${cleanTitle.toLowerCase()}|${cleanArtist.toLowerCase()}`;

  const cached = lyricsCache.get(cacheKey);
  if (cached) return cached;

  try {
    const params = new URLSearchParams({
      track_name: cleanTitle,
      artist_name: cleanArtist,
    });
    if (durationSec && durationSec > 0) {
      params.set('duration', String(Math.round(durationSec)));
    }

    let res = await fetch(`https://lrclib.net/api/get?${params.toString()}`);
    let data: { syncedLyrics?: string; plainLyrics?: string } | null = null;

    if (res.ok) {
      data = await res.json();
    } else {
      const searchParams = new URLSearchParams({
        q: `${cleanTitle} ${cleanArtist}`.trim(),
      });
      res = await fetch(`https://lrclib.net/api/search?${searchParams.toString()}`);
      if (res.ok) {
        const list = (await res.json()) as Array<{
          syncedLyrics?: string;
          plainLyrics?: string;
        }>;
        data = list.find((item) => item.syncedLyrics) ?? list[0] ?? null;
      }
    }

    const result: LyricsResult = {
      synced: data?.syncedLyrics ? parseLrc(data.syncedLyrics) : null,
      plain: data?.plainLyrics
        ? data.plainLyrics
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean)
        : null,
    };

    lyricsCache.set(cacheKey, result);
    return result;
  } catch {
    return { synced: null, plain: null };
  }
}
