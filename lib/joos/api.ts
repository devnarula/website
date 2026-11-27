/** Shared request/response types for POST /api/java-compiler. */

/** A generated assembly file, e.g. output/Main.s. */
export interface AsmFile {
  path: string;
  content: string;
}

export interface SourceFile {
  name: string;
  content: string;
}

export interface CompileRequest {
  files: SourceFile[];
}

export interface CompileResponse {
  ok: boolean;
  /** "validation" means joosc never ran (bad file names, sizes, etc.). */
  stage: 'validation' | 'compile' | 'internal';
  /** joosc's exit status, when it ran. */
  exitCode: number | null;
  /** joosc's combined stdout and stderr, or the validation message. */
  log: string;
  /** Generated output/*.s files. */
  files: AsmFile[];
  /** The Joos runtime (runtime.s) to link against. */
  runtime?: AsmFile;
  durationMs: number;
}

export const MAX_FILES = 8;
export const JAVA_FILE_NAME = /^[A-Za-z_][A-Za-z0-9_]*\.java$/;
