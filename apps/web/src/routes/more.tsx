import {
  ActivityIcon,
  ArchiveIcon,
  BriefcaseIcon,
  CalendarCheckIcon,
  LineChartIcon,
  ChevronRightIcon,
  SettingsIcon,
  TagsIcon,
  WalletIcon,
} from 'lucide-react';
import { Link } from 'react-router';
import { PageHeader } from '@/components/page-header';
import { Card } from '@/components/ui/misc';

const ITEMS = [
  {
    to: '/accounts',
    label: 'Accounts',
    hint: 'Balances, cards, close an account',
    icon: WalletIcon,
  },
  {
    to: '/portfolio',
    label: 'Portfolio',
    hint: 'Stocks and mutual funds: holdings, P&L, allocation',
    icon: BriefcaseIcon,
  },
  {
    to: '/reports',
    label: 'Reports',
    hint: 'Trends, savings rate, categories, trips',
    icon: LineChartIcon,
  },
  {
    to: '/months',
    label: 'Month close',
    hint: 'Check balances, tally and lock a month',
    icon: CalendarCheckIcon,
  },
  { to: '/more/categories', label: 'Categories', hint: 'Add, rename and archive', icon: TagsIcon },
  {
    to: '/more/settings',
    label: 'Settings',
    hint: 'Digit grouping, base currency',
    icon: SettingsIcon,
  },
  {
    to: '/more/backup',
    label: 'Backup & export',
    hint: 'Download a backup, export CSV',
    icon: ArchiveIcon,
  },
  {
    to: '/more/system',
    label: 'System status',
    hint: 'Exchange rates job and its runs',
    icon: ActivityIcon,
  },
];

export function MorePage() {
  return (
    <div>
      <PageHeader title="More" />
      <Card className="divide-y">
        {ITEMS.map(({ to, label, hint, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            className="flex min-h-16 items-center gap-3 px-4 py-2 hover:bg-accent/60"
          >
            <Icon className="size-5 text-muted-foreground" />
            <span className="flex-1">
              <span className="block font-medium">{label}</span>
              <span className="block text-sm text-muted-foreground">{hint}</span>
            </span>
            <ChevronRightIcon className="size-4 text-muted-foreground" />
          </Link>
        ))}
      </Card>
      <p className="mt-6 text-center text-xs text-muted-foreground">MoneyManager</p>
    </div>
  );
}
