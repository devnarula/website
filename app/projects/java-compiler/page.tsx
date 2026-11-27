import type { Metadata } from 'next';
import { PageHeader } from '@/components/site/page-header';
import { JoosIdeLoader } from '@/components/joos/joos-ide-loader';

const DESCRIPTION =
  'Write Joos programs (a subset of Java 1.3), compile them with joosc, my compiler, and run them in a real 32-bit Linux VM in your browser.';

export const metadata: Metadata = {
  title: 'Java 1.3 Compiler | Dev Narula',
  description: DESCRIPTION,
};

const NOTES = [
  [
    'Entry point',
    'Execution starts at public static int test() in Main; its return value becomes the exit status (echo $?).',
  ],
  [
    'Exceptions',
    'Joos has no try/catch. Runtime errors such as a null dereference or a bad array index exit with status 13.',
  ],
  ['Static calls', 'Must be qualified with the class name: Main.fib(n), not fib(n).'],
  ['Overloads', 'Argument types must match exactly, so pass (Object) s to equals(Object).'],
  [
    'How it runs',
    'joosc compiles your code on the server. The generated assembly is then assembled with nasm, linked with ld and executed inside a 32-bit Linux VM running in your browser (v86), so nothing you run touches the server.',
  ],
];

export default function JavaCompilerPage() {
  return (
    <>
      <PageHeader
        back={{ href: '/#projects', label: 'Projects' }}
        eyebrow="Project"
        title="Java 1.3 Compiler"
        description={DESCRIPTION}
      />
      <div className="mx-auto w-full max-w-6xl px-4 pb-16 sm:px-6 lg:px-8">
        <JoosIdeLoader />
        <dl className="mx-auto mt-14 grid max-w-[44rem] gap-x-8 gap-y-5 sm:grid-cols-[8rem_minmax(0,1fr)]">
          {NOTES.map(([term, detail]) => (
            <div key={term} className="contents">
              <dt className="eyebrow sm:pt-1">{term}</dt>
              <dd className="leading-relaxed text-muted-foreground">{detail}</dd>
            </div>
          ))}
        </dl>
      </div>
    </>
  );
}
