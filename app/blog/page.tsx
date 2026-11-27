import type { Metadata } from 'next';
import { getAllPosts } from '@/lib/blog';
import { PostList } from '@/components/blog/post-list';

const DESCRIPTION = 'Thoughts, tutorials, and insights on programming, technology, and more.';

export const metadata: Metadata = {
  title: 'Blog | Dev Narula',
  description: DESCRIPTION,
};

export default async function BlogIndexPage() {
  const posts = await getAllPosts();

  return (
    <div className="mx-auto w-full max-w-[42rem] px-5 pb-24 pt-16 sm:px-6 md:pt-24">
      <header className="mb-12 border-b border-border pb-10">
        <h1 className="text-5xl font-normal tracking-[-0.025em] sm:text-6xl">Blog</h1>
        <p className="mt-4 max-w-[32rem] text-xl italic leading-relaxed text-pretty text-muted-foreground">
          {DESCRIPTION}
        </p>
      </header>

      {posts.length > 0 ? (
        <PostList posts={posts} />
      ) : (
        <p className="italic text-muted-foreground">No posts yet. Check back soon.</p>
      )}
    </div>
  );
}
