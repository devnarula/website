import type { ReactNode } from 'react';
import Link from 'next/link';

interface PageHeaderProps {
  back: { href: string; label: string };
  eyebrow?: string;
  title?: string;
  description?: ReactNode;
}

/** Centered editorial header for standalone pages (projects); just a back link if no title. */
export function PageHeader({ back, eyebrow, title, description }: PageHeaderProps) {
  return (
    <header className="mx-auto w-full max-w-[44rem] px-5 pb-12 pt-10 sm:px-6 md:pt-14">
      <Link
        href={back.href}
        className="text-sm italic text-muted-foreground transition-colors hover:text-foreground"
      >
        ← {back.label}
      </Link>
      {title && (
        <div className="mt-12 text-center md:mt-16">
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <h1 className="mt-5 text-[2.5rem] font-medium leading-[1.08] tracking-[-0.025em] text-balance sm:text-5xl">
            {title}
          </h1>
          {description && (
            <div className="mx-auto mt-6 max-w-[36rem] text-lg italic leading-relaxed text-pretty text-muted-foreground">
              {description}
            </div>
          )}
          <div aria-hidden="true" className="rule mt-10" />
        </div>
      )}
    </header>
  );
}
