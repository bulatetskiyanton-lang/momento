// Сервер «Пам’ятай»: отдаёт игру из public/, а по адресам /api/* принимает данные кабинета тестеров.
// Всё хранится в одном Durable Object с SQLite внутри: отдельную базу в Cloudflare создавать не нужно.
import { DurableObject } from 'cloudflare:workers';

const J = (o, st = 200) => new Response(JSON.stringify(o), { status: st, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const clean = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f]/g, ' ').slice(0, n);
const okSid = s => /^[a-z0-9]{6,24}$/i.test(s || '');

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);
    const stub = env.STORE.get(env.STORE.idFromName('main'));
    return stub.fetch(req);
  },
};

export class Store extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS sessions(sid TEXT PRIMARY KEY, tag TEXT, dev TEXT, ua TEXT, created INTEGER, last INTEGER, step TEXT, ch INTEGER DEFAULT 1, end1 INTEGER, end2 INTEGER, hints INTEGER DEFAULT 0, state TEXT);
      CREATE TABLE IF NOT EXISTS events(id INTEGER PRIMARY KEY AUTOINCREMENT, sid TEXT, t INTEGER, k TEXT, s TEXT, x TEXT);
      CREATE INDEX IF NOT EXISTS ev_sid ON events(sid, t);
      CREATE TABLE IF NOT EXISTS feedback(id INTEGER PRIMARY KEY AUTOINCREMENT, sid TEXT, ch INTEGER, text TEXT, voice INTEGER, created INTEGER);
      CREATE TABLE IF NOT EXISTS voices(id INTEGER PRIMARY KEY AUTOINCREMENT, sid TEXT, ch INTEGER, mime TEXT, size INTEGER, secs REAL, created INTEGER);
      CREATE TABLE IF NOT EXISTS chunks(vid INTEGER, n INTEGER, data BLOB, PRIMARY KEY(vid, n));
      CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);
    `);
  }

  one(q, ...a) { const r = this.sql.exec(q, ...a).toArray(); return r[0] || null; }
  all(q, ...a) { return this.sql.exec(q, ...a).toArray(); }

  touch(sid, tag, dev, ua) {
    const now = Date.now();
    if (this.one('SELECT sid FROM sessions WHERE sid=?', sid)) {
      this.sql.exec('UPDATE sessions SET last=?, tag=COALESCE(NULLIF(?,\'\'),tag), dev=COALESCE(NULLIF(?,\'\'),dev) WHERE sid=?', now, tag, dev, sid);
    } else {
      const n = this.one('SELECT COUNT(*) AS c FROM sessions').c;
      if (n > 20000) return false;
      this.sql.exec('INSERT INTO sessions(sid,tag,dev,ua,created,last) VALUES(?,?,?,?,?,?)', sid, tag, dev, ua, now, now);
    }
    return true;
  }

  async pass(req) {
    const p = req.headers.get('x-pass') || '';
    const row = this.one("SELECT v FROM meta WHERE k='pass'");
    if (!row || !p) return false;
    const [salt, hash] = row.v.split(':');
    return (await sha(salt + p)) === hash;
  }

  async fetch(req) {
    const url = new URL(req.url);
    const path = url.pathname.replace(/^\/api/, '');
    const M = req.method;
    try {
      if (path === '/ping') return J({ ok: true });

      // события игры: шаги, подсказки, концы глав
      if (path === '/ev' && M === 'POST') {
        const b = JSON.parse((await req.text()).slice(0, 60000) || '{}');
        if (!okSid(b.sid)) return J({ ok: false }, 400);
        if (!this.touch(b.sid, clean(b.tag, 40), clean(b.dev, 20), clean(req.headers.get('user-agent'), 200))) return J({ ok: false }, 429);
        for (const e of (b.events || []).slice(0, 100)) {
          const t = Number(e.t) || Date.now(), k = clean(e.k, 16), s = clean(e.s, 20), x = clean(e.x, 200);
          this.sql.exec('INSERT INTO events(sid,t,k,s,x) VALUES(?,?,?,?,?)', b.sid, t, k, s, x);
          if (k === 'step') this.sql.exec('UPDATE sessions SET step=? WHERE sid=?', s, b.sid);
          if (k === 'hint') this.sql.exec('UPDATE sessions SET hints=hints+1 WHERE sid=?', b.sid);
          if (k === 'ch2') this.sql.exec('UPDATE sessions SET ch=2 WHERE sid=?', b.sid);
          if (k === 'end1') this.sql.exec('UPDATE sessions SET end1=? WHERE sid=?', t, b.sid);
          if (k === 'end2') this.sql.exec('UPDATE sessions SET end2=? WHERE sid=?', t, b.sid);
        }
        return J({ ok: true });
      }

      // сохранение прогресса, чтобы продолжить на другом устройстве
      if (path === '/save' && M === 'POST') {
        const b = JSON.parse((await req.text()).slice(0, 40000) || '{}');
        if (!okSid(b.sid) || typeof b.state !== 'string') return J({ ok: false }, 400);
        this.touch(b.sid, clean(b.tag, 40), clean(b.dev, 20), '');
        this.sql.exec('UPDATE sessions SET state=? WHERE sid=?', b.state.slice(0, 30000), b.sid);
        return J({ ok: true });
      }
      if (path === '/load' && M === 'GET') {
        const sid = url.searchParams.get('s');
        if (!okSid(sid)) return J({ ok: false }, 400);
        const r = this.one('SELECT state, tag FROM sessions WHERE sid=?', sid);
        return J({ ok: !!(r && r.state), state: r ? r.state : null, tag: r ? r.tag : null });
      }

      // текстовый отзыв
      if (path === '/fb' && M === 'POST') {
        const b = JSON.parse((await req.text()).slice(0, 20000) || '{}');
        if (!okSid(b.sid)) return J({ ok: false }, 400);
        this.touch(b.sid, clean(b.tag, 40), clean(b.dev, 20), '');
        this.sql.exec('INSERT INTO feedback(sid,ch,text,voice,created) VALUES(?,?,?,?,?)', b.sid, Number(b.ch) || 1, clean(b.text, 4000), Number(b.voice) || null, Date.now());
        return J({ ok: true });
      }

      // голосовой отзыв: файл до 6 МБ, режем на куски по 1 МБ
      if (path === '/voice' && M === 'POST') {
        const sid = url.searchParams.get('s');
        if (!okSid(sid)) return J({ ok: false }, 400);
        const buf = new Uint8Array(await req.arrayBuffer());
        if (!buf.length || buf.length > 6e6) return J({ ok: false, error: 'size' }, 413);
        this.touch(sid, clean(url.searchParams.get('t'), 40), clean(url.searchParams.get('d'), 20), '');
        const mime = clean((req.headers.get('content-type') || 'audio/mp4').split(';')[0], 40);
        this.sql.exec('INSERT INTO voices(sid,ch,mime,size,secs,created) VALUES(?,?,?,?,?,?)', sid, Number(url.searchParams.get('ch')) || 1, mime, buf.length, Number(url.searchParams.get('sec')) || null, Date.now());
        const vid = this.one('SELECT last_insert_rowid() AS id').id;
        for (let i = 0, n = 0; i < buf.length; i += 1e6, n++) this.sql.exec('INSERT INTO chunks(vid,n,data) VALUES(?,?,?)', vid, n, buf.slice(i, i + 1e6));
        return J({ ok: true, id: vid });
      }

      // ---------- кабинет автора ----------
      if (path === '/admin/state') return J({ claimed: !!this.one("SELECT v FROM meta WHERE k='pass'") });
      if (path === '/admin/claim' && M === 'POST') {
        if (this.one("SELECT v FROM meta WHERE k='pass'")) return J({ ok: false, error: 'claimed' }, 409);
        const b = JSON.parse(await req.text() || '{}');
        const p = String(b.pass || '');
        if (p.length < 6) return J({ ok: false, error: 'short' }, 400);
        const salt = crypto.randomUUID();
        this.sql.exec("INSERT INTO meta(k,v) VALUES('pass',?)", salt + ':' + (await sha(salt + p)));
        return J({ ok: true });
      }
      if (path.startsWith('/admin/')) {
        if (!(await this.pass(req))) return J({ ok: false, error: 'pass' }, 401);
        if (path === '/admin/data') {
          const sessions = this.all('SELECT sid,tag,dev,ua,created,last,step,ch,end1,end2,hints FROM sessions ORDER BY last DESC LIMIT 500');
          const steps = this.all("SELECT sid,t,s FROM events WHERE k='step' ORDER BY sid,t");
          const hints = this.all("SELECT s, COUNT(*) AS n, COUNT(DISTINCT sid) AS people FROM events WHERE k='hint' GROUP BY s");
          const feedback = this.all('SELECT f.id,f.sid,f.ch,f.text,f.voice,f.created,s.tag FROM feedback f LEFT JOIN sessions s ON s.sid=f.sid ORDER BY f.created DESC LIMIT 300');
          const voices = this.all('SELECT v.id,v.sid,v.ch,v.mime,v.size,v.secs,v.created,s.tag FROM voices v LEFT JOIN sessions s ON s.sid=v.sid ORDER BY v.created DESC LIMIT 300');
          return J({ ok: true, now: Date.now(), sessions, steps, hints, feedback, voices });
        }
        if (path === '/admin/session') {
          const sid = url.searchParams.get('s');
          return J({ ok: true, events: this.all('SELECT t,k,s,x FROM events WHERE sid=? ORDER BY t LIMIT 2000', sid) });
        }
        if (path === '/admin/voice') {
          const id = Number(url.searchParams.get('id'));
          const v = this.one('SELECT mime FROM voices WHERE id=?', id);
          if (!v) return J({ ok: false }, 404);
          const parts = this.all('SELECT data FROM chunks WHERE vid=? ORDER BY n', id).map(r => new Uint8Array(r.data));
          return new Response(new Blob(parts, { type: v.mime }), { headers: { 'content-type': v.mime, 'cache-control': 'no-store' } });
        }
        if (path === '/admin/delete' && M === 'POST') {
          const b = JSON.parse(await req.text() || '{}');
          if (!okSid(b.sid)) return J({ ok: false }, 400);
          for (const v of this.all('SELECT id FROM voices WHERE sid=?', b.sid)) this.sql.exec('DELETE FROM chunks WHERE vid=?', v.id);
          for (const tb of ['voices', 'feedback', 'events', 'sessions']) this.sql.exec(`DELETE FROM ${tb} WHERE sid=?`, b.sid);
          return J({ ok: true });
        }
      }
      return J({ ok: false, error: 'not found' }, 404);
    } catch (e) {
      return J({ ok: false, error: String(e && e.message || e).slice(0, 200) }, 500);
    }
  }
}

async function sha(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}
