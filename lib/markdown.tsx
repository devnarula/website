import type { ComponentProps } from 'react';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import Link from 'next/link';
import type { Element, ElementContent, Root } from 'hast';
import { toJsxRuntime, type Components } from 'hast-util-to-jsx-runtime';
import { toString } from 'hast-util-to-string';
import rehypeKatex from 'rehype-katex';
import rehypePrettyCode, { type Options as PrettyCodeOptions } from 'rehype-pretty-code';
import rehypeSlug from 'rehype-slug';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkParse from 'remark-parse';
import remarkRehype from 'remark-rehype';
import { unified } from 'unified';
import { visit } from 'unist-util-visit';
import { VFile } from 'vfile';
import { CodeBlock } from '@/components/blog/code-block';

export interface TocItem {
  id: string;
  text: string;
  level: 2 | 3;
}

declare module 'vfile' {
  interface DataMap {
    toc: TocItem[];
  }
}

/** Records h2/h3 headings (after `rehype-slug` has given them ids) for the table of contents. */
function rehypeCollectToc() {
  return (tree: Root, file: VFile) => {
    const toc: TocItem[] = [];
    visit(tree, 'element', (node) => {
      if (node.tagName !== 'h2' && node.tagName !== 'h3') return;
      const { id, className } = node.properties;
      // Skip the visually hidden "Footnotes" heading that GFM generates.
      if (typeof id !== 'string' || (Array.isArray(className) && className.includes('sr-only'))) {
        return;
      }
      toc.push({ id, text: toString(node), level: node.tagName === 'h2' ? 2 : 3 });
    });
    file.data.toc = toc;
  };
}

/** Turns a paragraph that only holds an image into a <figure>, captioned by its title or alt text. */
function rehypeFigure() {
  return (tree: Root) => {
    visit(tree, 'element', (node, index, parent) => {
      if (node.tagName !== 'p' || !parent || index === undefined) return;

      const children = node.children.filter(
        (child) => !(child.type === 'text' && child.value.trim() === '')
      );
      const [image] = children;
      if (children.length !== 1 || image.type !== 'element' || image.tagName !== 'img') return;

      const caption = String(image.properties.title ?? image.properties.alt ?? '').trim();
      const figureChildren: ElementContent[] = [image];
      if (caption) {
        figureChildren.push({
          type: 'element',
          tagName: 'figcaption',
          properties: {},
          children: [{ type: 'text', value: caption }],
        });
      }

      const figure: Element = {
        type: 'element',
        tagName: 'figure',
        properties: { className: ['post-figure'] },
        children: figureChildren,
      };
      parent.children[index] = figure;
    });
  };
}

/**
 * Moves the title caption rehype-pretty-code emits (```ts title="file.ts") onto the <pre>
 * as `data-title`, so CodeBlock can show it in its header instead of a second bar.
 * rehype-pretty-code uses raw `data-*` property keys rather than hast's camelCase form.
 */
function rehypeCodeTitle() {
  return (tree: Root) => {
    visit(tree, 'element', (node) => {
      if (node.tagName !== 'figure' || !('data-rehype-pretty-code-figure' in node.properties))
        return;

      const title = node.children.find(
        (child): child is Element =>
          child.type === 'element' && 'data-rehype-pretty-code-title' in child.properties
      );
      const pre = node.children.find(
        (child): child is Element => child.type === 'element' && child.tagName === 'pre'
      );
      if (!title || !pre) return;

      pre.properties['data-title'] = toString(title);
      node.children = node.children.filter((child) => child !== title);
    });
  };
}

const prettyCodeOptions: PrettyCodeOptions = {
  theme: { light: 'vitesse-light', dark: 'vitesse-dark' },
  keepBackground: false,
  // Blocks only: inline `code` stays plain unless it opts in with {:lang}.
  defaultLang: { block: 'plaintext' },
};

const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkMath)
  .use(remarkRehype)
  .use(rehypeSlug)
  .use(rehypeCollectToc)
  .use(rehypeFigure)
  // KaTeX must run before code highlighting so display math isn't treated as a code block.
  .use(rehypeKatex)
  .use(rehypePrettyCode, prettyCodeOptions)
  .use(rehypeCodeTitle);

function createHeading(Tag: 'h2' | 'h3' | 'h4') {
  return function Heading({ id, children, ...props }: ComponentProps<'h2'>) {
    if (!id) return <Tag {...props}>{children}</Tag>;
    return (
      <Tag id={id} {...props}>
        <a href={`#${id}`} className="heading-anchor group">
          <span
            aria-hidden="true"
            className="absolute right-full hidden pr-3 font-normal not-italic text-brand opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 md:inline"
          >
            §
          </span>
          {children}
        </a>
      </Tag>
    );
  };
}

function MarkdownLink({ href = '', children, ...props }: ComponentProps<'a'>) {
  if (href.startsWith('/')) {
    return (
      <Link href={href} {...props}>
        {children}
      </Link>
    );
  }
  if (/^https?:\/\//.test(href)) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" {...props}>
        {children}
      </a>
    );
  }
  return (
    <a href={href} {...props}>
      {children}
    </a>
  );
}

function MarkdownImage({ alt = '', ...props }: ComponentProps<'img'>) {
  // Plain <img>: markdown images have no known dimensions for next/image.
  return <img alt={alt} loading="lazy" decoding="async" {...props} />;
}

function MarkdownTable(props: ComponentProps<'table'>) {
  return (
    <div className="post-table">
      <table {...props} />
    </div>
  );
}

const components = {
  h2: createHeading('h2'),
  h3: createHeading('h3'),
  h4: createHeading('h4'),
  a: MarkdownLink,
  img: MarkdownImage,
  pre: CodeBlock,
  table: MarkdownTable,
} as Components;

export async function renderMarkdown(markdown: string) {
  const file = new VFile(markdown);
  const tree = await processor.run(processor.parse(file), file);

  return {
    content: toJsxRuntime(tree, { Fragment, jsx, jsxs, components }),
    toc: file.data.toc ?? [],
  };
}
