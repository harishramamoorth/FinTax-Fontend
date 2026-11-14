'use client';

import { Link } from '@/lib/navigation';
import { Button } from '@/components/ui/primitives';

export default function NotFound() {
  return (
    <div className="min-h-screen grid place-items-center bg-bg p-6 text-center">
      <div className="glass rounded-xl2 p-8 max-w-md space-y-4">
        <h1 className="text-3xl font-bold tracking-tight text-ink">404</h1>
        <p className="text-sm text-muted">The requested page could not be found.</p>
        <div>
          <Link href="/">
            <Button variant="primary">Return Home</Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
