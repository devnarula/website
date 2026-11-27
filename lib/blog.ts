import { promises as fs } from 'fs';
import path from 'path';
import { cache } from 'react';
import matter from 'gray-matter';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import { toString } from 'mdast-util-to-string';

const BLOG_DIR = path.join(process.cwd(), 'content', 'blog');
const POST_FILE = /\.mdx?$/;
const WORDS_PER_MINUTE = 200;
const EXCERPT_LENGTH = 200;

export interface PostMeta {
  title: string;
  /** Calendar date as `YYYY-MM-DD`. */
  date: string;
  /** Explicit `description` from front matter, or an empty string. */
  description: string;
  /** `description` if set, otherwise the start of the first paragraph. */
  excerpt: string;
  tags: string[];
  readingTime: number;
  coverImage?: string;
}

export interface Post {
  slug: string;
  meta: PostMeta;
}

export interface PostWithContent extends Post {
  content: string;
}

const excerptParser = unified().use(remarkParse).use(remarkGfm).use(remarkMath);

function getExcerpt(markdown: string): string {
  const tree = excerptParser.parse(markdown);
  const paragraph = tree.children.find((node) => node.type === 'paragraph');
  if (!paragraph) return '';

  const text = toString(paragraph).replace(/\s+/g, ' ').trim();
  if (text.length <= EXCERPT_LENGTH) return text;
  return `${text.slice(0, text.lastIndexOf(' ', EXCERPT_LENGTH))}…`;
}

function normalizeDate(value: unknown): string {
  const date = value instanceof Date ? value : new Date(String(value ?? ''));
  return (Number.isNaN(date.getTime()) ? new Date() : date).toISOString().slice(0, 10);
}

function getReadingTime(markdown: string): number {
  const words = markdown.split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));
}

async function readPost(fileName: string): Promise<PostWithContent> {
  const source = await fs.readFile(path.join(BLOG_DIR, fileName), 'utf8');
  const { data, content } = matter(source);
  const description = typeof data.description === 'string' ? data.description.trim() : '';

  return {
    slug: fileName.replace(POST_FILE, ''),
    content,
    meta: {
      title: data.title || 'Untitled',
      date: normalizeDate(data.date),
      description,
      excerpt: description || getExcerpt(content),
      tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
      readingTime: Number(data.readingTime) || getReadingTime(content),
      coverImage: data.coverImage || undefined,
    },
  };
}

/** All posts, newest first, without their bodies. */
export const getAllPosts = cache(async (): Promise<Post[]> => {
  let files: string[];
  try {
    files = (await fs.readdir(BLOG_DIR)).filter((file) => POST_FILE.test(file));
  } catch (error) {
    console.error('Error reading blog directory:', error);
    return [];
  }

  const posts = await Promise.all(files.map(readPost));
  return posts
    .map(({ slug, meta }) => ({ slug, meta }))
    .sort((a, b) => b.meta.date.localeCompare(a.meta.date));
});

export const getPostBySlug = cache(async (slug: string): Promise<PostWithContent | null> => {
  if (path.basename(slug) !== slug) return null;

  for (const extension of ['.mdx', '.md']) {
    const fileName = `${slug}${extension}`;
    try {
      await fs.access(path.join(BLOG_DIR, fileName));
    } catch {
      continue;
    }
    return readPost(fileName);
  }
  return null;
});

/** Neighbours of `slug` in the newest-first list returned by `getAllPosts`. */
export function getAdjacentPosts(posts: Post[], slug: string) {
  const index = posts.findIndex((post) => post.slug === slug);
  if (index === -1) return { newer: undefined, older: undefined };
  return { newer: posts[index - 1], older: posts[index + 1] };
}
