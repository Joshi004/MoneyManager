import { Case } from '@/dev/case';

export const title = 'Tokens';

const MEANING = [
  'income',
  'income-strong',
  'transfer',
  'warning',
  'warning-fill',
  'over',
  'primary',
  'destructive',
];
const CATS = Array.from({ length: 12 }, (_, i) => `cat-${i + 1}`);
const WEALTH = ['cash', 'stocks', 'funds', 'lent', 'other', 'debt'].map((w) => `wealth-${w}`);
const TYPE = [
  ['text-large-title', 'Large title'],
  ['text-title', 'Title'],
  ['text-headline', 'Headline'],
  ['text-body', 'Body'],
  ['text-subhead', 'Subhead'],
  ['text-footnote', 'Footnote'],
  ['text-caption', 'Caption'],
] as const;

function Swatches({ names }: { names: string[] }) {
  return (
    <div className="flex flex-wrap gap-3">
      {names.map((n) => (
        <div key={n} className="flex w-24 flex-col items-center gap-1">
          <div className="size-12 rounded-xl" style={{ background: `var(--${n})` }} />
          <span className="text-caption text-muted-foreground">{n}</span>
        </div>
      ))}
    </div>
  );
}

export default function TokensGallery() {
  return (
    <>
      <Case name="Meaning">
        <Swatches names={MEANING} />
        <p className="mt-2 text-body">
          <span className="text-income-strong">+₹12,500.00</span> · <span>−₹1,240.50</span> ·{' '}
          <span className="text-transfer">₹5,000.00</span> ·{' '}
          <span className="text-warning">Ahead of pace</span> ·{' '}
          <span className="text-over">Over by ₹2,100</span>
        </p>
      </Case>
      <Case name="Categories">
        <Swatches names={CATS} />
      </Case>
      <Case name="Wealth classes">
        <Swatches names={WEALTH} />
      </Case>
      <Case name="Type (follows the pointer)">
        <div className="flex flex-col gap-1 rounded-2xl bg-card p-4">
          {TYPE.map(([cls, label]) => (
            <p key={cls} className={cls}>
              {label} <span className="tabular-nums">₹12,34,567</span>
            </p>
          ))}
        </div>
      </Case>
      <Case name="Elevation">
        <div className="flex gap-4">
          <div className="h-16 w-32 rounded-2xl bg-popover shadow-popover" />
          <div className="h-16 w-32 rounded-2xl bg-popover shadow-panel" />
        </div>
      </Case>
    </>
  );
}
