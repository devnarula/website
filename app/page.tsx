import { existsSync } from 'fs';
import path from 'path';
import Link from 'next/link';
import { getAllPosts } from '@/lib/blog';
import { formatDate } from '@/lib/date';
import { education, experience, links, platforms, profile, projects, skills } from '@/lib/site';
import { ExperienceList } from '@/components/home/experience-list';
import { NowPlaying } from '@/components/site/now-playing';
import { Section } from '@/components/site/section';

/** Only link the résumé once public/resume.pdf exists. */
const hasResume = existsSync(path.join(process.cwd(), 'public', 'resume.pdf'));

const externalLinkProps = { target: '_blank', rel: 'noopener noreferrer' } as const;

export default async function HomePage() {
  const posts = (await getAllPosts()).slice(0, 3);

  return (
    <div className="mx-auto w-full max-w-[44rem] px-5 pb-12 pt-20 sm:px-6 md:pt-28">
      <section aria-label="Introduction">
        <h1 className="text-[2.75rem] font-normal leading-[1.05] tracking-[-0.03em] text-balance sm:text-6xl">
          Hello, I&apos;m {profile.name}.
        </h1>
        <p className="mt-4 text-2xl italic text-muted-foreground">{profile.tagline}</p>
        <div className="mt-10 space-y-5 text-lg leading-relaxed text-foreground/85 sm:text-[1.1875rem]">
          {profile.intro.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
        <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2">
          {links.map(({ label, href }) => (
            <li key={label}>
              <a href={href} className="link" {...(href.startsWith('http') && externalLinkProps)}>
                {label}
              </a>
            </li>
          ))}
          {hasResume && (
            <li>
              <a href="/resume.pdf" className="link" {...externalLinkProps}>
                Résumé
              </a>
            </li>
          )}
        </ul>
        <NowPlaying className="mt-10" />
      </section>

      <div className="mt-24 space-y-20">
        <Section id="work" label="Work">
          <ExperienceList items={experience} />
        </Section>

        <Section id="projects" label="Projects">
          <ul className="space-y-9">
            {projects.map((project) => (
              <li key={project.title}>
                {project.href ? (
                  <Link href={project.href} className="group inline-flex items-baseline gap-2">
                    <h3 className="text-[1.3rem] font-medium leading-snug tracking-[-0.01em] transition-colors group-hover:text-brand">
                      {project.title}
                    </h3>
                    <span
                      aria-hidden="true"
                      className="text-brand transition-transform group-hover:translate-x-0.5"
                    >
                      →
                    </span>
                  </Link>
                ) : (
                  <h3 className="text-[1.3rem] font-medium leading-snug tracking-[-0.01em]">
                    {project.title}
                  </h3>
                )}
                <p className="mt-1.5 leading-relaxed text-muted-foreground">
                  {project.description}
                </p>
                <p className="mt-2 text-sm italic text-muted-foreground">
                  {project.tags.join(' · ')}
                </p>
              </li>
            ))}
          </ul>
        </Section>

        {posts.length > 0 && (
          <Section id="writing" label="Writing">
            <ul className="space-y-4">
              {posts.map(({ slug, meta }) => (
                <li key={slug}>
                  <Link href={`/blog/${slug}`} className="group flex items-baseline gap-3">
                    <span className="min-w-0 text-[1.15rem] leading-snug transition-colors group-hover:text-brand">
                      {meta.title}
                    </span>
                    <span aria-hidden="true" className="leader" />
                    <time
                      dateTime={meta.date}
                      className="shrink-0 text-sm tabular-nums text-muted-foreground"
                    >
                      {formatDate(meta.date)}
                    </time>
                  </Link>
                </li>
              ))}
            </ul>
            <Link href="/blog" className="link mt-6 inline-block italic">
              All posts →
            </Link>
          </Section>
        )}

        <Section id="competitive" label="Competitive Programming">
          <ul className="space-y-3">
            {platforms.map((platform) => (
              <li key={platform.name} className="flex items-baseline gap-3">
                <a href={platform.url} className="link text-[1.15rem]" {...externalLinkProps}>
                  {platform.name}
                </a>
                <span aria-hidden="true" className="leader" />
                <span className="shrink-0 text-[0.95rem] tabular-nums text-muted-foreground">
                  {[
                    platform.rank,
                    platform.rating && `${platform.rating} rating`,
                    `${platform.solved} solved`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="education" label="Education">
          <div className="flex items-baseline gap-3">
            <h3 className="text-[1.3rem] font-medium leading-snug tracking-[-0.01em]">
              {education.school}
            </h3>
            <span aria-hidden="true" className="leader" />
            <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
              {education.period}
            </span>
          </div>
          <p className="mt-1 italic text-muted-foreground">
            {education.degree}
            <span aria-hidden="true"> · </span>
            {education.note}
          </p>
        </Section>

        <Section id="skills" label="Skills">
          <p className="text-[1.05rem] leading-relaxed">{skills.join(', ')}</p>
        </Section>
      </div>
    </div>
  );
}
