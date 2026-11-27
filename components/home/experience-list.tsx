import type { Experience } from '@/lib/site';

/**
 * Work history as compact rows. Roles with highlights expand on click (native <details>, no JS);
 * the first (current) role starts open.
 */
export function ExperienceList({ items }: { items: Experience[] }) {
  return (
    <ol className="space-y-6">
      {items.map((job, index) => {
        const header = (
          <>
            <div className="flex items-baseline gap-3">
              <h3 className="text-[1.3rem] font-medium leading-snug tracking-[-0.01em]">
                {job.company}
              </h3>
              <span aria-hidden="true" className="leader" />
              <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                {job.period}
              </span>
            </div>
            <p className="mt-1 italic text-muted-foreground">
              {job.role}
              <span aria-hidden="true"> · </span>
              {job.skills.join(', ')}
            </p>
          </>
        );

        if (!job.highlights?.length) return <li key={job.company}>{header}</li>;

        return (
          <li key={job.company}>
            <details open={index === 0} className="group">
              <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
                {header}
                <span className="mt-1 inline-block text-sm italic text-muted-foreground transition-colors hover:text-foreground">
                  <span className="group-open:hidden">Show highlights +</span>
                  <span className="hidden group-open:inline">Hide highlights −</span>
                </span>
              </summary>
              <ul className="mt-3 space-y-2 text-[0.975rem] leading-relaxed text-foreground/80">
                {job.highlights.map((highlight) => (
                  <li key={highlight} className="flex gap-3">
                    <span aria-hidden="true" className="text-muted-foreground">
                      –
                    </span>
                    <span>{highlight}</span>
                  </li>
                ))}
              </ul>
            </details>
          </li>
        );
      })}
    </ol>
  );
}
