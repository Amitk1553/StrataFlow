import { cn } from '@/lib/utils';

export function Button({ className, type = 'button', ...props }) {
  return <button type={type} className={cn('button', className)} {...props} />;
}
