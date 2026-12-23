import {
  ArrowLeftRightIcon,
  CalendarCheckIcon,
  ClipboardPasteIcon,
  DownloadIcon,
  MinusIcon,
  PlusIcon,
  RefreshCwIcon,
  ScaleIcon,
  SearchIcon,
  TrendingUpIcon,
  type LucideIcon,
} from 'lucide-react';
import { SIDEBAR_GROUPS } from './nav';

/** Actions the palette runs itself; everything else is a page to open. */
export type CommandAction = 'update-prices' | 'kite-check' | 'download-backup' | 'refresh';

export interface Command {
  id: string;
  label: string;
  kind: 'page' | 'action' | 'search';
  icon: LucideIcon;
  /** Extra words that find it ("reports" finds Stats). */
  keywords?: string;
  to?: string;
  action?: CommandAction;
}

/**
 * The ⌘K palette's items (UX_PLAN U4.6, §5.3): every sidebar page plus Paste messages and Kite check,
 * then the actions: add an expense, income or transfer, close last month, update prices, check
 * with Kite, download a backup, sync now.
 */
export function buildCommands(): Command[] {
  const pages: Command[] = SIDEBAR_GROUPS.flatMap((g) =>
    g.pages.map((p) => ({
      id: `page:${p.to}`,
      label: p.label,
      kind: 'page' as const,
      icon: p.icon,
      keywords: [g.label, p.keywords].filter(Boolean).join(' '),
      to: p.to,
    })),
  );
  return [
    ...pages,
    {
      id: 'page:/inbox/paste',
      label: 'Paste messages',
      kind: 'page',
      icon: ClipboardPasteIcon,
      keywords: 'sms inbox bank',
      to: '/inbox/paste',
    },
    {
      id: 'page:/investments/kite',
      label: 'Kite check',
      kind: 'page',
      icon: ScaleIcon,
      keywords: 'zerodha holdings compare',
      to: '/investments/kite',
    },
    {
      id: 'add:expense',
      label: 'Add expense',
      kind: 'action',
      icon: MinusIcon,
      keywords: 'new transaction spend',
      to: '/add?type=expense',
    },
    {
      id: 'add:income',
      label: 'Add income',
      kind: 'action',
      icon: PlusIcon,
      keywords: 'new transaction salary',
      to: '/add?type=income',
    },
    {
      id: 'add:transfer',
      label: 'Add transfer',
      kind: 'action',
      icon: ArrowLeftRightIcon,
      keywords: 'new transaction move',
      to: '/add?type=transfer',
    },
    {
      id: 'close-month',
      label: 'Close last month',
      kind: 'action',
      icon: CalendarCheckIcon,
      keywords: 'month close tally lock',
      to: '/months/close',
    },
    {
      id: 'update-prices',
      label: 'Update prices',
      kind: 'action',
      icon: TrendingUpIcon,
      keywords: 'stocks funds nav investments',
      action: 'update-prices',
    },
    {
      id: 'kite-check',
      label: 'Check with Kite',
      kind: 'action',
      icon: ScaleIcon,
      keywords: 'zerodha holdings compare',
      action: 'kite-check',
    },
    {
      id: 'download-backup',
      label: 'Download backup',
      kind: 'action',
      icon: DownloadIcon,
      keywords: 'export sql',
      action: 'download-backup',
    },
    {
      id: 'refresh',
      label: 'Sync now',
      kind: 'action',
      icon: RefreshCwIcon,
      keywords: 'refresh data reload update send waiting offline',
      action: 'refresh',
    },
  ];
}

const words = (s: string) =>
  s
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);

/** 0 best; null no match. Every typed word must start a word of the label or its keywords. */
function rank(c: Command, query: string, terms: string[]): number | null {
  const label = c.label.toLowerCase();
  const labelWords = words(c.label);
  const allWords = [...labelWords, ...words(c.keywords ?? '')];
  if (!terms.every((t) => allWords.some((w) => w.startsWith(t)))) return null;
  if (label.startsWith(query)) return 0;
  if (terms.every((t) => labelWords.some((w) => w.startsWith(t)))) return 1;
  return 2;
}

/**
 * The items matching what's typed, best first (label start, then a word of the label, then a
 * keyword), each group in list order. With any text the last item is always "Search
 * transactions for …", so Enter on a payee or note searches for it.
 */
export function filterCommands(commands: readonly Command[], input: string): Command[] {
  const query = input.trim().toLowerCase();
  if (!query) return [...commands];
  const terms = words(query);
  const ranked = commands
    .map((c, i) => ({ c, i, r: rank(c, query, terms) }))
    .filter((x): x is { c: Command; i: number; r: number } => x.r !== null)
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.c);
  const text = input.trim();
  return [
    ...ranked,
    {
      id: 'search',
      label: `Search transactions for “${text}”`,
      kind: 'search',
      icon: SearchIcon,
      to: `/transactions?q=${encodeURIComponent(text)}`,
    },
  ];
}
