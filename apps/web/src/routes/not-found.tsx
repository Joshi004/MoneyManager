import { Link } from 'react-router';
import { LargeTitleHeader } from '@/components/page-header';
import { EmptyState } from '@/components/states';
import { Button } from '@/components/ui/button';

export function NotFoundPage() {
  return (
    <div>
      <LargeTitleHeader title="Not found" />
      <EmptyState
        title="This page doesn't exist"
        action={
          <Button asChild>
            <Link to="/">Go home</Link>
          </Button>
        }
      />
    </div>
  );
}
