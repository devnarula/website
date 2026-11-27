import type { ReactNode } from 'react';

/** A home-page section: small-caps label in the left margin, content in the reading column. */
export function Section({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-label`}
      className="grid scroll-mt-8 gap-y-5 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:gap-x-8"
    >
      <h2 id={`${id}-label`} className="eyebrow sm:pt-1.5">
        {label}
      </h2>
      <div className="min-w-0">{children}</div>
    </section>
  );
}
