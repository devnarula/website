import type { Metadata } from 'next';
import JavaAssemblyViewer from '@/components/java-assembly-viewer';
import { PageHeader } from '@/components/site/page-header';

export const metadata: Metadata = {
  title: 'Assembly Viewer | Dev Narula',
  description: 'Browse generated joosc assembly files in a Monaco-powered explorer viewer.',
};

export default function JavaCompilerAssemblyPage() {
  return (
    <>
      <PageHeader back={{ href: '/projects/java-compiler', label: 'Java 1.3 Compiler' }} />
      <div className="mx-auto w-full max-w-7xl px-4 pb-16 sm:px-6 lg:px-8">
        <JavaAssemblyViewer />
      </div>
    </>
  );
}
