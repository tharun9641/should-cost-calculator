# Should-Cost Calculator

Express + React (Vite) app. Upload a PDF drawing or STEP file and get material, labour and machine cost (no overhead or profit).

```
./dev.sh          # macOS, Linux, Git Bash, WSL (installs deps on first run)
dev.cmd          # Windows Command Prompt / PowerShell, or double-click
npm run dev      # http://localhost:3000 (Express serves the API and the Vite dev UI)
npm test         # nesting and costing checks
npm run build && npm start   # production
```

- **STEP**: OpenCascade (occt-import-js) gives the bounding box, volume and surface area. Flat blank = two largest sides, thickness = smallest.
- **PDF**: text is scanned for `L x W` and `THK`/`T=` values; you confirm them in the form.
- **Material**: parts are grid-nested on the sheet (both orientations, leftover strip filled with rotated parts). Sheets = ceil(qty / parts per sheet), and whole sheets are charged.
- **Labour/machine**: hours per operation = (setup + cycle × qty) / 60, times the labour and machine rate. All rates can be edited in the UI.

## Sample files

`samples/plate-300x150x3.step` (no material named, so Detect from file falls back to Steel) and `samples/notched-200x120x2.step` (labelled Aluminium 5052, so it is detected as Aluminium) are flat sheet blanks for testing. Regenerate them, or add your own outline, with `node samples/make-step.js`.

## Prices by location

Next to the upload box, pick **Material**, **Location** (Davidson NC, Chennai, Pune, Shanghai, Shenzhen, Prague) , **Units** (metric or imperial, display only; costs are always calculated in mm/kg) and **Quantities** (one or more, e.g. `10, 20, 60`; the cost panel compares them and shows the breakdown for the one you select). Costs are shown in the location's currency.

The **Prices for <city>** panel shows the fetched prices on the left (read-only, with sources), each with a Custom/Fetched switch. The expandable **Custom prices** section on the right holds your own material price (or fixed sheet price) and per-operation labour and machine rates. Custom prices are saved per city in local currency; defaults are the USD defaults converted at today's rate. Custom is used for any category switched to Custom, or where no fetched price exists. The **Material dimensions** panel holds each material's sheet size, density, gap and edge margin, prefilled with defaults and editable per material. Edits are saved in your browser.

| Data | Source (free, no key) |
|---|---|
| Labour US | FRED CES3000000008 (manufacturing hourly earnings) |
| Labour India, China | ILOSTAT earnings, manufacturing (China: monthly ÷ 173.3 h) |
| Labour, electricity Czechia | Eurostat lc_lci_lev, nrg_pc_205 |
| Electricity US | FRED APU000072610 |
| Aluminium | FRED PALUMUSDM (IMF), converted with ECB rates (frankfurter.app) |

Fetched figures are national. India and China have no free electricity feed and steel grades have no free price feed: enter those prices in the panel for each city.
