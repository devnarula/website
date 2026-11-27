import Link from 'next/link';
import { profile } from '@/lib/site';
import { NavLinks } from './nav-links';
import { ThemeToggle } from './theme-toggle';

export function SiteHeader() {
  return (
    <header className="mx-auto flex w-full max-w-[44rem] items-center justify-between gap-6 px-5 pt-8 sm:px-6 md:pt-10">
      <Link href="/" className="text-lg font-medium tracking-[-0.01em]">
        {profile.name}
      </Link>
      <nav aria-label="Main" className="flex items-center gap-5 text-[0.95rem]">
        <NavLinks />
        <ThemeToggle />
      </nav>
    </header>
  );
}
