'use client';

import { Fragment, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import { formatDate } from '@/lib/date';
import type { Post } from '@/lib/blog';

function getTags(posts: Post[]): string[] {
  const counts = new Map<string, number>();
  for (const post of posts) {
    for (const tag of post.meta.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)! || a.localeCompare(b));
}

function groupByYear(posts: Post[]): [string, Post[]][] {
  const groups = new Map<string, Post[]>();
  for (const post of posts) {
    const year = post.meta.date.slice(0, 4);
    groups.set(year, [...(groups.get(year) ?? []), post]);
  }
  return [...groups];
}

export function PostList({ posts }: { posts: Post[] }) {
  const tags = useMemo(() => getTags(posts), [posts]);
  const [activeTag, setActiveTag] = useState<string | null>(null);

  // Read ?tag= after mount so the full list stays in the statically rendered HTML.
  useEffect(() => {
    const tag = new URLSearchParams(window.location.search).get('tag');
    if (tag && tags.includes(tag)) setActiveTag(tag);
  }, [tags]);

  function selectTag(tag: string | null) {
    setActiveTag(tag);
    const url = new URL(window.location.href);
    if (tag) url.searchParams.set('tag', tag);
    else url.searchParams.delete('tag');
    window.history.replaceState(null, '', url);
  }

  const visible = activeTag ? posts.filter((post) => post.meta.tags.includes(activeTag)) : posts;

  return (
    <div>
      {tags.length > 0 && (
        <div
          role="group"
          aria-label="Filter posts by tag"
          className="mb-14 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-[0.95rem]"
        >
          {[null, ...tags].map((tag, index) => {
            const isActive = tag === activeTag;
            return (
              <Fragment key={tag ?? 'all'}>
                {index > 0 && (
                  <span aria-hidden="true" className="text-border">
                    /
                  </span>
                )}
                <button
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => selectTag(tag)}
                  className={cn(
                    'underline-offset-[0.25em] transition-colors',
                    isActive
                      ? 'text-foreground underline decoration-brand decoration-1'
                      : 'italic text-muted-foreground hover:text-foreground'
                  )}
                >
                  {tag ?? 'All'}
                </button>
              </Fragment>
            );
          })}
        </div>
      )}

      <div className="space-y-14">
        {groupByYear(visible).map(([year, yearPosts]) => (
          <section
            key={year}
            aria-labelledby={`year-${year}`}
            className="grid gap-y-5 sm:grid-cols-[5rem_minmax(0,1fr)]"
          >
            <h2
              id={`year-${year}`}
              className="text-sm tabular-nums tracking-wide text-muted-foreground sm:pt-1.5"
            >
              {year}
            </h2>
            <ul className="space-y-9">
              {yearPosts.map(({ slug, meta }) => (
                <li key={slug}>
                  <Link href={`/blog/${slug}`} className="group block focus-visible:outline-none">
                    <div className="flex items-baseline gap-3">
                      <h3 className="min-w-0 text-[1.375rem] font-medium leading-snug tracking-[-0.01em] transition-colors group-hover:text-brand group-focus-visible:text-brand">
                        {meta.title}
                      </h3>
                      <span aria-hidden="true" className="leader hidden sm:block" />
                      <time
                        dateTime={meta.date}
                        className="hidden shrink-0 text-sm tabular-nums text-muted-foreground sm:block"
                      >
                        {formatDate(meta.date, 'short')}
                      </time>
                    </div>
                    {meta.excerpt && (
                      <p className="mt-2 line-clamp-2 leading-relaxed text-muted-foreground">
                        {meta.excerpt}
                      </p>
                    )}
                    <p className="mt-2 text-sm text-muted-foreground sm:hidden">
                      <time dateTime={meta.date}>{formatDate(meta.date, 'short')}</time>
                      <span aria-hidden="true"> · </span>
                      {meta.readingTime} min read
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
