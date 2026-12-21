# Institution logos

Logo files the app bundles for accounts (SPEC §6.1 Logo, D7; UX_PLAN.md U3.6; DESIGN.md §24).
**No files yet:** the owner will provide them later (2026-12-21). Until a file exists, an
institution shows its monogram on its registry colour, so nothing else needs to change.

## Adding a logo

1. Name the file after the institution's registry key below: `hdfc.svg` (SVG preferred) or
   `hdfc.png` (square, at least 112 × 112 px). It is drawn on a white tile with about 15 %
   padding, in light and dark themes, at 32–56 px.
2. Put it in this folder. `components/institution-logo.tsx` picks it up with `import.meta.glob`;
   the service worker precaches it. Nothing is ever fetched from a logo service.
3. Add a row to **Files** below: its source URL, licence and the download date. Use only files
   that are public domain, CC0, or the institution's own site icon (D7).
4. Check it in the gallery (`/dev/gallery?only=institution-logo`) and with `pnpm screens`.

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

| File | Source URL | Licence | Downloaded |
|---|---|---|---|
