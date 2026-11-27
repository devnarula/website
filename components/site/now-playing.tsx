'use client';

import useSWR from 'swr';
import { cn } from '@/lib/utils';

type Track = {
  isPlaying: boolean;
  title: string;
  artist: string;
  albumArt: string;
  url: string;
};

const fetcher = async (url: string): Promise<Track> => {
  const res = await fetch(url);
  if (!res.ok || res.status === 204) throw new Error(`Spotify API returned ${res.status}`);
  return res.json();
};

/** Current or last-played Spotify track. Renders nothing if the API is unavailable. */
export function NowPlaying({ className }: { className?: string }) {
  const { data, error, isLoading } = useSWR('/api/spotify/now-playing', fetcher, {
    refreshInterval: 30_000,
  });

  if (error) return null;

  if (isLoading || !data) {
    return (
      <div aria-hidden="true" className={cn('flex items-center gap-4', className)}>
        <div className="h-12 w-12 shrink-0 animate-pulse rounded bg-muted" />
        <div className="h-4 w-48 animate-pulse rounded bg-muted" />
      </div>
    );
  }

  return (
    <a
      href={data.url}
      target="_blank"
      rel="noopener noreferrer"
      className={cn('group flex items-center gap-4', className)}
    >
      {data.albumArt && (
        // Plain <img>: Spotify CDN images aren't configured for next/image.
        <img
          src={data.albumArt}
          alt=""
          className="h-12 w-12 shrink-0 rounded object-cover shadow-[0_0_0_1px_var(--border)]"
        />
      )}
      <div className="min-w-0">
        <p className="eyebrow">{data.isPlaying ? 'Now playing' : 'Last played'}</p>
        <p className="mt-1 truncate">
          <span className="transition-colors group-hover:text-brand">{data.title}</span>
          <span className="italic text-muted-foreground"> — {data.artist}</span>
        </p>
      </div>
    </a>
  );
}
