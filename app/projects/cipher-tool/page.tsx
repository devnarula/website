import type { Metadata } from 'next';
import CipherDecryptionTool from '@/components/cipher-decryption-tool';
import { PageHeader } from '@/components/site/page-header';

const DESCRIPTION =
  'Decrypt text encrypted with classical ciphers like Caesar, Vigenère, Substitution, and Affine.';

export const metadata: Metadata = {
  title: 'Cipher Decryption Tool | Dev Narula',
  description: DESCRIPTION,
};

export default function CipherToolPage() {
  return (
    <>
      <PageHeader
        back={{ href: '/#projects', label: 'Projects' }}
        eyebrow="Project"
        title="Cipher Decryption Tool"
        description={DESCRIPTION}
      />
      <div className="mx-auto flex w-full max-w-4xl justify-center px-5 pb-16 sm:px-6">
        <CipherDecryptionTool />
      </div>
    </>
  );
}
