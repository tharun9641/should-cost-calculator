// Writes AP214 STEP files of flat sheet parts: a CCW outline (mm, XY) extruded to thickness along Z.
// Usage: node samples/make-step.js
import { writeFileSync } from 'node:fs';

function stepExtrude(name, pts, h, material = '') {
  const out = [];
  const e = s => (out.push(s), `#${out.length}`);
  const f = n => (Number.isInteger(n) ? n + '.' : String(n));
  const P = (x, y, z) => e(`CARTESIAN_POINT('',(${f(x)},${f(y)},${f(z)}))`);
  const D = (x, y, z) => e(`DIRECTION('',(${f(x)},${f(y)},${f(z)}))`);

  const n = pts.length;
  const vb = pts.map(([x, y]) => e(`VERTEX_POINT('',${P(x, y, 0)})`));
  const vt = pts.map(([x, y]) => e(`VERTEX_POINT('',${P(x, y, h)})`));
  const edge = (v1, v2, a, b) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const dir = D(...b.map((c, k) => (c - a[k]) / len));
    const line = e(`LINE('',${P(...a)},${e(`VECTOR('',${dir},1.)`)})`);
    return e(`EDGE_CURVE('',${v1},${v2},${line},.T.)`);
  };
  const at = (i, z) => [...pts[i % n], z];
  const eb = pts.map((_, i) => edge(vb[i], vb[(i + 1) % n], at(i, 0), at(i + 1, 0)));
  const et = pts.map((_, i) => edge(vt[i], vt[(i + 1) % n], at(i, h), at(i + 1, h)));
  const es = pts.map((_, i) => edge(vb[i], vt[i], at(i, 0), at(i, h)));

  const face = (loop, origin, normal, ref) => {
    const oe = loop.map(([ed, fwd]) => e(`ORIENTED_EDGE('',*,*,${ed},${fwd ? '.T.' : '.F.'})`));
    const bound = e(`FACE_OUTER_BOUND('',${e(`EDGE_LOOP('',(${oe.join(',')}))`)},.T.)`);
    const plane = e(`PLANE('',${e(`AXIS2_PLACEMENT_3D('',${P(...origin)},${D(...normal)},${D(...ref)})`)})`);
    return e(`ADVANCED_FACE('',(${bound}),${plane},.T.)`);
  };
  const faces = [
    face(et.map(x => [x, true]), at(0, h), [0, 0, 1], [1, 0, 0]),
    face([...eb].reverse().map(x => [x, false]), at(0, 0), [0, 0, -1], [1, 0, 0]),
    ...pts.map((_, i) => {
      const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % n], len = Math.hypot(x2 - x1, y2 - y1);
      const d = [(x2 - x1) / len, (y2 - y1) / len, 0];
      return face([[eb[i], true], [es[(i + 1) % n], true], [et[i], false], [es[i], false]], at(i, 0), [d[1], -d[0], 0], d);
    }),
  ];
  const brep = e(`MANIFOLD_SOLID_BREP('${name}',${e(`CLOSED_SHELL('',(${faces.join(',')}))`)})`);

  const mm = e(`(LENGTH_UNIT() NAMED_UNIT(*) SI_UNIT(.MILLI.,.METRE.))`);
  const rad = e(`(NAMED_UNIT(*) PLANE_ANGLE_UNIT() SI_UNIT($,.RADIAN.))`);
  const sr = e(`(NAMED_UNIT(*) SI_UNIT($,.STERADIAN.) SOLID_ANGLE_UNIT())`);
  const unc = e(`UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-07),${mm},'distance_accuracy_value','')`);
  const ctx = e(`(GEOMETRIC_REPRESENTATION_CONTEXT(3) GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((${unc})) GLOBAL_UNIT_ASSIGNED_CONTEXT((${mm},${rad},${sr})) REPRESENTATION_CONTEXT('',''))`);
  const origin = e(`AXIS2_PLACEMENT_3D('',${P(0, 0, 0)},${D(0, 0, 1)},${D(1, 0, 0)})`);
  const rep = e(`ADVANCED_BREP_SHAPE_REPRESENTATION('${name}',(${origin},${brep}),${ctx})`);
  const app = e(`APPLICATION_CONTEXT('automotive design')`);
  e(`APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,${app})`);
  const pctx = e(`PRODUCT_CONTEXT('',${app},'mechanical')`);
  const prod = e(`PRODUCT('${name}','${name}','${material}',(${pctx}))`);
  const pdf = e(`PRODUCT_DEFINITION_FORMATION('','',${prod})`);
  const pdc = e(`PRODUCT_DEFINITION_CONTEXT('part definition',${app},'design')`);
  const pd = e(`PRODUCT_DEFINITION('design','',${pdf},${pdc})`);
  const pds = e(`PRODUCT_DEFINITION_SHAPE('','',${pd})`);
  e(`SHAPE_DEFINITION_REPRESENTATION(${pds},${rep})`);

  return `ISO-10303-21;
HEADER;
FILE_DESCRIPTION(('${name}'),'2;1');
FILE_NAME('${name}.step','2026-12-03T00:00:00',(''),(''),'should-cost sample','','');
FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));
ENDSEC;
DATA;
${out.map((s, i) => `#${i + 1}=${s};`).join('\n')}
ENDSEC;
END-ISO-10303-21;
`;
}

const dir = new URL('.', import.meta.url);
// 300 x 150 x 3 mm rectangular blank
writeFileSync(new URL('plate-300x150x3.step', dir), stepExtrude('plate-300x150x3', [[0, 0], [300, 0], [300, 150], [0, 150]], 3));
// 200 x 120 x 2 mm blank with a 60 x 40 corner notch, labelled Aluminium 5052 to exercise material detection
writeFileSync(new URL('notched-200x120x2.step', dir), stepExtrude('notched-200x120x2', [[0, 0], [200, 0], [200, 80], [140, 80], [140, 120], [0, 120]], 2, 'Aluminium 5052-H32'));
console.log('wrote samples/plate-300x150x3.step, samples/notched-200x120x2.step');
