// طبقة تحل محل google.script.run: اتصال بالخادم + نسخة محفوظة للعمل بدون إنترنت
const API_URL = 'https://script.google.com/macros/s/AKfycbxtzWXVF712l38XxF_KEtzOrCzVDr8Tk_eDOqsGPkrErIjm5HxvHFpg_oxhmQee-1faBQ/exec'; 
(function () {
  const READS = ['getMainData', 'getDoctorsBundle'];
  const keyOf = fn => new URL('__data/' + fn, location.href).href;
  const readSaved = async fn => {
    const r = await (await caches.open('data')).match(keyOf(fn));
    return r ? r.text() : null;
  };
  const save = async (fn, text) => (await caches.open('data')).put(keyOf(fn), new Response(text));

  async function request(fn, args) {
    const ctl = new AbortController();
    const timer = READS.includes(fn) ? setTimeout(() => ctl.abort(), 20000) : null;
    try {
      const res = await fetch(API_URL, {
        method: 'POST', signal: ctl.signal,
        body: JSON.stringify({ action: fn, args: args })
      });
      const out = await res.json();
      if (!out.ok) throw new Error(out.error);
      return out.data;
    } finally { clearTimeout(timer); }
  }

  async function call(fn, args) {
    if (fn === 'updateSheetData') {
      // admPw من لوحة المدير، و __pw من نافذة كلمة السر
      args = [args[0], (typeof admPw !== 'undefined' && admPw) || window.__pw || ''];
    }
    if (!READS.includes(fn)) {
      if (!navigator.onLine) throw new Error('هذه العملية تحتاج إلى إنترنت.');
      return request(fn, args);
    }
    const saved = await readSaved(fn);
    if (navigator.onLine || !saved) {
      try {
        const data = await request(fn, args);
        await save(fn, JSON.stringify(data)).catch(() => {});
        return data;
      } catch (e) {
        if (!saved) throw new Error('اتصل بالإنترنت لتحميل البيانات أول مرة.');
      }
    }
    return JSON.parse(saved);
  }

  function runner(ok, fail) {
    return new Proxy({}, {
      get(_, name) {
        if (name === 'withSuccessHandler') return f => runner(f, fail);
        if (name === 'withFailureHandler') return f => runner(ok, f);
        return (...args) => call(name, args).then(d => ok && ok(d), e => fail && fail(e));
      }
    });
  }
  window.google = { script: { get run() { return runner(); } } };

  // عند عودة الإنترنت: حدّث الشاشة فقط إذا تغيرت البيانات
  async function refresh() {
    for (const fn of READS) {
      try {
        const old = await readSaved(fn);
        if (!old) continue;
        const text = JSON.stringify(await request(fn, []));
        if (text === old) continue;
        await save(fn, text);
        if (fn === 'getMainData') loadMainData(); else if (docLoaded) loadDoctorsData();
      } catch (e) { /* نحاول في المرة القادمة */ }
    }
  }
  window.addEventListener('online', refresh);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && navigator.onLine) refresh(); });

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
})();
