/* Pagos Farmacia en el celular: el mismo "servidor" del programa de la PC, pero corriendo adentro del navegador.
   La base es SQLite (igual que en la PC, así se puede pasar de una a otra) y se guarda en el celular (IndexedDB).
   Los comprobantes (fotos y PDF) se guardan aparte, en el celular. */
'use strict';

const SRV = (() => {
  const MARCA = 'RoFac', VERSION = '1.0';
  const TIPOS = ['PROVEEDOR', 'GASTO', 'SUELDO'];
  const MEDIOS = { TRANSFERENCIA: 'Transferencia', DEPOSITO: 'Depósito', EFECTIVO: 'Efectivo', CHEQUE: 'Cheque', ECHEQ: 'eCheq', DEBITO: 'Débito automático', TARJETA: 'Tarjeta', OTRO: 'Otro' };
  const DEFAULT_CONFIG = {
    nombre_negocio: 'Farmacia Roma',
    categorias_gasto: 'Alquiler farmacia,Internet y teléfono,Luz,Agua,Gas,Sistema Plex,Impuestos,Monotributos y autónomos,Sueldos y comisiones,Contador,Seguro,Limpieza,Equipamiento y mantenimiento,Obra y construcción,Compras a proveedores,Otros,Alquiler casa,Tarjetas,Salud,Vehículos,Comidas,Super y casa,Educación,Mascotas,Personales',
    categorias_personales: 'Alquiler casa,Tarjetas,Salud,Vehículos,Comidas,Super y casa,Educación,Mascotas,Personales',
    razon_social: 'ROMA AP SRL', cuit: '33-71797264-9', direccion: 'Av. Juan Manuel de Rosas esq. Libertad', localidad: 'Villa Berthet, Chaco', telefono_farmacia: '', email_farmacia: '',
    saldo_banco: '', saldo_banco_fecha: '', drive_client_id: '', drive_cada: '7',
    dias_aviso_acreditar: '5', sueldo_valor_dia: '24000', sueldo_dias: '7', sueldo_cena: '12000', celular: '0', turnos_confirmado_hasta: '2027-12-31',
    iibb_razon: 'ROMA AP SRL', iibb_f1: 'ROMA 1', iibb_f2: 'ROMA 2', iibb_pct_med: '0,5', iibb_pct_perf: '1',
  };
  const PROVEEDORES_INICIALES = ['Droguería del Sud', 'Cofaral', 'Monroe Americana'];
  /* rotación de turnos (cada 8 días se repite), empieza el 1/11/2026 con Cristal */
  const TURNOS_INICIALES = [['cristal', 'Cristal', 'Cristal', 0], ['sanjose', 'San José', 'S. José', 0], ['villaberthet', 'Villa Berthet', 'V. Berthet', 0], ['roma2', 'Roma II', 'Roma II', 1],
    ['sanmartin', 'San Martín', 'S. Martín', 0], ['roma', 'Roma', 'Roma', 1], ['delcarmen', 'Del Carmen', 'D. Carmen', 0], ['charytonow', 'Charytonow', 'Charyt.', 0]];
  const SCHEMA = `
CREATE TABLE IF NOT EXISTS config (clave TEXT PRIMARY KEY, valor TEXT);
CREATE TABLE IF NOT EXISTS cuentas (id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT NOT NULL, tipo TEXT DEFAULT 'BANCO', notas TEXT DEFAULT '', activo INTEGER DEFAULT 1, orden INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS proveedores (id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT NOT NULL, cuit TEXT DEFAULT '', telefono TEXT DEFAULT '', email TEXT DEFAULT '',
  contacto TEXT DEFAULT '', cbu TEXT DEFAULT '', notas TEXT DEFAULT '', dias_pago INTEGER DEFAULT 7, principal INTEGER DEFAULT 0, activo INTEGER DEFAULT 1, creado TEXT);
CREATE TABLE IF NOT EXISTS resumenes (id INTEGER PRIMARY KEY AUTOINCREMENT, proveedor_id INTEGER NOT NULL REFERENCES proveedores(id), fecha TEXT NOT NULL,
  vencimiento TEXT DEFAULT '', numero TEXT DEFAULT '', importe REAL NOT NULL, notas TEXT DEFAULT '', estado TEXT DEFAULT 'ACTIVO', creado TEXT);
CREATE INDEX IF NOT EXISTS idx_res ON resumenes(proveedor_id, vencimiento);
CREATE TABLE IF NOT EXISTS empleados (id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT NOT NULL, cuil TEXT DEFAULT '', cbu TEXT DEFAULT '', telefono TEXT DEFAULT '',
  sueldo REAL DEFAULT 0, notas TEXT DEFAULT '', activo INTEGER DEFAULT 1);
CREATE TABLE IF NOT EXISTS pagos (id INTEGER PRIMARY KEY AUTOINCREMENT, tipo TEXT NOT NULL, fecha TEXT NOT NULL, importe REAL NOT NULL, medio TEXT DEFAULT 'TRANSFERENCIA',
  cuenta_id INTEGER REFERENCES cuentas(id), proveedor_id INTEGER REFERENCES proveedores(id), categoria TEXT DEFAULT '', empleado_id INTEGER REFERENCES empleados(id),
  periodo TEXT DEFAULT '', concepto TEXT DEFAULT '', operacion TEXT DEFAULT '', notas TEXT DEFAULT '', acreditado INTEGER DEFAULT 0, acreditado_fecha TEXT DEFAULT '',
  estado TEXT DEFAULT 'ACTIVO', anulado_motivo TEXT DEFAULT '', creado TEXT, modificado TEXT DEFAULT '');
CREATE INDEX IF NOT EXISTS idx_pag ON pagos(tipo, fecha);
CREATE INDEX IF NOT EXISTS idx_pag_prov ON pagos(proveedor_id, fecha);
CREATE TABLE IF NOT EXISTS adjuntos (id INTEGER PRIMARY KEY AUTOINCREMENT, pago_id INTEGER, resumen_id INTEGER, archivo TEXT NOT NULL, nombre TEXT DEFAULT '',
  tipo TEXT DEFAULT '', tam INTEGER DEFAULT 0, creado TEXT);
CREATE INDEX IF NOT EXISTS idx_adj ON adjuntos(pago_id);
CREATE TABLE IF NOT EXISTS sueldo_semanas (id INTEGER PRIMARY KEY AUTOINCREMENT, empleado_id INTEGER NOT NULL REFERENCES empleados(id), viernes TEXT NOT NULL,
  dias REAL DEFAULT 0, valor_dia REAL DEFAULT 0, turnos REAL DEFAULT 0, cena REAL DEFAULT 0, extra REAL DEFAULT 0, extra_detalle TEXT DEFAULT '',
  total REAL DEFAULT 0, notas TEXT DEFAULT '', creado TEXT, modificado TEXT DEFAULT '', UNIQUE(empleado_id, viernes));
CREATE TABLE IF NOT EXISTS actividad (id INTEGER PRIMARY KEY AUTOINCREMENT, fecha TEXT NOT NULL, accion TEXT NOT NULL, detalle TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS turno_farmacias (id TEXT PRIMARY KEY, nombre TEXT NOT NULL, corto TEXT DEFAULT '', nuestra INTEGER DEFAULT 0, orden INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS turno_listados (desde TEXT PRIMARY KEY, orden TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS turno_cambios (fecha TEXT PRIMARY KEY, farmacia TEXT NOT NULL, nota TEXT DEFAULT '', par TEXT DEFAULT '', creado TEXT);
CREATE TABLE IF NOT EXISTS vacaciones (id INTEGER PRIMARY KEY AUTOINCREMENT, empleado_id INTEGER NOT NULL REFERENCES empleados(id), desde TEXT NOT NULL, hasta TEXT NOT NULL,
  dias INTEGER NOT NULL, anio INTEGER NOT NULL, adelanto INTEGER DEFAULT 0, notas TEXT DEFAULT '', estado TEXT DEFAULT 'ACTIVO', creado TEXT);
CREATE INDEX IF NOT EXISTS idx_vac ON vacaciones(empleado_id, anio);
CREATE TABLE IF NOT EXISTS eventos (id INTEGER PRIMARY KEY AUTOINCREMENT, fecha TEXT NOT NULL, hora TEXT DEFAULT '', tipo TEXT DEFAULT 'recordar', titulo TEXT NOT NULL,
  nota TEXT DEFAULT '', anual INTEGER DEFAULT 0, creado TEXT);
CREATE INDEX IF NOT EXISTS idx_eventos ON eventos(fecha);
CREATE TABLE IF NOT EXISTS cheques (id INTEGER PRIMARY KEY AUTOINCREMENT, tipo TEXT DEFAULT 'FISICO', numero TEXT DEFAULT '', cuenta_id INTEGER REFERENCES cuentas(id),
  proveedor_id INTEGER REFERENCES proveedores(id), a_quien TEXT DEFAULT '', importe REAL NOT NULL, emision TEXT NOT NULL, fecha_pago TEXT NOT NULL,
  estado TEXT DEFAULT 'PENDIENTE', debitado_fecha TEXT DEFAULT '', pago_id INTEGER REFERENCES pagos(id), notas TEXT DEFAULT '', anulado_motivo TEXT DEFAULT '', creado TEXT);
CREATE INDEX IF NOT EXISTS idx_cheques ON cheques(estado, fecha_pago);
CREATE TABLE IF NOT EXISTS iibb_meses (periodo TEXT PRIMARY KEY, r1_med REAL DEFAULT 0, r1_perf REAL DEFAULT 0, r2_med REAL DEFAULT 0, r2_perf REAL DEFAULT 0,
  pct_med REAL DEFAULT 0.5, pct_perf REAL DEFAULT 1, pagado REAL DEFAULT 0, pago_fecha TEXT DEFAULT '', archivo TEXT DEFAULT '', archivo_nombre TEXT DEFAULT '',
  notas TEXT DEFAULT '', creado TEXT, actualizado TEXT);;
CREATE TABLE IF NOT EXISTS gastos_fijos (id INTEGER PRIMARY KEY AUTOINCREMENT, nombre TEXT NOT NULL, categoria TEXT DEFAULT '', importe REAL DEFAULT 0, dia INTEGER DEFAULT 1,
  cada INTEGER DEFAULT 1, desde TEXT DEFAULT '', hasta TEXT DEFAULT '', cuenta_id INTEGER REFERENCES cuentas(id), medio TEXT DEFAULT 'TRANSFERENCIA', variable INTEGER DEFAULT 0,
  notas TEXT DEFAULT '', activo INTEGER DEFAULT 1, creado TEXT);
CREATE TABLE IF NOT EXISTS gastos_fijos_salteados (fijo_id INTEGER NOT NULL, periodo TEXT NOT NULL, PRIMARY KEY (fijo_id, periodo));`;
  const MIGRACIONES = {
    empleados: [['valor_dia', 'REAL DEFAULT 0'], ['dias_semana', 'REAL DEFAULT 7'], ['cena', 'REAL DEFAULT 0'], ['saldo_inicial', 'REAL DEFAULT 0'], ['cuenta_desde', "TEXT DEFAULT ''"],
      ['vac_dias', 'INTEGER DEFAULT 14'], ['ingreso', "TEXT DEFAULT ''"]],
    pagos: [['adelanto', 'INTEGER DEFAULT 0'], ['fijo_id', 'INTEGER'], ['fijo_periodo', "TEXT DEFAULT ''"], ['subcuenta', "TEXT DEFAULT ''"]],
    proveedores: [['subcuentas', "TEXT DEFAULT ''"]],       // SALDOS SEPARADOS (ej. Cofaral: Roma 1 y Roma 2): JSON [{nombre, clave}]
    resumenes: [['subcuenta', "TEXT DEFAULT ''"]],
  };

  class ErrorNegocio extends Error {}
  const E = m => { throw new ErrorNegocio(m); };

  /* ------------------------------------------------ guardado en el celular (IndexedDB) */
  let IDB = null, SQL = null, DB = null;
  const idbAbrir = () => new Promise((ok, mal) => {
    const r = indexedDB.open('rofac_pagos', 1);
    r.onupgradeneeded = () => { const d = r.result; for (const t of ['base', 'archivos', 'copias', 'compartidos']) if (!d.objectStoreNames.contains(t)) d.createObjectStore(t); };
    r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error);
  });
  const idb = (store, modo, f) => new Promise((ok, mal) => {
    const tx = IDB.transaction(store, modo), s = tx.objectStore(store); let res;
    const q = f(s); if (q) q.onsuccess = () => { res = q.result; };
    tx.oncomplete = () => ok(res); tx.onerror = () => mal(tx.error); tx.onabort = () => mal(tx.error || new Error('No se pudo guardar en el celular'));
  });
  const idbGet = (st, k) => idb(st, 'readonly', s => s.get(k));
  const idbPut = (st, k, v) => idb(st, 'readwrite', s => s.put(v, k));
  const idbDel = (st, k) => idb(st, 'readwrite', s => s.delete(k));
  const idbKeys = st => idb(st, 'readonly', s => s.getAllKeys());

  let guardando = Promise.resolve();
  function guardarBase() {   // en orden, una escritura después de la otra
    const datos = DB.export();
    guardando = guardando.then(() => idbPut('base', 'pagos.db', datos)).catch(e => { console.error(e); alert('No se pudo guardar en el celular: ' + e.message); });
    return guardando;
  }

  /* ------------------------------------------------ SQL */
  const lim = v => v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v;
  function q(sql, par = []) {
    const st = DB.prepare(sql); st.bind(par.map(lim)); const out = [];
    while (st.step()) out.push(st.getAsObject());
    st.free(); return out;
  }
  const q1 = (sql, par) => q(sql, par)[0] || null;
  const val = (sql, par) => { const r = q1(sql, par); return r ? Object.values(r)[0] : null; };
  function run(sql, par = []) { DB.run(sql, par.map(lim)); return val('SELECT last_insert_rowid()'); }

  /* ------------------------------------------------ utilidades (iguales a las del programa de la PC) */
  const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const hoy = () => iso(new Date());
  const ahora = () => { const d = new Date(); return iso(d) + ' ' + d.toTimeString().slice(0, 8); };
  const masDias = (f, n) => { const d = new Date(f.slice(0, 10) + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
  const entreDias = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 86400000);
  const r2 = x => Math.round((Number(x || 0) + 0.0000001) * 100) / 100;
  const sum = (l, f) => l.reduce((s, x) => s + (f ? f(x) : x), 0);
  function num(v) {
    if (v === null || v === undefined || v === '') return 0;
    if (typeof v === 'boolean') return v ? 1 : 0;
    if (typeof v === 'number') return v;
    let s = String(v).trim().replace(/[$  ]/g, '');
    if (!s) return 0;
    const neg = s.startsWith('-'); s = s.replace(/^[+-]+/, '');
    if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if (s.includes(',')) s = (s.match(/,/g).length === 1) ? s.replace(',', '.') : s.replace(/,/g, '');
    else if (s.includes('.') && /^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    else if (s.includes('.') && !/^\d+\.\d{1,2}$/.test(s)) s = s.replace(/\./g, '');
    if (!/^\d*\.?\d*$/.test(s) || s === '' || s === '.') E('Importe inválido: ' + v);
    const x = parseFloat(s);
    if (!isFinite(x)) E('Importe inválido: ' + v);
    return neg ? -x : x;
  }
  const importe = (v, campo = 'importe') => { const x = r2(num(v)); if (x <= 0) E('Escribí el ' + campo); return x; };
  const fechaOk = (v, campo = 'fecha') => { const s = String(v || '').slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(new Date(s + 'T12:00:00')) || iso(new Date(s + 'T12:00:00')) !== s) E('Falta o es inválida la ' + campo); return s; };
  const txt = (v, largo = 200) => String(v ?? '').split(/\s+/).filter(Boolean).join(' ').slice(0, largo);
  const moneyTxt = n => '$ ' + Number(n || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const dmy = s => s && s.length >= 10 ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : (s || '');
  const fg = x => String(+Number(x).toPrecision(12)).replace('.', ',');   // como "%g" de Python, con coma
  const anotar = (accion, detalle = '') => { try { run('INSERT INTO actividad(fecha, accion, detalle) VALUES (?,?,?)', [ahora(), accion, String(detalle || '').slice(0, 300)]); } catch (e) { /* */ } };
  const getConfig = () => Object.fromEntries(q('SELECT clave, valor FROM config').map(r => [r.clave, r.valor]));
  const _f = v => { const x = parseFloat(String(v || 0).replace(/\./g, '').replace(',', '.')); return isNaN(x) ? 0 : x; };

  /* ------------------------------------------------ abrir / crear la base */
  function initDb() {
    DB.exec('PRAGMA foreign_keys = ON;');
    DB.exec(SCHEMA);
    for (const [t, cols] of Object.entries(MIGRACIONES)) {
      const ex = q(`PRAGMA table_info(${t})`).map(c => c.name);
      for (const [c, tipo] of cols) if (!ex.includes(c)) DB.exec(`ALTER TABLE ${t} ADD COLUMN ${c} ${tipo}`);
    }
    run("UPDATE config SET valor = ? WHERE clave = 'categorias_gasto' AND valor = 'Alquiler,Internet,Luz,Agua,Gas,Teléfono,Impuestos,Contador,Limpieza,Mantenimiento,Seguro,Personales,Otros' AND NOT EXISTS (SELECT 1 FROM pagos WHERE tipo = 'GASTO')", [DEFAULT_CONFIG.categorias_gasto]);
    const yaTenia = !!q1("SELECT 1 FROM config WHERE clave = 'categorias_gasto'") && !q1("SELECT 1 FROM config WHERE clave = 'categorias_personales'");
    for (const [k, v] of Object.entries(DEFAULT_CONFIG)) run('INSERT OR IGNORE INTO config(clave, valor) VALUES (?, ?)', [k, v]);
    if (yaTenia) {     // venía de antes con su propia lista: las personales se marcan con "Ordenar mis gastos"
      const prop = String(getConfig().categorias_gasto || '').split(',').map(s => s.trim()).filter(s => /^personal/i.test(s));
      run("UPDATE config SET valor = ? WHERE clave = 'categorias_personales'", [prop.join(',')]);
    }
    const cfg = getConfig();
    run("UPDATE empleados SET cuenta_desde = ? WHERE COALESCE(cuenta_desde,'') = ''", [sabadoDe(hoy())]);
    run('UPDATE empleados SET valor_dia = ?, cena = ? WHERE COALESCE(valor_dia,0) = 0', [_f(cfg.sueldo_valor_dia), _f(cfg.sueldo_cena)]);
    if (!q1("SELECT 1 FROM config WHERE clave = 'iniciales'")) {
      if (!q1('SELECT 1 FROM proveedores')) for (const n of PROVEEDORES_INICIALES) run('INSERT INTO proveedores(nombre, principal, creado) VALUES (?, 1, ?)', [n, ahora()]);
      if (!q1('SELECT 1 FROM cuentas')) run("INSERT INTO cuentas(nombre, tipo, orden) VALUES ('Efectivo', 'EFECTIVO', 0)");
      run("INSERT INTO config(clave, valor) VALUES ('iniciales', '1')");
    }
    if (!q1("SELECT 1 FROM config WHERE clave = 'turnos_iniciales'")) {     // el listado de turnos de las farmacias (noviembre y diciembre 2026)
      if (!q1('SELECT 1 FROM turno_farmacias')) {
        TURNOS_INICIALES.forEach(([id, nombre, corto, nuestra], i) => run('INSERT INTO turno_farmacias(id, nombre, corto, nuestra, orden) VALUES (?,?,?,?,?)', [id, nombre, corto, nuestra, i]));
        run('INSERT OR IGNORE INTO turno_listados(desde, orden) VALUES (?, ?)', ['2026-11-01', JSON.stringify(TURNOS_INICIALES.map(x => x[0]))]);
      }
      run("INSERT INTO config(clave, valor) VALUES ('turnos_iniciales', '1')");
    }
    if (!q1("SELECT 1 FROM config WHERE clave = 'iibb_iniciales'")) {     // (22/12/2026) los meses que Rodrigo tenía en el Excel FACTURACION_IIBB; no pisa si ya cargó el mes
      for (const [per, a, b, c2, d2] of [['2026-09', 48580902.78, 15356347.24, 20000000, 4000000], ['2026-10', 48710580.46, 16000000, 20000000, 5334616.06],
        ['2026-11', 25018602.08, 10000000, 20000000, 3657566.01]])
        run('INSERT OR IGNORE INTO iibb_meses(periodo, r1_med, r1_perf, r2_med, r2_perf, pct_med, pct_perf, creado, actualizado) VALUES (?,?,?,?,?,0.5,1,?,?)', [per, a, b, c2, d2, ahora(), ahora()]);
      run("INSERT INTO config(clave, valor) VALUES ('iibb_iniciales', '1')");
    }
    if (!q1("SELECT 1 FROM config WHERE clave = 'turnos_2027'")) {     // listado 2027 confirmado (13/11/2026): si seguía con la fecha original, pasa al 31/12/2027
      run("UPDATE config SET valor = '2027-12-31' WHERE clave = 'turnos_confirmado_hasta' AND valor = '2026-12-31'");
      run("INSERT INTO config(clave, valor) VALUES ('turnos_2027', '1')");
    }
  }
  async function abrir() {
    IDB = await idbAbrir();
    SQL = SQL || await initSqlJs({ locateFile: f => 'lib/' + f });
    const datos = await idbGet('base', 'pagos.db');
    DB = datos ? new SQL.Database(datos) : new SQL.Database();
    initDb();
    await guardarBase();
  }
  /* una base nueva (la que vino de la PC o de una copia): se revisa antes de reemplazar */
  function probarBase(bytes) {
    let d;
    try { d = new SQL.Database(bytes); d.exec('SELECT COUNT(*) FROM pagos; SELECT COUNT(*) FROM proveedores;'); }
    catch (e) { try { d && d.close(); } catch (x) { /* */ } E('Ese archivo no es una base de Pagos Farmacia'); }
    const n = d.exec('SELECT (SELECT COUNT(*) FROM pagos), (SELECT COUNT(*) FROM proveedores), (SELECT COUNT(*) FROM adjuntos)')[0].values[0];
    d.close();
    return { pagos: n[0], proveedores: n[1], adjuntos: n[2] };
  }
  async function reemplazarBase(bytes, archivos) {
    probarBase(bytes);
    await copiaDiaria(true);
    if (archivos) {
      await idb('archivos', 'readwrite', s => s.clear());
      for (const [k, v] of Object.entries(archivos)) await idbPut('archivos', k, v);
    }
    DB.close();
    DB = new SQL.Database(bytes);
    initDb();
    await guardarBase();
  }

  /* ------------------------------------------------ cuentas */
  const R = {};
  const ruta = (metodo, patron, f) => { (R[metodo] = R[metodo] || []).push([new RegExp('^' + patron.replace(/<int>/g, '(\\d+)').replace(/<str>/g, '([^/]+)') + '$'), f]); };

  ruta('GET', '/api/me', () => ({ nombre: getConfig().nombre_negocio || '', rol: 'ADMIN', permisos: [], cfg: getConfig(), medios: MEDIOS, marca: MARCA, version: VERSION }));
  ruta('GET', '/api/config', () => { const c = Object.fromEntries(Object.entries(getConfig()).filter(([k]) => !k.startsWith('_'))); return c; });
  ruta('POST', '/api/config', d => {
    for (let [k, v] of Object.entries(d)) if (k in DEFAULT_CONFIG) {
      if (['sueldo_valor_dia', 'sueldo_dias', 'sueldo_cena'].includes(k)) v = String(+r2(num(v)));
      if (k === 'saldo_banco') continue;      // se cambia desde "Qué hay que pagar"
      run('INSERT OR REPLACE INTO config(clave, valor) VALUES (?, ?)', [k, String(v).trim()]);
    }
    return { ok: true };
  });
  ruta('GET', '/api/cuentas', () => q("SELECT c.*, (SELECT COUNT(*) FROM pagos p WHERE p.cuenta_id = c.id AND p.estado = 'ACTIVO') AS pagos FROM cuentas c ORDER BY c.activo DESC, c.orden, c.nombre COLLATE NOCASE"));
  ruta('POST', '/api/cuentas', d => {
    const nombre = txt(d.nombre, 60); if (!nombre) E('Escribí el nombre (ej. Banco Nación, Galicia, Suegro)');
    const tipo = ['BANCO', 'EFECTIVO', 'TERCERO'].includes(d.tipo) ? d.tipo : 'BANCO';
    let cid;
    if (d.id) { cid = +d.id; run('UPDATE cuentas SET nombre=?, tipo=?, notas=?, activo=? WHERE id=?', [nombre, tipo, txt(d.notas, 200), (d.activo ?? 1) ? 1 : 0, cid]); }
    else cid = run('INSERT INTO cuentas(nombre, tipo, notas, orden) VALUES (?,?,?,?)', [nombre, tipo, txt(d.notas, 200), (val('SELECT MAX(orden) FROM cuentas') || 0) + 1]);
    return { ok: true, id: cid };
  });

  /* ------------------------------------------------ proveedores, resúmenes y saldo */
  const hastaSemana = () => masDias(hoy(), 7);
  /* saldos separados de un proveedor (ej. Cofaral: "Roma 1" y "Roma 2"): [{nombre, clave}] */
  const subsDe = p => { try { const l = JSON.parse((p && p.subcuentas) || '[]'); return Array.isArray(l) ? l.filter(x => x && x.nombre) : []; } catch (e) { return []; } };
  function estadoProveedor(pid) {
    const prov = q1('SELECT * FROM proveedores WHERE id = ?', [pid]), subs = subsDe(prov);
    const res = q("SELECT * FROM resumenes WHERE proveedor_id = ? AND estado = 'ACTIVO' ORDER BY COALESCE(NULLIF(vencimiento,''), fecha), fecha, id", [pid]);
    const pag = q("SELECT * FROM pagos WHERE proveedor_id = ? AND tipo = 'PROVEEDOR' AND estado = 'ACTIVO' ORDER BY fecha, id", [pid]);
    const totalRes = r2(sum(res, x => x.importe)), totalPag = r2(sum(pag, x => x.importe)), h = hoy(), hs = hastaSemana();
    /* cada saldo se calcula por separado: los pagos de "Roma 1" sólo descuentan resúmenes de "Roma 1" */
    const nombres = subs.map(x => x.nombre);
    for (const x of [...res, ...pag]) { x.subcuenta = x.subcuenta || ''; if (!nombres.includes(x.subcuenta)) nombres.push(x.subcuenta); }
    const saldos = [];
    for (const n of nombres) {
      const rs = res.filter(x => x.subcuenta === n), ps = pag.filter(x => x.subcuenta === n);
      let disp = r2(sum(ps, x => x.importe));
      for (const x of rs) {
        x.pagado = r2(Math.min(x.importe, Math.max(0, disp))); disp = r2(disp - x.pagado);
        x.falta = r2(x.importe - x.pagado);
        x.estado_pago = x.falta < 0.01 ? 'PAGADO' : x.pagado > 0.009 ? 'PARCIAL' : 'PENDIENTE';
        x.vencido = !!(x.falta > 0.009 && x.vencimiento && x.vencimiento < h);
      }
      const pend = rs.filter(x => x.falta > 0.009), sa = ps.filter(x => !x.acreditado);
      if (subs.length) saldos.push({ nombre: n, facturado: r2(sum(rs, x => x.importe)), pagado: r2(sum(ps, x => x.importe)), saldo: r2(sum(rs, x => x.importe) - sum(ps, x => x.importe)),
        vence_semana: r2(sum(pend.filter(x => (x.vencimiento || x.fecha) <= hs), x => x.falta)), vencido: r2(sum(pend.filter(x => x.vencido), x => x.falta)),
        sin_acreditar: r2(sum(sa, x => x.importe)), sin_acreditar_n: sa.length, proximo: pend.map(x => x.vencimiento || x.fecha).sort()[0] || '' });
    }
    const sinAcr = pag.filter(x => !x.acreditado);
    return { resumenes: res, pagos: pag, facturado: totalRes, pagado: totalPag, saldo: r2(totalRes - totalPag), sin_acreditar: r2(sum(sinAcr, x => x.importe)),
      sin_acreditar_n: sinAcr.length, saldo_proveedor: r2(totalRes - totalPag + sum(sinAcr, x => x.importe)), saldos };
  }
  /* qué saldo corresponde: si el proveedor tiene saldos separados hay que elegir uno */
  function subcuentaOk(prov, v) {
    const subs = subsDe(prov); if (!subs.length) return '';
    const n = String(v || '').trim(), x = subs.find(s => s.nombre.toLowerCase() === n.toLowerCase());
    if (!x) E(`Elegí de qué saldo de ${prov.nombre} es: ${subs.map(s => s.nombre).join(' o ')}`);
    return x.nombre;
  }
  ruta('GET', '/api/proveedores', () => {
    const out = q('SELECT * FROM proveedores ORDER BY activo DESC, principal DESC, nombre COLLATE NOCASE'), hs = hastaSemana();
    for (const p of out) {
      const e = estadoProveedor(p.id);
      for (const k of ['saldo', 'facturado', 'pagado', 'sin_acreditar', 'sin_acreditar_n', 'saldo_proveedor', 'saldos']) p[k] = e[k];
      p.subs = subsDe(p);
      const pend = e.resumenes.filter(x => x.falta > 0.009);
      p.vence_semana = r2(sum(pend.filter(x => (x.vencimiento || x.fecha) <= hs), x => x.falta));
      p.vencido = r2(sum(pend.filter(x => x.vencido), x => x.falta));
      p.proximo = pend.map(x => x.vencimiento || x.fecha).sort()[0] || '';
      p.ultimo_pago = e.pagos.length ? e.pagos[e.pagos.length - 1].fecha : '';
    }
    return out;
  });
  ruta('POST', '/api/proveedores', d => {
    const nombre = txt(d.nombre, 80); if (!nombre) E('Escribí el nombre del proveedor');
    const par = [nombre, txt(d.cuit, 20), txt(d.telefono, 40), txt(d.email, 100), txt(d.contacto, 80), txt(d.cbu, 60), String(d.notas || '').trim().slice(0, 1000),
      Math.trunc(num(d.dias_pago || 7)) || 7, d.principal ? 1 : 0, (d.activo ?? 1) ? 1 : 0];
    if (q1('SELECT id FROM proveedores WHERE nombre = ? COLLATE NOCASE AND id != ?', [nombre, +d.id || 0])) E('Ya hay un proveedor que se llama ' + nombre);
    /* saldos separados: [{nombre, clave, antes}] — "antes" es el nombre que tenía (para renombrar lo ya cargado) */
    let subs = null;
    if (Array.isArray(d.subcuentas)) {
      subs = []; const vistos = new Set();
      for (const x of d.subcuentas) {
        const n = txt(x && x.nombre, 40); if (!n) continue;
        if (vistos.has(n.toLowerCase())) E('Hay dos saldos que se llaman ' + n); vistos.add(n.toLowerCase());
        subs.push({ nombre: n, clave: txt(x.clave, 60), antes: txt(x.antes, 40) });
      }
      if (subs.length === 1) E('Para separar el saldo hacen falta al menos dos (ej. Roma 1 y Roma 2). Si es uno solo, dejalo vacío.');
    }
    let pid;
    if (d.id) { pid = +d.id; run('UPDATE proveedores SET nombre=?, cuit=?, telefono=?, email=?, contacto=?, cbu=?, notas=?, dias_pago=?, principal=?, activo=? WHERE id=?', [...par, pid]); }
    else pid = run('INSERT INTO proveedores(nombre, cuit, telefono, email, contacto, cbu, notas, dias_pago, principal, activo, creado) VALUES (?,?,?,?,?,?,?,?,?,?,?)', [...par, ahora()]);
    if (subs) {
      const viejos = subsDe(q1('SELECT * FROM proveedores WHERE id = ?', [pid])).map(x => x.nombre);
      for (const x of subs) if (x.antes && x.antes !== x.nombre && viejos.includes(x.antes))       // cambió el nombre: lo cargado pasa al nombre nuevo
        for (const t of ['resumenes', 'pagos']) run(`UPDATE ${t} SET subcuenta = ? WHERE proveedor_id = ? AND subcuenta = ?`, [x.nombre, pid, x.antes]);
      const quedan = subs.map(x => x.nombre);
      for (const v of viejos) if (!quedan.includes(v) && !subs.some(x => x.antes === v)) {
        const usado = q1("SELECT (SELECT COUNT(*) FROM resumenes WHERE proveedor_id = ? AND subcuenta = ? AND estado = 'ACTIVO') + (SELECT COUNT(*) FROM pagos WHERE proveedor_id = ? AND subcuenta = ? AND estado = 'ACTIVO') AS n", [pid, v, pid, v]).n;
        if (usado) E(`No se puede sacar el saldo "${v}": tiene ${usado} resumen(es) o pago(s). Cambiale el nombre o pasalos a otro saldo primero.`);
      }
      if (subs.length && d.asignar_viejos) {      // lo cargado antes de separar va a uno de los saldos
        const a = subs.find(x => x.nombre === d.asignar_viejos); if (!a) E('Elegí a qué saldo va lo que ya estaba cargado');
        for (const t of ['resumenes', 'pagos']) run(`UPDATE ${t} SET subcuenta = ? WHERE proveedor_id = ? AND COALESCE(subcuenta, '') = ''`, [a.nombre, pid]);
      }
      if (!subs.length) {
        const usado = q1("SELECT COUNT(*) AS n FROM (SELECT id FROM resumenes WHERE proveedor_id = ? AND subcuenta != '' AND estado = 'ACTIVO' UNION ALL SELECT id FROM pagos WHERE proveedor_id = ? AND subcuenta != '' AND estado = 'ACTIVO')", [pid, pid]).n;
        if (usado && !d.juntar) return { confirmar: `${nombre} tiene ${usado} resumen(es) y pago(s) separados por saldo. ¿Los junto todos en un solo saldo?`, id: pid };
        for (const t of ['resumenes', 'pagos']) run(`UPDATE ${t} SET subcuenta = '' WHERE proveedor_id = ?`, [pid]);
      }
      run('UPDATE proveedores SET subcuentas = ? WHERE id = ?', [subs.length ? JSON.stringify(subs.map(x => ({ nombre: x.nombre, clave: x.clave }))) : '', pid]);
    }
    return { ok: true, id: pid };
  });
  ruta('GET', '/api/proveedores/<int>', (d, pid) => {
    let p = q1('SELECT * FROM proveedores WHERE id = ?', [+pid]); if (!p) throw Object.assign(new Error('No existe'), { status: 404 });
    const e = estadoProveedor(+pid); Object.assign(p, e); p.subs = subsDe(p);
    const adj = {};
    for (const a of q('SELECT a.* FROM adjuntos a LEFT JOIN pagos g ON g.id = a.pago_id LEFT JOIN resumenes r ON r.id = a.resumen_id WHERE g.proveedor_id = ? OR r.proveedor_id = ? ORDER BY a.id', [+pid, +pid])) {
      const k = a.pago_id ? 'P' + a.pago_id : 'R' + a.resumen_id; (adj[k] = adj[k] || []).push(a);
    }
    const cuentas = Object.fromEntries(q('SELECT id, nombre FROM cuentas').map(c => [c.id, c.nombre]));
    const movs = [...e.resumenes.map(x => ({ fecha: x.fecha, tipo: 'RESUMEN', id: x.id, debe: x.importe, haber: 0, x, adjuntos: adj['R' + x.id] || [] })),
      ...e.pagos.map(x => ({ fecha: x.fecha, tipo: 'PAGO', id: x.id, debe: 0, haber: x.importe, x: Object.assign({}, x, { cuenta: cuentas[x.cuenta_id] || '' }), adjuntos: adj['P' + x.id] || [] }))];
    movs.sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.tipo === 'RESUMEN' ? 0 : 1) - (b.tipo === 'RESUMEN' ? 0 : 1) || a.id - b.id);
    let s = 0; for (const m of movs) { s = r2(s + m.debe - m.haber); m.saldo = s; }
    p.movimientos = movs.reverse(); delete p.pagos;
    return p;
  });
  ruta('POST', '/api/resumenes', d => {
    const pid = +d.proveedor_id || 0, prov = q1('SELECT * FROM proveedores WHERE id = ?', [pid]); if (!prov) E('Elegí el proveedor');
    const f = fechaOk(d.fecha || hoy());
    const venc = d.vencimiento ? fechaOk(d.vencimiento, 'fecha de pago') : masDias(f, prov.dias_pago || 7);
    if (venc < f) E('La fecha de pago no puede ser antes del cierre');
    const par = [pid, f, venc, txt(d.numero, 40), importe(d.importe), String(d.notas || '').trim().slice(0, 500)];
    const sub = subcuentaOk(prov, d.subcuenta);
    let rid;
    if (d.id) { rid = +d.id; run('UPDATE resumenes SET proveedor_id=?, fecha=?, vencimiento=?, numero=?, importe=?, notas=? WHERE id=?', [...par, rid]); }
    else {
      if (q1("SELECT id FROM resumenes WHERE proveedor_id = ? AND fecha = ? AND ABS(importe - ?) < 0.01 AND estado = 'ACTIVO' AND COALESCE(subcuenta,'') = ?", [pid, f, par[4], subcuentaOk(prov, d.subcuenta)]) && !d.forzar)
        return { confirmar: `Ya cargaste un resumen de ${prov.nombre} del ${dmy(f)} por ${moneyTxt(par[4])}. ¿Lo cargo igual?` };
      rid = run('INSERT INTO resumenes(proveedor_id, fecha, vencimiento, numero, importe, notas, creado) VALUES (?,?,?,?,?,?,?)', [...par, ahora()]);
    }
    run('UPDATE resumenes SET subcuenta = ? WHERE id = ?', [sub, rid]);
    anotar('Resumen ' + (d.id ? 'modificado' : 'cargado'), `${prov.nombre}${sub ? ' (' + sub + ')' : ''} ${dmy(f)} ${moneyTxt(par[4])}`);
    return { ok: true, id: rid };
  });
  ruta('DELETE', '/api/resumenes/<int>', (d, rid) => {
    const r = q1('SELECT r.*, p.nombre FROM resumenes r JOIN proveedores p ON p.id = r.proveedor_id WHERE r.id = ?', [+rid]);
    if (r) { run("UPDATE resumenes SET estado = 'ANULADO' WHERE id = ?", [+rid]); anotar('Resumen borrado', `${r.nombre} ${dmy(r.fecha)} ${moneyTxt(r.importe)}`); }
    return { ok: true };
  });

  /* ------------------------------------------------ empleados y SUELDOS SEMANALES (sábado a viernes) */
  const viernesDe = f => { const d = new Date(f.slice(0, 10) + 'T12:00:00'); d.setDate(d.getDate() + ((5 - d.getDay() + 7) % 7)); return iso(d); };
  const sabadoDe = f => masDias(viernesDe(f), -6);
  const totalSemana = (dias, valor, turnos, cena, extra) => r2(dias * valor + turnos * (valor + cena) + extra);
  const propuesta = (e, viernes) => { const dias = e.dias_semana ?? 7;
    return { id: null, empleado_id: e.id, viernes, dias, valor_dia: e.valor_dia || 0, turnos: 0, cena: e.cena || 0, extra: 0, extra_detalle: '', notas: '',
      total: totalSemana(dias, e.valor_dia || 0, 0, e.cena || 0, 0), propuesta: true }; };
  function semanas(e, hasta) {
    const guardadas = Object.fromEntries(q('SELECT * FROM sueldo_semanas WHERE empleado_id = ?', [e.id]).map(r => [r.viernes, r]));
    const out = Object.values(guardadas).filter(w => w.viernes <= hasta);
    const cd = e.cuenta_desde || '';
    if (cd && (e.activo ?? 1)) { let v = viernesDe(cd); while (v <= hasta) { if (!guardadas[v]) out.push(propuesta(e, v)); v = masDias(v, 7); } }
    return out.sort((a, b) => a.viernes.localeCompare(b.viernes));
  }
  function congelar(e, antesDe) {
    for (const w of semanas(e, masDias(antesDe, -7))) if (w.propuesta)
      run("INSERT OR IGNORE INTO sueldo_semanas(empleado_id, viernes, dias, valor_dia, turnos, cena, extra, total, notas, creado) VALUES (?,?,?,?,0,?,0,?,'semana normal',?)",
        [e.id, w.viernes, w.dias, w.valor_dia, w.cena, w.total, ahora()]);
  }
  function estadoEmpleado(e, viernes) {
    const desdeSem = masDias(viernes, -6), cd = e.cuenta_desde || '0000-00-00', sems = semanas(e, viernes);
    let sem = sems.find(w => w.viernes === viernes);
    if (!sem) {
      const g = q1('SELECT * FROM sueldo_semanas WHERE empleado_id = ? AND viernes = ?', [e.id, viernes]);
      sem = g || Object.assign(propuesta(e, viernes), { fuera: viernes < viernesDe(cd) });
      if (sem.fuera) sem.total = 0;
    }
    const ganAntes = sum(sems.filter(w => w.viernes < viernes), w => w.total);
    const pagAntes = val("SELECT COALESCE(SUM(importe),0) FROM pagos WHERE tipo = 'SUELDO' AND estado = 'ACTIVO' AND empleado_id = ? AND fecha >= ? AND fecha < ?", [e.id, cd, desdeSem]);
    const pagosSem = q("SELECT id, fecha, importe, adelanto, medio, periodo FROM pagos WHERE tipo = 'SUELDO' AND estado = 'ACTIVO' AND empleado_id = ? AND fecha >= ? AND fecha <= ? AND fecha >= ? ORDER BY fecha, id",
      [e.id, desdeSem, viernes, cd]);
    const saldoAntes = r2((e.saldo_inicial || 0) + ganAntes - pagAntes), pagado = r2(sum(pagosSem, p => p.importe));
    return { empleado: e, viernes, desde: desdeSem, semana: sem, saldo_antes: saldoAntes, pagos: pagosSem, pagado, a_pagar: r2(saldoAntes + sem.total - pagado) };
  }
  ruta('GET', '/api/empleados', () => q("SELECT e.*, (SELECT MAX(fecha) FROM pagos p WHERE p.empleado_id = e.id AND p.estado = 'ACTIVO') AS ultimo_pago, " +
    "(SELECT COALESCE(SUM(importe),0) FROM pagos p WHERE p.empleado_id = e.id AND p.estado = 'ACTIVO' AND substr(p.fecha,1,7) = ?) AS mes FROM empleados e ORDER BY e.activo DESC, e.nombre COLLATE NOCASE", [hoy().slice(0, 7)]));
  ruta('POST', '/api/empleados', d => {
    const nombre = txt(d.nombre, 80); if (!nombre) E('Escribí el nombre');
    const cfg = getConfig(), vacio = v => v === null || v === undefined || v === '';
    const valor = !vacio(d.valor_dia) ? r2(num(d.valor_dia)) : r2(num(cfg.sueldo_valor_dia));
    const dias = !vacio(d.dias_semana) ? num(d.dias_semana) : num(cfg.sueldo_dias || 7);
    const cena = !vacio(d.cena) ? r2(num(d.cena)) : r2(num(cfg.sueldo_cena));
    if (valor < 0 || cena < 0 || !(dias >= 0 && dias <= 7)) E('Revisá lo que cobra por día, los días por semana (0 a 7) y la cena');
    const desde = d.cuenta_desde ? fechaOk(d.cuenta_desde, 'fecha desde cuándo se lleva la cuenta') : sabadoDe(hoy());
    const activo = (d.activo ?? 1) ? 1 : 0;
    const vacN = vacio(d.vac_dias) ? null : Math.trunc(num(d.vac_dias));
    if (vacN !== null && !(vacN >= 0 && vacN <= 60)) E('Los días de vacaciones por año van de 0 a 60');
    const ingreso = d.ingreso ? fechaOk(d.ingreso, 'fecha de ingreso') : '';
    const par = [nombre, txt(d.cuil, 20), txt(d.cbu, 60), txt(d.telefono, 40), r2(valor * dias), String(d.notas || '').trim().slice(0, 500), activo, valor, dias, cena, r2(num(d.saldo_inicial)), desde];
    let eid;
    if (d.id) {
      eid = +d.id; const viejo = q1('SELECT * FROM empleados WHERE id = ?', [eid]);
      if (viejo && (Math.abs((viejo.valor_dia || 0) - valor) > 0.009 || Math.abs((viejo.dias_semana || 0) - dias) > 0.009 || !activo))
        congelar(viejo, activo ? viernesDe(hoy()) : masDias(viernesDe(hoy()), 7));
      run('UPDATE empleados SET nombre=?, cuil=?, cbu=?, telefono=?, sueldo=?, notas=?, activo=?, valor_dia=?, dias_semana=?, cena=?, saldo_inicial=?, cuenta_desde=? WHERE id=?', [...par, eid]);
    } else eid = run('INSERT INTO empleados(nombre, cuil, cbu, telefono, sueldo, notas, activo, valor_dia, dias_semana, cena, saldo_inicial, cuenta_desde) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', par);
    if (vacN !== null) run('UPDATE empleados SET vac_dias = ? WHERE id = ?', [vacN, eid]);
    if (d.ingreso !== undefined) run('UPDATE empleados SET ingreso = ? WHERE id = ?', [ingreso, eid]);
    return { ok: true, id: eid };
  });
  ruta('GET', '/api/sueldos', (d, args) => {
    const viernes = viernesDe(args.get('viernes') || hoy());
    const out = q('SELECT * FROM empleados WHERE activo = 1 ORDER BY nombre COLLATE NOCASE').map(e => estadoEmpleado(e, viernes));
    return { viernes, desde: sabadoDe(viernes), empleados: out, total_a_pagar: r2(sum(out, x => Math.max(0, x.a_pagar))), total_semana: r2(sum(out, x => x.semana.total)) };
  });
  ruta('GET', '/api/sueldos/<int>', (d, eid, args) => {
    const e = q1('SELECT * FROM empleados WHERE id = ?', [+eid]); if (!e) throw Object.assign(new Error('No existe'), { status: 404 });
    return estadoEmpleado(e, viernesDe(args.get('viernes') || hoy()));
  });
  ruta('POST', '/api/sueldos/semana', d => {
    const e = q1('SELECT * FROM empleados WHERE id = ?', [+d.empleado_id || 0]); if (!e) E('Elegí el empleado');
    const viernes = viernesDe(fechaOk(d.viernes || hoy()));
    const dias = num(d.dias), valor = r2(num(d.valor_dia)), turnos = num(d.turnos), cena = r2(num(d.cena)), extra = r2(num(d.extra));
    if (!(dias >= 0 && dias <= 7)) E('Los días trabajados van de 0 a 7');
    if (valor < 0 || cena < 0 || turnos < 0 || turnos > 14) E('Revisá lo que cobra por día, los turnos y la cena');
    const tot = totalSemana(dias, valor, turnos, cena, extra);
    if (tot < 0) E('La semana no puede dar negativa (para descontar algo usá un extra en negativo más chico)');
    const par = [dias, valor, turnos, cena, extra, txt(d.extra_detalle, 120), tot, String(d.notas || '').trim().slice(0, 500)];
    if (q1('SELECT 1 FROM sueldo_semanas WHERE empleado_id = ? AND viernes = ?', [e.id, viernes]))
      run('UPDATE sueldo_semanas SET dias=?, valor_dia=?, turnos=?, cena=?, extra=?, extra_detalle=?, total=?, notas=?, modificado=? WHERE empleado_id = ? AND viernes = ?', [...par, ahora(), e.id, viernes]);
    else run('INSERT INTO sueldo_semanas(dias, valor_dia, turnos, cena, extra, extra_detalle, total, notas, creado, empleado_id, viernes) VALUES (?,?,?,?,?,?,?,?,?,?,?)', [...par, ahora(), e.id, viernes]);
    if (viernes >= viernesDe(hoy()) && (Math.abs((e.valor_dia || 0) - valor) > 0.009 || Math.abs((e.cena || 0) - cena) > 0.009)) {
      congelar(e, viernes); run('UPDATE empleados SET valor_dia = ?, cena = ? WHERE id = ?', [valor, cena, e.id]);
    }
    if ((e.cuenta_desde || '') > sabadoDe(viernes)) run('UPDATE empleados SET cuenta_desde = ? WHERE id = ?', [sabadoDe(viernes), e.id]);
    const est = estadoEmpleado(q1('SELECT * FROM empleados WHERE id = ?', [e.id]), viernes);
    anotar('Semana de sueldo', `${e.nombre} vie ${dmy(viernes)} ${moneyTxt(tot)}`);
    return { ok: true, estado: est };
  });
  ruta('DELETE', '/api/sueldos/semana/<int>/<str>', (d, eid, viernes) => {
    run('DELETE FROM sueldo_semanas WHERE empleado_id = ? AND viernes = ?', [+eid, viernesDe(fechaOk(viernes))]);
    anotar('Semana de sueldo borrada', `empleado ${eid} vie ${dmy(viernes)}`);
    return { ok: true };
  });
  ruta('GET', '/api/sueldos/<int>/cuenta', (d, eid) => {
    const e = q1('SELECT * FROM empleados WHERE id = ?', [+eid]); if (!e) throw Object.assign(new Error('No existe'), { status: 404 });
    const cd = e.cuenta_desde || '0000-00-00', movs = [];
    if (e.saldo_inicial) movs.push({ fecha: cd, orden: 0, tipo: 'INICIAL', detalle: 'Saldo al empezar', gano: e.saldo_inicial > 0 ? e.saldo_inicial : 0, pago: e.saldo_inicial < 0 ? -e.saldo_inicial : 0 });
    for (const w of semanas(e, viernesDe(hoy()))) {
      let det = `Semana ${dmy(sabadoDe(w.viernes)).slice(0, 5)} al ${dmy(w.viernes).slice(0, 5)}: ${fg(w.dias)} días x ${moneyTxt(w.valor_dia)}`;
      if (w.turnos) det += ` + ${fg(w.turnos)} turno${w.turnos === 1 ? '' : 's'}`;
      if (w.extra) det += ` + ${moneyTxt(w.extra)} ${w.extra_detalle || 'extra'}`;
      if (w.propuesta) det += ' (semana normal)';
      movs.push({ fecha: w.viernes, orden: 1, tipo: 'SEMANA', detalle: det, gano: w.total, pago: 0, viernes: w.viernes });
    }
    for (const p of q("SELECT * FROM pagos WHERE tipo = 'SUELDO' AND estado = 'ACTIVO' AND empleado_id = ? AND fecha >= ?", [+eid, cd]))
      movs.push({ fecha: p.fecha, orden: 2, tipo: p.adelanto ? 'ADELANTO' : 'PAGO', detalle: (p.adelanto ? 'Adelanto' : 'Pago') + (p.periodo ? ' · ' + p.periodo : '') + ' · ' + (MEDIOS[p.medio] || p.medio),
        gano: 0, pago: p.importe, pago_id: p.id });
    movs.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.orden - b.orden);
    let sal = 0; for (const m of movs) { sal = r2(sal + m.gano - m.pago); m.saldo = sal; }
    return { empleado: e, movimientos: movs.reverse(), saldo: sal };
  });

  /* ------------------------------------------------ TURNOS DE FARMACIA (guardias) */
  const farmaciasT = () => q('SELECT * FROM turno_farmacias ORDER BY orden, nombre COLLATE NOCASE');
  const farmaciaT = id => q1('SELECT * FROM turno_farmacias WHERE id = ?', [id]);
  const listadosT = () => q('SELECT * FROM turno_listados ORDER BY desde').map(r => ({ desde: r.desde, orden: JSON.parse(r.orden || '[]') }));
  const confirmadoHasta = () => getConfig().turnos_confirmado_hasta || '2027-12-31';
  function oficialT(f, ls) {
    ls = ls || listadosT(); if (!ls.length) return null;
    let r = ls[0]; for (const x of ls) if (x.desde <= f) r = x;
    const n = r.orden.length; if (!n) return null;
    return r.orden[((entreDias(r.desde, f) % n) + n) % n];
  }
  /* cómo queda cada día entre dos fechas: quién está de turno, si es nuestra, si se cambió */
  function diasT(desde, hasta) {
    const ls = listadosT(), fs = Object.fromEntries(farmaciasT().map(x => [x.id, x])), ch = confirmadoHasta();
    const cambios = Object.fromEntries(q('SELECT * FROM turno_cambios WHERE fecha BETWEEN ? AND ?', [desde, hasta]).map(c => [c.fecha, c]));
    const out = [];
    for (let f = desde, k = 0; f <= hasta && k < 800; f = masDias(f, 1), k++) {
      const of = oficialT(f, ls), c = cambios[f], t = c ? c.farmacia : of, ofN = !!(fs[of] || {}).nuestra, tN = !!(fs[t] || {}).nuestra;
      out.push({ fecha: f, oficial: of, turno: t, nombre: (fs[t] || {}).nombre || t || '—', corto: (fs[t] || {}).corto || (fs[t] || {}).nombre || '', nombre_oficial: (fs[of] || {}).nombre || of || '—',
        nuestra: tN, cedida: !!c && ofN && !tN, tomada: !!c && !ofN && tN, cambiado: !!c && t !== of, nota: c ? c.nota : '', par: c ? c.par : '', estimado: f > ch });
    }
    return out;
  }
  const vacEntre = (desde, hasta) => q("SELECT v.*, e.nombre FROM vacaciones v JOIN empleados e ON e.id = v.empleado_id WHERE v.estado = 'ACTIVO' AND v.desde <= ? AND v.hasta >= ? ORDER BY v.desde, e.nombre COLLATE NOCASE", [hasta, desde]);
  /* ---- MIS EVENTOS (turno médico, trámite, cumpleaños…): anotaciones propias en el calendario */
  const TIPOS_EV = ['medico', 'tramite', 'cumple', 'salida', 'recordar', 'otro'];
  const bisiesto = a => a % 4 === 0 && (a % 100 !== 0 || a % 400 === 0);
  function caeEl(e, f) {             // los anuales (cumpleaños) se repiten cada año; el 29/2 cae el 28/2 si no es bisiesto
    if (e.fecha === f) return true;
    if (!e.anual || f < e.fecha) return false;
    const md = e.fecha.slice(5);
    return f.slice(5) === (md === '02-29' && !bisiesto(+f.slice(0, 4)) ? '02-28' : md);
  }
  function eventosEntre(desde, hasta) {
    const l = q('SELECT * FROM eventos WHERE fecha <= ? AND (anual = 1 OR fecha >= ?)', [hasta, desde]), out = [];
    for (let f = desde, k = 0; f <= hasta && k < 800; f = masDias(f, 1), k++) for (const e of l) if (caeEl(e, f)) out.push({ ...e, cuando: f });
    return out.sort((a, b) => (a.cuando + (a.hora || '99')).localeCompare(b.cuando + (b.hora || '99')) || a.titulo.localeCompare(b.titulo));
  }
  ruta('GET', '/api/eventos', (d, args) => {
    const desde = fechaOk(args.get('desde') || hoy()), hasta = fechaOk(args.get('hasta') || masDias(desde, 30));
    if (entreDias(desde, hasta) > 400 || hasta < desde) E('Rango de fechas inválido');
    return eventosEntre(desde, hasta);
  });
  ruta('POST', '/api/eventos', d => {
    const titulo = txt(d.titulo, 80); if (!titulo) E('Escribí qué es (ej. Dentista, Cumple de mamá)');
    const fecha = fechaOk(d.fecha), hora = String(d.hora || '').trim();
    if (hora && !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) E('Hora inválida');
    const par = [fecha, hora, TIPOS_EV.includes(d.tipo) ? d.tipo : 'otro', titulo, String(d.nota || '').trim().slice(0, 400), d.anual ? 1 : 0];
    const id = +d.id || 0;
    if (id) { if (!q1('SELECT 1 FROM eventos WHERE id = ?', [id])) E('No se encontró ese evento'); run('UPDATE eventos SET fecha=?, hora=?, tipo=?, titulo=?, nota=?, anual=? WHERE id = ?', [...par, id]); anotar('Evento modificado', titulo); return { ok: true, id }; }
    run('INSERT INTO eventos(fecha, hora, tipo, titulo, nota, anual, creado) VALUES (?,?,?,?,?,?,?)', [...par, ahora()]);
    anotar('Evento anotado', titulo + ' ' + dmy(fecha));
    return { ok: true, id: val('SELECT last_insert_rowid()') };
  });
  ruta('GET', '/api/eventos/<int>', (d, id) => q1('SELECT * FROM eventos WHERE id = ?', [+id]) || E('No se encontró ese evento'));
  ruta('DELETE', '/api/eventos/<int>', (d, id) => {
    const e = q1('SELECT * FROM eventos WHERE id = ?', [+id]); if (!e) E('No se encontró ese evento');
    run('DELETE FROM eventos WHERE id = ?', [+id]); anotar('Evento borrado', e.titulo); return { ok: true, borrado: e };
  });

  ruta('GET', '/api/turnos', (d, args) => {
    const desde = fechaOk(args.get('desde') || hoy().slice(0, 8) + '01'), hasta = fechaOk(args.get('hasta') || masDias(desde, 41));
    if (entreDias(desde, hasta) > 400 || hasta < desde) E('Rango de fechas inválido');
    return { dias: diasT(desde, hasta), farmacias: farmaciasT(), listados: listadosT(), confirmado_hasta: confirmadoHasta(), vacaciones: vacEntre(desde, hasta), eventos: eventosEntre(desde, hasta) };
  });
  ruta('GET', '/api/turnos/proximas', (d, args) => {
    const n = Math.min(20, Math.trunc(num(args.get('n') || 5)) || 5), h = hoy(), l = diasT(h, masDias(h, 120));
    return { hoy: l[0], proximas: l.filter(x => x.nuestra && x.fecha > h).slice(0, n), confirmado_hasta: confirmadoHasta() };
  });
  function quitarCambio(f) {
    const c = q1('SELECT * FROM turno_cambios WHERE fecha = ?', [f]); if (!c) return;
    run('DELETE FROM turno_cambios WHERE fecha = ?', [f]);
    if (c.par) { const o = q1('SELECT * FROM turno_cambios WHERE fecha = ?', [c.par]); if (o && o.par === f) run('DELETE FROM turno_cambios WHERE fecha = ?', [c.par]); }
  }
  ruta('POST', '/api/turnos/cambio', d => {
    const f = fechaOk(d.fecha), quien = String(d.farmacia || ''), fq = farmaciaT(quien); if (!fq) E('Elegí qué farmacia hace la guardia');
    const of = oficialT(f), nota = txt(d.nota, 160), fo = farmaciaT(of) || {};
    let par = d.par ? fechaOk(d.par, 'fecha del intercambio') : '';
    if (par) {
      if (par === f) E('El intercambio tiene que ser otro día');
      if (!fo.nuestra || quien === of || fq.nuestra) E('El intercambio es para cuando le cedés una guardia nuestra a otra farmacia');
      const op = oficialT(par); if (op !== quien) E(`El ${dmy(par).slice(0, 5)} no está de turno ${fq.nombre} (está ${(farmaciaT(op) || {}).nombre || '—'})`);
    }
    quitarCambio(f);
    if (quien !== of || nota) run('INSERT INTO turno_cambios(fecha, farmacia, nota, par, creado) VALUES (?,?,?,?,?)', [f, quien, nota, par, ahora()]);
    if (par) { quitarCambio(par); run('INSERT INTO turno_cambios(fecha, farmacia, nota, par, creado) VALUES (?,?,?,?,?)', [par, of, nota, f, ahora()]); }
    anotar('Guardia cambiada', `${dmy(f)}: ${fq.nombre}${par ? ' · intercambio con el ' + dmy(par) : ''}${nota ? ' · ' + nota : ''}`);
    return { ok: true };
  });
  ruta('DELETE', '/api/turnos/cambio/<str>', (d, f) => { f = fechaOk(f); quitarCambio(f); anotar('Guardia vuelta al listado', dmy(f)); return { ok: true }; });
  ruta('POST', '/api/turnos/farmacias', d => {
    const lista = Array.isArray(d.farmacias) ? d.farmacias : []; if (!lista.length) E('Tiene que haber al menos una farmacia');
    const nombres = new Set(), ids = new Set();
    for (const x of lista) {
      x.nombre = txt(x.nombre, 40); x.corto = txt(x.corto, 12) || x.nombre; if (!x.nombre) E('Hay una farmacia sin nombre');
      const k = x.nombre.toLowerCase(); if (nombres.has(k)) E(`Hay dos farmacias "${x.nombre}"`); nombres.add(k);
      if (!x.id) { const b = k.normalize('NFD').replace(/[^a-z0-9]/g, '') || 'f'; let id = b, n = 2; while (ids.has(id) || farmaciaT(id)) id = b + n++; x.id = id; }
      ids.add(String(x.id));
    }
    const usadas = new Set([...listadosT().flatMap(r => r.orden), ...q('SELECT farmacia FROM turno_cambios').map(r => r.farmacia)]);
    for (const u of usadas) if (!ids.has(u)) E(`No se puede sacar "${(farmaciaT(u) || {}).nombre || u}": está en el listado de turnos o en un cambio`);
    run('DELETE FROM turno_farmacias');
    lista.forEach((x, i) => run('INSERT INTO turno_farmacias(id, nombre, corto, nuestra, orden) VALUES (?,?,?,?,?)', [String(x.id), x.nombre, x.corto, x.nuestra ? 1 : 0, i]));
    anotar('Farmacias de turno', lista.map(x => x.nombre).join(', '));
    return { ok: true };
  });
  ruta('POST', '/api/turnos/listado', d => {
    const desde = fechaOk(d.desde, 'fecha desde la que empieza'), orden = (Array.isArray(d.orden) ? d.orden : []).map(String);
    if (!orden.length) E('El listado está vacío');
    if (new Set(orden).size !== orden.length) E('Hay una farmacia repetida en el listado');
    for (const id of orden) if (!farmaciaT(id)) E('Hay una farmacia que no existe en el listado');
    if (d.confirmado_hasta) fechaOk(d.confirmado_hasta, 'fecha "confirmado hasta"');
    run('INSERT OR REPLACE INTO turno_listados(desde, orden) VALUES (?, ?)', [desde, JSON.stringify(orden)]);
    if (d.confirmado_hasta) run("INSERT OR REPLACE INTO config(clave, valor) VALUES ('turnos_confirmado_hasta', ?)", [d.confirmado_hasta]);
    anotar('Listado de turnos', 'desde ' + dmy(desde));
    return { ok: true };
  });
  ruta('DELETE', '/api/turnos/listado/<str>', (d, f) => {
    if (val('SELECT COUNT(*) FROM turno_listados') < 2) E('Tiene que quedar al menos un listado');
    run('DELETE FROM turno_listados WHERE desde = ?', [fechaOk(f)]); anotar('Listado de turnos borrado', dmy(f)); return { ok: true };
  });
  ruta('POST', '/api/turnos/confirmado', d => {
    const f = fechaOk(d.fecha, 'fecha'); run("INSERT OR REPLACE INTO config(clave, valor) VALUES ('turnos_confirmado_hasta', ?)", [f]); return { ok: true };
  });

  /* ------------------------------------------------ VACACIONES (días corridos; cada año le corresponden los de su ficha, 14 por defecto) */
  const vacTomados = (eid, anio, sinId) => val("SELECT COALESCE(SUM(dias),0) FROM vacaciones WHERE empleado_id = ? AND anio = ? AND estado = 'ACTIVO' AND id != ?", [eid, anio, sinId || 0]);
  const vacCorresponden = e => Math.max(0, Math.trunc(e.vac_dias ?? 14));
  function vacResumen(e, anio) {
    const corr = vacCorresponden(e), tom = vacTomados(e.id, anio), ant = anio - 1;
    const tomAnt = vacTomados(e.id, ant), primerAnio = val("SELECT MIN(anio) FROM vacaciones WHERE empleado_id = ? AND estado = 'ACTIVO'", [e.id]);
    return { anio, corresponden: corr, tomados: tom, quedan: corr - tom,
      quedan_anterior: primerAnio != null && primerAnio <= ant ? Math.max(0, corr - tomAnt) : 0,
      adelanto_siguiente: val("SELECT COALESCE(SUM(dias),0) FROM vacaciones WHERE empleado_id = ? AND anio = ? AND estado = 'ACTIVO' AND adelanto = 1", [e.id, anio + 1]) };
  }
  ruta('GET', '/api/vacaciones', (d, args) => {
    const anio = Math.trunc(num(args.get('anio') || hoy().slice(0, 4))), h = hoy();
    const emps = q('SELECT * FROM empleados WHERE activo = 1 ORDER BY nombre COLLATE NOCASE').map(e => {
      const r = vacResumen(e, anio);
      r.empleado = { id: e.id, nombre: e.nombre, vac_dias: vacCorresponden(e), ingreso: e.ingreso || '' };
      r.lista = q("SELECT * FROM vacaciones WHERE empleado_id = ? AND estado = 'ACTIVO' AND (anio = ? OR substr(desde,1,4) = ? OR substr(hasta,1,4) = ?) ORDER BY desde", [e.id, anio, String(anio), String(anio)]);
      r.ahora = q1("SELECT * FROM vacaciones WHERE empleado_id = ? AND estado = 'ACTIVO' AND desde <= ? AND hasta >= ?", [e.id, h, h]);
      return r;
    });
    return { anio, empleados: emps, hoy: vacEntre(h, h), proximas: vacEntre(h, masDias(h, 60)).filter(v => v.desde > h) };
  });
  ruta('POST', '/api/vacaciones', d => {
    const e = q1('SELECT * FROM empleados WHERE id = ?', [+d.empleado_id || 0]); if (!e) E('Elegí el empleado');
    const desde = fechaOk(d.desde, 'fecha desde'), hasta = fechaOk(d.hasta, 'fecha hasta'); if (hasta < desde) E('La fecha "hasta" es antes de "desde"');
    const dias = entreDias(desde, hasta) + 1; if (dias > 60) E('Son más de 60 días: revisá las fechas');
    const vid = +d.id || 0, anio = Math.trunc(num(d.anio || desde.slice(0, 4)));
    if (anio < 2000 || anio > 2100) E('Revisá el año al que corresponden');
    const choca = q1("SELECT * FROM vacaciones WHERE empleado_id = ? AND estado = 'ACTIVO' AND id != ? AND desde <= ? AND hasta >= ?", [e.id, vid, hasta, desde]);
    if (choca) E(`Ya tiene vacaciones del ${dmy(choca.desde)} al ${dmy(choca.hasta)} que se superponen`);
    const quedan = vacCorresponden(e) - vacTomados(e.id, anio, vid);
    const otros = q("SELECT DISTINCT e.nombre FROM vacaciones v JOIN empleados e ON e.id = v.empleado_id WHERE v.estado = 'ACTIVO' AND v.empleado_id != ? AND v.desde <= ? AND v.hasta >= ?", [e.id, hasta, desde]).map(r => r.nombre);
    if (!d.forzar) {
      const avisos = [];
      if (dias > quedan) avisos.push(quedan > 0 ? `De ${anio} le quedan ${quedan} días. Los otros ${dias - quedan} van como <b>adelanto</b> a cuenta de ${anio + 1}.`
        : `Ya usó los días de ${anio}. Los ${dias} días van como <b>adelanto</b> a cuenta de ${anio + 1}.`);
      if (otros.length) avisos.push(`En esas fechas también está de vacaciones: <b>${otros.map(n => n.replace(/[<>&"']/g, '')).join(', ')}</b>.`);
      if (avisos.length) return { confirmar: avisos.join('<br><br>') + '<br><br>¿Lo guardo así?' };
    }
    const notas = txt(d.notas, 200);
    if (vid) run("UPDATE vacaciones SET estado = 'BORRADO' WHERE id = ?", [vid]);
    const ins = (a, b, an, adel) => run('INSERT INTO vacaciones(empleado_id, desde, hasta, dias, anio, adelanto, notas, creado) VALUES (?,?,?,?,?,?,?,?)', [e.id, a, b, entreDias(a, b) + 1, an, adel, notas, ahora()]);
    let id;
    if (dias > quedan) {
      if (quedan > 0) { id = ins(desde, masDias(desde, quedan - 1), anio, 0); ins(masDias(desde, quedan), hasta, anio + 1, 1); }
      else id = ins(desde, hasta, anio + 1, 1);
    } else id = ins(desde, hasta, anio, d.adelanto ? 1 : 0);
    anotar('Vacaciones ' + (vid ? 'modificadas' : 'cargadas'), `${e.nombre} ${dmy(desde)} al ${dmy(hasta)} (${dias} días)`);
    return { ok: true, id };
  });
  ruta('DELETE', '/api/vacaciones/<int>', (d, vid) => {
    const v = q1('SELECT v.*, e.nombre FROM vacaciones v JOIN empleados e ON e.id = v.empleado_id WHERE v.id = ?', [+vid]);
    if (v) { run("UPDATE vacaciones SET estado = 'BORRADO' WHERE id = ?", [+vid]); anotar('Vacaciones borradas', `${v.nombre} ${dmy(v.desde)} al ${dmy(v.hasta)}`); }
    return { ok: true };
  });
  ruta('POST', '/api/vacaciones/<int>/reactivar', (d, vid) => {
    const v = q1('SELECT * FROM vacaciones WHERE id = ?', [+vid]); if (!v) E('No existe');
    const choca = q1("SELECT 1 FROM vacaciones WHERE empleado_id = ? AND estado = 'ACTIVO' AND id != ? AND desde <= ? AND hasta >= ?", [v.empleado_id, v.id, v.hasta, v.desde]);
    if (choca) E('No se puede volver atrás: ya hay otras vacaciones en esas fechas');
    run("UPDATE vacaciones SET estado = 'ACTIVO' WHERE id = ?", [+vid]); return { ok: true };
  });
  ruta('POST', '/api/empleados/<int>/vacaciones', (d, eid) => {
    const e = q1('SELECT * FROM empleados WHERE id = ?', [+eid]); if (!e) E('No existe');
    const n = Math.trunc(num(d.vac_dias)); if (!(n >= 0 && n <= 60)) E('Los días de vacaciones van de 0 a 60');
    run('UPDATE empleados SET vac_dias = ?, ingreso = ? WHERE id = ?', [n, d.ingreso ? fechaOk(d.ingreso, 'fecha de ingreso') : '', +eid]);
    return { ok: true };
  });

  /* ------------------------------------------------ PAGOS */
  function sqlPagos(args) {
    const g = k => args.get ? args.get(k) : args[k];
    let sql = 'SELECT p.*, c.nombre AS cuenta, c.tipo AS cuenta_tipo, v.nombre AS proveedor, e.nombre AS empleado, ' +
      '(SELECT COUNT(*) FROM adjuntos a WHERE a.pago_id = p.id) AS n_adjuntos, (SELECT a.archivo FROM adjuntos a WHERE a.pago_id = p.id ORDER BY a.id LIMIT 1) AS adjunto, ' +
      '(SELECT a.tipo FROM adjuntos a WHERE a.pago_id = p.id ORDER BY a.id LIMIT 1) AS adjunto_tipo FROM pagos p LEFT JOIN cuentas c ON c.id = p.cuenta_id ' +
      'LEFT JOIN proveedores v ON v.id = p.proveedor_id LEFT JOIN empleados e ON e.id = p.empleado_id WHERE 1=1';
    const par = [];
    if (g('estado') !== 'todos') sql += " AND p.estado = 'ACTIVO'";
    for (const [k, col] of [['tipo', 'p.tipo'], ['proveedor_id', 'p.proveedor_id'], ['empleado_id', 'p.empleado_id'], ['cuenta_id', 'p.cuenta_id'], ['categoria', 'p.categoria'], ['medio', 'p.medio']])
      if (g(k)) { sql += ` AND ${col} = ?`; par.push(/_id$/.test(k) ? +g(k) : g(k)); }
    if (g('desde')) { sql += ' AND p.fecha >= ?'; par.push(fechaOk(g('desde'))); }
    if (g('hasta')) { sql += ' AND p.fecha <= ?'; par.push(fechaOk(g('hasta'))); }
    if (['0', '1'].includes(g('acreditado'))) { sql += " AND p.tipo = 'PROVEEDOR' AND p.acreditado = ?"; par.push(+g('acreditado')); }
    const qq = String(g('q') || '').trim();
    if (qq) {
      const palabras = [], pp = [];
      for (const w of qq.split(/\s+/)) {
        palabras.push('(p.operacion LIKE ? OR p.concepto LIKE ? OR p.notas LIKE ? OR p.categoria LIKE ? OR v.nombre LIKE ? OR e.nombre LIKE ? OR c.nombre LIKE ? OR p.periodo LIKE ?)');
        for (let i = 0; i < 8; i++) pp.push('%' + w + '%');
      }
      let cond = '(' + palabras.join(' AND ') + ')';
      let x = 0; try { x = num(qq); } catch (e) { x = 0; }
      if (x > 0) { cond = '(ABS(p.importe - ?) < 0.995 OR ' + cond + ')'; pp.unshift(x); }
      sql += ' AND ' + cond; par.push(...pp);
    }
    return [sql, par];
  }
  ruta('GET', '/api/pagos', (d, args) => {
    const [sql, par] = sqlPagos(args), out = q(sql + ' ORDER BY p.fecha DESC, p.id DESC LIMIT 3000', par);
    const limF = masDias(hoy(), -Math.trunc(num(getConfig().dias_aviso_acreditar || 5)));
    for (const p of out) p.demorado = !!(p.tipo === 'PROVEEDOR' && !p.acreditado && p.estado === 'ACTIVO' && p.fecha < limF);
    return out;
  });
  ruta('GET', '/api/pagos/<int>', (d, gid) => {
    const p = q1(sqlPagos({ estado: 'todos' })[0] + ' AND p.id = ?', [+gid]); if (!p) throw Object.assign(new Error('No existe'), { status: 404 });
    p.adjuntos = q('SELECT * FROM adjuntos WHERE pago_id = ? ORDER BY id', [+gid]);
    const ch = q1('SELECT * FROM cheques WHERE pago_id = ?', [+gid]);
    if (ch) Object.assign(p, { cheque_id: ch.id, cheque_numero: ch.numero, cheque_fecha_pago: ch.fecha_pago, cheque_estado: ch.estado });
    return p;
  });
  ruta('POST', '/api/pagos', d => {
    const tipo = String(d.tipo || '').toUpperCase(); if (!TIPOS.includes(tipo)) E('Elegí qué pagaste: proveedor, gasto o sueldo');
    const medio = String(d.medio || 'TRANSFERENCIA').toUpperCase(); if (!MEDIOS[medio]) E('Medio de pago inválido');
    const cuentaId = +d.cuenta_id || null;
    if (cuentaId && !q1('SELECT 1 FROM cuentas WHERE id = ?', [cuentaId])) E('La cuenta elegida no existe');
    if (medio !== 'EFECTIVO' && !cuentaId) E('Elegí desde dónde salió la plata (banco o quién la transfirió)');
    let prov = null, emp = null, cat = '';
    if (tipo === 'PROVEEDOR') { prov = q1('SELECT * FROM proveedores WHERE id = ?', [+d.proveedor_id || 0]); if (!prov) E('Elegí el proveedor'); }
    else if (tipo === 'SUELDO') { emp = q1('SELECT * FROM empleados WHERE id = ?', [+d.empleado_id || 0]); if (!emp) E('Elegí a quién le pagaste el sueldo'); }
    else { cat = txt(d.categoria, 40); if (!cat) E('Elegí qué gasto es (alquiler, internet...)'); }
    const sub = prov ? subcuentaOk(prov, d.subcuenta) : '';
    const imp = importe(d.importe), f = fechaOk(d.fecha || hoy());
    const acr = tipo === 'PROVEEDOR' && d.acreditado ? 1 : 0, adel = tipo === 'SUELDO' && d.adelanto ? 1 : 0;
    const par = [tipo, f, imp, medio, cuentaId, prov ? prov.id : null, cat, emp ? emp.id : null, txt(d.periodo, 40), txt(d.concepto, 160), txt(d.operacion, 60), String(d.notas || '').trim().slice(0, 1000)];
    const op = par[10];
    if (op) { const rep = q1("SELECT fecha, importe FROM pagos WHERE operacion = ? AND estado = 'ACTIVO' AND id != ?", [op, +d.id || 0]);
      if (rep && !d.forzar) return { confirmar: `Ya hay un pago con el N° de operación ${op} (${dmy(rep.fecha)}, ${moneyTxt(rep.importe)}). ¿Lo guardo igual?` }; }
    let gid;
    if (d.id) {
      gid = +d.id; if (!q1('SELECT 1 FROM pagos WHERE id = ?', [gid])) E('El pago no existe');
      run('UPDATE pagos SET tipo=?, fecha=?, importe=?, medio=?, cuenta_id=?, proveedor_id=?, categoria=?, empleado_id=?, periodo=?, concepto=?, operacion=?, notas=?, modificado=?, adelanto=? WHERE id=?', [...par, ahora(), adel, gid]);
    } else gid = run('INSERT INTO pagos(tipo, fecha, importe, medio, cuenta_id, proveedor_id, categoria, empleado_id, periodo, concepto, operacion, notas, acreditado, acreditado_fecha, creado, adelanto) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      [...par, acr, acr ? hoy() : '', ahora(), adel]);
    run('UPDATE pagos SET subcuenta = ? WHERE id = ?', [sub, gid]);
    if (d.fijo_id !== undefined) {      // pago de un gasto fijo: queda marcado ese mes como pagado
      const fid = tipo === 'GASTO' && +d.fijo_id && q1('SELECT 1 FROM gastos_fijos WHERE id = ?', [+d.fijo_id]) ? +d.fijo_id : null;
      run('UPDATE pagos SET fijo_id = ?, fijo_periodo = ? WHERE id = ?', [fid, fid && /^\d{4}-\d{2}$/.test(d.fijo_periodo || '') ? d.fijo_periodo : (fid ? f.slice(0, 7) : ''), gid]);
    }
    anotar('Pago ' + (d.id ? 'modificado' : 'cargado'), `${tipo.toLowerCase()} ${prov ? prov.nombre + (sub ? ' (' + sub + ')' : '') : emp ? emp.nombre : cat} ${dmy(f)} ${moneyTxt(imp)}`);
    /* pagado con cheque o eCheq: queda también en la sección Cheques (unido al pago) */
    const ch = q1('SELECT * FROM cheques WHERE pago_id = ?', [gid]);
    if (medio === 'CHEQUE' || medio === 'ECHEQ') {
      const fp = d.cheque_fecha_pago ? fechaOk(d.cheque_fecha_pago) : (ch ? ch.fecha_pago : f);
      const nro = d.cheque_numero !== undefined ? txt(d.cheque_numero, 30) : (ch ? ch.numero : '');
      const quien = prov ? '' : emp ? emp.nombre : cat;
      const parC = [medio === 'ECHEQ' ? 'ECHEQ' : 'FISICO', nro, cuentaId, prov ? prov.id : null, quien, imp, f, fp];
      if (ch) run('UPDATE cheques SET tipo=?, numero=?, cuenta_id=?, proveedor_id=?, a_quien=?, importe=?, emision=?, fecha_pago=? WHERE id = ?', [...parC, ch.id]);
      else run('INSERT INTO cheques(tipo, numero, cuenta_id, proveedor_id, a_quien, importe, emision, fecha_pago, pago_id, creado) VALUES (?,?,?,?,?,?,?,?,?,?)', [...parC, gid, ahora()]);
    } else if (ch && ch.estado === 'PENDIENTE') run("UPDATE cheques SET estado = 'ANULADO', anulado_motivo = 'El pago se cambió a otro medio' WHERE id = ?", [ch.id]);
    return { ok: true, id: gid };
  });
  ruta('POST', '/api/pagos/<int>/acreditado', (d, gid) => {
    const si = (d.acreditado ?? 1) ? 1 : 0;
    run("UPDATE pagos SET acreditado = ?, acreditado_fecha = ? WHERE id = ? AND tipo = 'PROVEEDOR'", [si, si ? (d.fecha ? fechaOk(d.fecha) : hoy()) : '', +gid]);
    return { ok: true };
  });
  ruta('POST', '/api/pagos/<int>/anular', (d, gid) => {
    const motivo = txt(d.motivo, 200); if (motivo.length < 3) E('Escribí el motivo');
    const p = q1('SELECT * FROM pagos WHERE id = ?', [+gid]); if (!p || p.estado !== 'ACTIVO') E('El pago no existe o ya estaba anulado');
    run("UPDATE pagos SET estado = 'ANULADO', anulado_motivo = ? WHERE id = ?", [motivo, +gid]);
    run("UPDATE cheques SET estado = 'ANULADO', anulado_motivo = ? WHERE pago_id = ? AND estado = 'PENDIENTE'", ['Se anuló el pago: ' + motivo, +gid]);
    anotar('Pago ANULADO', `#${gid} ${dmy(p.fecha)} ${moneyTxt(p.importe)}: ${motivo}`);
    return { ok: true };
  });
  ruta('POST', '/api/pagos/<int>/reactivar', (d, gid) => { run("UPDATE pagos SET estado = 'ACTIVO', anulado_motivo = '' WHERE id = ?", [+gid]);
    run("UPDATE cheques SET estado = 'PENDIENTE', anulado_motivo = '' WHERE pago_id = ? AND estado = 'ANULADO'", [+gid]); return { ok: true }; });

  /* ------------------------------------------------ CHEQUES (los que doy yo: físicos y eCheq) */
  const SQL_CH = 'SELECT ch.*, c.nombre AS cuenta, v.nombre AS proveedor, COALESCE(v.nombre, ch.a_quien) AS quien, p.estado AS pago_estado FROM cheques ch ' +
    'LEFT JOIN cuentas c ON c.id = ch.cuenta_id LEFT JOIN proveedores v ON v.id = ch.proveedor_id LEFT JOIN pagos p ON p.id = ch.pago_id';
  ruta('GET', '/api/cheques', (d, args) => {
    const h = hoy(), ver = args.get('ver') || 'PENDIENTES';
    let out;
    if (ver === 'PENDIENTES') out = q(SQL_CH + " WHERE ch.estado = 'PENDIENTE' ORDER BY ch.fecha_pago, ch.id");
    else {
      const desde = fechaOk(args.get('desde') || masDias(h, -90)), hasta = fechaOk(args.get('hasta') || masDias(h, 365));
      out = q(SQL_CH + " WHERE ch.estado != 'PENDIENTE' AND ch.fecha_pago BETWEEN ? AND ? ORDER BY ch.fecha_pago DESC, ch.id DESC", [desde, hasta]);
    }
    for (const c of out) c.dias = entreDias(h, c.fecha_pago);
    const pend = ver === 'PENDIENTES' ? out : q("SELECT * FROM cheques WHERE estado = 'PENDIENTE'");
    const m1 = masDias(h, 1), s7 = masDias(h, 7);
    return { lista: out, total: r2(sum(pend, c => c.importe)), n: pend.length,
      hoy_manana: r2(sum(pend.filter(c => c.fecha_pago <= m1), c => c.importe)), hoy_manana_n: pend.filter(c => c.fecha_pago <= m1).length,
      semana: r2(sum(pend.filter(c => c.fecha_pago <= s7), c => c.importe)), semana_n: pend.filter(c => c.fecha_pago <= s7).length,
      atrasados: pend.filter(c => c.fecha_pago < h).length };
  });
  ruta('GET', '/api/cheques/<int>', (d, id) => q1(SQL_CH + ' WHERE ch.id = ?', [+id]) || E('No se encontró ese cheque'));
  ruta('POST', '/api/cheques', d => {
    const tipo = String(d.tipo || 'FISICO').toUpperCase() === 'ECHEQ' ? 'ECHEQ' : 'FISICO';
    const imp = importe(d.importe), emision = fechaOk(d.emision || hoy()), fp = fechaOk(d.fecha_pago || emision);
    if (fp < emision) E('La fecha de pago no puede ser anterior a la fecha en que lo hiciste');
    const cuentaId = +d.cuenta_id || null;
    if (cuentaId && !q1('SELECT 1 FROM cuentas WHERE id = ?', [cuentaId])) E('La cuenta elegida no existe');
    const prov = +d.proveedor_id ? q1('SELECT * FROM proveedores WHERE id = ?', [+d.proveedor_id]) : null;
    const quien = prov ? '' : txt(d.a_quien, 80);
    if (!prov && !quien) E('Escribí a quién le diste el cheque');
    const nro = txt(d.numero, 30);
    if (nro) { const rep = q1("SELECT fecha_pago, importe FROM cheques WHERE numero = ? AND estado != 'ANULADO' AND id != ? AND COALESCE(cuenta_id,0) = ?", [nro, +d.id || 0, cuentaId || 0]);
      if (rep && !d.forzar) return { confirmar: `Ya hay un cheque N° ${nro} (paga el ${dmy(rep.fecha_pago)}, ${moneyTxt(rep.importe)}). ¿Lo guardo igual?` }; }
    const par = [tipo, nro, cuentaId, prov ? prov.id : null, quien, imp, emision, fp, String(d.notas || '').trim().slice(0, 500)];
    let id = +d.id || 0, pagoId = null;
    if (id) {
      const ch = q1('SELECT * FROM cheques WHERE id = ?', [id]); if (!ch) E('No se encontró ese cheque');
      run('UPDATE cheques SET tipo=?, numero=?, cuenta_id=?, proveedor_id=?, a_quien=?, importe=?, emision=?, fecha_pago=?, notas=? WHERE id = ?', [...par, id]);
      if (ch.pago_id) run('UPDATE pagos SET medio=?, importe=?, fecha=?, cuenta_id=?, proveedor_id=COALESCE(?, proveedor_id), modificado=? WHERE id = ?',
        [tipo === 'ECHEQ' ? 'ECHEQ' : 'CHEQUE', imp, emision, cuentaId, prov ? prov.id : null, ahora(), ch.pago_id]);
    } else {
      if (d.como_pago && prov) {
        if (!cuentaId) E('Elegí el banco del cheque');
        pagoId = run('INSERT INTO pagos(tipo, fecha, importe, medio, cuenta_id, proveedor_id, concepto, operacion, creado) VALUES (?,?,?,?,?,?,?,?,?)',
          ['PROVEEDOR', emision, imp, tipo === 'ECHEQ' ? 'ECHEQ' : 'CHEQUE', cuentaId, prov.id, `${tipo === 'ECHEQ' ? 'eCheq' : 'Cheque'}${nro ? ' N° ' + nro : ''} · paga el ${dmy(fp)}`, '', ahora()]);
      }
      id = run('INSERT INTO cheques(tipo, numero, cuenta_id, proveedor_id, a_quien, importe, emision, fecha_pago, notas, pago_id, creado) VALUES (?,?,?,?,?,?,?,?,?,?,?)', [...par, pagoId, ahora()]);
    }
    anotar('Cheque ' + (d.id ? 'modificado' : 'cargado'), `${tipo === 'ECHEQ' ? 'eCheq' : 'cheque'} ${nro} a ${prov ? prov.nombre : quien} ${moneyTxt(imp)} paga el ${dmy(fp)}`);
    return { ok: true, id, pago_id: pagoId };
  });
  ruta('POST', '/api/cheques/<int>/debitado', (d, id) => {
    const ch = q1('SELECT * FROM cheques WHERE id = ?', [+id]); if (!ch) E('No se encontró ese cheque');
    if (d.debitado ?? 1) { if (ch.estado === 'ANULADO') E('El cheque está anulado'); run("UPDATE cheques SET estado = 'DEBITADO', debitado_fecha = ? WHERE id = ?", [d.fecha ? fechaOk(d.fecha) : hoy(), +id]); }
    else run("UPDATE cheques SET estado = 'PENDIENTE', debitado_fecha = '' WHERE id = ?", [+id]);
    anotar((d.debitado ?? 1) ? 'Cheque debitado' : 'Cheque vuelto a pendiente', `${ch.numero} ${moneyTxt(ch.importe)}`);
    return { ok: true };
  });
  ruta('POST', '/api/cheques/<int>/anular', (d, id) => {
    const motivo = txt(d.motivo, 200); if (motivo.length < 3) E('Escribí el motivo');
    const ch = q1('SELECT * FROM cheques WHERE id = ?', [+id]); if (!ch || ch.estado === 'ANULADO') E('El cheque no existe o ya estaba anulado');
    run("UPDATE cheques SET estado = 'ANULADO', anulado_motivo = ? WHERE id = ?", [motivo, +id]);
    if (ch.pago_id && d.anular_pago) run("UPDATE pagos SET estado = 'ANULADO', anulado_motivo = ? WHERE id = ? AND estado = 'ACTIVO'", ['Cheque anulado: ' + motivo, ch.pago_id]);
    anotar('Cheque ANULADO', `${ch.numero} ${moneyTxt(ch.importe)}: ${motivo}`);
    return { ok: true };
  });
  ruta('POST', '/api/cheques/<int>/reactivar', (d, id) => {
    const ch = q1('SELECT * FROM cheques WHERE id = ?', [+id]); if (!ch) E('No se encontró ese cheque');
    run("UPDATE cheques SET estado = 'PENDIENTE', anulado_motivo = '', debitado_fecha = '' WHERE id = ?", [+id]);
    if (ch.pago_id) run("UPDATE pagos SET estado = 'ACTIVO', anulado_motivo = '' WHERE id = ? AND anulado_motivo LIKE 'Cheque anulado:%'", [ch.pago_id]);
    return { ok: true };
  });
  const chequesAviso = () => {
    const h = hoy(), m1 = masDias(h, 1);
    return { hoy: q(SQL_CH + " WHERE ch.estado = 'PENDIENTE' AND ch.fecha_pago <= ? ORDER BY ch.fecha_pago", [m1]).map(c => ({ ...c, dias: entreDias(h, c.fecha_pago) })),
      semana: r2(val("SELECT COALESCE(SUM(importe),0) FROM cheques WHERE estado = 'PENDIENTE' AND fecha_pago <= ?", [masDias(h, 7)])),
      semana_n: val("SELECT COUNT(*) FROM cheques WHERE estado = 'PENDIENTE' AND fecha_pago <= ?", [masDias(h, 7)]) };
  };

  /* ------------------------------------------------ comprobantes: se achican las fotos (igual que en la PC) */
  const uuid = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
  async function aJpg(blob, max, calidad) {
    const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(bmp, 0, 0, w, h); bmp.close && bmp.close();
    return new Promise(ok => c.toBlob(ok, 'image/jpeg', calidad));
  }
  async function guardarArchivo(f) {
    const nombre = (f.name || 'comprobante').split(/[\\/]/).pop(), ext = nombre.includes('.') ? nombre.split('.').pop().toLowerCase() : '';
    if (['heic', 'heif'].includes(ext)) E('Las fotos HEIC del iPhone no se pueden ver: mandala por WhatsApp y guardala desde ahí, o en el iPhone Configuración > Cámara > Formatos > "Más compatible"');
    if (!f.size) E(`El archivo ${nombre} está vacío`);
    const cab = new Uint8Array(await f.slice(0, 4).arrayBuffer()), esPdf = String.fromCharCode(...cab) === '%PDF';
    const base = uuid();
    if (esPdf || ext === 'pdf' || f.type === 'application/pdf') {
      if (!esPdf) E(`${nombre} no es un PDF válido`);
      const b = new Blob([await f.arrayBuffer()], { type: 'application/pdf' });
      await idbPut('archivos', base + '.pdf', b);
      return [base + '.pdf', nombre, 'application/pdf', b.size];
    }
    let g, t;
    try { g = await aJpg(f, 2200, 0.88); t = await aJpg(f, 360, 0.8); } catch (e) { E(`${nombre} no es una foto ni un PDF (usá JPG, PNG o PDF)`); }
    await idbPut('archivos', base + '.jpg', g); await idbPut('archivos', base + '_t.jpg', t);
    return [base + '.jpg', nombre, 'image/jpeg', g.size];
  }
  async function adjuntosSubir(fd) {
    const archivos = fd.getAll('archivos').filter(f => f && f.size !== undefined);
    if (!archivos.length) E('Elegí la foto o el PDF del comprobante');
    const pagoId = +fd.get('pago_id') || null, resumenId = +fd.get('resumen_id') || null;
    if (pagoId && !q1('SELECT 1 FROM pagos WHERE id = ?', [pagoId])) E('El pago no existe');
    if (resumenId && !q1('SELECT 1 FROM resumenes WHERE id = ?', [resumenId])) E('El resumen no existe');
    if (!pagoId && !resumenId) E('Falta el pago');
    const ids = [];
    for (const f of archivos.slice(0, 15)) {
      const [arch, nombre, tipo, tam] = await guardarArchivo(f);
      ids.push(run('INSERT INTO adjuntos(pago_id, resumen_id, archivo, nombre, tipo, tam, creado) VALUES (?,?,?,?,?,?,?)', [pagoId, resumenId, arch, nombre, tipo, tam, ahora()]));
    }
    return { ok: true, ids };
  }
  ruta('DELETE', '/api/adjuntos/<int>', async (d, aid) => {
    const a = q1('SELECT * FROM adjuntos WHERE id = ?', [+aid]);
    if (a) { run('DELETE FROM adjuntos WHERE id = ?', [+aid]); for (const n of [a.archivo, a.archivo.replace('.jpg', '_t.jpg')]) await idbDel('archivos', n).catch(() => {}); }
    return { ok: true };
  });
  /* el archivo del comprobante (para verlo o descargarlo) */
  async function comprobante(archivo, chica) {
    archivo = String(archivo).split('/').pop().split('?')[0];
    let b = chica && archivo.endsWith('.jpg') ? await idbGet('archivos', archivo.replace('.jpg', '_t.jpg')) : null;
    b = b || await idbGet('archivos', archivo);
    return b || null;
  }
  function nombreDescarga(archivo) {
    const a = q1('SELECT a.*, p.fecha, p.importe, v.nombre AS proveedor FROM adjuntos a LEFT JOIN pagos p ON p.id = a.pago_id LEFT JOIN proveedores v ON v.id = p.proveedor_id WHERE a.archivo = ?', [archivo]);
    if (!a || !a.fecha) return archivo;
    return `Comprobante ${a.proveedor || ''} ${a.fecha} ${a.importe.toFixed(2).replace('.', ',')}`.replace(/[^\w\- .,áéíóúñÁÉÍÓÚÑ]/g, '').replace(/\s+/g, ' ').trim() + '.' + archivo.split('.').pop();
  }

  /* ------------------------------------------------ INGRESOS BRUTOS MUNICIPALES (22/12/2026)
     Cada mes: lo facturado por cada farmacia en Medicamentos y Perfumería, el % de cada rubro (se guarda en el mes,
     así cambiar el % no toca los meses viejos), lo pagado y el comprobante de la transferencia a la Municipalidad. */
  const _pct = v => { const x = parseFloat(String(v ?? '').replace(',', '.')); return isNaN(x) ? 0 : x; };
  const _m = v => typeof v === 'number' ? v : _f(v);       // importes: número, o texto "48.580.902,78"
  const iibbCalc = r => {
    const imp = (t, pc) => t * pc / 100;          // sin redondear cada uno (igual que el Excel): se redondea el subtotal
    const c = { r1_med_imp: imp(r.r1_med, r.pct_med), r1_perf_imp: imp(r.r1_perf, r.pct_perf), r2_med_imp: imp(r.r2_med, r.pct_med), r2_perf_imp: imp(r.r2_perf, r.pct_perf) };
    c.r1_total = r.r1_med + r.r1_perf; c.r2_total = r.r2_med + r.r2_perf;
    c.r1_imp = Math.round((c.r1_med_imp + c.r1_perf_imp) * 100) / 100; c.r2_imp = Math.round((c.r2_med_imp + c.r2_perf_imp) * 100) / 100;
    c.total = c.r1_total + c.r2_total; c.a_pagar = Math.round((c.r1_med_imp + c.r1_perf_imp + c.r2_med_imp + c.r2_perf_imp) * 100) / 100;
    return Object.assign({}, r, c);
  };
  ruta('GET', '/api/iibb', () => {
    const cfg = getConfig();
    return { lista: q('SELECT * FROM iibb_meses ORDER BY periodo DESC').map(iibbCalc),
      cfg: { razon: cfg.iibb_razon, f1: cfg.iibb_f1, f2: cfg.iibb_f2, pct_med: _pct(cfg.iibb_pct_med), pct_perf: _pct(cfg.iibb_pct_perf) } };
  });
  ruta('GET', '/api/iibb/<str>', (d, per) => {
    const r = q1('SELECT * FROM iibb_meses WHERE periodo = ?', [per]);
    if (r) return iibbCalc(r);
    const cfg = getConfig();
    return iibbCalc({ periodo: per, nuevo: 1, r1_med: 0, r1_perf: 0, r2_med: 0, r2_perf: 0, pct_med: _pct(cfg.iibb_pct_med), pct_perf: _pct(cfg.iibb_pct_perf), pagado: 0, pago_fecha: '', archivo: '', archivo_nombre: '', notas: '' });
  });
  ruta('POST', '/api/iibb', d => {
    const per = String(d.periodo || '');
    if (!/^\d{4}-\d{2}$/.test(per)) E('Elegí el mes');
    const v = ['r1_med', 'r1_perf', 'r2_med', 'r2_perf'].map(k => Math.round(_m(d[k]) * 100) / 100);
    if (v.some(x => x < 0)) E('Los importes no pueden ser negativos');
    const pm = _pct(d.pct_med), pp = _pct(d.pct_perf);
    if (pm < 0 || pm > 100 || pp < 0 || pp > 100) E('El porcentaje tiene que estar entre 0 y 100');
    const ya = q1('SELECT periodo FROM iibb_meses WHERE periodo = ?', [per]);
    const par = [...v, pm, pp, Math.round(_m(d.pagado) * 100) / 100, String(d.pago_fecha || ''), String(d.notas || '').slice(0, 300), ahora()];
    if (ya) run('UPDATE iibb_meses SET r1_med=?, r1_perf=?, r2_med=?, r2_perf=?, pct_med=?, pct_perf=?, pagado=?, pago_fecha=?, notas=?, actualizado=? WHERE periodo = ?', [...par, per]);
    else run('INSERT INTO iibb_meses(r1_med, r1_perf, r2_med, r2_perf, pct_med, pct_perf, pagado, pago_fecha, notas, actualizado, periodo, creado) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', [...par, per, ahora()]);
    run('INSERT INTO actividad(fecha, accion, detalle) VALUES (?,?,?)', [ahora(), 'Ingresos brutos', per + (ya ? ' (cambios)' : ' (nuevo)')]);
    return iibbCalc(q1('SELECT * FROM iibb_meses WHERE periodo = ?', [per]));
  });
  ruta('POST', '/api/iibb/config', d => {
    for (const k of ['iibb_razon', 'iibb_f1', 'iibb_f2']) if (d[k] !== undefined) run('INSERT OR REPLACE INTO config(clave, valor) VALUES (?, ?)', [k, String(d[k]).trim().slice(0, 60)]);
    for (const k of ['iibb_pct_med', 'iibb_pct_perf']) if (d[k] !== undefined) { const x = _pct(d[k]); if (x < 0 || x > 100) E('El porcentaje tiene que estar entre 0 y 100'); run('INSERT OR REPLACE INTO config(clave, valor) VALUES (?, ?)', [k, String(x).replace('.', ',')]); }
    return { ok: true };
  });
  ruta('DELETE', '/api/iibb/<str>/comprobante', async (d, per) => {
    const r = q1('SELECT * FROM iibb_meses WHERE periodo = ?', [per]);
    if (r && r.archivo) { for (const n of [r.archivo, r.archivo.replace('.jpg', '_t.jpg')]) await idbDel('archivos', n).catch(() => {}); run("UPDATE iibb_meses SET archivo = '', archivo_nombre = '' WHERE periodo = ?", [per]); }
    return { ok: true };
  });
  async function iibbComprobante(fd) {
    const per = String(fd.get('periodo') || ''), f = fd.get('archivo');
    if (!q1('SELECT 1 FROM iibb_meses WHERE periodo = ?', [per])) E('Primero guardá los importes del mes');
    if (!f || f.size === undefined) E('Elegí la foto o el PDF del comprobante');
    const viejo = q1('SELECT archivo FROM iibb_meses WHERE periodo = ?', [per]).archivo;
    const [arch, nombre] = await guardarArchivo(f);
    run('UPDATE iibb_meses SET archivo = ?, archivo_nombre = ? WHERE periodo = ?', [arch, nombre, per]);
    if (viejo) for (const n of [viejo, viejo.replace('.jpg', '_t.jpg')]) await idbDel('archivos', n).catch(() => {});
    return { ok: true, archivo: arch };
  }

  /* ------------------------------------------------ INICIO, AVISOS e INFORMES */
  ruta('GET', '/api/inicio', () => {
    const h = hoy(), mes = h.slice(0, 7), hs = hastaSemana();
    const lunes = masDias(h, -((new Date(h + 'T12:00:00').getDay() + 6) % 7));
    const provs = q('SELECT * FROM proveedores WHERE activo = 1 ORDER BY principal DESC, nombre COLLATE NOCASE');
    const paraPagar = []; let deuda = 0;
    for (const p of provs) {
      const e = estadoProveedor(p.id), pend = e.resumenes.filter(x => x.falta > 0.009);
      Object.assign(p, { saldo: e.saldo, sin_acreditar: e.sin_acreditar, sin_acreditar_n: e.sin_acreditar_n });
      p.vence_semana = r2(sum(pend.filter(x => (x.vencimiento || x.fecha) <= hs), x => x.falta));
      p.vencido = r2(sum(pend.filter(x => x.vencido), x => x.falta));
      p.pendientes = pend.slice(0, 4).map(x => ({ fecha: x.fecha, vencimiento: x.vencimiento, falta: x.falta, importe: x.importe, vencido: x.vencido, subcuenta: x.subcuenta }));
      p.saldos = e.saldos;
      p.pagado_semana = r2(sum(e.pagos.filter(x => x.fecha >= lunes), x => x.importe));
      deuda = r2(deuda + Math.max(0, e.saldo));
      if (p.principal || p.saldo > 0.009 || p.sin_acreditar_n) paraPagar.push(p);
    }
    const dias = Math.trunc(num(getConfig().dias_aviso_acreditar || 5));
    const sinAcr = q("SELECT p.*, v.nombre AS proveedor, c.nombre AS cuenta, (SELECT COUNT(*) FROM adjuntos a WHERE a.pago_id = p.id) AS n_adjuntos FROM pagos p JOIN proveedores v ON v.id = p.proveedor_id " +
      "LEFT JOIN cuentas c ON c.id = p.cuenta_id WHERE p.tipo = 'PROVEEDOR' AND p.estado = 'ACTIVO' AND p.acreditado = 0 ORDER BY p.fecha, p.id");
    const limF = masDias(h, -dias);
    for (const x of sinAcr) { x.dias = entreDias(x.fecha, h); x.demorado = x.fecha < limF; }
    const totMes = Object.fromEntries(q("SELECT tipo, SUM(importe) AS t FROM pagos WHERE estado = 'ACTIVO' AND substr(fecha,1,7) = ? GROUP BY tipo", [mes]).map(r => [r.tipo, r2(r.t)]));
    const sinComp = val("SELECT COUNT(*) FROM pagos p WHERE estado = 'ACTIVO' AND medio != 'EFECTIVO' AND fecha >= ? AND NOT EXISTS (SELECT 1 FROM adjuntos a WHERE a.pago_id = p.id)", [masDias(h, -60)]);
    const ultimos = q(sqlPagos({})[0] + ' ORDER BY p.creado DESC, p.id DESC LIMIT 8');
    const ag = agenda(7);
    return { agenda: { semana: ag.semana, atrasado: ag.atrasado, n: ag.items.length, items: ag.items.slice(0, 6), saldo: ag.saldo }, cheques: chequesAviso(), eventos: eventosEntre(h, masDias(h, 30)).slice(0, 6), proveedores: paraPagar, deuda, vence_semana: r2(sum(paraPagar, p => p.vence_semana)), hasta_semana: hs, sin_acreditar: sinAcr, dias_aviso: dias, mes: totMes, sin_comprobante: sinComp, ultimos };
  });
  ruta('GET', '/api/avisos', () => {
    const out = [], dias = Math.trunc(num(getConfig().dias_aviso_acreditar || 5));
    const n = val("SELECT COUNT(*) FROM pagos WHERE tipo = 'PROVEEDOR' AND estado = 'ACTIVO' AND acreditado = 0 AND fecha < ?", [masDias(hoy(), -dias)]);
    if (n) out.push({ ico: 'alerta', texto: `${n} pago${n === 1 ? '' : 's'} a proveedores sin acreditar hace más de ${dias} días`, ir: 'pagos', arg: 'sinacreditar' });
    let venc = 0;
    for (const { id } of q('SELECT id FROM proveedores WHERE activo = 1')) venc += estadoProveedor(id).resumenes.filter(x => x.falta > 0.009 && (x.vencimiento || x.fecha) <= hoy()).length;
    if (venc) out.push({ ico: 'reloj', texto: `${venc} resumen${venc === 1 ? '' : 'es'} vence${venc === 1 ? '' : 'n'} hoy o ya venció`, ir: 'principal' });
    const fj = fijosEntre(masDias(hoy(), -120), masDias(hoy(), 2), false);
    const fjAt = fj.filter(x => x.vence < hoy()), fjPr = fj.filter(x => x.vence >= hoy());
    if (fjAt.length) out.push({ ico: 'alerta', texto: `${fjAt.length} gasto${fjAt.length === 1 ? '' : 's'} fijo${fjAt.length === 1 ? '' : 's'} sin pagar: ${fjAt.slice(0, 3).map(x => x.fijo.nombre).join(', ')}${fjAt.length > 3 ? '…' : ''}`, ir: 'agenda' });
    if (fjPr.length) out.push({ ico: 'reloj', texto: `Vence${fjPr.length === 1 ? '' : 'n'} en 2 días: ${fjPr.map(x => x.fijo.nombre + ' (' + dmy(x.vence).slice(0, 5) + ')').join(', ')}`, ir: 'agenda' });
    const ch = chequesAviso().hoy, h = hoy();
    const at = ch.filter(c => c.fecha_pago < h), hy = ch.filter(c => c.fecha_pago === h), mn = ch.filter(c => c.fecha_pago > h);
    const tx = l => `${l.length} cheque${l.length === 1 ? '' : 's'} (${moneyTxt(sum(l, c => c.importe))})`;
    if (at.length) out.push({ ico: 'alerta', texto: `${tx(at)} ya tendría${at.length === 1 ? '' : 'n'} que haberse debitado: ¿lo${at.length === 1 ? '' : 's'} marcás?`, ir: 'cheques' });
    if (hy.length) out.push({ ico: 'cheque', texto: `Hoy se debita${hy.length === 1 ? '' : 'n'} ${tx(hy)}`, ir: 'cheques' });
    if (mn.length) out.push({ ico: 'cheque', texto: `Mañana se debita${mn.length === 1 ? '' : 'n'} ${tx(mn)}`, ir: 'cheques' });
    return out;
  });
  ruta('GET', '/api/informe', (d, args) => {
    const desde = fechaOk(args.get('desde') || hoy().slice(0, 5) + '01-01'), hasta = fechaOk(args.get('hasta') || hoy());
    const agr = args.get('agrupar') !== 'anio' ? 'substr(p.fecha,1,7)' : 'substr(p.fecha,1,4)';
    const base = "FROM pagos p LEFT JOIN proveedores v ON v.id = p.proveedor_id LEFT JOIN empleados e ON e.id = p.empleado_id LEFT JOIN cuentas c ON c.id = p.cuenta_id WHERE p.estado = 'ACTIVO' AND p.fecha BETWEEN ? AND ? ";
    const rng = [desde, hasta], periodos = {};
    for (const r of q(`SELECT ${agr} AS k, p.tipo, SUM(p.importe) AS t, COUNT(*) AS n ` + base + 'GROUP BY k, p.tipo', rng)) {
      const x = periodos[r.k] = periodos[r.k] || { periodo: r.k, PROVEEDOR: 0, GASTO: 0, SUELDO: 0, total: 0, n: 0 };
      x[r.tipo] = r2(r.t); x.total = r2(x.total + r.t); x.n += r.n;
    }
    const out = { desde, hasta, periodos: Object.values(periodos).sort((a, b) => a.periodo.localeCompare(b.periodo)),
      por_proveedor: q('SELECT v.nombre AS nombre, COUNT(*) AS n, SUM(p.importe) AS total ' + base + "AND p.tipo = 'PROVEEDOR' GROUP BY v.id ORDER BY total DESC", rng),
      por_categoria: q('SELECT p.categoria AS nombre, COUNT(*) AS n, SUM(p.importe) AS total ' + base + "AND p.tipo = 'GASTO' GROUP BY p.categoria ORDER BY total DESC", rng),
      por_empleado: q('SELECT e.nombre AS nombre, COUNT(*) AS n, SUM(p.importe) AS total ' + base + "AND p.tipo = 'SUELDO' GROUP BY e.id ORDER BY total DESC", rng),
      por_cuenta: q("SELECT COALESCE(c.nombre, 'Efectivo (sin cuenta)') AS nombre, c.tipo AS tipo, COUNT(*) AS n, SUM(p.importe) AS total " + base + 'GROUP BY c.id ORDER BY total DESC', rng),
      por_medio: q('SELECT p.medio AS nombre, COUNT(*) AS n, SUM(p.importe) AS total ' + base + 'GROUP BY p.medio ORDER BY total DESC', rng) };
    out.totales = Object.fromEntries(['PROVEEDOR', 'GASTO', 'SUELDO', 'total'].map(k => [k, r2(sum(out.periodos, x => x[k]))]));
    out.facturado_proveedores = r2(val("SELECT COALESCE(SUM(importe),0) FROM resumenes WHERE estado = 'ACTIVO' AND fecha BETWEEN ? AND ?", rng));
    return out;
  });
  function pagosCsv(args) {
    const [sql, par] = sqlPagos(args), l = q(sql + ' ORDER BY p.fecha, p.id', par);
    const c = v => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    const filas = [['Fecha', 'Tipo', 'A quién / qué', 'Importe', 'Medio', 'Desde', 'N° operación', 'Concepto', 'Período', 'Acreditado', 'Comprobantes', 'Estado']];
    for (const p of l) filas.push([dmy(p.fecha), { PROVEEDOR: 'Proveedor', GASTO: 'Gasto', SUELDO: 'Sueldo' }[p.tipo], p.proveedor || p.empleado || p.categoria, p.importe.toFixed(2).replace('.', ','),
      MEDIOS[p.medio] || p.medio, p.cuenta || '', p.operacion, p.concepto, p.periodo, p.acreditado ? 'Sí ' + dmy(p.acreditado_fecha) : (p.tipo === 'PROVEEDOR' ? 'No' : ''), p.n_adjuntos, p.estado]);
    return new Blob(['﻿' + filas.map(f => f.map(c).join(';')).join('\r\n')], { type: 'text/csv' });
  }

  /* ------------------------------------------------ GASTOS FIJOS (alquiler, internet, Plex, monotributos...): se cargan una vez y quedan "a pagar" cada mes */
  const MES = f => f.slice(0, 7);
  const masMeses = (p, n) => { let [y, m] = p.split('-').map(Number); m += n; while (m > 12) { m -= 12; y++; } while (m < 1) { m += 12; y--; } return `${y}-${String(m).padStart(2, '0')}`; };
  const diaDelMes = (p, dia) => { const [y, m] = p.split('-').map(Number), ult = new Date(y, m, 0).getDate(); return `${p}-${String(Math.min(Math.max(1, dia), ult)).padStart(2, '0')}`; };
  function pagoDeFijo(fid, periodo) {
    return q1("SELECT id, fecha, importe FROM pagos WHERE estado = 'ACTIVO' AND fijo_id = ? AND fijo_periodo = ? ORDER BY fecha DESC LIMIT 1", [fid, periodo]);
  }
  /* cada gasto fijo, mes por mes, entre dos fechas (los que no se pagaron ni se saltearon) */
  function fijosEntre(desde, hasta, conPagados) {
    const out = [];
    for (const g of q("SELECT f.*, c.nombre AS cuenta FROM gastos_fijos f LEFT JOIN cuentas c ON c.id = f.cuenta_id WHERE f.activo = 1 ORDER BY f.dia, f.nombre COLLATE NOCASE")) {
      const salt = new Set(q('SELECT periodo FROM gastos_fijos_salteados WHERE fijo_id = ?', [g.id]).map(r => r.periodo));
      let p = g.desde || MES(hoy());
      const cada = Math.max(1, +g.cada || 1), fin = MES(hasta);
      for (let i = 0; p <= fin && i < 400; i++, p = masMeses(p, cada)) {
        if (g.hasta && p > g.hasta) break;
        const vence = diaDelMes(p, +g.dia || 1);
        if (vence > hasta || vence < desde) continue;
        const pago = pagoDeFijo(g.id, p);
        if ((pago || salt.has(p)) && !conPagados) continue;
        out.push({ fijo: g, periodo: p, vence, pago, salteado: salt.has(p) });
      }
    }
    return out;
  }
  ruta('GET', '/api/fijos', () => {
    const h = hoy(), p = MES(h);
    return q("SELECT f.*, c.nombre AS cuenta FROM gastos_fijos f LEFT JOIN cuentas c ON c.id = f.cuenta_id ORDER BY f.activo DESC, f.dia, f.nombre COLLATE NOCASE").map(g => {
      /* el mes que corresponde mostrar: el más viejo sin pagar desde que empezó, o el de este mes */
      const pend = g.activo ? fijosEntre(diaDelMes(g.desde || p, 1), diaDelMes(masMeses(p, 1), 31), false).filter(x => x.fijo.id === g.id) : [];
      const actual = pend.find(x => x.periodo <= p) || pend[0] || null;
      const esteMes = pagoDeFijo(g.id, p);
      const ult = q1("SELECT fecha, importe FROM pagos WHERE estado = 'ACTIVO' AND fijo_id = ? ORDER BY fecha DESC LIMIT 1", [g.id]);
      return Object.assign(g, { proximo: actual && { periodo: actual.periodo, vence: actual.vence, vencido: actual.vence < h, dias: entreDias(h, actual.vence) },
        pagado_mes: esteMes, ultimo_pago: ult, salteado_mes: !!q1('SELECT 1 FROM gastos_fijos_salteados WHERE fijo_id = ? AND periodo = ?', [g.id, p]) });
    });
  });
  ruta('POST', '/api/fijos', d => {
    const nombre = txt(d.nombre, 60); if (!nombre) E('Ponele un nombre (ej. Alquiler, Internet Starlink)');
    const cat = txt(d.categoria, 40); if (!cat) E('Elegí qué gasto es');
    const dia = Math.trunc(num(d.dia)); if (!(dia >= 1 && dia <= 31)) E('El día del mes tiene que ser de 1 a 31');
    const imp = num(d.importe); if (!(imp >= 0)) E('Importe inválido');
    const cada = [1, 2, 3, 6, 12].includes(+d.cada) ? +d.cada : 1;
    const desde = /^\d{4}-\d{2}$/.test(d.desde || '') ? d.desde : MES(hoy()), hasta = /^\d{4}-\d{2}$/.test(d.hasta || '') ? d.hasta : '';
    const medio = MEDIOS[String(d.medio || '').toUpperCase()] ? String(d.medio).toUpperCase() : 'TRANSFERENCIA';
    const cuenta = +d.cuenta_id || null;
    const par = [nombre, cat, r2(imp), dia, cada, desde, hasta, cuenta, medio, d.variable ? 1 : 0, String(d.notas || '').trim().slice(0, 300)];
    let id = +d.id || 0;
    if (id) run('UPDATE gastos_fijos SET nombre=?, categoria=?, importe=?, dia=?, cada=?, desde=?, hasta=?, cuenta_id=?, medio=?, variable=?, notas=?, activo=1 WHERE id=?', [...par, id]);
    else id = run('INSERT INTO gastos_fijos(nombre, categoria, importe, dia, cada, desde, hasta, cuenta_id, medio, variable, notas, creado) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', [...par, ahora()]);
    anotar('Gasto fijo ' + (d.id ? 'modificado' : 'agregado'), `${nombre} · día ${dia} · ${moneyTxt(imp)}`);
    return { ok: true, id };
  });
  ruta('DELETE', '/api/fijos/<int>', (d, id) => {
    const g = q1('SELECT * FROM gastos_fijos WHERE id = ?', [+id]);
    if (g) { run('UPDATE gastos_fijos SET activo = 0 WHERE id = ?', [+id]); anotar('Gasto fijo dado de baja', g.nombre); }
    return { ok: true };
  });
  ruta('POST', '/api/fijos/<int>/saltear', (d, id) => {
    const p = /^\d{4}-\d{2}$/.test(d.periodo || '') ? d.periodo : E('Falta el mes');
    if (d.volver) run('DELETE FROM gastos_fijos_salteados WHERE fijo_id = ? AND periodo = ?', [+id, p]);
    else run('INSERT OR IGNORE INTO gastos_fijos_salteados(fijo_id, periodo) VALUES (?, ?)', [+id, p]);
    return { ok: true };
  });

  /* ------------------------------------------------ QUÉ HAY QUE PAGAR, día por día (resúmenes, cheques, sueldos y gastos fijos) */
  function agenda(dias) {
    const h = hoy(), hasta = masDias(h, dias), desdeAtras = masDias(h, -120), items = [];
    for (const p of q('SELECT * FROM proveedores WHERE activo = 1')) {
      for (const x of estadoProveedor(p.id).resumenes.filter(x => x.falta > 0.009)) {
        const f = x.vencimiento || x.fecha; if (f > hasta) continue;
        items.push({ tipo: 'RESUMEN', fecha: f, importe: x.falta, titulo: p.nombre + (x.subcuenta ? ' · ' + x.subcuenta : ''), subcuenta: x.subcuenta, detalle: `Resumen del ${dmy(x.fecha)}${x.numero ? ' · N° ' + x.numero : ''}${x.pagado > 0.009 ? ' · falta ' + moneyTxt(x.falta) + ' de ' + moneyTxt(x.importe) : ''}`, proveedor_id: p.id, resumen_id: x.id });
      }
    }
    for (const c of q("SELECT ch.*, v.nombre AS proveedor, cu.nombre AS cuenta FROM cheques ch LEFT JOIN proveedores v ON v.id = ch.proveedor_id LEFT JOIN cuentas cu ON cu.id = ch.cuenta_id WHERE ch.estado = 'PENDIENTE' AND ch.fecha_pago <= ? ORDER BY ch.fecha_pago", [hasta]))
      items.push({ tipo: 'CHEQUE', fecha: c.fecha_pago, importe: c.importe, titulo: (c.tipo === 'ECHEQ' ? 'eCheq' : 'Cheque') + (c.numero ? ' N° ' + c.numero : ''), detalle: `${c.proveedor || c.a_quien || ''}${c.cuenta ? ' · se debita de ' + c.cuenta : ''}`, cheque_id: c.id, cuenta: c.cuenta || '' });
    for (const e of q('SELECT * FROM empleados WHERE activo = 1 AND (COALESCE(valor_dia,0) > 0 OR COALESCE(saldo_inicial,0) != 0)')) {
      let v = viernesDe(h);
      for (let i = 0; v <= hasta && i < 10; i++, v = masDias(v, 7)) {
        const est = estadoEmpleado(e, v), imp = i === 0 ? est.a_pagar : est.semana.total;
        if (imp > 0.009) items.push({ tipo: 'SUELDO', fecha: v, importe: r2(imp), titulo: e.nombre, detalle: i === 0 ? 'Sueldo de esta semana' + (est.pagado > 0.009 ? ' (ya le pagaste ' + moneyTxt(est.pagado) + ')' : '') : 'Sueldo semana ' + dmy(masDias(v, -6)).slice(0, 5) + ' al ' + dmy(v).slice(0, 5) + ' (estimado)', empleado_id: e.id, viernes: v });
      }
    }
    for (const x of fijosEntre(desdeAtras, hasta, false))
      items.push({ tipo: 'FIJO', fecha: x.vence, importe: x.fijo.importe, titulo: x.fijo.nombre, detalle: `${x.fijo.categoria} · ${MESES_TXT[+x.periodo.slice(5) - 1]}${x.fijo.variable ? ' · importe aproximado' : ''}${x.fijo.cuenta ? ' · ' + x.fijo.cuenta : ''}`, fijo_id: x.fijo.id, periodo: x.periodo, categoria: x.fijo.categoria, medio: x.fijo.medio, cuenta_id: x.fijo.cuenta_id, variable: x.fijo.variable });
    for (const it of items) it.atrasado = it.fecha < h;
    items.sort((a, b) => a.fecha.localeCompare(b.fecha) || b.importe - a.importe);
    const cfg = getConfig(), saldo = cfg.saldo_banco === '' ? null : num(cfg.saldo_banco);
    return { hoy: h, hasta, items, saldo, saldo_fecha: cfg.saldo_banco_fecha || '', total: r2(sum(items, x => x.importe)),
      atrasado: r2(sum(items.filter(x => x.atrasado), x => x.importe)), semana: r2(sum(items.filter(x => x.fecha <= masDias(h, 7)), x => x.importe)) };
  }
  const MESES_TXT = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  ruta('GET', '/api/agenda', (d, args) => agenda(Math.min(120, Math.max(7, +(args && args.get('dias')) || 30))));
  ruta('POST', '/api/agenda/saldo', d => {
    const v = String(d.saldo ?? '').trim();
    run("INSERT OR REPLACE INTO config(clave, valor) VALUES ('saldo_banco', ?)", [v === '' ? '' : String(r2(num(v)))]);
    run("INSERT OR REPLACE INTO config(clave, valor) VALUES ('saldo_banco_fecha', ?)", [v === '' ? '' : hoy()]);
    return { ok: true };
  });

  /* ------------------------------------------------ ORDENAR LAS CATEGORÍAS DE GASTOS (propuesta a partir de lo cargado) */
  const CAT_FARMACIA = ['Alquiler farmacia', 'Internet y teléfono', 'Luz', 'Agua', 'Gas', 'Sistema Plex', 'Impuestos', 'Monotributos y autónomos', 'Sueldos y comisiones',
    'Contador', 'Seguro', 'Limpieza', 'Equipamiento y mantenimiento', 'Obra y construcción', 'Compras a proveedores', 'Otros'];
  const CAT_PERSONAL = ['Alquiler casa', 'Tarjetas', 'Salud', 'Vehículos', 'Comidas', 'Super y casa', 'Educación', 'Mascotas', 'Personales'];
  const sinTilde = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  function sugerirCategoria(cat, concepto) {
    const c = sinTilde(cat), t = sinTilde(concepto), ambos = c + ' ' + t, tiene = re => re.test(ambos);
    if (/alquiler/.test(c)) return /hogar|casa|depto|departamento/.test(t) ? 'Alquiler casa' : 'Alquiler farmacia';
    if (/plex/.test(ambos)) return 'Sistema Plex';
    if (/internet|telefono|starlink|celular|wifi/.test(c) || /starlink|internet|wifi/.test(t)) return 'Internet y teléfono';
    if (/^luz|energia|secheep/.test(c) || /\bluz\b|secheep/.test(t)) return 'Luz';
    if (/^agua/.test(c) || /\bagua\b|sameep|bidon/.test(t)) return 'Agua';
    if (/^gas/.test(c)) return 'Gas';
    if (tiene(/monotributo|autonomo/)) return 'Monotributos y autónomos';
    if (/impuesto|arca|afip|iibb|ii ?bb|ingresos brutos|municipal|tasa/.test(c) || /arca|afip|iibb|ii ?bb|ingresos brutos/.test(t)) return 'Impuestos';
    if (/sueldo|comision|aguinaldo/.test(c)) return 'Sueldos y comisiones';
    if (/contador/.test(ambos)) return 'Contador';
    if (/seguro/.test(c)) return 'Seguro';
    if (tiene(/toyota|nafta|combustible|moto|auto\b|lavado auto|patente|cubierta|taller|mecanic/)) return 'Vehículos';
    if (/limpieza/.test(c)) return /acolchado|ropa|casa/.test(t) ? 'Super y casa' : 'Limpieza';
    if (/construc|obra/.test(c) || /techad|albañil|albanil|construc|obra\b|materiales|frasco/.test(t)) return 'Obra y construcción';
    if (/heladera|exhibidora|termo|luces|mantel|mueble|equipo|aire|reparac|manten|arreglo/.test(ambos)) return 'Equipamiento y mantenimiento';
    if (/naranja|visa|master|tarjeta|resumen/.test(t) && /personal|otro|tarjeta/.test(c)) return 'Tarjetas';
    if (/dentist|medic|odont|farmacia personal|analisis|clinica|salud/.test(t) || /salud/.test(c)) return 'Salud';
    if (/comida|almuerzo|cena|restaurant|delivery/.test(ambos)) return 'Comidas';
    if (/ingles|colegio|escuela|curso|cuota escolar|facultad|educacion/.test(ambos)) return 'Educación';
    if (/veterin|mascota|perro|gato/.test(ambos)) return 'Mascotas';
    if (/verduler|chino|super|carnic|almacen|mercado\b/.test(ambos)) return 'Super y casa';
    if (/farmar|barrichi|adn\b|lidherma|droguer|laborat|cosmet/.test(t)) return 'Compras a proveedores';
    if (/personal/.test(c)) return 'Personales';
    if (/^otros?$/.test(c)) return 'Otros';
    return cat || 'Otros';
  }
  const listaCfg = k => String(getConfig()[k] || '').split(',').map(s => s.trim()).filter(Boolean);
  ruta('GET', '/api/gastos/ordenar', () => {
    const grupos = q("SELECT categoria, concepto, COUNT(*) AS n, SUM(importe) AS total, MAX(fecha) AS ultima FROM pagos WHERE tipo = 'GASTO' AND estado = 'ACTIVO' GROUP BY categoria, concepto ORDER BY categoria COLLATE NOCASE, total DESC");
    for (const g of grupos) { g.total = r2(g.total); g.sugerida = sugerirCategoria(g.categoria, g.concepto); }
    const fijos = q('SELECT id, nombre, categoria FROM gastos_fijos WHERE activo = 1');
    for (const f of fijos) f.sugerida = sugerirCategoria(f.categoria, f.nombre);
    return { grupos, fijos, farmacia: CAT_FARMACIA, personal: CAT_PERSONAL, actuales: listaCfg('categorias_gasto'), personales_actuales: listaCfg('categorias_personales') };
  });
  ruta('POST', '/api/gastos/ordenar', d => {
    const cats = (d.categorias || []).map(s => txt(s, 40)).filter(Boolean), pers = (d.personales || []).map(s => txt(s, 40)).filter(s => cats.includes(s));
    if (!cats.length) E('Faltan las categorías');
    let n = 0;
    for (const c of d.cambios || []) {
      const a = txt(c.a, 40); if (!a || !cats.includes(a)) continue;
      const de = String(c.categoria ?? ''), con = String(c.concepto ?? '');
      run("UPDATE pagos SET categoria = ? WHERE tipo = 'GASTO' AND categoria = ? AND COALESCE(concepto,'') = ?", [a, de, con]);
      n += val('SELECT changes()');
    }
    for (const f of d.fijos || []) { const a = txt(f.a, 40); if (a && cats.includes(a)) run('UPDATE gastos_fijos SET categoria = ? WHERE id = ?', [a, +f.id]); }
    run("INSERT OR REPLACE INTO config(clave, valor) VALUES ('categorias_gasto', ?)", [cats.join(',')]);
    run("INSERT OR REPLACE INTO config(clave, valor) VALUES ('categorias_personales', ?)", [pers.join(',')]);
    anotar('Categorías de gastos ordenadas', `${n} pagos cambiados de categoría`);
    return { ok: true, cambiados: n };
  });

  /* ------------------------------------------------ copias: el mismo .zip que la PC (datos/pagos.db + datos/adjuntos) */
  async function copiaZip() {
    const ent = [{ nombre: 'datos/pagos.db', datos: DB.export() }];
    for (const k of await idbKeys('archivos')) { const b = await idbGet('archivos', k); ent.push({ nombre: 'datos/adjuntos/' + k, datos: new Uint8Array(await b.arrayBuffer()) }); }
    return ZIP.crear(ent);
  }
  async function restaurar(file) {
    const cab = new Uint8Array(await file.slice(0, 16).arrayBuffer()), txtc = String.fromCharCode(...cab);
    if (txtc.startsWith('SQLite format 3')) { const b = new Uint8Array(await file.arrayBuffer()); const n = probarBase(b); await reemplazarBase(b, null); return n; }
    if (cab[0] !== 0x50 || cab[1] !== 0x4b) E('Elegí la copia: el .zip de la copia completa (de la PC o del celular) o el archivo pagos.db');
    const ents = await ZIP.leer(file);
    const db = ents.find(e => /(^|\/)pagos(_[\d-]+)?\.db$/i.test(e.nombre));
    if (!db) E('Ese .zip no tiene la base de Pagos Farmacia (pagos.db)');
    const bytes = await db.datos(), n = probarBase(bytes), archivos = {};
    for (const e of ents) { const m = e.nombre.match(/(?:^|\/)adjuntos\/([^/]+)$/); if (m && m[1]) archivos[m[1]] = new Blob([await e.datos()], { type: /\.pdf$/i.test(m[1]) ? 'application/pdf' : 'image/jpeg' }); }
    await reemplazarBase(bytes, archivos);
    return Object.assign(n, { archivos: Object.keys(archivos).length });
  }
  /* una copia por día adentro del celular (las últimas 7, sin los comprobantes) */
  async function copiaDiaria(forzar) {
    try {
      const k = (forzar ? 'antes-' + ahora().replace(/[: ]/g, '-') : 'dia-' + hoy());
      if (!forzar && await idbGet('copias', k)) return;
      await idbPut('copias', k, DB.export());
      const todas = (await idbKeys('copias')).sort((a, b) => a.slice(-19).localeCompare(b.slice(-19)));
      const dias = todas.filter(x => x.startsWith('dia-')), antes = todas.filter(x => x.startsWith('antes-'));
      for (const x of [...dias.slice(0, Math.max(0, dias.length - 7)), ...antes.slice(0, Math.max(0, antes.length - 3))]) await idbDel('copias', x);
    } catch (e) { console.warn('copia diaria', e); }
  }
  async function copiasInternas() {
    const l = [];
    for (const k of (await idbKeys('copias'))) { const b = await idbGet('copias', k); l.push({ k, tam: b.length, fecha: k.startsWith('dia-') ? k.slice(4) : k.slice(6) }); }
    return l.sort((a, b) => b.fecha.localeCompare(a.fecha));
  }
  async function volverACopia(k) { const b = await idbGet('copias', k); if (!b) E('No se encontró esa copia'); await reemplazarBase(b, null); }

  /* ------------------------------------------------ el "servidor": atiende los pedidos que antes iban a la PC */
  async function atender(metodo, url, cuerpo) {
    const u = new URL(url, location.href), path = u.pathname.replace(/^.*?(\/api\/)/, '/api/');
    if (metodo === 'POST' && path === '/api/adjuntos') { const r = await adjuntosSubir(cuerpo); await guardarBase(); return r; }
    if (metodo === 'POST' && path === '/api/iibb/comprobante') { const r = await iibbComprobante(cuerpo); await guardarBase(); return r; }
    for (const [re, f] of R[metodo] || []) {
      const m = path.match(re); if (!m) continue;
      let datos = {};
      if (cuerpo && typeof cuerpo === 'string') { try { datos = JSON.parse(cuerpo); } catch (e) { datos = {}; } }
      const r = await f(datos, ...m.slice(1).map(decodeURIComponent), u.searchParams);
      if (metodo !== 'GET') await guardarBase();
      return r;
    }
    throw Object.assign(new Error('No existe: ' + path), { status: 404 });
  }

  return { abrir, atender, comprobante, nombreDescarga, pagosCsv, copiaZip, restaurar, copiaDiaria, copiasInternas, volverACopia, probarBase, ErrorNegocio,
    cfg: getConfig, idbGet, idbPut, idbDel, idbKeys, ultimaCopia: () => val("SELECT valor FROM config WHERE clave = '_ultima_copia'") || '',
    marcarCopia: async () => { run("INSERT OR REPLACE INTO config(clave, valor) VALUES ('_ultima_copia', ?)", [ahora()]); await guardarBase(); },
    resumen: () => ({ pagos: val("SELECT COUNT(*) FROM pagos WHERE estado = 'ACTIVO'"), proveedores: val('SELECT COUNT(*) FROM proveedores'), adjuntos: val('SELECT COUNT(*) FROM adjuntos') }),
    _db: () => DB, _q: q };
})();
