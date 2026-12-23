import { CreditCardIcon, GemIcon, HandCoinsIcon, WalletIcon } from 'lucide-react';
import { accountLogo, institutionLogo, logoUrlsByKey, type LogoLook } from '@/lib/institution-logo';
import { cn } from '@/lib/utils';

/**
 * Bundled logo files (SPEC §6.1, D7): same-origin assets the service worker precaches, never
 * fetched from a logo service. `no-inline` keeps each a file of its own: under 4 kB Vite would
 * put it in the main chunk as base64. Sources: assets/institutions/SOURCES.md.
 */
const URLS = logoUrlsByKey(
  import.meta.glob<string>('/src/assets/institutions/*.{svg,png}', {
    eager: true,
    query: '?url&no-inline',
    import: 'default',
  }),
);

const SIZE = {
  // Inline beside an account's name in a row's subtitle (UX_PLAN U8).
  16: 'size-4 rounded-[4px] text-[0.4375rem]',
  24: 'size-6 rounded-md text-[0.625rem]',
  32: 'size-8 rounded-lg text-[0.8125rem]',
  40: 'size-10 rounded-xl text-[0.9375rem]',
  56: 'size-14 rounded-2xl text-xl',
} as const;

const TYPE = {
  cash: { Icon: WalletIcon, bg: 'bg-wealth-cash' },
  lent: { Icon: HandCoinsIcon, bg: 'bg-wealth-lent' },
  other: { Icon: GemIcon, bg: 'bg-wealth-other' },
} as const;

/**
 * An account's or institution's logo tile (UX_PLAN.md U3.6): the logo on a white plate with a
 * hairline border in both themes; else a monogram on the institution's colour; a type icon for
 * cash, lent and other assets; a small card badge on credit cards. Decorative: the account's name
 * is always shown beside it.
 */
export function InstitutionLogo({
  account,
  institution,
  size = 40,
  className,
}: {
  account?: { type: string; institution: string | null; name: string };
  institution?: string;
  size?: keyof typeof SIZE;
  className?: string;
}) {
  const look: LogoLook = account
    ? accountLogo(account, URLS)
    : institutionLogo(institution ?? '', URLS);
  const card = account?.type === 'credit_card';
  return (
    <span
      aria-hidden
      data-testid="institution-logo"
      data-look={look.kind}
      data-institution={look.kind === 'type' ? undefined : (look.key ?? undefined)}
      className={cn('relative inline-flex shrink-0', className)}
    >
      {look.kind === 'logo' ? (
        <span
          className={cn(
            'flex items-center justify-center overflow-hidden border border-black/10 bg-white',
            // Beside a name in a row, every pixel counts.
            size === 16 ? 'p-px' : 'p-[15%]',
            SIZE[size],
          )}
        >
          <img src={look.url} alt="" className="size-full object-contain" draggable={false} />
        </span>
      ) : look.kind === 'monogram' ? (
        <span
          className={cn(
            'flex items-center justify-center font-semibold tracking-tight text-white',
            SIZE[size],
          )}
          style={{ backgroundColor: look.color }}
        >
          {/* Too small to read at 16 px: the colour alone. */}
          {size === 16 ? null : look.text}
        </span>
      ) : (
        <TypeTile type={look.type} size={size} />
      )}
      {card && size !== 16 ? (
        <span
          className={cn(
            'absolute -right-1 -bottom-1 flex items-center justify-center rounded-full bg-foreground text-background ring-2 ring-card',
            size === 24 ? 'size-3' : 'size-4',
          )}
        >
          <CreditCardIcon className={size === 24 ? 'size-2' : 'size-2.5'} />
        </span>
      ) : null}
    </span>
  );
}

function TypeTile({ type, size }: { type: keyof typeof TYPE; size: keyof typeof SIZE }) {
  const { Icon, bg } = TYPE[type];
  return (
    <span className={cn('flex items-center justify-center text-white', SIZE[size], bg)}>
      <Icon className={size === 56 ? 'size-7' : 'size-1/2'} />
    </span>
  );
}
