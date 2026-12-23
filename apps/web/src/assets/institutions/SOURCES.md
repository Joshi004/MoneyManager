# Institution logos

Logo files the app bundles for accounts and funds (SPEC §6.1 Logo, D7; UX_PLAN.md U3.6;
DESIGN.md §24). An institution without a file shows its monogram on its registry colour. A few
entries share their parent's file unless they have their own: `hdfcmf` (`hdfc`), `axismf` (`axis`),
`sbimf` and `sbicard` (`sbi`), `icicipru` (`icici`).

## Adding a logo

1. Put the original, at any size, in `data/logos/` (git-ignored: originals stay on the owner's Mac),
   named after the institution's registry key below: `kotak.png` (or `.svg`, `.jpg`, `.webp`).
   Never put an original in this folder: `pnpm build` fails on an image over 20 kB.
2. Run `pnpm --filter @mm/web logos` (`scripts/optimize-logos.mjs`). It writes `<key>.png` here:
   on white, trimmed, 128 × 128 px, about 5–14 kB. The tile adds its own padding.
3. Add a row to **Files** below. Use files that are public domain, CC0, the institution's own site
   icon, or provided by the owner (D7).
4. Check it in the gallery (`/dev/gallery?only=institution-logo`) and with `pnpm screens`.

`components/institution-logo.tsx` picks the files up with `import.meta.glob`, each a file of its own,
and the service worker precaches them. Nothing is ever fetched from a logo service.

An institution that isn't in the registry is added to `INSTITUTIONS` in
`packages/core/src/institutions.ts` first (key, name, aliases, domains, colour, monogram).

## Registry keys

| Key | Institution | Kind |
|---|---|---|
| `hdfc` | HDFC Bank | bank |
| `icici` | ICICI Bank | bank |
| `sbi` | State Bank of India | bank |
| `axis` | Axis Bank | bank |
| `kotak` | Kotak Mahindra Bank | bank |
| `pnb` | Punjab National Bank | bank |
| `bob` | Bank of Baroda | bank |
| `canara` | Canara Bank | bank |
| `union` | Union Bank of India | bank |
| `indusind` | IndusInd Bank | bank |
| `yes` | Yes Bank | bank |
| `idfcfirst` | IDFC First Bank | bank |
| `dcb` | DCB Bank | bank |
| `indiapost` | India Post Payments Bank | bank |
| `au` | AU Small Finance Bank | bank |
| `federal` | Federal Bank | bank |
| `mashreq` | Mashreq | bank |
| `emiratesnbd` | Emirates NBD | bank |
| `adcb` | ADCB | bank |
| `fab` | First Abu Dhabi Bank | bank |
| `dib` | Dubai Islamic Bank | bank |
| `amex` | American Express | card |
| `sbicard` | SBI Card | card |
| `niyo` | Niyo | card |
| `zerodha` | Zerodha | broker |
| `groww` | Groww | broker |
| `upstox` | Upstox | broker |
| `hdfcmf` | HDFC Mutual Fund | fund |
| `axismf` | Axis Mutual Fund | fund |
| `sbimf` | SBI Mutual Fund | fund |
| `icicipru` | ICICI Prudential Mutual Fund | fund |
| `ppfas` | PPFAS Mutual Fund | fund |
| `paytm` | Paytm | wallet |
| `amazonpay` | Amazon Pay | wallet |
| `phonepe` | PhonePe | wallet |
| `googlepay` | Google Pay | wallet |
| `fastag` | FASTag | other |

## Files

The marks belong to their institutions; no licence is claimed. They only identify the owner's own
accounts in this personal app.

| File | Source | Licence | Added |
|---|---|---|---|
| `axis.png` | Provided by the owner | Trademark of its owner | 2026-12-23 |
| `dcb.png` | Provided by the owner | Trademark of its owner | 2026-12-23 |
| `googlepay.png` | Provided by the owner (`GooglePay.png`) | Trademark of its owner | 2026-12-23 |
| `groww.png` | Provided by the owner (`grow.png`) | Trademark of its owner | 2026-12-23 |
| `hdfc.png` | Provided by the owner | Trademark of its owner | 2026-12-23 |
| `icici.png` | Provided by the owner | Trademark of its owner | 2026-12-23 |
| `mashreq.png` | Provided by the owner | Trademark of its owner | 2026-12-23 |
| `niyo.png` | Provided by the owner | Trademark of its owner | 2026-12-23 |
| `phonepe.png` | Provided by the owner (`PhonePay.png`) | Trademark of its owner | 2026-12-23 |
| `pnb.png` | Provided by the owner | Trademark of its owner | 2026-12-23 |
| `ppfas.png` | Provided by the owner (the emblem only, cropped by the script) | Trademark of its owner | 2026-12-23 |
| `sbi.png` | Provided by the owner | Trademark of its owner | 2026-12-23 |
| `zerodha.png` | Provided by the owner | Trademark of its owner | 2026-12-23 |
