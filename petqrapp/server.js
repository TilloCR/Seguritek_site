const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const qs = require('querystring');

const PORT = 3000;
const DB_FILE = 'petqrapp.json';
const UPLOADS_DIR = 'public/uploads';
const SESSION_SECRET = crypto.randomUUID();
const MIME = { '.css': 'text/css', '.js': 'text/javascript', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon', '.svg': 'image/svg+xml' };

let db = { pets: [] };
function loadDB() {
  try { db = JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); } catch (e) { db = { pets: [] }; }
}
function saveDB() { fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf8'); }
function findPet(id) { return db.pets.find(p => p.id === id); }
function upsertPet(id, data) {
  const idx = db.pets.findIndex(p => p.id === id);
  if (idx >= 0) { db.pets[idx] = { ...db.pets[idx], ...data }; } else { db.pets.push({ id, ...data }); }
  saveDB();
}
function delPet(id) { db.pets = db.pets.filter(p => p.id !== id); saveDB(); }
loadDB();
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

function esc(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

function html(title, content) {
  return `<!DOCTYPE html>
<html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0">
<title>${esc(title)}</title><link rel="stylesheet" href="/css/style.css"></head><body>
<div class="container">${content}</div></body></html>`;
}

function parseCookies(h) {
  const c = {};
  if (h) h.split(';').forEach(p => { const m = p.trim().match(/^(.+?)=(.+)$/); if (m) c[m[1].trim()] = m[2]; });
  return c;
}
function getSession(req) {
  const c = parseCookies(req.headers.cookie);
  if (!c.petqr_sess) return null;
  try {
    const [data, sig] = c.petqr_sess.split('.');
    if (sig !== crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('hex').slice(0, 16)) return null;
    return JSON.parse(Buffer.from(data, 'base64').toString());
  } catch (e) { return null; }
}
function setSession(res, data) {
  const str = Buffer.from(JSON.stringify(data)).toString('base64');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(str).digest('hex').slice(0, 16);
  res.setHeader('Set-Cookie', `petqr_sess=${str}.${sig}; Path=/; HttpOnly; Max-Age=86400`);
}
function clearSession(res) {
  res.setHeader('Set-Cookie', 'petqr_sess=; Path=/; HttpOnly; Max-Age=0');
}

function parseBody(req, cb) {
  const ct = req.headers['content-type'] || '';
  const chunks = [];
  req.on('data', c => chunks.push(c));
  req.on('end', () => {
    const buf = Buffer.concat(chunks);
    if (ct.startsWith('application/x-www-form-urlencoded')) {
      cb(qs.parse(buf.toString()));
    } else if (ct.startsWith('multipart/form-data')) {
      const boundary = ct.match(/boundary=(.+)/)?.[1];
      if (!boundary) return cb({});
      const parts = {};
      const raw = buf.toString('binary');
      const del = '--' + boundary;
      let start = raw.indexOf(del);
      while (start >= 0) {
        let end = raw.indexOf(del, start + 1);
        if (end === -1) break;
        const block = raw.slice(start + del.length, end);
        const idx = block.indexOf('\r\n\r\n');
        if (idx === -1) { start = end; continue; }
        const head = block.slice(2, idx);
        let bodyRaw = block.slice(idx + 4);
        bodyRaw = bodyRaw.replace(/\r\n$/, '');
        const nm = head.match(/name="([^"]+)"/);
        if (!nm) { start = end; continue; }
        if (head.includes('filename=')) {
          const fn = head.match(/filename="([^"]+)"/);
          parts[nm[1]] = { filename: fn ? fn[1] : 'file', data: Buffer.from(bodyRaw, 'binary') };
        } else {
          parts[nm[1]] = bodyRaw;
        }
        start = end;
      }
      cb(parts);
    } else {
      cb({});
    }
  });
}

function serveStatic(url, res) {
  let fp = path.join('public', url === '/' ? 'index.html' : url);
  if (fp.includes('..')) { res.writeHead(403); res.end(); return; }
  try {
    const data = fs.readFileSync(fp);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(fp)] || 'application/octet-stream' });
    res.end(data);
  } catch (e) { res.writeHead(404); res.end(); }
}

// ---- Pages ----
function pageIndex(res) {
  send(res, html('PetQR', `
    <div class="card landing">
      <div class="logo">&#x1f43e;</div>
      <h1>PetQR</h1>
      <p class="subtitle">Identificación digital para tu mascota</p>
      <p class="desc">Escanea el código QR de tu placa para registrar o ver el perfil de tu mascota.</p>
    </div>`));
}

function pageRegister(petId, error, res) {
  send(res, html('Registrar - PetQR', `
    <div class="card form-card">
      <div class="logo">&#x1f43e;</div>
      <h1>Registrar Mascota</h1>
      <p>Completa los datos para activar tu placa <strong>${esc(petId)}</strong>.</p>
      ${error ? `<div class="error-msg">${esc(error)}</div>` : ''}
      <form action="/register" method="POST" enctype="multipart/form-data">
        <input type="hidden" name="pet_id" value="${esc(petId)}">
        <h2>Datos de la mascota</h2>
        <div class="form-group"><label>Nombre *</label><input type="text" name="pet_name" required></div>
        <div class="form-group"><label>Tipo *</label>
          <select name="pet_type" required>
            <option value="">Selecciona...</option>
            <option value="Perro">Perro</option><option value="Gato">Gato</option>
            <option value="Conejo">Conejo</option><option value="Hamster">Hamster</option>
            <option value="Ave">Ave</option><option value="Otro">Otro</option>
          </select>
        </div>
        <div class="form-group"><label>Raza</label><input type="text" name="pet_breed"></div>
        <div class="form-group"><label>Edad</label><input type="text" name="pet_age" placeholder="Ej: 2 años"></div>
        <h2>Datos del dueño</h2>
        <div class="form-group"><label>Nombre *</label><input type="text" name="owner_name" required></div>
        <div class="form-group"><label>Teléfono *</label><input type="tel" name="owner_phone" required placeholder="+54 11 1234 5678"></div>
        <div class="form-group"><label>Tel. alternativo</label><input type="tel" name="owner_alt_phone"></div>
        <div class="form-group"><label>Email</label><input type="email" name="owner_email"></div>
        <h2>Acceso para editar</h2>
        <div class="form-group"><label>Contraseña *</label><input type="password" name="password" required minlength="4" placeholder="Para editar datos después"></div>
        <h2>Foto</h2>
        <div class="form-group"><input type="file" name="photo" accept="image/*"></div>
        <button type="submit" class="btn btn-primary btn-full">Activar placa y crear perfil</button>
      </form>
    </div>`));
}

function pageProfile(pet, isOwner, loginError, res) {
  const photo = pet.photo ? `<img src="${esc(pet.photo)}" alt="${esc(pet.pet_name)}">` : '<div class="photo-placeholder">&#x1f43e;</div>';
  const ownerBar = isOwner
    ? `<div class="owner-bar"><span>&#x1f512; Eres el dueño de este perfil</span>
       <div class="owner-actions"><a href="/edit?id=${esc(pet.id)}" class="btn-sm btn-edit">Editar</a>
       <a href="/logout?id=${esc(pet.id)}" class="btn-sm btn-logout">Cerrar sesión</a></div></div>`
    : `<button class="btn-login-toggle" onclick="document.getElementById('login-form').style.display='block'">&#x1f512; Dueño? Inicia sesión</button>`;
  const loginF = `<div id="login-form" class="login-form" style="display:${loginError?'block':'none'}">
    <form action="/login" method="POST">
      <input type="hidden" name="pet_id" value="${esc(pet.id)}">
      <input type="password" name="password" placeholder="Contraseña" required>
      <button type="submit" class="btn btn-primary btn-sm">Entrar</button>
    </form>${loginError ? '<p class="error-msg">Credenciales incorrectas</p>' : ''}</div>`;
  send(res, html(`${pet.pet_name} - PetQR`, `
    <div class="card profile-card">
      ${ownerBar}
      <div class="profile-photo">${photo}</div>
      <h1>${esc(pet.pet_name)}</h1>
      <span class="badge">${esc(pet.pet_type)}</span>
      <div class="info-section">
        ${pet.pet_breed ? `<p class="info"><strong>Raza:</strong> ${esc(pet.pet_breed)}</p>` : ''}
        ${pet.pet_age ? `<p class="info"><strong>Edad:</strong> ${esc(pet.pet_age)}</p>` : ''}
      </div>
      <hr>
      <div class="info-section">
        <h2>Datos del dueño</h2>
        <p class="info"><strong>Nombre:</strong> ${esc(pet.owner_name)}</p>
        <p class="info"><strong>Teléfono:</strong> <a href="tel:${esc(pet.owner_phone)}">${esc(pet.owner_phone)}</a></p>
        ${pet.owner_alt_phone ? `<p class="info"><strong>Tel. alternativo:</strong> <a href="tel:${esc(pet.owner_alt_phone)}">${esc(pet.owner_alt_phone)}</a></p>` : ''}
        ${pet.owner_email ? `<p class="info"><strong>Email:</strong> <a href="mailto:${esc(pet.owner_email)}">${esc(pet.owner_email)}</a></p>` : ''}
      </div>
      ${loginF}
      <p class="footer-text">PetQR - Identificación digital para mascotas</p>
    </div>`));
}

function pageEdit(pet, error, res) {
  const sel = (v) => pet.pet_type === v ? 'selected' : '';
  send(res, html('Editar - PetQR', `
    <div class="card form-card">
      <div class="logo">&#x1f43e;</div>
      <h1>Editar perfil</h1>
      <p>Actualiza los datos de <strong>${esc(pet.pet_name)}</strong></p>
      ${error ? `<div class="error-msg">${esc(error)}</div>` : ''}
      <form action="/edit" method="POST" enctype="multipart/form-data">
        <input type="hidden" name="pet_id" value="${esc(pet.id)}">
        <h2>Datos de la mascota</h2>
        <div class="form-group"><label>Nombre *</label><input type="text" name="pet_name" value="${esc(pet.pet_name)}" required></div>
        <div class="form-group"><label>Tipo *</label>
          <select name="pet_type" required>
            <option value="Perro" ${sel('Perro')}>Perro</option><option value="Gato" ${sel('Gato')}>Gato</option>
            <option value="Conejo" ${sel('Conejo')}>Conejo</option><option value="Hamster" ${sel('Hamster')}>Hamster</option>
            <option value="Ave" ${sel('Ave')}>Ave</option><option value="Otro" ${sel('Otro')}>Otro</option>
          </select>
        </div>
        <div class="form-group"><label>Raza</label><input type="text" name="pet_breed" value="${esc(pet.pet_breed||'')}"></div>
        <div class="form-group"><label>Edad</label><input type="text" name="pet_age" value="${esc(pet.pet_age||'')}"></div>
        <h2>Datos del dueño</h2>
        <div class="form-group"><label>Nombre *</label><input type="text" name="owner_name" value="${esc(pet.owner_name)}" required></div>
        <div class="form-group"><label>Teléfono *</label><input type="tel" name="owner_phone" value="${esc(pet.owner_phone)}" required></div>
        <div class="form-group"><label>Tel. alternativo</label><input type="tel" name="owner_alt_phone" value="${esc(pet.owner_alt_phone||'')}"></div>
        <div class="form-group"><label>Email</label><input type="email" name="owner_email" value="${esc(pet.owner_email||'')}"></div>
        <h2>Cambiar contraseña</h2>
        <div class="form-group"><label>Nueva contraseña (dejar vacío para mantener)</label><input type="password" name="password" placeholder="Solo si quieres cambiarla"></div>
        <h2>Foto</h2>
        ${pet.photo ? `<div class="current-photo"><img src="${esc(pet.photo)}" style="width:100px;height:100px;border-radius:50%;object-fit:cover;margin-bottom:10px;"><p style="font-size:12px;color:#888;">Foto actual</p></div>` : ''}
        <div class="form-group"><input type="file" name="photo" accept="image/*"></div>
        <button type="submit" class="btn btn-primary btn-full">Guardar cambios</button>
        <a href="/?id=${esc(pet.id)}" class="btn btn-secondary btn-full" style="margin-top:10px;display:block;text-align:center;">Cancelar</a>
      </form>
    </div>`));
}

function pageDashboard(host, res) {
  const baseUrl = 'http://' + host;
  const plates = [...db.pets].reverse();
  const total = plates.length;
  const registered = plates.filter(p => p.registered).length;
  const pending = total - registered;
  const rows = plates.map(p => `
    <tr class="${p.registered ? '' : 'row-pending'}">
      <td><strong>${esc(p.id)}</strong></td>
      <td>${p.registered ? '<span class="status-badge ok">Registrada</span>' : '<span class="status-badge no">Pendiente</span>'}</td>
      <td>${esc(p.pet_name || '-')}</td>
      <td>${esc(p.owner_name || '-')}</td>
      <td>${esc(p.owner_phone || '-')}</td>
      <td class="actions">
        <a href="/qr/${esc(p.id)}" class="btn-sm btn-qr" target="_blank">QR</a>
        <a href="/?id=${esc(p.id)}" class="btn-sm btn-view" target="_blank">Ver</a>
        <form action="/dashboard/delete" method="POST" style="display:inline" onsubmit="return confirm('Eliminar placa ${esc(p.id)}?')">
          <input type="hidden" name="id" value="${esc(p.id)}">
          <button type="submit" class="btn-sm btn-del">X</button>
        </form>
      </td>
    </tr>`).join('');

  send(res, html('Dashboard - PetQR', `
    <link rel="stylesheet" href="/css/dashboard.css">
    <div class="dash-container" style="max-width:1100px;margin:0 auto;padding:30px 20px;">
      <header class="dash-header"><h1>&#x1f43e; PetQR Dashboard</h1><p>Gestiona tus placas QR para mascotas</p></header>
      <div class="stats-row">
        <div class="stat-card total"><span>${total}</span> Total</div>
        <div class="stat-card registered"><span>${registered}</span> Registradas</div>
        <div class="stat-card pending"><span>${pending}</span> Pendientes</div>
      </div>
      <div class="dash-grid">
        <div class="dash-card">
          <h2>Generar nuevas placas</h2>
          <form action="/dashboard/generate" method="POST" class="gen-form">
            <div class="gen-row">
              <div class="form-group"><label>Prefijo</label><input type="text" name="prefix" value="MASCOTA" required></div>
              <div class="form-group"><label>Cantidad</label>
                <select name="count"><option>1</option><option>5</option><option>10</option><option>20</option><option>50</option><option>100</option></select></div>
            </div>
            <button type="submit" class="btn btn-primary btn-full">Generar placas</button>
          </form>
        </div>
        <div class="dash-card">
          <h2>Instrucciones</h2>
          <ol class="dash-instructions">
            <li>Crea placas con un prefijo (ej: MIK, LUNA)</li>
            <li>Se generarán los QR automáticamente</li>
            <li>Usa QR para descargar/imprimir</li>
            <li>El QR va impreso en la placa de aluminio</li>
            <li>1er escaneo: registro. Siguientes: perfil</li>
          </ol>
        </div>
      </div>
      <div class="dash-card table-card">
        <h2>Placas generadas</h2>
        ${plates.length === 0 ? '<p class="empty">No hay placas. Crea una arriba.</p>' : `
        <div class="table-responsive"><table class="dash-table">
          <thead><tr><th>ID</th><th>Estado</th><th>Mascota</th><th>Dueño</th><th>Teléfono</th><th>Acciones</th></tr></thead>
          <tbody>${rows}</tbody>
        </table></div>`}
      </div>
    </div>`));
}

function pageQR(id, host, res) {
  const url = `http://${host}/?id=${id}`;
  send(res, html('QR - ' + id, `
    <link rel="stylesheet" href="/css/qr.css">
    <div class="card qr-view">
      <h1>&#x1f43e; PetQR</h1>
      <div class="qr-id">${esc(id)}</div>
      <div id="qrcode"></div>
      <div class="qr-url"><a href="${esc(url)}">${esc(url)}</a></div>
      <button class="btn btn-primary" onclick="window.print()">Imprimir QR</button>
      <br><br>
      <a href="/dashboard" class="btn btn-primary">Volver al dashboard</a>
    </div>
    <script src="https://cdn.jsdelivr.net/npm/qrcodejs@1.0.0/qrcode.min.js"></script>
    <script>new QRCode(document.getElementById('qrcode'),{text:'${esc(url)}',width:250,height:250});</script>`));
}

function send(res, html) {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(html);
}

// ---- Router ----
function route(req, res) {
  const url = req.url.split('?')[0];
  const params = qs.parse(req.url.split('?')[1] || '');
  const sess = getSession(req);
  const host = req.headers.host || ('localhost:' + PORT);

  if (req.method === 'GET' && url.match(/\.(css|js|png|jpg|jpeg|gif|webp|ico|svg)$/))
    return serveStatic(req.url, res);

  if (req.method === 'GET' && url === '/') {
    if (params.id) {
      const pet = findPet(params.id);
      if (pet && pet.registered)
        return pageProfile(pet, sess && sess.petId === params.id, params.error || null, res);
      return res.writeHead(302, { Location: '/register?id=' + params.id }).end();
    }
    return pageIndex(res);
  }

  if (req.method === 'GET' && url === '/register') {
    if (!params.id) return res.writeHead(302, { Location: '/dashboard' }).end();
    return pageRegister(params.id, null, res);
  }

  if (req.method === 'POST' && url === '/register')
    return parseBody(req, f => {
      if (!f.pet_id || !f.pet_name || !f.pet_type || !f.owner_name || !f.owner_phone)
        return pageRegister(f.pet_id, 'Nombre de mascota, tipo, dueño y teléfono son obligatorios', res);
      const hash = f.password ? crypto.scryptSync(f.password, 'salt', 64).toString('hex') : null;
      let photo = null;
      if (f.photo && f.photo.data) {
        photo = '/uploads/' + f.photo.filename;
        fs.writeFileSync(path.join(UPLOADS_DIR, f.photo.filename), f.photo.data);
      }
      upsertPet(f.pet_id, { pet_name: f.pet_name, pet_type: f.pet_type, pet_breed: f.pet_breed || null,
        pet_age: f.pet_age || null, owner_name: f.owner_name, owner_phone: f.owner_phone,
        owner_email: f.owner_email || null, owner_alt_phone: f.owner_alt_phone || null,
        photo, password: hash, registered: 1 });
      setSession(res, { petId: f.pet_id });
      res.writeHead(302, { Location: '/?id=' + f.pet_id }).end();
    });

  if (req.method === 'POST' && url === '/login')
    return parseBody(req, f => {
      const pet = findPet(f.pet_id);
      if (!pet || !pet.password) return res.writeHead(302, { Location: '/?id=' + f.pet_id + '&error=1' }).end();
      if (crypto.scryptSync(f.password, 'salt', 64).toString('hex') !== pet.password)
        return res.writeHead(302, { Location: '/?id=' + f.pet_id + '&error=1' }).end();
      setSession(res, { petId: f.pet_id });
      res.writeHead(302, { Location: '/?id=' + f.pet_id }).end();
    });

  if (url === '/logout') { clearSession(res); return res.writeHead(302, { Location: '/?id=' + (params.id || '') }).end(); }

  if (req.method === 'GET' && url === '/edit') {
    if (!params.id || !sess || sess.petId !== params.id) return res.writeHead(302, { Location: '/?id=' + params.id }).end();
    const pet = findPet(params.id);
    return pet ? pageEdit(pet, null, res) : res.writeHead(302, { Location: '/dashboard' }).end();
  }

  if (req.method === 'POST' && url === '/edit')
    return parseBody(req, f => {
      if (!sess || sess.petId !== f.pet_id) return res.writeHead(302, { Location: '/?id=' + f.pet_id }).end();
      const upd = { pet_name: f.pet_name, pet_type: f.pet_type, pet_breed: f.pet_breed || null,
        pet_age: f.pet_age || null, owner_name: f.owner_name, owner_phone: f.owner_phone,
        owner_email: f.owner_email || null, owner_alt_phone: f.owner_alt_phone || null };
      if (f.photo && f.photo.data) {
        upd.photo = '/uploads/' + f.photo.filename;
        fs.writeFileSync(path.join(UPLOADS_DIR, f.photo.filename), f.photo.data);
      }
      if (f.password && f.password.length > 0) upd.password = crypto.scryptSync(f.password, 'salt', 64).toString('hex');
      upsertPet(f.pet_id, upd);
      res.writeHead(302, { Location: '/?id=' + f.pet_id }).end();
    });

  if (url === '/dashboard') return pageDashboard(host, res);

  if (req.method === 'POST' && url === '/dashboard/generate')
    return parseBody(req, f => {
      const num = parseInt(f.count) || 1;
      for (let i = 1; i <= num; i++) { const id = (f.prefix + i).toUpperCase(); if (!findPet(id)) upsertPet(id, { registered: 0 }); }
      res.writeHead(302, { Location: '/dashboard' }).end();
    });

  if (req.method === 'POST' && url === '/dashboard/delete')
    return parseBody(req, f => { delPet(f.id); res.writeHead(302, { Location: '/dashboard' }).end(); });

  const qrM = url.match(/^\/qr\/(.+)$/);
  if (qrM) return pageQR(qrM[1], host, res);

  res.writeHead(404); res.end('Not found');
}

http.createServer(route).listen(PORT, '0.0.0.0', () => {
  console.log(`PetQR App corriendo en http://localhost:${PORT}`);
});
