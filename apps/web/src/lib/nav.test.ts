import { afterEach, describe, expect, it } from 'vitest';
import {
  forgetPaths,
  isFullScreen,
  isOverlay,
  isSameMasterDetail,
  leavesPage,
  overlayBackground,
  navDirection,
  redirectTarget,
  rememberPath,
  retapTarget,
  scrollKey,
  SIDEBAR_GROUPS,
  tabById,
  tabFor,
  tabHref,
  TABS,
  withoutSelection,
} from './nav';

describe('tabFor', () => {
  it('maps each page to its tab', () => {
    expect(tabFor('/')).toBe('home');
    expect(tabFor('/transactions')).toBe('transactions');
    expect(tabFor('/transactions/0194f000-0000-7000-8000-000000000001')).toBe('transactions');
    expect(tabFor('/add')).toBe('transactions');
    expect(tabFor('/inbox')).toBe('inbox');
    expect(tabFor('/inbox/paste')).toBe('inbox');
    expect(tabFor('/net-worth')).toBe('wealth');
    expect(tabFor('/accounts')).toBe('wealth');
    expect(tabFor('/investments')).toBe('wealth');
    expect(tabFor('/investments/kite')).toBe('wealth');
    expect(tabFor('/more')).toBe('more');
    expect(tabFor('/more/settings')).toBe('more');
    expect(tabFor('/stats')).toBe('more');
    expect(tabFor('/budgets')).toBe('more');
    expect(tabFor('/months/2026-11/close')).toBe('more');
    expect(tabFor('/statements')).toBe('more');
  });
  it('matches whole path segments only', () => {
    expect(tabFor('/accountsx')).toBeNull();
    expect(tabFor('/nowhere')).toBeNull();
  });
});

describe('retapTarget', () => {
  it('scrolls to the top on a root', () => {
    expect(retapTarget(tabById('transactions'), '/transactions')).toBeNull();
    expect(retapTarget(tabById('wealth'), '/accounts')).toBeNull();
    expect(retapTarget(tabById('home'), '/')).toBeNull();
  });
  it('goes back to the root a sub-page sits under', () => {
    expect(retapTarget(tabById('wealth'), '/investments/abc')).toBe('/investments');
    expect(retapTarget(tabById('more'), '/stats')).toBe('/more');
    expect(retapTarget(tabById('transactions'), '/add')).toBe('/transactions');
    expect(retapTarget(tabById('inbox'), '/inbox/paste')).toBe('/inbox');
  });
});

describe('scrollKey', () => {
  it('keys navigation destinations by path, other pages by history entry', () => {
    expect(scrollKey({ pathname: '/transactions', search: '?month=2026-11', key: 'k1' })).toBe(
      '/transactions?month=2026-11',
    );
    expect(scrollKey({ pathname: '/stats', search: '', key: 'k2' })).toBe('/stats');
    expect(scrollKey({ pathname: '/investments/abc', search: '', key: 'k3' })).toBe('k3');
  });

  it('leaves out the pane (?txn=), so opening and closing it keeps the list in place', () => {
    const list = scrollKey({ pathname: '/transactions', search: '?month=2026-11', key: 'k1' });
    expect(
      scrollKey({ pathname: '/transactions', search: '?month=2026-11&txn=t1', key: 'k2' }),
    ).toBe(list);
    expect(scrollKey({ pathname: '/transactions', search: '?txn=t1', key: 'k3' })).toBe(
      '/transactions',
    );
  });

  it('leaves out Stats’ selection on /stats only (month is a list filter elsewhere)', () => {
    const stats = scrollKey({ pathname: '/stats', search: '?period=3m', key: 'k1' });
    expect(stats).toBe('/stats?period=3m');
    expect(
      scrollKey({ pathname: '/stats', search: '?period=3m&month=2026-11&cat=c1', key: 'k2' }),
    ).toBe(stats);
    expect(
      scrollKey({ pathname: '/stats', search: '?month=2026-11&explain=1&part=saved', key: 'k3' }),
    ).toBe('/stats');
    expect(withoutSelection('/transactions', '?month=2026-11&txn=t1')).toBe('?month=2026-11');
    expect(withoutSelection('/stats', '?merchant=Cafe&label=l1')).toBe('?label=l1');
  });

  it('gives Add and Edit the key of the page they open over', () => {
    forgetPaths();
    expect(scrollKey({ pathname: '/add', search: '', key: 'a0' })).toBe('a0');
    scrollKey({ pathname: '/transactions', search: '?q=tea', key: 'k1' });
    expect(scrollKey({ pathname: '/add', search: '', key: 'a1' })).toBe('/transactions?q=tea');
    expect(scrollKey({ pathname: '/transactions/t1', search: '', key: 'a2' })).toBe(
      '/transactions?q=tea',
    );
    scrollKey({ pathname: '/investments/abc', search: '', key: 'k3' });
    expect(scrollKey({ pathname: '/add', search: '?type=investment', key: 'a3' })).toBe('k3');
    forgetPaths();
  });
});

describe('isOverlay', () => {
  it('is Add, Edit and Paste only', () => {
    expect(isOverlay('/add')).toBe(true);
    expect(isOverlay('/transactions/t1')).toBe(true);
    expect(isOverlay('/inbox/paste')).toBe(true);
    expect(isOverlay('/inbox')).toBe(false);
    expect(isOverlay('/transactions')).toBe(false);
    expect(isOverlay('/')).toBe(false);
    expect(isOverlay('/months/2026-11/close')).toBe(false);
  });
  it('opened directly, Paste sits over the Inbox and the forms over Home', () => {
    expect(overlayBackground('/inbox/paste')).toBe('/inbox');
    expect(overlayBackground('/add')).toBe('/');
    expect(overlayBackground('/transactions/t1')).toBe('/');
  });
});

describe('leavesPage', () => {
  const list = { pathname: '/transactions', key: 'a' };
  it('Back or Forward to another entry leaves; a sheet popping its own entry does not', () => {
    expect(leavesPage(list, { pathname: '/transactions', key: 'b' }, 'POP')).toBe(true);
    expect(leavesPage(list, { pathname: '/', key: 'c' }, 'POP')).toBe(true);
    expect(leavesPage(list, { pathname: '/transactions', key: 'a' }, 'POP')).toBe(false);
  });
  it('a link or ⌘K to another page leaves; the same page or an overlay does not', () => {
    expect(leavesPage(list, { pathname: '/', key: 'b' }, 'PUSH')).toBe(true);
    expect(leavesPage(list, { pathname: '/inbox', key: 'b' }, 'REPLACE')).toBe(true);
    expect(leavesPage(list, { pathname: '/transactions', key: 'b' }, 'REPLACE')).toBe(false);
    expect(leavesPage(list, { pathname: '/transactions', key: 'b' }, 'PUSH')).toBe(false);
    expect(leavesPage(list, { pathname: '/add', key: 'b' }, 'PUSH')).toBe(false);
    expect(leavesPage(list, { pathname: '/transactions/t1', key: 'b' }, 'PUSH')).toBe(false);
    const inbox = { pathname: '/inbox', key: 'a' };
    expect(leavesPage(inbox, { pathname: '/inbox/paste', key: 'b' }, 'PUSH')).toBe(false);
  });
});

describe('isSameMasterDetail', () => {
  it('is the Accounts list and an account page, either way', () => {
    expect(isSameMasterDetail('/accounts', '/accounts/a1')).toBe(true);
    expect(isSameMasterDetail('/accounts/a1', '/accounts/a2')).toBe(true);
    expect(isSameMasterDetail('/accounts/a1', '/accounts')).toBe(true);
  });
  it('is nothing else', () => {
    expect(isSameMasterDetail('/net-worth', '/accounts/a1')).toBe(false);
    expect(isSameMasterDetail('/accounts', '/investments')).toBe(false);
    expect(isSameMasterDetail('/accounts/a1', '/accounts/a1/x')).toBe(false);
    expect(isSameMasterDetail('/accountsx', '/accounts')).toBe(false);
  });
});

describe('redirectTarget', () => {
  it('keeps the rest of the path, the query and the hash', () => {
    expect(
      redirectTarget(
        { pathname: '/reports', search: '?period=custom&from=2019-01', hash: '' },
        '/reports',
        '/stats',
      ),
    ).toBe('/stats?period=custom&from=2019-01');
    expect(
      redirectTarget(
        { pathname: '/portfolio/kite', search: '', hash: '#k=abc' },
        '/portfolio',
        '/investments',
      ),
    ).toBe('/investments/kite#k=abc');
    expect(
      redirectTarget(
        { pathname: '/portfolio/xyz', search: '', hash: '' },
        '/portfolio',
        '/investments',
      ),
    ).toBe('/investments/xyz');
  });
});

describe('tabHref', () => {
  afterEach(forgetPaths);

  it('reopens the last page seen in the tab', () => {
    const wealth = tabById('wealth');
    expect(tabHref(wealth)).toBe('/net-worth');
    rememberPath('/investments', '');
    expect(tabHref(wealth)).toBe('/investments');
    rememberPath('/transactions', '?month=2026-11');
    expect(tabHref(tabById('transactions'))).toBe('/transactions?month=2026-11');
  });
  it("doesn't reopen a form", () => {
    rememberPath('/transactions', '');
    rememberPath('/add', '?type=income');
    rememberPath('/transactions/abc', '');
    expect(tabHref(tabById('transactions'))).toBe('/transactions');
    rememberPath('/transactions', '?month=2026-11&txn=abc');
    expect(tabHref(tabById('transactions'))).toBe('/transactions?month=2026-11');
    rememberPath('/months/2026-11/close', '');
    rememberPath('/statements', '?accountId=abc');
    expect(tabHref(tabById('more'))).toBe('/more');
  });
});

describe('the navigation lists', () => {
  it('has five tabs and every sidebar page belongs to one', () => {
    expect(TABS.map((t) => t.label)).toEqual(['Home', 'Transactions', 'Inbox', 'Wealth', 'More']);
    for (const page of SIDEBAR_GROUPS.flatMap((g) => g.pages)) {
      expect(tabFor(page.to), page.to).not.toBeNull();
    }
  });
});

describe('navDirection', () => {
  const at = (pathname: string, idx: number) => ({ pathname, idx });
  it('pushes deeper and pops back within a tab', () => {
    expect(navDirection(at('/more', 1), at('/stats', 2))).toBe('push');
    expect(navDirection(at('/stats', 2), at('/more', 1))).toBe('pop');
    expect(navDirection(at('/transactions', 3), at('/add', 4))).toBe('push');
  });
  it('switches tabs instantly', () => {
    expect(navDirection(at('/', 1), at('/transactions', 2))).toBe('tab');
    expect(navDirection(at('/net-worth', 4), at('/more', 3))).toBe('tab');
  });
  it("doesn't animate a first load, a new query, a replace or a browser-animated swipe", () => {
    expect(navDirection(null, at('/', 0))).toBe('none');
    expect(navDirection(at('/transactions', 1), at('/transactions', 2))).toBe('none');
    expect(navDirection(at('/net-worth', 2), at('/accounts', 2))).toBe('none');
    expect(navDirection(at('/stats', 2), at('/more', 1), true)).toBe('none');
  });
});

describe('isFullScreen', () => {
  it('is the month-close checklist and the statement import only', () => {
    expect(isFullScreen('/statements')).toBe(true);
    expect(isFullScreen('/months/2026-11/close')).toBe(true);
    expect(isFullScreen('/months/2026-11/close/')).toBe(true);
    expect(isFullScreen('/months/close')).toBe(false);
    expect(isFullScreen('/months/2026-11')).toBe(false);
    expect(isFullScreen('/months')).toBe(false);
    expect(isFullScreen('/add')).toBe(false);
  });
});
