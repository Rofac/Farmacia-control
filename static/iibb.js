/* ================================================================ INGRESOS BRUTOS MUNICIPALES (22/12/2026)
   Cada mes: lo facturado por Roma 1 y Roma 2 en Medicamentos y Perfumería, el control interno (los %) y el comprobante
   de la transferencia a la Municipalidad (queda guardado en la app). "PDF A5" arma la hoja para sellar: SÓLO los totales
   (sin el control interno y sin el comprobante). */
const pesosAR = n => '$ ' + Number(n || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nombreMesP = per => per ? MESES[+per.slice(5, 7) - 1] + ' ' + per.slice(0, 4) : '';
const pctTxt = x => String(x).replace('.', ',') + ' %';

P.iibb = async main => {
  let D = await api('/api/iibb');
  const pintar = () => {
    const L = D.lista;
    main.innerHTML = cabecera('recibo', 'Ingresos brutos', 'Lo facturado por cada farmacia para mandar a la Municipalidad',
      `<button class="btn" id="ibCfg">${ico('conf')} Datos</button><button class="btn verde grande" id="ibN">${ico('plus')} Cargar mes</button>`) +
      (L.length ? `<div class="card ib-lista">${L.map(r => `<div class="ib-f" data-p="${r.periodo}">
          <div class="ib-m"><b>${nombreMesP(r.periodo)}</b><small>${esc(D.cfg.f1)} ${money0(r.r1_total)} · ${esc(D.cfg.f2)} ${money0(r.r2_total)}</small></div>
          <div class="ib-i"><small>A pagar</small><b>${money(r.a_pagar)}</b></div>
          <div class="ib-e">${r.pagado ? `<span class="pill ATENDIDO">Pagado ${money0(r.pagado)}</span>` : '<span class="pill PENDIENTE">Sin pagar</span>'}
            ${r.archivo ? `<span class="pill gris">${ico('recibo')} comprobante</span>` : ''}</div></div>`).join('')}</div>`
      : `<div class="card vacio-g">${ico('recibo')}<p>Todavía no cargaste ningún mes.<br>Tocá <b>Cargar mes</b>: ponés lo facturado por cada farmacia, la app calcula cuánto pagar y te arma la hoja A5 para sellar.</p></div>`);
    $('#ibN').onclick = () => { const h = hoy(); const ant = h.slice(5, 7) === '01' ? (+h.slice(0, 4) - 1) + '-12' : h.slice(0, 5) + String(+h.slice(5, 7) - 1).padStart(2, '0'); editarMes(ant, recargar); };
    $('#ibCfg').onclick = () => datosIibb(D.cfg, recargar);
    main.onclick = e => { const f = e.target.closest('[data-p]'); if (f) editarMes(f.dataset.p, recargar); };
  };
  const recargar = async () => { D = await api('/api/iibb'); pintar(); };
  pintar();
};

function datosIibb(cfg, luego) {
  const m = modal('Datos de ingresos brutos', `
    <label>Razón social (sale arriba en la hoja)</label><input id="idR" value="${esc(cfg.razon)}">
    <div class="inl"><div><label>Farmacia 1</label><input id="id1" value="${esc(cfg.f1)}"></div><div><label>Farmacia 2</label><input id="id2" value="${esc(cfg.f2)}"></div></div>
    <div class="inl"><div><label>% Medicamentos</label><input id="idPm" inputmode="decimal" value="${String(cfg.pct_med).replace('.', ',')}"></div>
      <div><label>% Perfumería</label><input id="idPp" inputmode="decimal" value="${String(cfg.pct_perf).replace('.', ',')}"></div></div>
    <div class="ayuda">Los % son los que se usan para los meses NUEVOS. Cada mes guarda los suyos (los podés cambiar adentro del mes).</div>`,
    `<button class="btn" data-cerrar>Cancelar</button><button class="btn pri" id="idOk">${ico('check')} Guardar</button>`, '', 'conf');
  $('#idOk', m).onclick = async () => {
    try { await api('/api/iibb/config', { iibb_razon: $('#idR', m).value, iibb_f1: $('#id1', m).value, iibb_f2: $('#id2', m).value, iibb_pct_med: $('#idPm', m).value, iibb_pct_perf: $('#idPp', m).value });
      m.cerrar(); toast('Guardado'); luego && luego(); } catch (e) { fallo(e); }
  };
}

async function editarMes(per, luego) {
  let r = await api('/api/iibb/' + per);
  const { cfg } = await api('/api/iibb');
  const n = v => v ? Number(v).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';
  const m = modal(`Ingresos brutos · ${nombreMesP(per)}`, `
    <label>Mes</label><input type="month" id="ibP" value="${per}">
    <div class="ib-blq"><div class="ib-t">${esc(cfg.f1)}</div>
      <div class="inl"><div><label>Medicamentos</label><input id="ib1m" inputmode="decimal" value="${n(r.r1_med)}" placeholder="0,00"></div>
      <div><label>Perfumería</label><input id="ib1p" inputmode="decimal" value="${n(r.r1_perf)}" placeholder="0,00"></div></div></div>
    <div class="ib-blq"><div class="ib-t">${esc(cfg.f2)}</div>
      <div class="inl"><div><label>Medicamentos</label><input id="ib2m" inputmode="decimal" value="${n(r.r2_med)}" placeholder="0,00"></div>
      <div><label>Perfumería</label><input id="ib2p" inputmode="decimal" value="${n(r.r2_perf)}" placeholder="0,00"></div></div></div>
    <div class="ib-ctl"><div class="ib-t">Control interno <small>(no sale en la hoja)</small></div>
      <div class="inl"><div><label>% Medicamentos</label><input id="ibPm" inputmode="decimal" value="${String(r.pct_med).replace('.', ',')}"></div>
      <div><label>% Perfumería</label><input id="ibPp" inputmode="decimal" value="${String(r.pct_perf).replace('.', ',')}"></div></div>
      <div id="ibCalc"></div></div>
    <div class="inl"><div><label>Lo que pagaste</label><input id="ibPag" inputmode="decimal" value="${n(r.pagado)}" placeholder="0,00"></div>
      <div><label>Fecha del pago</label><input type="date" id="ibPf" value="${r.pago_fecha || ''}"></div></div>
    <label>Comprobante de la transferencia</label><div id="ibCmp"></div>
    <label>Notas</label><input id="ibNo" value="${esc(r.notas || '')}" maxlength="300">`,
    `<button class="btn" data-cerrar>Cerrar</button><button class="btn" id="ibPdf">${ico('print')} PDF A5</button><button class="btn pri" id="ibOk">${ico('check')} Guardar</button>`, 'xl', 'recibo');
  const vals = () => ({ periodo: $('#ibP', m).value, r1_med: aNum($('#ib1m', m).value), r1_perf: aNum($('#ib1p', m).value), r2_med: aNum($('#ib2m', m).value), r2_perf: aNum($('#ib2p', m).value),
    pct_med: $('#ibPm', m).value, pct_perf: $('#ibPp', m).value, pagado: aNum($('#ibPag', m).value), pago_fecha: $('#ibPf', m).value, notas: $('#ibNo', m).value });
  const calc = () => {
    const v = vals(), pm = aNum(v.pct_med), pp = aNum(v.pct_perf), im = (t, p) => t * p / 100;
    const a = im(v.r1_med, pm) + im(v.r1_perf, pp), b = im(v.r2_med, pm) + im(v.r2_perf, pp);
    $('#ibCalc', m).innerHTML = `<div class="ib-res"><span>${esc(cfg.f1)}</span><b>${money(a)}</b></div><div class="ib-res"><span>${esc(cfg.f2)}</span><b>${money(b)}</b></div>
      <div class="ib-res tot"><span>Total a pagar</span><b>${money(a + b)}</b></div>`;
    return Math.round((a + b) * 100) / 100;
  };
  const pintarCmp = () => {
    $('#ibCmp', m).innerHTML = r.archivo
      ? `<div class="ib-cmp">${/\.pdf$/i.test(r.archivo) ? `<span class="pill gris">PDF</span>` : `<img src="/comprobante/${encodeURIComponent(r.archivo)}?t=1" alt="">`}
          <span class="sp">${esc(r.archivo_nombre || 'comprobante')}</span><button class="btn chico" id="ibVer">Ver</button><button class="btn chico" id="ibQui">Quitar</button></div>`
      : `<label class="btn" style="display:inline-flex;gap:6px;cursor:pointer">${ico('plus')} Agregar foto o PDF<input type="file" id="ibF" accept="image/*,application/pdf" hidden></label>
         <div class="ayuda">Queda guardado acá para tu control (no sale en la hoja A5).</div>`;
    const f = $('#ibF', m);
    if (f) f.onchange = async () => {
      if (!f.files[0]) return;
      try { if (r.nuevo) await guardar(true);
        const fd = new FormData(); fd.append('periodo', r.periodo); fd.append('archivo', f.files[0]);
        const x = await fetch('/api/iibb/comprobante', { method: 'POST', body: fd }); const j = await x.json(); if (!x.ok) throw new Error(j.error);
        r = await api('/api/iibb/' + r.periodo); pintarCmp(); toast('Comprobante agregado'); luego && luego(); } catch (e) { fallo(e); }
    };
    if ($('#ibVer', m)) { $('#ibVer', m).onclick = () => abrirComprobante(r.archivo);
      $('#ibQui', m).onclick = async () => { if (!await confirmar('¿Quitar el comprobante de este mes?', 'Quitar')) return;
        await api(`/api/iibb/${r.periodo}/comprobante`, undefined, 'DELETE'); r = await api('/api/iibb/' + r.periodo); pintarCmp(); luego && luego(); }; }
  };
  const guardar = async silencio => {
    const v = vals();
    if (!v.periodo) throw new Error('Elegí el mes');
    if (v.periodo !== r.periodo && !r.nuevo) {
      const ya = await api('/api/iibb/' + v.periodo); if (!ya.nuevo) throw new Error('Ese mes ya está cargado: abrilo desde la lista');
    }
    r = await api('/api/iibb', v);
    if (!silencio) toast('Guardado · ' + nombreMesP(r.periodo));
    luego && luego();
    return r;
  };
  ['#ib1m', '#ib1p', '#ib2m', '#ib2p', '#ibPm', '#ibPp'].forEach(s => $(s, m).addEventListener('input', calc));
  $('#ibPag', m).addEventListener('focus', e => { if (!aNum(e.target.value)) e.target.value = n(Math.round(calc() * 100) / 100); });
  $('#ibOk', m).onclick = async () => { try { await guardar(); m.cerrar(); } catch (e) { fallo(e); } };
  $('#ibPdf', m).onclick = async () => {
    try { await guardar(true); const b = await pdfIibb(r, cfg);
      await descargarArchivo(b, `Ingresos brutos ${nombreMesP(r.periodo)}.pdf`, `Ingresos brutos ${nombreMesP(r.periodo)} - ${cfg.razon}`); } catch (e) { fallo(e); }
  };
  calc(); pintarCmp();
}

/* ---------------------------------------------------------------- la hoja A5 en PDF (sin librerías) */
async function jpgDelComprobante(archivo) {
  const b = await SRV.comprobante(archivo); if (!b) return null;
  let cv;
  if (/\.pdf$/i.test(archivo)) {
    const doc = await (await cargarPdfJs()).getDocument({ data: new Uint8Array(await b.arrayBuffer()) }).promise;
    const pg = await doc.getPage(1), vp = pg.getViewport({ scale: 2 });
    cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height;
    const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height);
    await pg.render({ canvasContext: x, viewport: vp }).promise;
    // se recorta el blanco de abajo y de los costados (los comprobantes del banco suelen ocupar media hoja)
    cv = recortarBlanco(cv);
  } else {
    const bmp = await createImageBitmap(b);
    cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height; cv.getContext('2d').drawImage(bmp, 0, 0);
  }
  const jb = await new Promise(ok => cv.toBlob(ok, 'image/jpeg', 0.9));
  return { bytes: new Uint8Array(await jb.arrayBuffer()), w: cv.width, h: cv.height };
}
function recortarBlanco(cv) {
  const x = cv.getContext('2d'), { width: W, height: H } = cv, d = x.getImageData(0, 0, W, H).data;
  let t = H, bo = 0, l = W, ri = 0;
  for (let y = 0; y < H; y += 2) for (let i = 0; i < W; i += 2) { const k = (y * W + i) * 4; if (d[k] < 235 || d[k + 1] < 235 || d[k + 2] < 235) { if (y < t) t = y; if (y > bo) bo = y; if (i < l) l = i; if (i > ri) ri = i; } }
  if (bo <= t) return cv;
  const m = 16; t = Math.max(0, t - m); l = Math.max(0, l - m); bo = Math.min(H, bo + m); ri = Math.min(W, ri + m);
  const c2 = document.createElement('canvas'); c2.width = ri - l; c2.height = bo - t;
  c2.getContext('2d').drawImage(cv, l, t, ri - l, bo - t, 0, 0, ri - l, bo - t);
  return c2;
}
const _pdfTxt = s => {        // texto para el PDF: Helvetica WinAnsi (ñ y tildes andan), con ( ) \ escapados
  let o = '';
  for (const ch of String(s)) { const c = ch.charCodeAt(0); const b = c < 256 ? c : 63; const t = String.fromCharCode(b); o += (t === '(' || t === ')' || t === '\\') ? '\\' + t : t; }
  return o;
};
async function pdfIibb(r, cfg) {
  const W = 419.53, H = 595.28, M = 28;                 // A5 en puntos
  const ops = [], c = (...a) => ops.push(a.join(' '));
  const y = top => (H - top).toFixed(2);
  const rect = (x, top, w, h, fill, stroke) => { if (fill) c(fill, 'rg'); if (stroke) c(stroke, 'RG', '0.6 w'); c(x.toFixed(2), (H - top - h).toFixed(2), w.toFixed(2), h.toFixed(2), 're', fill && stroke ? 'B' : fill ? 'f' : 'S'); };
  const txt = (x, top, s, tam, neg, color, der) => {
    const t = _pdfTxt(s), ancho = der ? anchoTxt(s, tam, neg) : 0;
    c('BT', neg ? '/F2' : '/F1', tam, 'Tf', color || '0 0 0', 'rg', (x - ancho).toFixed(2), y(top), 'Td', `(${t})`, 'Tj', 'ET');
  };
  const azul = '0.122 0.220 0.392', gris = '0.45 0.45 0.45', borde = '0.55 0.55 0.55';
  txt(M, 44, cfg.razon || '', 17, true);
  txt(M, 60, 'AÑO ' + r.periodo.slice(0, 4), 10, true, gris);
  txt(M, 84, MESES[+r.periodo.slice(5, 7) - 1].toUpperCase(), 11, true);
  const tw = W - 2 * M, c1 = tw * 0.58, rh = 17;
  let top = 92;
  for (const [nom, med, perf] of [[cfg.f1, r.r1_med, r.r1_perf], [cfg.f2, r.r2_med, r.r2_perf]]) {
    rect(M, top, tw, rh, azul); txt(M + 5, top + 12, nom.toUpperCase(), 9.5, true, '1 1 1'); txt(M + tw - 5, top + 12, 'TOTAL', 9.5, true, '1 1 1', true);
    top += rh;
    for (const [rub, v] of [['MEDICAMENTOS', med], ['PERFUMERIA', perf]]) {
      rect(M, top, c1, rh, null, borde); rect(M + c1, top, tw - c1, rh, null, borde);
      txt(M + 5, top + 12, rub, 9.5); txt(M + tw - 5, top + 12, pesosAR(v), 9.5, false, null, true);
      top += rh;
    }
    top += 6;
  }
  // (22/12) el comprobante NO va en la hoja: queda guardado en la app para tu control
  return armarPdf(W, H, ops.join('\n'), null);
}
/* ancho aproximado del texto en Helvetica (para alinear a la derecha los importes) */
function anchoTxt(s, tam, neg) {
  const n = { '0': 556, '1': 556, '2': 556, '3': 556, '4': 556, '5': 556, '6': 556, '7': 556, '8': 556, '9': 556, '.': 278, ',': 278, '$': 556, ' ': 278, 'T': 611, 'O': 778, 'A': 667, 'L': 556 };
  let w = 0; for (const ch of String(s)) w += n[ch] || (neg ? 722 : 667);
  return w * tam / 1000;
}
function armarPdf(W, H, contenido, img) {
  const enc = new TextEncoder(), partes = [], offs = [];
  let largo = 0;
  const add = x => { const b = typeof x === 'string' ? Uint8Array.from(x, ch => ch.charCodeAt(0) & 255) : x; partes.push(b); largo += b.length; };
  const obj = (n, cuerpo, stream) => { offs[n] = largo; add(`${n} 0 obj\n${cuerpo}\n`); if (stream) { add('stream\n'); add(stream); add('\nendstream\n'); } add('endobj\n'); };
  add('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents 7 0 R /Resources << /Font << /F1 4 0 R /F2 5 0 R >>${img ? ' /XObject << /Im1 6 0 R >>' : ''} >> >>`);
  obj(4, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  obj(5, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  if (img) obj(6, `<< /Type /XObject /Subtype /Image /Width ${img.w} /Height ${img.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.bytes.length} >>`, img.bytes);
  else obj(6, '<< >>');
  const cont = Uint8Array.from(contenido, ch => ch.charCodeAt(0) & 255);
  obj(7, `<< /Length ${cont.length} >>`, cont);
  const xref = largo;
  add(`xref\n0 8\n0000000000 65535 f \n${offs.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size 8 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  void enc;
  return new Blob(partes, { type: 'application/pdf' });
}
