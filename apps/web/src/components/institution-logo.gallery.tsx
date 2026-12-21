import { INSTITUTIONS } from '@mm/core';
import { Case } from '@/dev/case';
import { InstitutionLogo } from './institution-logo';

export const title = 'Institution logo';

export default function InstitutionLogoGallery() {
  return (
    <>
      <Case name="Sizes 32, 40, 56; a credit card's badge">
        <div className="flex items-center gap-3">
          {([32, 40, 56] as const).map((size) => (
            <InstitutionLogo key={size} institution="HDFC Bank" size={size} />
          ))}
          <InstitutionLogo account={{ type: 'credit_card', institution: 'Axis', name: 'Magnus' }} />
        </div>
      </Case>
      <Case name="Type icons: cash, lent, other assets; an unknown institution">
        <div className="flex items-center gap-3">
          {(['cash', 'lent', 'other'] as const).map((type) => (
            <InstitutionLogo key={type} account={{ type, institution: null, name: type }} />
          ))}
          <InstitutionLogo institution="Bank of Nowhere" />
        </div>
      </Case>
      <Case name="Registry">
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-2">
          {INSTITUTIONS.map((i) => (
            <li key={i.key} className="flex items-center gap-2 text-sm">
              <InstitutionLogo institution={i.name} size={32} />
              <span className="truncate">{i.name}</span>
            </li>
          ))}
        </ul>
      </Case>
    </>
  );
}
