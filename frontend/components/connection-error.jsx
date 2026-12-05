'use client';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
export function ConnectionError({ message }) {
  const router = useRouter();
  return <main className="standalone-state"><h1>Connection error</h1><p role="alert">{message}</p><Button onClick={() => router.refresh()}>Try again</Button></main>;
}
