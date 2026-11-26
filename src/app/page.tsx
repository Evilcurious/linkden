import { Suspense } from 'react';
import { Chat } from '@/components/chat/Chat';
import { Spinner } from '@/components/ui';

export default function HomePage() {
  return (
    <Suspense fallback={<div className="flex h-full items-center justify-center"><Spinner className="h-5 w-5" /></div>}>
      <Chat />
    </Suspense>
  );
}
