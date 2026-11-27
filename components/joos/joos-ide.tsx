'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ChevronRight, Play, Plus, Square, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  JAVA_FILE_NAME,
  MAX_FILES,
  type AsmFile,
  type CompileResponse,
  type SourceFile,
} from '@/lib/joos/api';
import { DEFAULT_EXAMPLE, EXAMPLES } from '@/lib/joos/examples';
import { JoosMachine } from '@/lib/joos/machine';
import { CodeEditor } from './code-editor';
import { Terminal, type TerminalLine, type TerminalLineKind } from './terminal';

const STORAGE_KEY = 'joos-ide:v1';
const MAX_PROGRAM_OUTPUT = 1_000_000;
const MAX_TERMINAL_OUTPUT = 200_000;
const RUN_COMMAND = 'joosc *.java && ./main';

/** Shell exit statuses of 128 + N mean the process was killed by signal N. */
const SIGNAL_NAMES: Record<number, string> = {
  130: 'interrupted (SIGINT)',
  134: 'aborted (SIGABRT)',
  136: 'floating point exception (SIGFPE)',
  137: 'killed (SIGKILL)',
  139: 'segmentation fault (SIGSEGV)',
};

export type VmStatus =
  | { state: 'off' | 'ready' | 'failed' }
  | { state: 'booting'; percent: number };

interface Build {
  files: AsmFile[];
  runtime: AsmFile;
  /** Sources the build was made from, to warn when they have changed since. */
  snapshot: string;
}

interface Saved {
  files: SourceFile[];
  active: string;
}

const snapshotOf = (files: SourceFile[]) => JSON.stringify(files);

function loadSaved(): Saved {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Saved | null;
    if (
      saved &&
      Array.isArray(saved.files) &&
      saved.files.length > 0 &&
      saved.files.every((f) => typeof f.name === 'string' && typeof f.content === 'string')
    ) {
      return { files: saved.files, active: saved.active ?? saved.files[0].name };
    }
  } catch {
    // Ignore unreadable storage and fall back to the default example.
  }
  return { files: DEFAULT_EXAMPLE.files, active: DEFAULT_EXAMPLE.files[0].name };
}

const isStdlib = (path: string) => /^output\/java_/.test(path);
const basename = (path: string) => path.slice(path.lastIndexOf('/') + 1);

export function JoosIde() {
  const [initial] = useState(loadSaved);
  const [files, setFiles] = useState<SourceFile[]>(initial.files);
  const [active, setActive] = useState(initial.active);
  const [baseline, setBaseline] = useState(() => snapshotOf(initial.files));
  const [build, setBuild] = useState<Build | null>(null);
  const [busy, setBusy] = useState(false);
  const [lines, setLines] = useState<TerminalLine[]>([
    {
      id: 0,
      kind: 'info',
      text: 'joosc sandbox: press Run (⌘/Ctrl + Enter) or type `help`. Programs run in a real 32-bit Linux VM in your browser.',
    },
  ]);
  const [history, setHistory] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [showStdlib, setShowStdlib] = useState(false);
  const [editorVersion, setEditorVersion] = useState(0);

  // Refs so long-running commands always see the latest state.
  const filesRef = useRef(files);
  filesRef.current = files;
  const buildRef = useRef(build);
  buildRef.current = build;
  const lastExit = useRef(0);
  const nextId = useRef(1);
  const interrupt = useRef<(() => void) | null>(null);
  const output = useRef({ pending: '', entryId: -1, length: 0, truncated: false, frame: 0 });

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ files, active } satisfies Saved));
  }, [files, active]);

  /* ---------------------------- terminal output ---------------------------- */

  const flushOutput = useCallback(() => {
    const state = output.current;
    if (state.frame) cancelAnimationFrame(state.frame);
    state.frame = 0;
    let text = state.pending;
    state.pending = '';
    if (!text || state.truncated) return;
    if (state.length + text.length > MAX_TERMINAL_OUTPUT) {
      text = `${text.slice(0, MAX_TERMINAL_OUTPUT - state.length)}\n… output truncated in the terminal`;
      state.truncated = true;
    }
    state.length += text.length;
    const entryId = state.entryId;
    if (entryId === -1) {
      const id = nextId.current++;
      state.entryId = id;
      setLines((prev) => [...prev, { id, kind: 'output', text }]);
    } else {
      setLines((prev) =>
        prev.map((line) => (line.id === entryId ? { ...line, text: line.text + text } : line))
      );
    }
  }, []);

  const appendOutput = useCallback(
    (text: string) => {
      output.current.pending += text;
      if (!output.current.frame) output.current.frame = requestAnimationFrame(flushOutput);
    },
    [flushOutput]
  );

  const print = useCallback(
    (kind: TerminalLineKind, text: string) => {
      flushOutput();
      output.current.entryId = -1; // later program output starts a new block
      setLines((prev) => [...prev, { id: nextId.current++, kind, text }]);
    },
    [flushOutput]
  );

  /* ----------------------------------- VM ----------------------------------- */

  const machine = useRef<Promise<JoosMachine> | null>(null);
  const [vmStatus, setVmStatus] = useState<VmStatus>({ state: 'off' });
  const vmReady = useRef(false);

  /** Boots the Linux VM once by restoring its snapshot; later calls reuse it. */
  const getMachine = useCallback(() => {
    machine.current ??= (() => {
      setVmStatus({ state: 'booting', percent: 0 });
      return JoosMachine.boot((loaded, total) =>
        setVmStatus({ state: 'booting', percent: total ? Math.round((loaded / total) * 100) : 0 })
      ).then(
        (vm) => {
          vmReady.current = true;
          setVmStatus({ state: 'ready' });
          return vm;
        },
        (error: unknown) => {
          machine.current = null;
          setVmStatus({ state: 'failed' });
          throw error;
        }
      );
    })();
    return machine.current;
  }, []);

  // Start downloading the VM shortly after the workspace appears, so the first Run is quick.
  useEffect(() => {
    const timer = window.setTimeout(() => getMachine().catch(() => undefined), 800);
    return () => {
      window.clearTimeout(timer);
      void machine.current?.then((vm) => vm.destroy()).catch(() => undefined);
    };
  }, [getMachine]);

  const needMachine = useCallback(async () => {
    if (!vmReady.current)
      print('info', 'starting the Linux VM (the first visit downloads about 6 MB)…');
    try {
      return await getMachine();
    } catch (error) {
      print('error', `vm: ${error instanceof Error ? error.message : String(error)}`);
      return null;
    }
  }, [getMachine, print]);

  /** Runs a command in the guest shell (from the build directory), streaming its output. */
  const runInVm = useCallback(
    async (line: string) => {
      const vm = await needMachine();
      if (!vm) return { status: 1, ms: 0, outputLimited: false };
      flushOutput();
      output.current = { pending: '', entryId: -1, length: 0, truncated: false, frame: 0 };
      let written = 0;
      let outputLimited = false;
      const started = performance.now();
      interrupt.current = () => vm.interrupt();
      // `sh -c` so errors read "sh: …" like a normal shell rather than coming from the command loop.
      const quoted = `'${line.replace(/'/g, `'\\''`)}'`;
      const status = await vm.run(
        `cd /tmp/build 2>/dev/null || cd /tmp; sh -c ${quoted}`,
        (text) => {
          written += text.length;
          if (written > MAX_PROGRAM_OUTPUT && !outputLimited) {
            outputLimited = true;
            vm.interrupt();
          }
          appendOutput(text);
        }
      );
      interrupt.current = null;
      flushOutput();
      return { status, ms: Math.round(performance.now() - started), outputLimited };
    },
    [appendOutput, flushOutput, needMachine]
  );

  /* -------------------------------- commands ------------------------------- */

  const compile = useCallback(
    async (args: string[]): Promise<number> => {
      const sources = filesRef.current;
      const wanted = args.filter((a) => a !== '*.java');
      const missing = wanted.filter((name) => !sources.some((f) => f.name === name));
      if (missing.length) {
        print('error', `joosc: cannot open ${missing.join(', ')}: no such file`);
        return 1;
      }
      const selected = wanted.length ? sources.filter((f) => wanted.includes(f.name)) : sources;

      const controller = new AbortController();
      interrupt.current = () => controller.abort();
      let data: CompileResponse;
      try {
        const response = await fetch('/api/java-compiler', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ files: selected }),
          signal: controller.signal,
        });
        data = (await response.json()) as CompileResponse;
      } catch {
        if (controller.signal.aborted) {
          print('info', '^C');
          return 130;
        }
        print('error', 'joosc: could not reach the compiler service');
        return 1;
      } finally {
        interrupt.current = null;
      }

      if (data.log) print(data.ok ? 'output' : 'error', data.log);
      if (!data.ok || !data.runtime) {
        if (data.stage === 'compile' && data.exitCode !== null) {
          print('error', `joosc: compilation failed (exit ${data.exitCode})`);
        }
        return data.exitCode || 1;
      }

      // Assemble and link with the real nasm and ld inside the VM.
      const vm = await needMachine();
      if (!vm) return 1;
      const started = performance.now();
      const directory = await vm.writeFiles([
        ...data.files,
        { path: 'runtime.s', content: data.runtime.content },
      ]);
      let toolOutput = '';
      interrupt.current = () => vm.interrupt();
      const status = await vm.run(`joos-build ${directory}`, (text) => (toolOutput += text));
      interrupt.current = null;
      if (status !== 0) {
        if (toolOutput.trim()) print('error', toolOutput.trimEnd());
        print(
          'error',
          status === 130 ? '^C' : `build failed: nasm/ld exited with status ${status}`
        );
        return status;
      }

      const next: Build = {
        files: data.files,
        runtime: data.runtime,
        snapshot: snapshotOf(selected),
      };
      // Update the ref now: a chained `./main` runs before React re-renders.
      buildRef.current = next;
      setBuild(next);
      const seconds = ((performance.now() - started) / 1000).toFixed(1);
      print(
        'success',
        `compiled ${selected.map((f) => f.name).join(', ')} + stdlib → output/ (${data.files.length} files) in ${data.durationMs} ms, assembled and linked in ${seconds} s`
      );
      return 0;
    },
    [needMachine, print]
  );

  const runProgram = useCallback(async (): Promise<number> => {
    const current = buildRef.current;
    if (!current) {
      print('error', 'sh: ./main: not found');
      print('info', 'run `joosc` first, or press Run');
      return 127;
    }
    if (current.snapshot !== snapshotOf(filesRef.current)) {
      print('info', 'note: sources changed since the last joosc; running the previous build');
    }
    const { status, ms, outputLimited } = await runInVm('./main');
    const notes = [`exit ${status}`];
    if (outputLimited) notes.push('stopped after 1 MB of output');
    else if (SIGNAL_NAMES[status]) notes.push(SIGNAL_NAMES[status]);
    else if (status === 13) notes.push('Joos runtime exception');
    notes.push(`${ms} ms`);
    print('status', `[${notes.join(' · ')}]`);
    return status;
  }, [print, runInVm]);

  const runCommand = useCallback(
    async (words: string[], line: string): Promise<number> => {
      const [command, ...args] = words;
      const sources = filesRef.current;
      const outputs = buildRef.current?.files ?? [];
      const ideFile = (name: string) =>
        sources.find((f) => f.name === name)?.content ??
        outputs.find((f) => f.path === name || f.path === `output/${name}`)?.content;

      switch (command) {
        case 'help':
          print(
            'info',
            [
              'joosc [files…]   compile with joosc (on the server), then assemble with nasm and link',
              '                 with ld inside the Linux VM',
              './main           run the last build in the VM',
              'ls, cat          list or print your source and output/*.s files',
              'echo $?          print the last exit status',
              'clear            clear the terminal (Ctrl+L)',
              '',
              'Anything else runs in the VM’s shell (busybox), e.g. `uname -a`, `nasm -v`, `ls -l`.',
              'Chain commands with &&. Ctrl+C sends SIGINT to the running program.',
            ].join('\n')
          );
          return 0;
        case 'clear':
          setLines([]);
          return 0;
        case 'echo':
          if (args.includes('$?')) {
            print('output', args.join(' ').replace(/\$\?/g, String(lastExit.current)));
            return 0;
          }
          break;
        case 'ls':
          if (!args.length || args[0] === '.') {
            print(
              'output',
              [...sources.map((f) => f.name), ...(outputs.length ? ['output/'] : [])].join('  ')
            );
            return 0;
          }
          if (args[0].replace(/\/$/, '') === 'output' && outputs.length) {
            print('output', outputs.map((f) => basename(f.path)).join('  '));
            return 0;
          }
          break;
        case 'cat':
          if (args.length && args.every((name) => ideFile(name) !== undefined)) {
            for (const name of args) print('output', ideFile(name)!.replace(/\n$/, ''));
            return 0;
          }
          break;
        case 'joosc':
          return compile(args);
        case './main':
        case 'run':
          return runProgram();
      }
      // Everything else is a real shell command in the guest.
      return (await runInVm(line)).status;
    },
    [compile, print, runInVm, runProgram]
  );

  const runLine = useCallback(
    async (line: string) => {
      const trimmed = line.trim();
      print('command', line);
      if (!trimmed) return;
      setHistory((prev) => (prev[prev.length - 1] === trimmed ? prev : [...prev, trimmed]));
      setBusy(true);
      try {
        for (const segment of trimmed.split('&&')) {
          const words = segment.trim().split(/\s+/).filter(Boolean);
          if (!words.length) continue;
          lastExit.current = await runCommand(words, segment.trim());
          if (lastExit.current !== 0) break;
        }
      } finally {
        flushOutput();
        setBusy(false);
      }
    },
    [flushOutput, print, runCommand]
  );

  const run = useCallback(() => {
    if (!busy) void runLine(RUN_COMMAND);
  }, [busy, runLine]);

  /* ---------------------------------- files --------------------------------- */

  const isOutput = active.startsWith('output/');
  const activeSource = files.find((f) => f.name === active);
  const activeOutput = build?.files.find((f) => f.path === active);
  const editorValue = activeSource?.content ?? activeOutput?.content ?? '';

  useEffect(() => {
    // If the open file disappeared (deleted, or a rebuild dropped it), fall back to a source.
    if (!activeSource && !activeOutput) setActive(files[0].name);
  }, [activeSource, activeOutput, files]);

  const updateActive = (content: string) =>
    setFiles((prev) => prev.map((f) => (f.name === active ? { ...f, content } : f)));

  const loadExample = (id: string) => {
    const example = EXAMPLES.find((e) => e.id === id);
    if (!example) return;
    if (
      snapshotOf(files) !== baseline &&
      !window.confirm(`Replace your current files with the “${example.title}” example?`)
    ) {
      return;
    }
    setFiles(example.files);
    setActive(example.files[0].name);
    setBaseline(snapshotOf(example.files));
    setBuild(null);
    setEditorVersion((v) => v + 1);
  };

  const deleteFile = (name: string) => {
    if (files.length <= 1) return;
    setFiles((prev) => prev.filter((f) => f.name !== name));
    if (active === name) setActive(files.find((f) => f.name !== name)!.name);
  };

  const sourceOutputs = build?.files.filter((f) => !isStdlib(f.path)) ?? [];
  const stdlibOutputs = build?.files.filter((f) => isStdlib(f.path)) ?? [];

  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-3 py-2 sm:px-4">
        <span className="min-w-0 truncate font-mono text-xs text-muted-foreground">{active}</span>
        {isOutput && (
          <span className="rounded border border-border px-1.5 py-px text-[0.65rem] uppercase tracking-[0.12em] text-muted-foreground">
            read-only
          </span>
        )}
        <div className="ml-auto flex items-center gap-2">
          <label className="sr-only" htmlFor="joos-example">
            Load an example
          </label>
          <select
            id="joos-example"
            value=""
            onChange={(event) => loadExample(event.target.value)}
            className="h-8 rounded-md border border-border bg-transparent px-2 text-sm text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="" disabled>
              Examples…
            </option>
            {EXAMPLES.map((example) => (
              <option key={example.id} value={example.id}>
                {example.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={busy ? () => interrupt.current?.() : run}
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-foreground px-3 text-sm text-background transition-opacity hover:opacity-90"
          >
            {busy ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {busy ? 'Stop' : 'Run'}
            {!busy && <kbd className="hidden text-xs opacity-60 sm:inline">⌘↵</kbd>}
          </button>
        </div>
      </div>

      <div className="grid md:grid-cols-[13rem_minmax(0,1fr)]">
        {/* File tree */}
        <nav
          aria-label="Files"
          className="flex gap-1 overflow-x-auto border-b border-border p-2 text-sm md:max-h-[30rem] md:flex-col md:overflow-y-auto md:border-b-0 md:border-r md:p-3"
        >
          <div className="hidden items-center justify-between px-2 pb-1 md:flex">
            <span className="eyebrow">Files</span>
            <button
              type="button"
              onClick={() => setCreating(true)}
              disabled={files.length >= MAX_FILES}
              aria-label="New file"
              className="rounded p-1 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
          {files.map((file) => (
            <FileButton
              key={file.name}
              label={file.name}
              active={active === file.name}
              onSelect={() => setActive(file.name)}
              onDelete={files.length > 1 ? () => deleteFile(file.name) : undefined}
            />
          ))}
          <button
            type="button"
            onClick={() => setCreating(true)}
            disabled={files.length >= MAX_FILES}
            className="shrink-0 rounded-md px-2 py-1 text-muted-foreground md:hidden"
          >
            + New
          </button>
          {creating && (
            <NewFileForm
              existing={files.map((f) => f.name)}
              onCancel={() => setCreating(false)}
              onCreate={(name) => {
                const className = name.replace(/\.java$/, '');
                setFiles((prev) => [
                  ...prev,
                  {
                    name,
                    content: `public class ${className} {\n    public ${className}() {}\n}\n`,
                  },
                ]);
                setActive(name);
                setCreating(false);
              }}
            />
          )}

          {build && (
            <>
              <span className="eyebrow mt-4 hidden px-2 pb-1 md:block">Output</span>
              {sourceOutputs.map((file) => (
                <FileButton
                  key={file.path}
                  label={basename(file.path)}
                  muted
                  active={active === file.path}
                  onSelect={() => setActive(file.path)}
                />
              ))}
              {stdlibOutputs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowStdlib((v) => !v)}
                  aria-expanded={showStdlib}
                  className="hidden items-center gap-1 rounded-md px-2 py-1 text-left text-muted-foreground transition-colors hover:text-foreground md:flex"
                >
                  <ChevronRight
                    className={cn('h-3.5 w-3.5 transition-transform', showStdlib && 'rotate-90')}
                  />
                  stdlib ({stdlibOutputs.length})
                </button>
              )}
              {showStdlib &&
                stdlibOutputs.map((file) => (
                  <FileButton
                    key={file.path}
                    label={basename(file.path)}
                    muted
                    indent
                    active={active === file.path}
                    onSelect={() => setActive(file.path)}
                  />
                ))}
            </>
          )}
        </nav>

        {/* Editor */}
        <div className="h-[22rem] min-w-0 md:h-[30rem]">
          <CodeEditor
            key={editorVersion}
            docKey={active}
            value={editorValue}
            language={isOutput ? 'nasm' : 'java'}
            readOnly={isOutput}
            onChange={isOutput ? undefined : updateActive}
            onRun={run}
          />
        </div>
      </div>

      <div className="h-[18rem] border-t border-border">
        <Terminal
          lines={lines}
          busy={busy}
          history={history}
          onCommand={(line) => void runLine(line)}
          onCancelInput={(text) => print('command', `${text}^C`)}
          onInterrupt={() => interrupt.current?.()}
          onClear={() => setLines([])}
          status={
            vmStatus.state === 'booting'
              ? `Linux VM · loading ${vmStatus.percent}%`
              : vmStatus.state === 'ready'
                ? 'Linux VM · ready'
                : vmStatus.state === 'failed'
                  ? 'Linux VM · failed to start'
                  : undefined
          }
        />
      </div>
    </div>
  );
}

function FileButton({
  label,
  active,
  muted,
  indent,
  onSelect,
  onDelete,
}: {
  label: string;
  active: boolean;
  muted?: boolean;
  indent?: boolean;
  onSelect: () => void;
  onDelete?: () => void;
}) {
  return (
    <div
      className={cn(
        'group flex shrink-0 items-center rounded-md transition-colors',
        active
          ? 'bg-muted text-foreground'
          : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
        indent && 'md:ml-4'
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-current={active ? 'true' : undefined}
        className={cn(
          'min-w-0 flex-1 truncate px-2 py-1 text-left font-mono text-[0.8rem]',
          muted && !active && 'opacity-80'
        )}
      >
        {label}
      </button>
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Delete ${label}`}
          className="mr-1 rounded p-1 opacity-0 transition-opacity hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}

function NewFileForm({
  existing,
  onCreate,
  onCancel,
}: {
  existing: string[];
  onCreate: (name: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const name = value.trim().endsWith('.java') ? value.trim() : `${value.trim()}.java`;
    if (!JAVA_FILE_NAME.test(name)) return setError('Use a class name like Helper');
    if (existing.some((f) => f.toLowerCase() === name.toLowerCase()))
      return setError('That file exists');
    onCreate(name);
  };

  return (
    <form onSubmit={submit} className="shrink-0 px-1">
      <input
        autoFocus
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          setError('');
        }}
        onKeyDown={(event) => event.key === 'Escape' && onCancel()}
        onBlur={() => !value && onCancel()}
        placeholder="ClassName.java"
        aria-label="New file name"
        className="w-full rounded-md border border-border bg-background px-2 py-1 font-mono text-[0.8rem] outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      {error && <p className="mt-1 px-1 text-xs text-destructive">{error}</p>}
    </form>
  );
}
