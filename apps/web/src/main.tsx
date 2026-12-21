import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import { clearReloginMarker, createQueryClient, persistOptions } from '@/data';
import { initTheme } from '@/lib/theme';
import { router } from '@/router';
import './index.css';

initTheme();
// iOS applies :active (the pressed look) only once a page listens for touches.
document.addEventListener('touchstart', () => {}, { passive: true });
clearReloginMarker();
const queryClient = createQueryClient();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {/* Shows the last-known data from IndexedDB at once, then refreshes all of it (PLAN 2.11).
        The cache is written about once a second, so a restored copy may predate the last change. */}
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={persistOptions}
      onSuccess={() => void queryClient.invalidateQueries()}
    >
      <RouterProvider router={router} />
    </PersistQueryClientProvider>
  </StrictMode>,
);
