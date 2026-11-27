import type { Metadata } from 'next';
import JavaCompilerSandbox from '@/components/java-compiler-sandbox';
import { PageHeader } from '@/components/site/page-header';

export const metadata: Metadata = {
  title: 'Java 1.3 Compiler | Dev Narula',
  description:
    'Write multiple Java source files in a Monaco-powered workspace, compile them with joosc, and browse the generated assembly tree in a dedicated explorer.',
};

export default function JavaCompilerPage() {
  return (
    <>
      <PageHeader
        back={{ href: '/#projects', label: 'Projects' }}
        eyebrow="Project"
        title="Java 1.3 Compiler"
        description={
          <p>
            Create multiple <code className="text-[0.85em] not-italic">.java</code> files in a
            Monaco workspace, run a server-side{' '}
            <code className="text-[0.85em] not-italic">bin/joosc</code> compile inside an isolated
            temp workspace, then inspect the generated{' '}
            <code className="text-[0.85em] not-italic">output/**/*.s</code> files in a dedicated
            explorer-style viewer.
          </p>
        }
      />
      <div className="mx-auto w-full max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
        <JavaCompilerSandbox />
        <p className="mx-auto mt-12 max-w-[44rem] text-sm italic leading-relaxed text-muted-foreground">
          The build expects <code className="text-[0.85em] not-italic">bin/joosc</code> plus{' '}
          <code className="text-[0.85em] not-italic">bin/stdlib/runtime.s</code>, and it
          automatically includes every{' '}
          <code className="text-[0.85em] not-italic">bin/stdlib/**/*.java</code> source in the
          compile step. If a local or deployed tool is missing, its startup error is returned in the
          build log.
        </p>
      </div>
    </>
  );
}
