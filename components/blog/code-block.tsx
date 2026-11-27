import type { ComponentProps } from 'react';
import { CopyButton } from './copy-button';

const LANGUAGE_LABELS: Record<string, string> = {
  bash: 'Bash',
  c: 'C',
  cpp: 'C++',
  css: 'CSS',
  go: 'Go',
  html: 'HTML',
  java: 'Java',
  js: 'JavaScript',
  javascript: 'JavaScript',
  json: 'JSON',
  jsx: 'JSX',
  md: 'Markdown',
  plaintext: 'Text',
  py: 'Python',
  python: 'Python',
  rs: 'Rust',
  rust: 'Rust',
  sh: 'Shell',
  shell: 'Shell',
  sql: 'SQL',
  text: 'Text',
  ts: 'TypeScript',
  tsx: 'TSX',
  typescript: 'TypeScript',
  yaml: 'YAML',
  yml: 'YAML',
};

/**
 * Replaces the <pre> that rehype-pretty-code emits, adding a header with the file title
 * (or language) and a copy button.
 */
export function CodeBlock({ children, ...props }: ComponentProps<'pre'>) {
  const { 'data-language': language, 'data-title': title } = props as Record<string, unknown>;
  const label =
    typeof title === 'string'
      ? title
      : typeof language === 'string'
        ? (LANGUAGE_LABELS[language] ?? language)
        : LANGUAGE_LABELS.text;

  return (
    <div className="not-prose" data-code-block="">
      <div className="flex items-center justify-between gap-4 px-4 pt-2.5 text-muted-foreground">
        {typeof title === 'string' ? (
          <span className="truncate font-mono text-xs">{label}</span>
        ) : (
          <span className="text-[0.7rem] uppercase tracking-[0.14em]">{label}</span>
        )}
        <CopyButton />
      </div>
      <pre {...props}>{children}</pre>
    </div>
  );
}
