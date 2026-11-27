'use client';

import { useEffect, useRef } from 'react';
import { EditorState, Prec, type Extension } from '@codemirror/state';
import {
  EditorView,
  drawSelection,
  highlightActiveLine,
  highlightActiveLineGutter,
  highlightSpecialChars,
  keymap,
  lineNumbers,
} from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import {
  HighlightStyle,
  bracketMatching,
  indentOnInput,
  syntaxHighlighting,
} from '@codemirror/language';
import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import { highlightSelectionMatches, search, searchKeymap } from '@codemirror/search';
import { java } from '@codemirror/lang-java';
import { tags } from '@lezer/highlight';
import { nasm } from '@/lib/joos/nasm-language';

export type EditorLanguage = 'java' | 'nasm';

interface CodeEditorProps {
  /** Identifies the open document; each keeps its own undo history and selection. */
  docKey: string;
  value: string;
  language: EditorLanguage;
  readOnly?: boolean;
  onChange?: (value: string) => void;
  /** Mod-Enter. */
  onRun?: () => void;
}

/** Colors come from CSS variables, so light/dark mode needs no reconfiguration. */
const theme = EditorView.theme({
  '&': {
    height: '100%',
    fontSize: '13.5px',
    color: 'var(--foreground)',
    backgroundColor: 'transparent',
  },
  '.cm-scroller': {
    fontFamily: 'var(--font-code), ui-monospace, SFMono-Regular, Menlo, monospace',
    lineHeight: '1.65',
  },
  '.cm-content': { padding: '12px 0', caretColor: 'var(--brand)' },
  '.cm-gutters': {
    backgroundColor: 'transparent',
    color: 'color-mix(in oklch, var(--muted-foreground) 70%, transparent)',
    border: 'none',
  },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 12px 0 16px' },
  '.cm-activeLine, .cm-activeLineGutter': {
    backgroundColor: 'color-mix(in oklch, var(--muted) 55%, transparent)',
  },
  '.cm-activeLineGutter': { color: 'var(--foreground)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--brand)', borderLeftWidth: '2px' },
  '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection':
    { backgroundColor: 'color-mix(in oklch, var(--brand) 22%, transparent) !important' },
  '.cm-matchingBracket': {
    backgroundColor: 'color-mix(in oklch, var(--brand) 18%, transparent)',
    outline: 'none',
  },
  '.cm-tooltip, .cm-panels': {
    backgroundColor: 'var(--popover)',
    color: 'var(--popover-foreground)',
    border: '1px solid var(--border)',
  },
  '.cm-searchMatch': { backgroundColor: 'color-mix(in oklch, var(--brand) 25%, transparent)' },
});

const highlight = HighlightStyle.define([
  { tag: [tags.keyword, tags.modifier, tags.controlKeyword], color: 'var(--syn-keyword)' },
  { tag: [tags.typeName, tags.className, tags.namespace], color: 'var(--syn-type)' },
  { tag: [tags.string, tags.character], color: 'var(--syn-string)' },
  { tag: [tags.number, tags.bool, tags.null], color: 'var(--syn-number)' },
  {
    tag: [tags.comment, tags.lineComment, tags.blockComment],
    color: 'var(--syn-comment)',
    fontStyle: 'italic',
  },
  {
    tag: [tags.function(tags.variableName), tags.definition(tags.function(tags.variableName))],
    color: 'var(--syn-function)',
  },
  { tag: tags.atom, color: 'var(--syn-atom)' },
  { tag: tags.labelName, color: 'var(--syn-label)' },
]);

function createState(
  doc: string,
  language: EditorLanguage,
  readOnly: boolean,
  shared: Extension
): EditorState {
  return EditorState.create({
    doc,
    extensions: [shared, language === 'java' ? java() : nasm, EditorState.readOnly.of(readOnly)],
  });
}

export function CodeEditor({
  docKey,
  value,
  language,
  readOnly = false,
  onChange,
  onRun,
}: CodeEditorProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const states = useRef(new Map<string, EditorState>());
  const currentKey = useRef(docKey);
  const callbacks = useRef({ onChange, onRun });
  callbacks.current = { onChange, onRun };

  // Extensions shared by every document; callbacks are read through a ref so they stay fresh.
  const shared = useRef<Extension>([
    // A deliberately small setup: no fold gutter or autocomplete popups.
    lineNumbers(),
    highlightActiveLineGutter(),
    highlightSpecialChars(),
    history(),
    drawSelection(),
    indentOnInput(),
    bracketMatching(),
    closeBrackets(),
    highlightActiveLine(),
    highlightSelectionMatches(),
    search({ top: true }),
    keymap.of([...closeBracketsKeymap, ...defaultKeymap, ...searchKeymap, ...historyKeymap]),
    // Highest precedence: basicSetup's default keymap also binds Mod-Enter (insertBlankLine).
    Prec.highest(
      keymap.of([
        indentWithTab,
        {
          key: 'Mod-Enter',
          preventDefault: true,
          run: () => {
            callbacks.current.onRun?.();
            return true;
          },
        },
        { key: 'Mod-s', preventDefault: true, run: () => true },
      ])
    ),
    theme,
    syntaxHighlighting(highlight),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) callbacks.current.onChange?.(update.state.doc.toString());
    }),
  ]);

  useEffect(() => {
    view.current = new EditorView({
      parent: host.current!,
      state: createState(value, language, readOnly, shared.current),
    });
    return () => view.current?.destroy();
    // Created once on mount; document switches and outside edits are handled below.
  }, []);

  useEffect(() => {
    const editor = view.current;
    if (!editor) return;
    if (docKey !== currentKey.current) {
      states.current.set(currentKey.current, editor.state);
      const saved = states.current.get(docKey);
      editor.setState(
        saved && saved.doc.toString() === value
          ? saved
          : createState(value, language, readOnly, shared.current)
      );
      currentKey.current = docKey;
    } else if (editor.state.doc.toString() !== value) {
      // Content replaced from outside (e.g. a new build of a generated file).
      editor.setState(createState(value, language, readOnly, shared.current));
    }
  }, [docKey, value, language, readOnly]);

  return <div ref={host} className="h-full min-h-0 overflow-hidden [&_.cm-editor]:h-full" />;
}
