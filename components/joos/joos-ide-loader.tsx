'use client';

import dynamic from 'next/dynamic';

/** The IDE needs the browser (localStorage, Workers, CodeMirror), so it renders client-side only. */
export const JoosIdeLoader = dynamic(() => import('./joos-ide').then((m) => m.JoosIde), {
  ssr: false,
  loading: () => (
    <div className="flex h-[40rem] items-center justify-center rounded-lg border border-border bg-card text-sm italic text-muted-foreground md:h-[51rem]">
      Loading workspace…
    </div>
  ),
});
