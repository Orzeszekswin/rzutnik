// Test calej sciezki aktualizacji Rzutnika (jak w Muszce):
// manifest -> pobranie paczki -> walidacja+sha -> zapis IndexedDB ->
// restart (decideBoot shella) -> start paczki -> init kasuje flage ->
// nastepny restart dalej paczka. Plus: uszkodzona paczka, zla suma,
// padniety start (fallback), trwalosc mediow w IndexedDB (fake IDB).
const assert = require('assert');
const fs = require('fs');
const crypto = require('crypto');
const U = require('./app/assets/update-logic.js');

// --- minimalny fake IndexedDB (open/transaction/get/put/delete) ---
function fakeIdb() {
  const dbs = {};
  return {
    open(name, _v) {
      const req = {};
      setTimeout(() => {
        if (!dbs[name]) {
          dbs[name] = { stores: {} };
          req.result = {
            createObjectStore(s) { dbs[name].stores[s] = new Map(); },
            transaction: null, close() {}
          };
          if (req.onupgradeneeded) req.onupgradeneeded();
        }
        const db = dbs[name];
        req.result = {
          createObjectStore(s) { db.stores[s] = db.stores[s] || new Map(); },
          close() {},
          transaction(storeName, _mode) {
            const store = db.stores[storeName];
            const t = { oncomplete: null };
            const wrap = (fn) => {
              const r = {};
              setTimeout(() => { r.result = fn(); if (r.onsuccess) r.onsuccess();
                if (t.oncomplete) t.oncomplete(); }, 0);
              return r;
            };
            t.objectStore = () => ({
              get: k => wrap(() => store.get(k)),
              put: (v, k) => wrap(() => { store.set(k, v); return k; }),
              delete: k => wrap(() => { store.delete(k); })
            });
            return t;
          }
        };
        if (req.onsuccess) req.onsuccess();
      }, 0);
      return req;
    }
  };
}

(async () => {
  const manReal0 = JSON.parse(fs.readFileSync(__dirname + '/dist/manifest.json', 'utf8'));
  const bundled = fs.readFileSync(__dirname + '/dist/rzutnik-v' + manReal0.version + '.html', 'utf8');
  assert(U.validateUpdatePackage(bundled, manReal0.version).ok, 'paczka nie przechodzi walidacji starego aktualizatora');
  assert(!/Kominek|detectOutlines|speechSynthesis|aktywacja/i.test(bundled),
    'zaszyfrowana paczka zawiera czytelny kod aplikacji');
  const manReal = JSON.parse(fs.readFileSync(__dirname + '/dist/manifest.json', 'utf8'));
  assert.strictEqual(manReal.version, manReal0.version);
  assert.strictEqual(manReal.size, Buffer.byteLength(bundled));
  assert.strictEqual(manReal.sha256,
    crypto.createHash('sha256').update(bundled).digest('hex'));

  // symulowana nastepna wersja 1.2.0 (tylko w tescie, nie publikowana)
  const pkg120 = bundled.replace('APP_VERSION="' + manReal0.version + '"', 'APP_VERSION="2.1.0"');
  const man120 = {
    signature: 'dobra',
    version: '2.1.0',
    url: 'https://orzeszekswin.github.io/rzutnik/rzutnik-v2.1.0.html',
    sha256: crypto.createHash('sha256').update(pkg120).digest('hex'),
    size: Buffer.byteLength(pkg120)
  };
  const idb = fakeIdb();
  const store = U.rzutnikUpdateStore(idb);
  const storageData = {};
  const storage = {
    getItem: k => (k in storageData ? storageData[k] : null),
    setItem: (k, v) => { storageData[k] = String(v); },
    removeItem: k => { delete storageData[k]; }
  };
  let launched = null, saved = false;
  const progressStages = [];
  const toasts = [];
  const fetchStub = async (url) => {
    if (url.endsWith('manifest.json'))
      return { ok: true, json: async () => man120, text: async () => JSON.stringify(man120) };
    if (url === man120.url)
      return { ok: true, text: async () => pkg120 };
    return { ok: false, status: 404 };
  };
  const updater = U.createRzutnikUpdater({
    fetch: fetchStub, store, storage,
    toast: t => toasts.push(t),
    progress: (stage, text, pct) => progressStages.push({ stage, text, pct }),
    saveState: () => { saved = true; },
    launch: pkg => { launched = pkg; },
    currentVersion: manReal0.version,
    manifestUrl: () => 'https://orzeszekswin.github.io/rzutnik/manifest.json',
    verifyManifest: async man => man.signature === 'dobra',
    subtle: crypto.webcrypto.subtle
  });

  // 1) pobranie + instalacja
  storage.setItem(U.RZUTNIK_BOOTING_KEY, '2.1.0'); // stara flaga po padnietej probie
  const r1 = await updater.checkUpdate();
  assert.strictEqual(r1.status, 'updated', JSON.stringify(r1));
  assert.strictEqual(launched, pkg120, 'launch nie dostal paczki');
  assert(saved, 'saveState przed przelaczeniem wersji');
  assert(progressStages.some(x => x.stage === 'downloading' && /Pobieram/.test(x.text)),
    'brak komunikatu postepu pobierania: ' + JSON.stringify(progressStages));
  assert(progressStages.some(x => x.stage === 'installing' && x.pct === 100),
    'brak komunikatu konca instalacji');
  assert.strictEqual(storage.getItem(U.RZUTNIK_BOOTING_KEY), null,
    'aktualizator NIE moze zostawiac flagi booting (blad Muszki 5.8)');

  // 2) restart aplikacji: shell decyduje
  let record = await store.get();
  assert(record && record.version === '2.1.0', 'paczka zapisana w IndexedDB');
  let d = U.decideBoot(record, manReal0.version, storage.getItem(U.RZUTNIK_BOOTING_KEY));
  assert.strictEqual(d.action, 'package', 'shell ma uruchomic paczke: ' + JSON.stringify(d));

  // 3) shell ustawia flage, init paczki ja kasuje -> kolejny restart dalej paczka
  storage.setItem(U.RZUTNIK_BOOTING_KEY, record.version);
  storage.removeItem(U.RZUTNIK_BOOTING_KEY); // init aplikacji
  d = U.decideBoot(record, manReal0.version, storage.getItem(U.RZUTNIK_BOOTING_KEY));
  assert.strictEqual(d.action, 'package', 'po udanym starcie paczka zostaje');

  // 4) padniety start: flaga zostala -> fallback do wbudowanej + kasowanie
  d = U.decideBoot(record, manReal0.version, '2.1.0');
  assert.strictEqual(d.action, 'bundled'); assert(d.dropRecord);

  // 5) brak nowszej wersji
  const up2 = U.createRzutnikUpdater({
    fetch: async () => ({ ok: true, json: async () => ({ version: manReal0.version, url: 'x' }) }),
    store, storage, toast: () => {}, saveState: () => {}, launch: () => {},
    currentVersion: manReal0.version, manifestUrl: () => 'https://x/manifest.json',
    subtle: crypto.webcrypto.subtle
  });
  assert.strictEqual((await up2.checkUpdate()).status, 'current');

  // 6) uszkodzona paczka / zla suma odrzucone, stara wersja zostaje
  for (const bad of [
    { pkg: pkg120.slice(0, 20000), sha: null, stage: 'validate' },
    { pkg: pkg120, sha: '0'.repeat(64), stage: 'sha256' }
  ]) {
    const man = { version: '2.1.0', url: 'https://x/p.html',
      sha256: bad.sha || crypto.createHash('sha256').update(bad.pkg).digest('hex'),
      size: Buffer.byteLength(bad.pkg) };
    const up = U.createRzutnikUpdater({
      fetch: async u => u.endsWith('manifest.json')
        ? { ok: true, json: async () => man }
        : { ok: true, text: async () => bad.pkg },
      store, storage, toast: () => {}, saveState: () => {},
      launch: () => { throw new Error('nie wolno uruchamiac uszkodzonej paczki'); },
      currentVersion: manReal0.version, manifestUrl: () => 'https://x/manifest.json',
      subtle: crypto.webcrypto.subtle
    });
    const r = await up.checkUpdate();
    assert.strictEqual(r.status, 'error'); assert.strictEqual(r.stage, bad.stage, JSON.stringify(r));
  }
  record = await store.get();
  assert.strictEqual(record.version, '2.1.0', 'dobra paczka nie nadpisana uszkodzona');

  // 6b) manifest bez waznego podpisu odrzucony
  const upSig = U.createRzutnikUpdater({
    fetch: async u => u.endsWith('manifest.json')
      ? { ok: true, json: async () => ({ ...man120, signature: 'zla' }) }
      : { ok: true, text: async () => pkg120 },
    store, storage, toast: () => {}, saveState: () => {},
    launch: () => { throw new Error('nie wolno uruchamiac bez podpisu'); },
    currentVersion: manReal0.version, manifestUrl: () => 'https://x/manifest.json',
    verifyManifest: async man => man.signature === 'dobra',
    subtle: crypto.webcrypto.subtle
  });
  const rSig = await upSig.checkUpdate();
  assert.strictEqual(rSig.status, 'error'); assert.strictEqual(rSig.stage, 'signature');

  // 7) media trwale: zapis blobu pod id strefy, odczyt po "restarcie"
  const media = U.rzutnikMediaStore(idb);
  const blob = { fake: 'blob', size: 12345 };
  await media.put('z1', { blob, type: 'film', name: 'film.mp4' });
  const media2 = U.rzutnikMediaStore(idb); // nowy uchwyt = restart aplikacji
  const rec = await media2.get('z1');
  assert(rec && rec.type === 'film' && rec.blob.size === 12345, 'media przezywaja restart');
  await media2.del('z1');
  assert.strictEqual(await media2.get('z1'), undefined);


  // 8) REGRESJA 2.0.6 (petla aktualizacji): paczka to loader z aplikacja
  // w zagniezdzonym iframe; watchdog shella patrzy na okno loadera, wiec
  // loader MUSI lustrowac flagi startu, a aplikacja flagowac w gore.
  // Bez tego shell po 20 s kasowal dobra paczke -> stara wersja ->
  // auto-aktualizacja -> petla (prezentacja "wylaczala" aplikacje).
  assert(bundled.includes('window.__rzutnikBooted=true'),
    'loader paczki nie lustruje flagi startu do okna loadera');
  const idxSrc = fs.readFileSync(__dirname + '/app/assets/index.html', 'utf8');
  assert(idxSrc.includes("rzFlagUp('__rzutnikBooted')") &&
         idxSrc.includes('window.parent[name]=true'),
    'aplikacja nie ustawia flag startu w oknach nadrzednych');
  assert(!idxSrc.includes("removeItem('rzutnik-auto-update-tried')"),
    'kasowanie tried wraca do petli auto-aktualizacji po fallbacku');
  const shellSrc = fs.readFileSync(__dirname + '/app/assets/shell.html', 'utf8');
  assert(shellSrc.includes('scan(frame.contentWindow)'),
    'watchdog shella nie szuka flag w zagniezdzonych oknach');

  console.log('OK: cala sciezka aktualizacji ' + manReal0.version + ' -> 2.1.0 (manifest, pobranie,');
  console.log('walidacja, sha256, IndexedDB, restart shella, init kasuje flage),');
  console.log('fallback po padnietym starcie, odrzucenie uszkodzonej paczki,');
  console.log('media trwale w IndexedDB.');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
