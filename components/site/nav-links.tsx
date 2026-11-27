'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

const NAV = [
  { href: '/#work', label: 'Work' },
  { href: '/#projects', label: 'Projects', section: '/projects' },
  { href: '/blog', label: 'Blog', section: '/blog' },
];

export function NavLinks() {
  const pathname = usePathname();

  return (
    <>
      {NAV.map(({ href, label, section }) => {
        const isActive = section !== undefined && pathname.startsWith(section);
        return (
          <Link
            key={href}
            href={href}
            aria-current={isActive ? 'page' : undefined}
            className={cn(
              'underline-offset-[0.3em] transition-colors',
              isActive
                ? 'text-foreground underline decoration-brand decoration-1'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {label}
          </Link>
        );
      })}
    </>
  );
}
