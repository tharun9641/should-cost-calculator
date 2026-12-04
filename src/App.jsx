import { useEffect, useState } from 'react';
import { quote } from './cost.js';

// Defaults per material; every value is editable under Material > Overrides. Stored in metric.
const MATERIALS = {
  Aluminium: { density: 2.7, pricePerKg: 4.5, sheetL: 2500, sheetW: 1250, gap: 5, margin: 10 },
  'Stainless steel': { density: 8.0, pricePerKg: 4.0, sheetL: 2500, sheetW: 1250, gap: 5, margin: 10 },
  Steel: { density: 7.85, pricePerKg: 1.1, sheetL: 2500, sheetW: 1250, gap: 5, margin: 10 },
  'Brass / copper': { density: 8.5, pricePerKg: 9.5, sheetL: 2000, sheetW: 1000, gap: 5, margin: 10 },
  Titanium: { density: 4.43, pricePerKg: 30, sheetL: 3000, sheetW: 1000, gap: 5, margin: 10 },
  Plastic: { density: 1.2, pricePerKg: 4.0, sheetL: 2440, sheetW: 1220, gap: 3, margin: 10 },
};
const FALLBACK_MATERIAL = 'Steel'; // used by "Detect from file" when the file names no material

// Fetched labour/electricity are country-level, in that country's currency.
const CITIES = [
  { name: 'Davidson, NC', country: 'US', currency: 'USD', symbol: '$' },
  { name: 'Chennai', country: 'IN', currency: 'INR', symbol: '₹' },
  { name: 'Pune', country: 'IN', currency: 'INR', symbol: '₹' },
  { name: 'Shanghai', country: 'CN', currency: 'CNY', symbol: '¥' },
  { name: 'Shenzhen', country: 'CN', currency: 'CNY', symbol: '¥' },
  { name: 'Prague', country: 'CZ', currency: 'CZK', symbol: 'Kč ' },
];

// Display-only conversion: [label, factor from metric]. Calculations always run in mm / kg.
const UNITS = {
  metric: { len: ['mm', 1], dens: ['g/cm³', 1], mass: ['kg', 1], perMass: ['kg', 1], vol: ['mm³', 1], area: ['mm²', 1] },
  imperial: { len: ['in', 1 / 25.4], dens: ['lb/in³', 0.0361273], mass: ['lb', 2.20462], perMass: ['lb', 0.453592], vol: ['in³', 1 / 16387.064], area: ['in²', 1 / 645.16] },
};

const CUT_SPEED = 3000; // mm/min, used only to pre-fill the laser cycle time after an upload
const DEFAULT_OPS = [
  { name: 'Laser cutting', setupMin: 15, cycleMin: 0.5, labourRate: 25, machineRate: 80, kw: 15 },
  { name: 'Bending', setupMin: 20, cycleMin: 0.5, labourRate: 25, machineRate: 40, kw: 10 },
  { name: 'Deburr / finishing', setupMin: 0, cycleMin: 0.5, labourRate: 25, machineRate: 5, kw: 2 },
];

// Per-viewer convenience: remember settings in this browser; works without storage too.
function usePersisted(key, init) {
  const [v, setV] = useState(() => { try { return JSON.parse(localStorage.getItem(key)) ?? init; } catch { return init; } });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage blocked */ } }, [key, v]);
  return [v, setV];
}

const round = v => +v.toFixed(4);
function Num({ label, value, onChange, step = 'any', suffix, scale = 1, placeholder }) {
  return (
    <label className="field">
      <span>{label}</span>
      <div className="input">
        <input type="number" min="0" step={step} placeholder={placeholder}
          value={value === '' || value == null ? '' : round(value * scale)}
          onChange={e => onChange(e.target.value === '' ? '' : +e.target.value / scale)} />
        {suffix && <em>{suffix}</em>}
      </div>
    </label>
  );
}

function Toggle({ label, value, onChange }) {
  return (
    <div className="seg" role="group" aria-label={label + ' price source'}>
      {['fetched', 'custom'].map(m => (
        <button key={m} type="button" aria-pressed={value === m} onClick={() => onChange(m)}>{m === 'custom' ? 'Custom' : 'Fetched'}</button>
      ))}
    </div>
  );
}

const Step = ({ n, title, children }) => (
  <div className="step">
    <h2><span className="step-n">{n}</span>{title}</h2>
    {children}
  </div>
);

const Icon = ({ d }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const ICONS = {
  upload: 'M12 16V4m0 0-4 4m4-4 4 4M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3',
  pin: 'M12 21s-7-6.2-7-11a7 7 0 1 1 14 0c0 4.8-7 11-7 11Zm0-8a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  chart: 'M4 20V4m0 16h16M8 16v-5m4 5V8m4 8v-3',
  cube: 'M12 2 3 7v10l9 5 9-5V7l-9-5Zm0 0v20M3 7l9 5 9-5',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm10 3-5-5',
};

const cite = p => p && <>{p.source} ({String(p.date).slice(0, 7)}) · <a href={p.url} target="_blank" rel="noreferrer">source</a></>;

export default function App() {
  const [city, setCity] = usePersisted('sc-city', CITIES[0].name);
  const [matChoice, setMatChoice] = usePersisted('sc-material-choice', 'detect'); // 'detect' or a MATERIALS key
  const [units, setUnits] = usePersisted('sc-units', 'metric');
  const [matEdits, setMatEdits] = usePersisted('sc-material-dims', {}); // { material: { density, sheetL, ... } }
  const [matCustom, setMatCustom] = usePersisted('sc-custom-material', {}); // { city: { material: { pricePerKg, sheetPrice } } } local currency
  const [mode, setMode] = usePersisted('sc-mode', { material: 'fetched', labour: 'fetched', machine: 'custom' });
  const [qtyText, setQtyText] = usePersisted('sc-qty', '10, 20, 60, 100');
  const [ops, setOps] = usePersisted('sc-ops', DEFAULT_OPS); // op.rates[city] = custom labour/machine rates in local currency
  const [qtyPick, setQtyPick] = useState(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [part, setPart] = useState({ length: 250, width: 250, thickness: 2 });
  const [file, setFile] = useState(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState('none'); // none | analysis | estimate
  const [prices, setPrices] = useState(null);
  const [priceErr, setPriceErr] = useState('');

  useEffect(() => {
    fetch('/api/prices')
      .then(async r => { const d = await r.json(); if (!r.ok) throw new Error(d.error); setPrices(d); })
      .catch(e => setPriceErr(e.message));
  }, []);

  const loc = CITIES.find(c => c.name === city) ?? CITIES[0];
  const detected = file?.material && MATERIALS[file.material] ? file.material : null;
  const matName = MATERIALS[matChoice] ? matChoice : detected ?? FALLBACK_MATERIAL;
  const cur = loc.symbol;
  const u = UNITS[units];
  const n = v => +v || 0;
  const setOp = (i, key, val) => setOps(o => o.map((op, j) => (j === i ? { ...op, [key]: val } : op)));

  // Material config = defaults overlaid with the user's overrides for that material.
  const mat = { ...MATERIALS[matName], ...matEdits[matName] };
  const setMat = k => v => setMatEdits(s => ({ ...s, [matName]: { ...s[matName], [k]: v } }));

  // Fetched prices for the selected location (local currency). null = no open data.
  const rate = prices?.fx?.rates?.[loc.currency];
  const ok = f => (f && !f.error ? f : null);
  const fetched = {
    material: (al => (al && rate ? { ...al, value: al.value * rate, converted: loc.currency === 'USD' ? '' : `${round(al.value)} USD/kg × ${rate} ${loc.currency}/USD` } : null))(ok(prices?.materials[matName])),
    labour: ok(prices?.countries[loc.country]?.labour),
    machine: ok(prices?.countries[loc.country]?.electricity),
  };
  const useFetched = cat => mode[cat] === 'fetched' && fetched[cat] != null;
  // What each category actually uses, shown everywhere a price appears so the source is never ambiguous.
  const CATS = { material: 'Material', labour: 'Labour', machine: 'Machine' };
  const usingCustom = Object.keys(CATS).filter(c => !useFetched(c));
  const badge = cat => <span className={'badge ' + (useFetched(cat) ? 'fetched' : 'custom')}>{useFetched(cat) ? 'Fetched' : 'Custom'}</span>;
  const setAll = m => { setMode({ material: m, labour: m, machine: m }); if (m === 'custom') setCustomOpen(true); };

  // Custom prices are per city in local currency. Defaults are the USD defaults converted at today's rate.
  const fxr = loc.currency === 'USD' ? 1 : rate;
  const conv = usd => (fxr ? round(usd * fxr) : usd);
  const custom = {
    pricePerKg: matCustom[city]?.[matName]?.pricePerKg ?? conv(MATERIALS[matName].pricePerKg),
    sheetPrice: matCustom[city]?.[matName]?.sheetPrice ?? '',
  };
  const setCustom = k => v => setMatCustom(s => ({ ...s, [city]: { ...s[city], [matName]: { ...s[city]?.[matName], [k]: v } } }));
  const opRate = (op, k) => op.rates?.[city]?.[k] ?? conv(op[k]);
  const setOpRate = (i, k, v) => setOps(o => o.map((op, j) => (j === i ? { ...op, rates: { ...op.rates, [city]: { ...op.rates?.[city], [k]: v } } } : op)));
  const hasCustomEdits = !!matCustom[city] || ops.some(op => op.rates?.[city]);
  const resetCustom = () => {
    setMatCustom(({ [city]: _, ...rest }) => rest);
    setOps(o => o.map(({ rates, ...op }) => { const { [city]: _, ...r } = rates ?? {}; return { ...op, rates: r }; }));
  };

  const effOps = ops.map(o => ({
    ...o, setupMin: n(o.setupMin), cycleMin: n(o.cycleMin),
    labourRate: useFetched('labour') ? fetched.labour.value : n(opRate(o, 'labourRate')),
    machineRate: useFetched('machine') ? round(n(o.kw) * fetched.machine.value) : n(opRate(o, 'machineRate')),
  }));

  // "10, 20, 60" -> [10, 20, 60]: whole numbers > 0, de-duplicated, ascending.
  const qtys = [...new Set(qtyText.split(/[\s,;]+/).map(Number).filter(v => Number.isInteger(v) && v > 0))].sort((a, b) => a - b);
  const quoteFor = qty => quote({
    qty,
    part: { length: n(part.length), width: n(part.width), thickness: n(part.thickness) },
    sheet: { length: n(mat.sheetL), width: n(mat.sheetW), gap: n(mat.gap), margin: n(mat.margin) },
    material: useFetched('material')
      ? { density: n(mat.density), pricePerKg: fetched.material.value, sheetPrice: 0 }
      : { density: n(mat.density), pricePerKg: n(custom.pricePerKg), sheetPrice: n(custom.sheetPrice) },
    operations: effOps,
  });
  const qty = qtys.includes(qtyPick) ? qtyPick : qtys[0] ?? 1;
  const q = quoteFor(qty);
  const qList = !q.error ? qtys.map(v => ({ qty: v, ...quoteFor(v) })) : [];
  const money = v => cur + (v ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmt = (v, [label, f], dp = 2) => `${(+(v * f).toFixed(dp)).toLocaleString()} ${label}`;

  async function upload(f) {
    if (!f) return;
    setStatus('Reading ' + f.name + '…');
    setBusy(true);
    setFile(null); // hide the previous part's results until this file is analysed
    setView('none');
    const body = new FormData();
    body.append('file', f);
    try {
      const res = await fetch('/api/analyze', { method: 'POST', body });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setFile({ ...data, name: f.name });
      setPart(p => ({ length: data.length ?? p.length, width: data.width ?? p.width, thickness: data.thickness ?? p.thickness }));
      if (data.length && data.width) setOp(0, 'cycleMin', +((2 * (data.length + data.width)) / CUT_SPEED).toFixed(2));
      setStatus(data.source === 'pdf' && !data.length ? 'No dimensions found in the PDF text. Enter them under Material > Overrides.' : '');
      setView('analysis');
    } catch (e) {
      setStatus('Error: ' + e.message);
    } finally {
      setBusy(false);
    }
  }

  const materialInputs = (
    <div className="pair">
      <Num label={`Custom ${cur.trim()} / ${u.perMass[0]}`} value={custom.pricePerKg} onChange={setCustom('pricePerKg')} scale={u.perMass[1]} suffix={cur} />
      <Num label="Or per sheet" value={custom.sheetPrice} onChange={setCustom('sheetPrice')} suffix={cur} placeholder="optional" />
    </div>
  );

  const fetchedRow = (cat, label, unit, scale = 1) => {
    const f = fetched[cat];
    return (
      <div className="rate-row" key={cat}>
        <div className="rate-head">
          <span className="rate-label">{label}</span>
          <Toggle label={label} value={mode[cat]} onChange={m => { setMode(s => ({ ...s, [cat]: m })); if (m === 'custom' && cat !== 'material') setCustomOpen(true); }} />
        </div>
        <p className="in-use">In use: {badge(cat)}{mode[cat] === 'fetched' && !f && <small> no open data, so your custom price applies</small>}</p>
        {f ? (
          <>
            <div className={'rate-value' + (useFetched(cat) ? '' : ' unused')}>{cur}{round(f.value * scale).toLocaleString()}<small>/{unit}</small></div>
            <p className="hint">{f.converted ? `${f.converted}. ` : ''}{cite(f)}</p>
          </>
        ) : (
          <p className="hint">No open data for {cat === 'material' ? matName : city}.</p>
        )}
        {/* Custom material price lives right here whenever it is the one in use. */}
        {cat === 'material' && !useFetched('material') && materialInputs}
        {cat !== 'material' && !useFetched(cat) && (
          <button className="link" onClick={() => setCustomOpen(true)}>Edit custom {cat} rates per operation ↓</button>
        )}
      </div>
    );
  };

  const partWeight = n(part.length) * n(part.width) * n(part.thickness) * n(mat.density) * 1e-6;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="logo"><Icon d={ICONS.cube} /></span>
          <div>
            <strong>Should-Cost Calculator</strong>
            <span>Material, labour and machine cost from a drawing or STEP model</span>
          </div>
        </div>
      </header>

      <div className="layout">
        <aside className="sidebar">
          <Step n="1" title="Part file">
            <label className={'drop' + (busy ? ' busy' : '')}>
              <input type="file" accept=".pdf,.step,.stp" onChange={e => upload(e.target.files[0])} />
              <span className="drop-icon"><Icon d={ICONS.upload} /></span>
              <strong>{file ? file.name : <>Drop a file or <u>browse</u></>}</strong>
              <span>{file ? 'Choose another file to replace it' : 'PDF, STEP, STP · up to 50 MB'}</span>
            </label>
            {status && <p className={status.startsWith('Error') ? 'hint error' : 'hint'} role="status">{status}</p>}
          </Step>

          <Step n="2" title="Production">
            <div className="pair">
              <label className="field">
                <span>Location</span>
                <select value={city} onChange={e => setCity(e.target.value)}>
                  {CITIES.map(c => <option key={c.name} value={c.name}>{c.name} ({c.currency})</option>)}
                </select>
              </label>
              <label className="field">
                <span>Units</span>
                <select value={units} onChange={e => setUnits(e.target.value)}>
                  <option value="metric">mm, kg</option>
                  <option value="imperial">in, lb</option>
                </select>
              </label>
            </div>
            <label className="field">
              <span>Quantity (one or more, e.g. 10, 20, 60)</span>
              <input value={qtyText} inputMode="numeric" onChange={e => setQtyText(e.target.value)} aria-invalid={!qtys.length} />
            </label>
            {!qtys.length && <p className="hint error">Enter at least one whole number above 0.</p>}
          </Step>

          <Step n="3" title="Material">
            <span className="label">Type</span>
            <div className="chips" role="group" aria-label="Material type">
              {['detect', ...Object.keys(MATERIALS)].map(m => (
                <button key={m} type="button" className="chip" aria-pressed={m === (MATERIALS[matChoice] ? matChoice : 'detect')} onClick={() => setMatChoice(m)}>{m === 'detect' ? 'Detect from file' : m}</button>
              ))}
            </div>
            <p className="hint">
              {MATERIALS[matChoice] ? `${matName} sheet stock. Size and density can be changed under Overrides.`
                : !file ? "Read from the drawing or CAD file. Pick a type if the file doesn't specify one."
                : detected ? `Detected ${detected} from ${file.name}.`
                : `No material named in ${file.name}; using ${FALLBACK_MATERIAL}. Pick a type to change it.`}
            </p>
            <details className="more">
              <summary>Overrides</summary>
              <div className="more-body">
                <p className="hint">Part blank (filled from the file; edit if the file doesn't carry it, e.g. scanned PDFs).</p>
                <div className="triple">
                  <Num label={`Length (${u.len[0]})`} value={part.length} onChange={v => setPart(p => ({ ...p, length: v }))} scale={u.len[1]} />
                  <Num label={`Width (${u.len[0]})`} value={part.width} onChange={v => setPart(p => ({ ...p, width: v }))} scale={u.len[1]} />
                  <Num label={`Thick. (${u.len[0]})`} value={part.thickness} onChange={v => setPart(p => ({ ...p, thickness: v }))} scale={u.len[1]} />
                </div>
                <p className="hint">Sheet stock for {matName}.</p>
                <div className="triple">
                  <Num label={`Sheet L (${u.len[0]})`} value={mat.sheetL} onChange={setMat('sheetL')} scale={u.len[1]} />
                  <Num label={`Sheet W (${u.len[0]})`} value={mat.sheetW} onChange={setMat('sheetW')} scale={u.len[1]} />
                  <Num label={`Density (${u.dens[0]})`} value={mat.density} onChange={setMat('density')} scale={u.dens[1]} />
                </div>
                <div className="triple">
                  <Num label={`Gap (${u.len[0]})`} value={mat.gap} onChange={setMat('gap')} scale={u.len[1]} />
                  <Num label={`Margin (${u.len[0]})`} value={mat.margin} onChange={setMat('margin')} scale={u.len[1]} />
                </div>
                {matEdits[matName] && <button className="link" onClick={() => setMatEdits(({ [matName]: _, ...rest }) => rest)}>Reset {matName} to defaults</button>}
              </div>
            </details>
          </Step>

          <Step n="4" title={`Rates · ${city}`}>
            <p className="hint">Set all: <button className="link" onClick={() => setAll('fetched')}>Fetched</button> · <button className="link" onClick={() => setAll('custom')}>Custom</button></p>
            {priceErr && <p className="hint error">{priceErr}. Custom prices only.</p>}
            {fetchedRow('material', 'Material', u.perMass[0], u.perMass[1])}
            {fetchedRow('labour', 'Labour', 'hr')}
            {fetchedRow('machine', 'Machine (electricity)', 'kWh')}
            {useFetched('machine') && <p className="hint">Machine rate = power (kW) × electricity. Energy only: excludes depreciation, maintenance and tooling.</p>}

            <details className="more" open={customOpen} onToggle={e => setCustomOpen(e.currentTarget.open)}>
              <summary>Custom prices {usingCustom.length ? <span className="badge custom">In use: {usingCustom.map(c => CATS[c]).join(', ')}</span> : <span className="badge off">Not in use</span>}</summary>
              <div className="more-body">
                <p className="hint">Used where a rate is set to Custom or has no open data. Saved per city in {loc.currency}.</p>
                <span className="label">Material: {matName}{useFetched('material') ? ' (not used while Material is on Fetched)' : ''}</span>
                {materialInputs}
                <table className="mini">
                  <thead><tr><th>Operation</th><th>Labour {cur}/hr</th><th>Machine {cur}/hr</th></tr></thead>
                  <tbody>
                    {ops.map((op, i) => (
                      <tr key={i}>
                        <td>{op.name}</td>
                        {['labourRate', 'machineRate'].map(k => (
                          <td key={k}><input aria-label={`${op.name} custom ${k === 'labourRate' ? 'labour' : 'machine'} rate`} type="number" min="0" step="any" value={opRate(op, k)} onChange={e => setOpRate(i, k, e.target.value === '' ? '' : +e.target.value)} /></td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
                {hasCustomEdits && <button className="link" onClick={resetCustom}>Reset custom prices for {city}</button>}
              </div>
            </details>

            <details className="more">
              <summary>Operations</summary>
              <div className="more-body">
                <table className="mini">
                  <thead><tr><th>Operation</th><th>Setup min</th><th>Cycle min/pc</th><th>kW</th><th></th></tr></thead>
                  <tbody>
                    {ops.map((op, i) => (
                      <tr key={i}>
                        <td><input aria-label="Operation name" value={op.name} onChange={e => setOp(i, 'name', e.target.value)} /></td>
                        {['setupMin', 'cycleMin', 'kw'].map(k => (
                          <td key={k}><input aria-label={`${op.name} ${k}`} type="number" min="0" step="any" value={op[k]} onChange={e => setOp(i, k, e.target.value === '' ? '' : +e.target.value)} /></td>
                        ))}
                        <td><button className="icon-btn" aria-label={'Remove ' + op.name} onClick={() => setOps(o => o.filter((_, j) => j !== i))}>×</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <button className="link" onClick={() => setOps(o => [...o, { name: 'New operation', setupMin: 0, cycleMin: 1, labourRate: 25, machineRate: 0, kw: 0 }])}>+ Add operation</button>
              </div>
            </details>
          </Step>

          <div className="actions">
            <button className="btn" disabled={!file} onClick={() => setView('analysis')}><Icon d={ICONS.search} />Analyse only</button>
            <button className="btn primary" disabled={!file || !qtys.length} onClick={() => setView('estimate')}>Estimate cost</button>
          </div>
          {!file && <p className="hint center">Upload a part file to enable these.</p>}
        </aside>

        <main className="main">
          {view === 'none' || !file ? (
            <section className="panel">
              <h1>{busy ? 'Reading the part…' : 'No estimate yet'}</h1>
              <p className="lead">Get material, labour and machine cost for a sheet-metal part, including how many parts nest on each sheet.</p>
              <div className="cards">
                <div className="card"><span className="card-icon"><Icon d={ICONS.upload} /></span><strong>Upload a part</strong><p>A PDF drawing or a STEP model.</p></div>
                <div className="card"><span className="card-icon"><Icon d={ICONS.pin} /></span><strong>Choose where and how many</strong><p>Location sets labour, machine and material rates. Enter one or more quantities.</p></div>
                <div className="card"><span className="card-icon"><Icon d={ICONS.chart} /></span><strong>Estimate cost</strong><p>Or <b>Analyse only</b> to see what was read from the file.</p></div>
              </div>
            </section>
          ) : view === 'analysis' ? (
            <section className="panel">
              <div className="panel-head">
                <div><h1>Analysis</h1><p className="lead">{file.name} · {file.source === 'step' ? 'STEP model' : `PDF drawing, ${file.pages} page(s)`}</p></div>
                <button className="btn primary" disabled={!qtys.length} onClick={() => setView('estimate')}>Estimate cost</button>
              </div>
              <div className="kpis">
                <div className="kpi"><span>Flat blank</span><b>{fmt(n(part.length), u.len, 1)} × {fmt(n(part.width), u.len, 1)}</b></div>
                <div className="kpi"><span>Thickness</span><b>{fmt(n(part.thickness), u.len, 3)}</b></div>
                <div className="kpi"><span>Weight ({matName})</span><b>{fmt(file.volume ? file.volume * n(mat.density) * 1e-6 : partWeight, u.mass, 3)}</b></div>
                <div className="kpi"><span>Parts per sheet</span><b>{q.error ? '—' : q.perSheet}</b></div>
              </div>
              <dl className="facts">
                {file.volume != null && <><dt>Volume</dt><dd>{fmt(file.volume, u.vol, 1)}</dd></>}
                {file.surfaceArea != null && <><dt>Surface area</dt><dd>{fmt(file.surfaceArea, u.area, 1)}</dd></>}
                <dt>Material</dt><dd>{matName}{MATERIALS[matChoice] ? ' (picked)' : detected ? ' (detected from file)' : ` (not in file; default)`}</dd>
                <dt>Sheet stock</dt><dd>{fmt(n(mat.sheetL), u.len, 1)} × {fmt(n(mat.sheetW), u.len, 1)}, {matName}</dd>
                <dt>Suggested operations</dt><dd>{ops.map(o => o.name).join(' → ')}</dd>
              </dl>
              {file.source === 'step' && <p className="hint">Flat blank is taken from the model's bounding box (two largest sides; thickness = smallest). Bent parts are not unfolded.</p>}
              {file.textSample && <p className="hint">PDF text: “{file.textSample}”</p>}
            </section>
          ) : (
            <section className="panel">
              <div className="panel-head">
                <div>
                  <h1>Estimate</h1>
                  <p className="lead">{file.name} · {matName} · {city} ({loc.currency})</p>
                  <p className="lead sources">Prices: {Object.entries(CATS).map(([c, l]) => <span key={c}>{l} {badge(c)}</span>)}</p>
                </div>
                <button className="btn" onClick={() => setView('analysis')}>View analysis</button>
              </div>
              {q.error ? <p className="hint error">{q.error}</p> : (
                <>
                  <div className="kpis">
                    <div className="kpi accent"><span>Total · {qty} pcs</span><b>{money(q.total)}</b></div>
                    <div className="kpi"><span>Per unit</span><b>{money(q.perUnit)}</b></div>
                    <div className="kpi"><span>Sheets</span><b>{q.sheets}</b></div>
                    <div className="kpi"><span>Parts / sheet</span><b>{q.perSheet} <small>({(q.utilization * 100).toFixed(0)}% use)</small></b></div>
                  </div>

                  {qList.length > 1 && (
                    <div className="block">
                      <h3>Cost by quantity <small>select a row for its breakdown</small></h3>
                      <table className="data">
                        <thead><tr><th>Qty</th><th>Sheets</th><th>Material</th><th>Labour</th><th>Machine</th><th>Total</th><th>Per unit</th></tr></thead>
                        <tbody>
                          {qList.map(r => (
                            <tr key={r.qty} className={r.qty === qty ? 'current' : undefined}>
                              <td><button className="link" aria-pressed={r.qty === qty} onClick={() => setQtyPick(r.qty)}>{r.qty} pcs</button></td>
                              <td>{r.sheets}</td><td>{money(r.materialCost)}</td><td>{money(r.labourCost)}</td><td>{money(r.machineCost)}</td><td>{money(r.total)}</td><td>{money(r.perUnit)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <div className="split">
                    <div className="block">
                      <h3>Breakdown · {qty} pcs</h3>
                      {[['Material', q.materialCost, `${q.sheets} × ${money(q.sheetCost)} (${fmt(q.sheetWeight, u.mass, 1)}/sheet)`], ['Labour', q.labourCost], ['Machine', q.machineCost]].map(([k, v, sub]) => (
                        <div className="bar-row" key={k}>
                          <div className="bar-top"><span>{k} {badge(k.toLowerCase())}{sub && <small>{sub}</small>}</span><b>{money(v)}</b></div>
                          <div className="bar"><i style={{ width: `${q.total ? (v / q.total) * 100 : 0}%` }} /></div>
                        </div>
                      ))}
                      <div className="bar-total"><span>Total</span><b>{money(q.total)}</b></div>
                    </div>
                    <div className="block">
                      <h3>Nesting · one sheet</h3>
                      <svg className="nest" viewBox={`0 0 ${n(mat.sheetL)} ${n(mat.sheetW)}`} role="img" aria-label={`${q.perSheet} parts nested on one sheet`}>
                        <rect width={n(mat.sheetL)} height={n(mat.sheetW)} className="sheet" />
                        {q.placements.map((p, i) => <rect key={i} x={p.x} y={p.y} width={p.l} height={p.w} className="part" />)}
                      </svg>
                      <p className="hint">{q.perSheet} parts per {fmt(n(mat.sheetL), u.len, 0)} × {fmt(n(mat.sheetW), u.len, 0)} sheet. Whole sheets are charged.</p>
                    </div>
                  </div>

                  <div className="block">
                    <h3>Operations · {qty} pcs</h3>
                    <table className="data">
                      <thead><tr><th>Operation</th><th>Hours</th><th>Labour rate</th><th>Labour</th><th>Machine rate</th><th>Machine</th></tr></thead>
                      <tbody>
                        {q.ops.map((o, i) => (
                          <tr key={i}><td>{o.name}</td><td>{o.hours.toFixed(2)}</td><td>{money(o.labourRate)}/hr</td><td>{money(o.labour)}</td><td>{money(o.machineRate)}/hr</td><td>{money(o.machine)}</td></tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="hint">Overhead and profit are not included.</p>
                  </div>
                </>
              )}
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
