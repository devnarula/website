import 'katex/dist/katex.min.css';
import { Fragment } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getAdjacentPosts, getAllPosts, getPostBySlug, type Post } from '@/lib/blog';
import { formatDate } from '@/lib/date';
import { renderMarkdown, type TocItem } from '@/lib/markdown';
import { cn } from '@/lib/utils';
import { ReadingProgress } from '@/components/blog/reading-progress';
import { TableOfContents } from '@/components/blog/table-of-contents';

type Params = Promise<{ slug: string }>;

/** Only show a table of contents when there is enough structure to navigate. */
const MIN_TOC_ITEMS = 3;

/** Centered reading column shared by every row of the article grid. */
const COLUMN = 'mx-auto w-full max-w-[40rem] xl:col-start-2';

export async function generateStaticParams() {
  const posts = await getAllPosts();
  return posts.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPostBySlug(slug);
  if (!post) return {};

  const { title, excerpt, date, tags, coverImage } = post.meta;
  return {
    title: `${title} | Dev Narula`,
    description: excerpt,
    openGraph: {
      type: 'article',
      title,
      description: excerpt,
      publishedTime: date,
      tags,
      ...(coverImage && { images: [coverImage] }),
    },
  };
}

export default async function BlogPostPage({ params }: { params: Params }) {
  const { slug } = await params;
  const post = await getPostBySlug(slug);
  if (!post) notFound();

  const [{ content, toc }, posts] = await Promise.all([
    renderMarkdown(post.content),
    getAllPosts(),
  ]);
  const { newer, older } = getAdjacentPosts(posts, slug);
  const { title, date, description, tags, readingTime, coverImage } = post.meta;
  const showToc = toc.length >= MIN_TOC_ITEMS;

  return (
    <>
      <ReadingProgress targetId="post-body" />

      <article className="mx-auto w-full max-w-6xl px-5 pb-24 pt-10 sm:px-6 md:pt-14 lg:px-8 xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(0,40rem)_minmax(0,1fr)] xl:gap-x-12">
        <nav aria-label="Breadcrumb" className={COLUMN}>
          <Link
            href="/blog"
            className="text-sm italic text-muted-foreground transition-colors hover:text-foreground"
          >
            ← Blog
          </Link>
        </nav>

        <header className={cn(COLUMN, 'mt-14 text-center md:mt-20')}>
          <p className="text-xs uppercase tracking-[0.18em] text-muted-foreground">
            <time dateTime={date}>{formatDate(date)}</time>
            <span aria-hidden="true" className="mx-2">
              ·
            </span>
            {readingTime} min read
          </p>
          <h1 className="mt-6 text-[2.5rem] font-medium leading-[1.08] tracking-[-0.025em] text-balance sm:text-5xl md:text-[3.5rem]">
            {title}
          </h1>
          {description && (
            <p className="mx-auto mt-6 max-w-[34rem] text-xl italic leading-relaxed text-pretty text-muted-foreground">
              {description}
            </p>
          )}
          {tags.length > 0 && (
            <p className="mt-6 text-[0.95rem] italic text-muted-foreground">
              {tags.map((tag, index) => (
                <Fragment key={tag}>
                  {index > 0 && <span aria-hidden="true"> · </span>}
                  <Link
                    href={`/blog?tag=${encodeURIComponent(tag)}`}
                    className="transition-colors hover:text-brand"
                  >
                    {tag}
                  </Link>
                </Fragment>
              ))}
            </p>
          )}
          <div aria-hidden="true" className="rule mt-12" />
        </header>

        <div className={cn(COLUMN, 'mt-12')}>
          {coverImage && (
            // Plain <img>: cover images come from front matter without dimensions.
            <img
              src={coverImage}
              alt=""
              className="mb-12 aspect-[2/1] w-full rounded-md object-cover"
            />
          )}

          {showToc && <MobileToc items={toc} />}

          <div id="post-body" className="post-content prose max-w-none">
            {content}
          </div>

          <footer className="mt-20">
            <div aria-hidden="true" className="rule" />
            {(newer || older) && <PostNavigation newer={newer} older={older} />}
            <p className="mt-14 text-center">
              <Link
                href="/blog"
                className="text-sm italic text-muted-foreground transition-colors hover:text-foreground"
              >
                ← All posts
              </Link>
            </p>
          </footer>
        </div>

        {showToc && (
          <aside className="hidden xl:col-start-3 xl:row-start-3 xl:block">
            <div className="sticky top-12 mt-12 max-h-[calc(100dvh-6rem)] overflow-y-auto pl-5">
              <TableOfContents items={toc} />
            </div>
          </aside>
        )}
      </article>
    </>
  );
}

function MobileToc({ items }: { items: TocItem[] }) {
  return (
    <details className="mb-12 border-y border-border py-3.5 xl:hidden">
      <summary className="cursor-pointer select-none text-xs uppercase tracking-[0.16em] text-muted-foreground marker:text-brand">
        Contents
      </summary>
      <ul className="mt-4 space-y-2 text-[1.05rem]">
        {items.map((item) => (
          <li key={item.id} className={cn(item.level === 3 && 'pl-4 italic')}>
            <a
              href={`#${item.id}`}
              className="text-muted-foreground transition-colors hover:text-foreground"
            >
              {item.text}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}

function PostNavigation({ newer, older }: { newer?: Post; older?: Post }) {
  return (
    <nav aria-label="More posts" className="mt-14 grid gap-10 sm:grid-cols-2">
      {older ? (
        <Link href={`/blog/${older.slug}`} className="group">
          <span className="text-xs uppercase tracking-[0.16em] text-muted-foreground">← Older</span>
          <span className="mt-2 block text-lg font-medium leading-snug transition-colors group-hover:text-brand">
            {older.meta.title}
          </span>
        </Link>
      ) : (
        <div className="hidden sm:block" />
      )}
      {newer && (
        <Link href={`/blog/${newer.slug}`} className="group sm:text-right">
          <span className="text-xs uppercase tracking-[0.16em] text-muted-foreground">Newer →</span>
          <span className="mt-2 block text-lg font-medium leading-snug transition-colors group-hover:text-brand">
            {newer.meta.title}
          </span>
        </Link>
      )}
    </nav>
  );
}
