import { permanentRedirect } from 'next/navigation';

/** The assembly explorer is now part of the compiler workspace. */
export default function JavaCompilerAssemblyPage() {
  permanentRedirect('/projects/java-compiler');
}
