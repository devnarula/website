'use client';

import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';
import type { TocItem } from '@/lib/markdown';

/** Distance from the viewport top at which a heading counts as "current". */
const ACTIVE_OFFSET = 96;

function useActiveHeading(ids: string[]) {
  const [activeId, setActiveId] = useState<string | undefined>(undefined);

  useEffect(() => {
    const headings = ids
      .map((id) => document.getElementById(id))
      .filter((element): element is HTMLElement => element !== null);
    if (headings.length === 0) return;

    let frame = 0;
    const update = () => {
      frame = 0;
      let current: string | undefined;
      for (const heading of headings) {
        if (heading.getBoundingClientRect().top > ACTIVE_OFFSET) break;
        current = heading.id;
      }
      // At the very bottom, short final sections never reach the offset line.
      const atBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      setActiveId(atBottom ? headings[headings.length - 1].id : current);
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      window.cancelAnimationFrame(frame);
    };
  }, [ids]);

  return activeId;
}

export function TableOfContents({ items }: { items: TocItem[] }) {
  const [ids] = useState(() => items.map((item) => item.id));
  const activeId = useActiveHeading(ids);

  return (
    <nav aria-label="Table of contents">
      <p className="mb-4 text-xs uppercase tracking-[0.16em] text-muted-foreground">Contents</p>
      <ul className="space-y-2 text-[0.95rem]">
        {items.map((item) => {
          const isActive = item.id === activeId;
          return (
            <li key={item.id}>
              <a
                href={`#${item.id}`}
                aria-current={isActive ? 'location' : undefined}
                className={cn(
                  'relative block leading-snug transition-colors',
                  item.level === 3 && 'pl-4 italic',
                  isActive ? 'text-foreground' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute -left-5 top-[0.7em] h-px w-3 bg-brand"
                  />
                )}
                {item.text}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
