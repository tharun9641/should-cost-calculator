import express from 'express';
import multer from 'multer';
import { createRequire } from 'node:module';
import { PDFParse } from 'pdf-parse';
import { detectMaterial } from './material.js';

const require = createRequire(import.meta.url);
const occtReady = require('occt-import-js')();

const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });

// Bounding box, volume and surface area from the triangulated STEP solid (output in mm).
async function analyzeStep(buf) {
  const occt = await occtReady;
  const res = occt.ReadStepFile(new Uint8Array(buf), { linearUnit: 'millimeter' });
  if (!res.success || !res.meshes.length) throw new Error('Could not read STEP geometry');
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  let volume = 0, area = 0;
  for (const m of res.meshes) {
    const p = m.attributes.position.array, idx = m.index.array;
    for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], p[i + k]); max[k] = Math.max(max[k], p[i + k]);
    }
    for (let i = 0; i < idx.length; i += 3) {
      const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]].map(j => [p[3 * j], p[3 * j + 1], p[3 * j + 2]]);
      volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      area += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
    }
  }
  const dims = max.map((v, k) => +(v - min[k]).toFixed(2)).sort((a, b) => b - a);
  // shortcut: flat blank = two largest bbox sides, thickness = smallest; bent parts need an unfold for accuracy
  // Only the quoted strings in a STEP file are names/labels; the rest is geometry.
  const labels = (buf.toString('latin1').match(/'[^']{2,200}'/g) ?? []).join(' ');
  return { source: 'step', length: dims[0], width: dims[1], thickness: dims[2], volume: +Math.abs(volume).toFixed(1), surfaceArea: +area.toFixed(1), material: detectMaterial(labels) };
}

// PDF drawings have no geometry; pull candidate dimensions from the text for the user to confirm.
async function analyzePdf(buf) {
  const parser = new PDFParse({ data: new Uint8Array(buf) });
  const { text, total: numpages } = await parser.getText().finally(() => parser.destroy());
  const num = '(\\d+(?:[.,]\\d+)?)';
  const size = text.match(new RegExp(`${num}\\s*[xX×*]\\s*${num}(?:\\s*[xX×*]\\s*${num})?`));
  const thk = text.match(new RegExp(`(?:THK|THICKNESS|T\\s*=|GAUGE)\\s*[:=]?\\s*${num}`, 'i'));
  const toN = s => (s ? parseFloat(s.replace(',', '.')) : null);
  const dims = size ? [toN(size[1]), toN(size[2]), toN(size[3])].filter(Boolean).sort((a, b) => b - a) : [];
  return {
    source: 'pdf', pages: numpages,
    length: dims[0] ?? null, width: dims[1] ?? null, thickness: toN(thk?.[1]) ?? dims[2] ?? null,
    textSample: text.replace(/\s+/g, ' ').trim().slice(0, 400),
    material: detectMaterial(text),
  };
}

app.post('/api/analyze', upload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  const name = req.file.originalname.toLowerCase();
  try {
    if (/\.(step|stp)$/.test(name)) return res.json(await analyzeStep(req.file.buffer));
    if (name.endsWith('.pdf')) return res.json(await analyzePdf(req.file.buffer));
    res.status(400).json({ error: 'Upload a .pdf, .step or .stp file' });
  } catch (e) {
    res.status(422).json({ error: e.message });
  }
});

// Open price data, all free and keyless. Values are in each source's own currency; the UI converts with `fx`.
const get = async url => {
  const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`${r.status} from ${new URL(url).host}`);
  return r;
};
const FRED = {
  labour: { id: 'CES3000000008', label: 'Avg hourly earnings, US manufacturing production workers', unit: '/hr' },
  electricity: { id: 'APU000072610', label: 'US avg electricity price (CPI)', unit: '/kWh' },
  aluminium: { id: 'PALUMUSDM', label: 'IMF global aluminium price, base metal, no sheet premium', unit: '/kg', scale: 1 / 1000 },
  copper: { id: 'PCOPPUSDM', label: 'IMF global copper price, base metal (brass sells lower), no sheet premium', unit: '/kg', scale: 1 / 1000 },
};
async function fredLatest({ id, label, unit, scale = 1 }) {
  const csv = await (await get(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}`)).text();
  const [date, v] = csv.trim().split('\n').reverse().map(l => l.split(',')).find(([, x]) => Number.isFinite(+x) && x !== '') ?? [];
  if (!date) throw new Error(`No data for FRED ${id}`);
  return { value: +(+v * scale).toFixed(4), date, currency: 'USD', source: `FRED ${id}: ${label}`, unit, url: `https://fred.stlouisfed.org/series/${id}` };
}

// ILOSTAT manufacturing/industry earnings in local currency. Prefers hourly data, newest year first.
const HOURS_PER_MONTH = 173.3; // 40 h/week; used only when a country publishes monthly earnings alone
async function iloLabour(area, currency) {
  const rows = async id => (await (await get(`https://rplumber.ilo.org/data/indicator/?id=${id}&ref_area=${area}&sex=SEX_T&timefrom=2015&format=.csv`)).text())
    .trim().split('\n').slice(1).map(l => l.split(',').map(c => c.replace(/"/g, '')))
    .filter(c => (c[4] === 'ECO_ISIC4_C' || c[4] === 'ECO_SECTOR_IND') && c[6] !== '')
    .sort((a, b) => b[5] - a[5] || (a[4] === 'ECO_ISIC4_C' ? -1 : 1));
  const what = c => (c[4] === 'ECO_ISIC4_C' ? 'manufacturing' : 'industry');
  const url = `https://ilostat.ilo.org/data/country-profiles/?ref_area=${area}`;
  const [h] = await rows('EAR_EHRA_SEX_ECO_NB_A');
  if (h) return { value: +(+h[6]).toFixed(2), date: h[5], currency, unit: '/hr', url, source: `ILOSTAT EAR_EHRA: avg hourly earnings, ${what(h)}, ${area}` };
  const [m] = await rows('EAR_EMTA_SEX_ECO_NB_A');
  if (m) return { value: +(m[6] / HOURS_PER_MONTH).toFixed(2), date: m[5], currency, unit: '/hr', url, source: `ILOSTAT EAR_EMTA: avg monthly earnings, ${what(m)}, ${area}, ÷ ${HOURS_PER_MONTH} h` };
  throw new Error(`No ILOSTAT earnings for ${area}`);
}

// Eurostat (JSON-stat), national currency. Used for Czechia, where ILOSTAT's currency is unclear.
async function eurostat(dataset, params, label, unit) {
  const d = await (await get(`https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/${dataset}?${params}&lastTimePeriod=1`)).json();
  const value = Object.values(d.value ?? {})[0];
  if (value == null) throw new Error(`No Eurostat data for ${dataset}`);
  return { value, date: Object.keys(d.dimension.time.category.index)[0], currency: 'CZK', unit, source: `Eurostat ${dataset}: ${label}`, url: `https://ec.europa.eu/eurostat/databrowser/view/${dataset}/default/table` };
}

async function fx() {
  const d = await (await get('https://api.frankfurter.app/latest?from=USD&to=INR,CNY,CZK')).json();
  return { date: d.date, rates: { USD: 1, ...d.rates }, source: 'European Central Bank via frankfurter.app', url: 'https://www.frankfurter.app' };
}

// Each source settles on its own, so one outage leaves the others usable.
const settle = async p => { try { return await p; } catch (e) { return { error: e.message }; } };
let priceCache = null; // shortcut: in-memory 12h cache, lost on restart; fine for monthly/annual series
app.get('/api/prices', async (_req, res) => {
  if (!priceCache || Date.now() - priceCache.at > 12 * 3600e3) {
    const [rates, aluminium, copper, usL, usE, inL, cnL, czL, czE] = await Promise.all([
      fx(), fredLatest(FRED.aluminium), fredLatest(FRED.copper), fredLatest(FRED.labour), fredLatest(FRED.electricity),
      iloLabour('IND', 'INR'), iloLabour('CHN', 'CNY'),
      eurostat('lc_lci_lev', 'geo=CZ&nace_r2=C&lcstruct=D11&unit=NAC', 'hourly wages & salaries, manufacturing', '/hr'),
      eurostat('nrg_pc_205', 'geo=CZ&nrg_cons=MWH500-1999&tax=X_TAX&currency=NAC&unit=KWH', 'non-household electricity, 500-2000 MWh band, excl. taxes', '/kWh'),
    ].map(settle));
    const none = { error: 'No free open data source for this country' };
    // No free steel/stainless/titanium/plastic feed exists; those materials fall back to the custom price in the UI.
    priceCache = {
      at: Date.now(),
      data: {
        fx: rates,
        materials: { Aluminium: aluminium, 'Brass / copper': copper },
        countries: {
          US: { labour: usL, electricity: usE },
          IN: { labour: inL, electricity: none },
          CN: { labour: cnL, electricity: none },
          CZ: { labour: czL, electricity: czE },
        },
      },
    };
    if (rates.error) priceCache.at = 0; // retry next request: nothing converts without FX
  }
  res.json(priceCache.data);
});

if (process.argv.includes('--prod')) {
  app.use(express.static('dist'));
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' });
  app.use(vite.middlewares);
}

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`Should-cost app on http://localhost:${port}`));
