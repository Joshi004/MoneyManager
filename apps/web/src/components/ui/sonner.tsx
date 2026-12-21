import { Toaster as Sonner } from 'sonner';
import { useTheme } from '@/lib/theme';
import { DESKTOP_QUERY, useMediaQuery } from '@/lib/use-media-query';

/** Toasts: at the top on the phone (the tab bar would hide them), bottom right on the desktop. */
export function Toaster() {
  const { theme } = useTheme();
  const desktop = useMediaQuery(DESKTOP_QUERY);
  return (
    <Sonner
      theme={theme}
      position={desktop ? 'bottom-right' : 'top-center'}
      richColors
      closeButton
      duration={3000}
    />
  );
}
