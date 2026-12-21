/** Today's month, YYYY-MM, in local time. */
export function thisMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Every page `pnpm screens` photographs: a file name, a path, and a key to press once it has
 * loaded (the ⌘K palette, the list of keys). Add new routes here.
 */
export function screenPages(ids: {
  txn: string;
}): Array<{ name: string; path: string; press?: string }> {
  return [
    { name: 'home', path: '/' },
    { name: 'transactions', path: '/transactions' },
    { name: 'add', path: '/add' },
    { name: 'edit', path: `/transactions/${ids.txn}` },
    { name: 'inbox', path: '/inbox' },
    { name: 'inbox-paste', path: '/inbox/paste' },
    { name: 'net-worth', path: '/net-worth' },
    { name: 'accounts', path: '/accounts' },
    { name: 'investments', path: '/investments' },
    { name: 'budgets', path: '/budgets' },
    { name: 'stats', path: '/stats' },
    { name: 'months', path: '/months' },
    { name: 'month', path: `/months/${thisMonth()}` },
    { name: 'more', path: '/more' },
    { name: 'categories', path: '/more/categories' },
    { name: 'settings', path: '/more/settings' },
    { name: 'backup', path: '/more/backup' },
    { name: 'system', path: '/more/system' },
    { name: 'palette', path: '/', press: 'ControlOrMeta+k' },
    { name: 'keys', path: '/', press: 'Shift+?' },
    { name: 'gallery', path: '/dev/gallery' },
    // Panels open over the gallery: a sheet on the phone, a dialog or side panel on the desktop.
    ...['fit', 'detents', 'side', 'dirty', 'confirm'].map((open) => ({
      name: `gallery-panel-${open}`,
      path: `/dev/gallery?only=panels&open=${open}`,
    })),
    { name: 'gallery-currency', path: '/dev/gallery?only=money-input&open=currency' },
    { name: 'gallery-category-icon', path: '/dev/gallery?only=category-icon' },
    { name: 'gallery-institution-logo', path: '/dev/gallery?only=institution-logo' },
  ];
}
