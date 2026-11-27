'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';

export type TerminalLineKind = 'command' | 'output' | 'info' | 'error' | 'success' | 'status';

export interface TerminalLine {
  id: number;
  kind: TerminalLineKind;
  text: string;
}

interface TerminalProps {
  lines: TerminalLine[];
  busy: boolean;
  history: string[];
  onCommand: (command: string) => void;
  /** Ctrl+C at the prompt: echo the abandoned line, run nothing. */
  onCancelInput: (text: string) => void;
  onInterrupt: () => void;
  onClear: () => void;
  /** Shown next to the title, e.g. the VM's boot progress. */
  status?: string;
}

const LINE_STYLES: Record<TerminalLineKind, string> = {
  command: 'text-[var(--terminal-fg)]',
  output: 'text-[var(--terminal-fg)]',
  info: 'text-[var(--terminal-muted)]',
  error: 'text-[var(--terminal-error)]',
  success: 'text-[var(--terminal-success)]',
  status: 'text-[var(--terminal-muted)]',
};

export function Terminal({
  lines,
  busy,
  history,
  onCommand,
  onCancelInput,
  onInterrupt,
  onClear,
  status,
}: TerminalProps) {
  const [input, setInput] = useState('');
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = scroller.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [lines, busy]);

  // Give the prompt back its focus when a command finishes, if the terminal had it.
  useEffect(() => {
    if (!busy && root.current?.contains(document.activeElement)) inputRef.current?.focus();
  }, [busy]);

  const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.ctrlKey && event.key.toLowerCase() === 'c') {
      event.preventDefault();
      if (busy) onInterrupt();
      else {
        onCancelInput(input);
        setInput('');
        setHistoryIndex(null);
      }
      return;
    }
    if (event.ctrlKey && event.key.toLowerCase() === 'l') {
      event.preventDefault();
      onClear();
      return;
    }
    if (busy || event.target !== inputRef.current) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      onCommand(input);
      setInput('');
      setHistoryIndex(null);
    } else if (event.key === 'ArrowUp' && history.length) {
      event.preventDefault();
      const next = historyIndex === null ? history.length - 1 : Math.max(0, historyIndex - 1);
      setHistoryIndex(next);
      setInput(history[next]);
    } else if (event.key === 'ArrowDown' && historyIndex !== null) {
      event.preventDefault();
      const next = historyIndex + 1;
      setHistoryIndex(next >= history.length ? null : next);
      setInput(next >= history.length ? '' : history[next]);
    }
  };

  return (
    <div
      ref={root}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      className="flex h-full min-h-0 flex-col bg-[var(--terminal-bg)] font-mono text-[13px] leading-relaxed text-[var(--terminal-fg)] outline-none"
    >
      <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-2">
        <span className="text-[0.7rem] uppercase tracking-[0.16em] text-[var(--terminal-muted)]">
          Terminal
          {status && <span className="ml-3 normal-case tracking-normal opacity-80">{status}</span>}
        </span>
        <div className="flex items-center gap-3 text-xs text-[var(--terminal-muted)]">
          {busy && (
            <button
              type="button"
              onClick={onInterrupt}
              className="transition-colors hover:text-[var(--terminal-fg)]"
            >
              Stop <kbd className="ml-1 opacity-70">^C</kbd>
            </button>
          )}
          <button
            type="button"
            onClick={onClear}
            className="transition-colors hover:text-[var(--terminal-fg)]"
          >
            Clear
          </button>
        </div>
      </div>

      <div
        ref={scroller}
        className="min-h-0 flex-1 cursor-text overflow-y-auto px-4 py-3"
        onClick={() => {
          if (!window.getSelection()?.toString()) inputRef.current?.focus();
        }}
      >
        <div role="log" aria-label="Terminal output" className="whitespace-pre-wrap break-words">
          {lines.map((line) => (
            <div key={line.id} className={LINE_STYLES[line.kind]}>
              {line.kind === 'command' && (
                <span aria-hidden="true" className="select-none text-[var(--terminal-accent)]">
                  ${' '}
                </span>
              )}
              {line.text}
            </div>
          ))}
        </div>
        {busy ? (
          <div
            aria-hidden="true"
            className="mt-0.5 h-4 w-2 animate-pulse bg-[var(--terminal-muted)]"
          />
        ) : (
          <div className="flex items-center">
            <span aria-hidden="true" className="select-none text-[var(--terminal-accent)]">
              ${' '}
            </span>
            <input
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              aria-label="Terminal input"
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              className="min-w-0 flex-1 bg-transparent text-[var(--terminal-fg)] caret-[var(--terminal-accent)] outline-none"
            />
          </div>
        )}
      </div>
    </div>
  );
}
