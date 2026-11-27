import { spawn } from 'child_process';
import { constants as fsConstants } from 'fs';
import {
  access,
  chmod,
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'fs/promises';
import os from 'os';
import path from 'path';
import { type NextRequest, NextResponse } from 'next/server';
import {
  JAVA_FILE_NAME,
  MAX_FILES,
  type CompileRequest,
  type CompileResponse,
  type SourceFile,
} from '@/lib/joos/api';
import type { AsmFile } from '@/lib/joos/api';

export const runtime = 'nodejs';

const MAX_FILE_SIZE = 20_000;
const MAX_TOTAL_SIZE = 100_000;
const MAX_LOG_CHARS = 40_000;
const MAX_ASSEMBLY_SIZE = 2_000_000;
const JOOSC_TIMEOUT_MS = 10_000;
const PACKAGE_DECLARATION = /(^|\s)package\s+[A-Za-z_][A-Za-z0-9_.]*\s*;/;

const BIN_DIR = path.join(process.cwd(), 'bin');
const STDLIB_DIR = path.join(BIN_DIR, 'stdlib');

class ValidationError extends Error {}

function validate(body: CompileRequest): SourceFile[] {
  if (!body || !Array.isArray(body.files) || body.files.length === 0) {
    throw new ValidationError('No source files to compile.');
  }
  if (body.files.length > MAX_FILES) {
    throw new ValidationError(`At most ${MAX_FILES} source files are supported.`);
  }

  const seen = new Set<string>();
  let total = 0;
  const files = body.files.map((file) => {
    if (!file || typeof file.name !== 'string' || typeof file.content !== 'string') {
      throw new ValidationError('Malformed source file.');
    }
    const name = file.name.trim();
    const content = file.content.replace(/\r\n?/g, '\n');
    if (!JAVA_FILE_NAME.test(name))
      throw new ValidationError(`${name}: file names must look like Name.java.`);
    if (seen.has(name.toLowerCase())) throw new ValidationError(`Duplicate file name: ${name}.`);
    seen.add(name.toLowerCase());
    if (content.length > MAX_FILE_SIZE) throw new ValidationError(`${name} is too large.`);
    if (PACKAGE_DECLARATION.test(content)) {
      throw new ValidationError(
        `${name} declares a package; only the default package is supported.`
      );
    }
    total += content.length;
    return { name, content };
  });
  if (total > MAX_TOTAL_SIZE) throw new ValidationError('The combined source is too large.');
  return files;
}

/**
 * Path to a runnable joosc. If the bundled binary lost its executable bit (git or the deploy
 * didn't preserve the mode), copy it to the temp dir and mark it executable once.
 */
let jooscPath: Promise<string> | undefined;
function resolveJoosc(): Promise<string> {
  // Shared promise so concurrent cold requests don't race to copy over a running binary.
  jooscPath ??= (async () => {
    const bundled = path.join(BIN_DIR, 'joosc');
    try {
      await access(bundled, fsConstants.X_OK);
      return bundled;
    } catch {
      const copy = path.join(os.tmpdir(), `joosc-bin-${process.pid}`);
      await copyFile(bundled, copy);
      await chmod(copy, 0o755);
      return copy;
    }
  })().catch((error) => {
    jooscPath = undefined;
    throw error;
  });
  return jooscPath;
}

async function listFiles(root: string, relative = '', extension: string): Promise<string[]> {
  const entries = await readdir(path.join(root, relative), { withFileTypes: true });
  const found: string[] = [];
  for (const entry of entries) {
    const child = path.posix.join(relative, entry.name);
    if (entry.isDirectory()) found.push(...(await listFiles(root, child, extension)));
    else if (entry.isFile() && entry.name.endsWith(extension)) found.push(child);
  }
  return found.sort();
}

async function copyDirectory(source: string, destination: string): Promise<void> {
  await mkdir(destination, { recursive: true });
  for (const entry of await readdir(source, { withFileTypes: true })) {
    const from = path.join(source, entry.name);
    const to = path.join(destination, entry.name);
    if (entry.isDirectory()) await copyDirectory(from, to);
    else if (entry.isFile()) await copyFile(from, to);
  }
}

interface ProcessResult {
  output: string;
  exitCode: number | null;
  timedOut: boolean;
  spawnError?: string;
}

function run(command: string, args: string[], cwd: string): Promise<ProcessResult> {
  return new Promise((resolve) => {
    let output = '';
    let settled = false;
    const finish = (result: ProcessResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    const child = spawn(command, args, {
      cwd,
      env: {
        PATH: process.env.PATH,
        HOME: cwd,
        TMPDIR: cwd,
        LANG: 'C.UTF-8',
        LC_ALL: 'C.UTF-8',
        NODE_ENV: process.env.NODE_ENV,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const append = (chunk: Buffer) => {
      output += chunk.toString('utf8');
      if (output.length > MAX_LOG_CHARS) {
        output = `${output.slice(0, MAX_LOG_CHARS)}\n… output truncated`;
        child.kill('SIGKILL');
      }
    };
    child.stdout.on('data', append);
    child.stderr.on('data', append);
    child.on('error', (error: NodeJS.ErrnoException) => {
      const reason =
        error.code === 'ENOENT'
          ? 'not found in this deployment'
          : error.code === 'EACCES'
            ? 'not executable'
            : error.message;
      finish({
        output,
        exitCode: null,
        timedOut: false,
        spawnError: `joosc could not start: ${reason}`,
      });
    });
    child.on('close', (exitCode) => finish({ output, exitCode, timedOut: false }));
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      finish({ output, exitCode: null, timedOut: true });
    }, JOOSC_TIMEOUT_MS);
  });
}

export async function POST(request: NextRequest) {
  const started = Date.now();
  const respond = (body: Omit<CompileResponse, 'durationMs'>, status = 200) =>
    NextResponse.json({ ...body, durationMs: Date.now() - started } satisfies CompileResponse, {
      status,
    });

  let workspace: string | undefined;
  try {
    const files = validate((await request.json()) as CompileRequest);
    const joosc = await resolveJoosc();

    workspace = await mkdtemp(path.join(os.tmpdir(), 'joosc-'));
    await Promise.all(
      files.map((file) => writeFile(path.join(workspace!, file.name), file.content, 'utf8'))
    );
    await copyDirectory(STDLIB_DIR, path.join(workspace, 'stdlib'));
    const stdlibSources = await listFiles(workspace, 'stdlib', '.java');

    const result = await run(joosc, [...files.map((f) => f.name), ...stdlibSources], workspace);
    // Never leak the server's temp path to the browser.
    const log = result.output.split(workspace).join('.').trim();

    if (result.spawnError) {
      console.error(result.spawnError, log);
      return respond({
        ok: false,
        stage: 'internal',
        exitCode: null,
        log: result.spawnError,
        files: [],
      });
    }
    if (result.timedOut) {
      const message = `${log}\njoosc timed out after ${JOOSC_TIMEOUT_MS / 1000}s`.trim();
      return respond({ ok: false, stage: 'compile', exitCode: null, log: message, files: [] });
    }
    if (result.exitCode !== 0) {
      return respond({ ok: false, stage: 'compile', exitCode: result.exitCode, log, files: [] });
    }

    const outputDir = path.join(workspace, 'output');
    const assemblyPaths = await listFiles(outputDir, '', '.s').catch(() => []);
    const assembly: AsmFile[] = await Promise.all(
      assemblyPaths.map(async (relative) => ({
        path: `output/${relative}`,
        content: await readFile(path.join(outputDir, relative), 'utf8'),
      }))
    );
    const runtimeSource: AsmFile = {
      path: 'runtime.s',
      content: await readFile(path.join(STDLIB_DIR, 'runtime.s'), 'utf8'),
    };

    if (assembly.length === 0) {
      return respond({
        ok: false,
        stage: 'compile',
        exitCode: 0,
        log: `${log}\njoosc exited 0 but produced no output/*.s files`.trim(),
        files: [],
      });
    }
    if (assembly.reduce((size, file) => size + file.content.length, 0) > MAX_ASSEMBLY_SIZE) {
      return respond({
        ok: false,
        stage: 'compile',
        exitCode: 0,
        log: 'Generated assembly is too large.',
        files: [],
      });
    }

    return respond({
      ok: true,
      stage: 'compile',
      exitCode: 0,
      log,
      files: assembly,
      runtime: runtimeSource,
    });
  } catch (error) {
    if (error instanceof ValidationError) {
      return respond(
        { ok: false, stage: 'validation', exitCode: null, log: error.message, files: [] },
        400
      );
    }
    console.error('joosc API error:', error);
    return respond(
      {
        ok: false,
        stage: 'internal',
        exitCode: null,
        log: 'The compiler service is unavailable.',
        files: [],
      },
      500
    );
  } finally {
    if (workspace) await rm(workspace, { recursive: true, force: true }).catch(() => undefined);
  }
}
