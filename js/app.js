// 라운드캐스트 코치(구 러프 클리너) — 앱 틀: 화면 전환, 영상함, 등록, 분석 화면, 비교·템포 연결
import * as store from './store.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const view = () => $('#view');
const CLUBS = ['드라이버', '우드', '유틸', '4i', '5i', '6i', '7i', '8i', '9i', 'PW', 'AW', 'SW', 'LW', '퍼터'];
const PH = [['address', '어드레스'], ['top', '탑'], ['impact', '임팩트'], ['finish', '피니시']];
const PHC = { address: 'var(--ph-address)', top: 'var(--ph-top)', impact: 'var(--ph-impact)', finish: 'var(--ph-finish)' };
const VIEWS = { face: '정면', dtl: '뒤쪽' };
const SPEEDS = [[1, '보통 (1배)'], [4, '슬로모션 4배'], [8, '슬로모션 8배'], [32, '슈퍼 슬로모션 32배'], [0, '모름']];
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

let cleanup = null;            // 현재 화면 정리 함수
const state = { pending: [], filter: '전체' };

// ── 공통 ──────────────────────────────────────────
function toast(msg, ms = 2600) {
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), ms);
}
function pref(k, v) {
  try {
    if (v === undefined) return JSON.parse(localStorage.getItem('rc.' + k));
    localStorage.setItem('rc.' + k, JSON.stringify(v));
  } catch (e) { return null; }
}
function setTitle(t, back) {
  const home = t === '라운드캐스트 코치';
  $('#logo').hidden = !home;
  $('#title').hidden = home;
  $('#logo').onclick = () => (location.hash = '#/');
  $('#title').textContent = t;
  $('#backBtn').hidden = !back;
  $('#backBtn').onclick = () => (back === true ? history.back() : (location.hash = back));
}
function setTab(name) {
  document.querySelectorAll('.tabs a').forEach(a => a.setAttribute('aria-current', a.dataset.tab === name ? 'page' : 'false'));
}
async function loadModule(name) {
  try { return await import(`./${name}.js`); }
  catch (e) { console.warn(name, e); return null; }
}
function fmt(s, d = 2) { return s == null || isNaN(s) ? '-' : s.toFixed(d); }
function today() { const d = new Date(); return d.toISOString().slice(0, 10); }
function dateOf(file) {
  const d = new Date(file.lastModified || Date.now());
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
function sheet(html, onMount) {
  const back = document.createElement('div'); back.className = 'sheet-back';
  back.innerHTML = `<div class="sheet" role="dialog">${html}</div>`;
  back.addEventListener('click', e => { if (e.target === back) back.remove(); });
  document.body.appendChild(back);
  onMount && onMount(back.firstElementChild, () => back.remove());
  return () => back.remove();
}
async function srcFor(rec) {
  if (rec.videoCleared) return null;
  if (rec.parentId) { const p = await store.getVideo(rec.parentId); return p ? store.urlFor(p) : null; }
  return store.urlFor(rec);
}
function fmtBytes(n) { return n < 1e6 ? '1MB 미만' : n >= 1e9 ? (n / 1e9).toFixed(1) + 'GB' : Math.round(n / 1e6) + 'MB'; }
async function tempoOf(rec) {
  const an = await loadModule('analysis');
  if (!an || !rec.marks) return null;
  try { return an.tempoFromMarks(rec.marks, rec.speed || 1); } catch (e) { return null; }
}

// 영상의 한 장면을 그림으로 (썸네일·멈춤 화면)
function grabFrames(url, times, width = 320) {
  return new Promise(resolve => {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    v.setAttribute('playsinline', ''); v.setAttribute('muted', '');
    const out = []; let i = 0; let done = false;
    const finish = () => { if (done) return; done = true; v.removeAttribute('src'); v.load(); resolve(out); };
    const next = () => {
      if (i >= times.length) return finish();
      const t = times[i];
      if (t == null || isNaN(t)) { out.push(null); i++; return next(); }
      v.currentTime = Math.max(0, Math.min(t, (v.duration || t) - 0.01));
    };
    v.addEventListener('seeked', () => {
      try {
        const w = width, h = Math.round(width * (v.videoHeight / v.videoWidth || 1.33));
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(v, 0, 0, w, h);
        out.push(c.toDataURL('image/jpeg', 0.72));
      } catch (e) { out.push(null); }
      i++; next();
    });
    v.addEventListener('loadeddata', next, { once: true });
    v.addEventListener('error', finish, { once: true });
    setTimeout(finish, 15000);
  });
}
function videoInfo(url) {
  return new Promise(res => {
    const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true; v.src = url;
    v.onloadedmetadata = () => res({ duration: v.duration, w: v.videoWidth, h: v.videoHeight });
    v.onerror = () => res({ duration: 0 });
    setTimeout(() => res({ duration: v.duration || 0 }), 8000);
  });
}

// ── 화면 전환 ──────────────────────────────────────
async function route() {
  if (cleanup) { try { cleanup(); } catch (e) {} cleanup = null; }
  window.scrollTo(0, 0);
  const h = location.hash.replace(/^#\/?/, '');
  const [p, a, b] = h.split('/');
  $('#fab').hidden = true;
  document.body.classList.toggle('is-home', !p);
  if (p === 'new') return renderRegister();
  if (p === 'v' && a) return renderAnalyze(a);
  if (p === 'compare') return renderCompare(a, b);
  if (p === 'tempo') return renderTempo(a);
  if (p === 'videos') return renderLibrary();
  if (p === 'lesson') return renderBooking();
  if (p === 'demo') return renderDemo(a, b);
  return renderHome();
}

async function renderDemo(a, b) {
  setTitle(a && b ? '구간 맞춰 비교' : a ? '비교할 내 영상 고르기' : '프로 시범 영상', a ? (b ? '#/demo/' + a : '#/demo') : '#/compare'); setTab('cmp');
  const m = await loadModule('demo');
  if (!m) { view().innerHTML = '<div class="empty">시범 비교 화면을 불러오지 못했어요.</div>'; return; }
  cleanup = await m.render(view(), { a, b, toast, sheet, esc });
}

async function renderBooking() {
  setTitle('레슨 예약', '#/'); setTab('lesson');
  const m = await loadModule('booking');
  if (!m) { view().innerHTML = '<div class="empty">예약 화면을 불러오지 못했어요.</div>'; return; }
  cleanup = m.render(view());
}

// ── 첫 화면 ───────────────────────────────────────
const HOME_MENU = [
  ['#/videos', '영상 분석', '내 스윙 영상을 올리고 자세·템포 보기'],
  ['#/compare', '영상 비교', '두 스윙 · 프로 시범과 나란히 보기'],
  ['#/tempo', '템포 연습', '소리와 실루엣으로 3:1 리듬 익히기'],
  ['#/lesson', '레슨 예약', '빈 시간을 골라 신청 · 레슨 뒤 체크할 점'],
];
function renderHome() {
  setTab('home');
  view().innerHTML = `<section class="home">
    <header class="home-top">
      <div class="home-mark">Round<em>cast</em> <span>Coach</span></div>
      <div class="home-ko">라운드캐스트 코치</div>
    </header>
    <div class="home-art"><img class="home-bg" src="img/home-bg.jpg" alt="" aria-hidden="true"></div>
    <nav class="home-menu" aria-label="메뉴">
      ${HOME_MENU.map(([h, t, d]) => `<a class="home-btn" href="${h}"><b>${t}</b><small>${d}</small></a>`).join('')}
    </nav>
    <span class="home-badge">관리자 시험판</span>
  </section>`;
}

// ── 영상함 ────────────────────────────────────────
async function renderLibrary() {
  setTitle('영상함', false); setTab('lib'); $('#fab').hidden = false;
  const vids = await store.listVideos();
  const clubs = ['전체', ...CLUBS.filter(c => vids.some(v => v.club === c))];
  if (!clubs.includes(state.filter)) state.filter = '전체';
  const shown = vids.filter(v => state.filter === '전체' || v.club === state.filter);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const iosNote = isIOS && !standalone && !pref('iosNoteOff');
  view().innerHTML = `
    ${iosNote ? `<div class="notice" id="iosNote" style="margin-bottom:12px">아이폰 사파리는 7일 동안 쓰지 않으면 저장된 스윙 영상이 지워질 수 있어요.<br>공유 버튼(네모 위 화살표)을 누른 뒤 「<b>홈 화면에 추가</b>」로 열어 쓰시면 안전하게 보관돼요.<button class="x" aria-label="닫기">×</button></div>` : ''}
    <div class="lib-tools">
      <div class="chips" role="group" aria-label="클럽별 보기">${clubs.map(c => `<button class="chip" data-f="${esc(c)}" aria-pressed="${c === state.filter}">${esc(c)}</button>`).join('')}</div>
      <span class="dim">${vids.length}개 · 이 폰에만 저장</span>
    </div>
    ${shown.length ? `<div class="lib-grid">${shown.map(card).join('')}</div>`
      : `<div class="empty"><p style="font-size:18px;color:var(--text);margin:0 0 6px">아직 영상이 없어요</p><p style="margin:0">오른쪽 아래 <b>＋</b>를 눌러 스윙 영상을 찍거나 가져오세요.</p></div>`}`;
  view().querySelectorAll('[data-f]').forEach(b => b.onclick = () => { state.filter = b.dataset.f; renderLibrary(); });
  view().querySelectorAll('.vcard').forEach(b => b.onclick = () => (location.hash = '#/v/' + b.dataset.id));
  const n = $('#iosNote'); if (n) $('.x', n).onclick = () => { pref('iosNoteOff', true); n.remove(); };
  // 비율 표시(분석 모듈이 있으면)
  const an = await loadModule('analysis');
  if (an) shown.forEach(v => {
    if (!v.marks) return;
    let t = null; try { t = an.tempoFromMarks(v.marks, v.speed || 1); } catch (e) {}
    const el = view().querySelector(`.vcard[data-id="${v.id}"] .ratio`);
    if (el && t && t.ratio) { el.textContent = t.ratio.toFixed(1) + ' : 1'; el.hidden = false; }
  });
}
function card(v) {
  const tags = [v.club, v.place].filter(Boolean).join(' · ');
  return `<button class="vcard" data-id="${esc(v.id)}">
    <div class="thumb" style="background-image:url('${v.thumb || ''}')">
      <span class="badge viewtag">${v.isLong ? '긴 영상' : esc(VIEWS[v.view] || '')}${v.pairId ? ' · 묶음' : ''}</span>
      <span class="ratio" hidden></span>
    </div>
    <div class="meta"><b>${esc(tags || '정보 없음')}</b><br><span class="dim">${esc(v.date || '')}${v.mode === 'putt' ? ' · 퍼팅' : ''}${v.clip ? ' · 구간' : ''}${v.speed > 1 ? ' · 슬로모션' : ''}${v.videoCleared ? ' · 영상 비움' : ''}</span></div>
  </button>`;
}
function openAddSheet() {
  sheet(`<h3>스윙 영상 추가</h3>
    <button class="primary" id="shoot">촬영하기</button>
    <button id="pick">갤러리에서 가져오기</button>
    <p class="dim" style="margin:0">슬로모션은 폰 기본 카메라의 「슬로 모션」으로 찍은 뒤 「갤러리에서 가져오기」로 불러오세요. 녹화를 먼저 누르고 셋업해도 돼요 — 긴 영상에서 스윙을 자동으로 찾아요.</p>
    <p class="dim" style="margin:0">두 영상(정면·뒤쪽)을 함께 고르면 한 스윙으로 묶을 수 있어요.</p>`, (el, close) => {
    const pick = (capture) => {
      const i = document.createElement('input'); i.type = 'file'; i.accept = 'video/*';
      if (capture) i.setAttribute('capture', 'environment'); else i.multiple = true;
      i.onchange = () => { const fs = [...i.files]; close(); if (fs.length) { state.pending = fs; location.hash = '#/new'; } };
      i.click();
    };
    $('#shoot', el).onclick = () => pick(true);
    $('#pick', el).onclick = () => pick(false);
  });
}

// ── 등록 ──────────────────────────────────────────
function chipGroup(name, items, val) {
  return `<div class="chips" data-group="${name}">${items.map(([v, l]) => `<button type="button" class="chip" data-v="${esc(v)}" aria-pressed="${String(v) === String(val)}">${esc(l)}</button>`).join('')}</div>`;
}
function bindChips(root, onPick) {
  root.querySelectorAll('[data-group]').forEach(g => g.querySelectorAll('.chip').forEach(c => c.onclick = () => {
    g.querySelectorAll('.chip').forEach(x => x.setAttribute('aria-pressed', x === c));
    onPick && onPick(g.dataset.group, c.dataset.v);
  }));
}
function readChips(root) {
  const o = {};
  root.querySelectorAll('[data-group]').forEach(g => { const c = g.querySelector('[aria-pressed="true"]'); o[g.dataset.group] = c ? c.dataset.v : null; });
  return o;
}
function formHTML(d, opts = {}) {
  return `
    <div><label>스윙 종류</label>${chipGroup('mode', [['full', '풀스윙'], ['putt', '퍼팅']], d.mode || 'full')}</div>
    <div><label>클럽</label>${chipGroup('club', CLUBS.map(c => [c, c]), d.club)}</div>
    <div class="two"><div><label for="f-date">날짜</label><input id="f-date" type="date" value="${esc(d.date)}"></div>
      <div><label>장소</label>${chipGroup('place', [['연습장', '연습장'], ['필드', '필드']], d.place)}</div></div>
    ${opts.noView ? '' : `<div><label>촬영 방향</label>${chipGroup('view', [['face', '정면'], ['dtl', '뒤쪽 (타깃 반대편)']], d.view)}</div>`}
    <div><label>촬영 배속</label>${chipGroup('speed', SPEEDS, d.speed ?? 0)}
      <p class="dim" style="margin:6px 0 0">갤럭시·아이폰 「슬로 모션」은 보통 8배예요. 모르면 「모름」 — 템포 비율은 배속과 상관없이 나와요.</p></div>
    <div class="two"><div><label>치는 손</label>${chipGroup('hand', [['R', '오른손'], ['L', '왼손']], d.hand || 'R')}</div>
      <div><label>맞은 위치 (임팩트 스티커)</label>${chipGroup('hit', [['', '모름'], ['토우', '토우'], ['센터', '센터'], ['힐', '힐']], d.hit || '')}</div></div>
    <div><label for="f-memo">메모</label><textarea id="f-memo" placeholder="예: 오른쪽 미스가 많았음">${esc(d.memo || '')}</textarea></div>
    <details class="more"${d.monitor && Object.values(d.monitor).some(x => x) ? ' open' : ''}><summary>연습장 측정기 숫자 (있으면)</summary>
      <div class="two" style="margin-top:6px">
        ${[['clubSpeed', '헤드 스피드 (m/s)'], ['ballSpeed', '볼 스피드 (m/s)'], ['launch', '발사각 (°)'], ['spin', '백스핀 (rpm)'], ['carry', '캐리 (m)']]
          .map(([k, l]) => `<div><label for="m-${k}">${l}</label><input id="m-${k}" inputmode="decimal" value="${esc(d.monitor?.[k] ?? '')}"></div>`).join('')}
      </div></details>`;
}
function readForm(root) {
  const c = readChips(root);
  const num = id => { const x = parseFloat(($('#' + id, root) || {}).value); return isNaN(x) ? null : x; };
  return {
    mode: c.mode || 'full', club: c.club, place: c.place, view: c.view, speed: +c.speed || 0, hand: c.hand || 'R', hit: c.hit || '',
    date: $('#f-date', root).value || today(), memo: $('#f-memo', root).value.trim(),
    monitor: { clubSpeed: num('m-clubSpeed'), ballSpeed: num('m-ballSpeed'), launch: num('m-launch'), spin: num('m-spin'), carry: num('m-carry') },
  };
}

async function renderRegister() {
  setTitle('영상 등록', '#/'); setTab('lib');
  const files = state.pending || [];
  if (!files.length) { location.hash = '#/videos'; return; }
  const last = pref('last') || {};
  const d = { mode: last.mode || 'full', club: last.club || '7i', place: last.place || '연습장', view: 'face', speed: last.speed ?? 0, hand: last.hand || 'R', date: dateOf(files[0]) };
  const urls = files.map(f => URL.createObjectURL(f));
  const infos = await Promise.all(urls.map(videoInfo));
  const pairable = files.length === 2;
  const long = infos.some(i => i.duration > 15);
  view().innerHTML = `
    <div class="form">
      <div class="row" style="gap:10px;flex-wrap:nowrap;overflow-x:auto">${urls.map((u, i) => `<div style="flex:1 1 0;min-width:140px"><video class="preview-v" src="${u}" muted playsinline controls preload="metadata"></video>
        <div class="dim" style="text-align:center">${pairable ? (i === 0 ? '정면' : '뒤쪽') : ''} ${infos[i].duration ? infos[i].duration.toFixed(1) + '초' : ''}</div></div>`).join('')}</div>
      ${files.length > 1 ? `<p class="dim" style="margin:0">${files.length}개 영상에 같은 정보가 들어가요.</p>` : ''}
      ${pairable ? `<label class="row" style="color:var(--text);font-size:16px"><input type="checkbox" id="f-pair" checked style="width:24px;min-height:24px"> 같은 스윙을 두 방향에서 찍은 영상 — 「두 방향 묶음」으로 저장 <button type="button" class="ghost" id="swap" style="min-height:36px">정면·뒤쪽 바꾸기</button></label>` : ''}
      ${long ? `<label class="row" style="color:var(--text);font-size:16px"><input type="checkbox" id="f-long" checked style="width:24px;min-height:24px"> 긴 영상이에요 — 스윙을 찾아 하나씩 저장</label>` : ''}
      ${formHTML(d, { noView: pairable })}
      <div class="row"><button class="primary" id="save" style="flex:1">저장하고 분석</button><button class="ghost" id="cancel">취소</button></div>
      <p class="dim" style="margin:0">영상은 내 폰 안에만 저장됩니다. 8배속·32배속 등 고속 촬영 영상은 용량이 크니, 분석이 끝난 오래된 영상은 영상함에서 정리해 주세요.<span id="usage"></span></p>
    </div>`;
  store.usage().then(u => { const el = $('#usage'); if (el && u && u.usage) el.textContent = ` (지금 이 앱이 쓰는 공간: ${fmtBytes(u.usage)})`; });
  bindChips(view(), (g, val) => {
    // 퍼팅을 고르면 클럽을 퍼터로, 풀스윙으로 돌아오면 지난 클럽으로
    if (g !== 'mode') return;
    const want = val === 'putt' ? '퍼터' : (last.club && last.club !== '퍼터' ? last.club : '7i');
    view().querySelectorAll('[data-group="club"] .chip').forEach(x => x.setAttribute('aria-pressed', x.dataset.v === want));
  });
  let order = [0, 1];
  const sw = $('#swap'); if (sw) sw.onclick = () => { order.reverse(); view().querySelectorAll('.preview-v + .dim').forEach((el, i) => el.firstChild.textContent = (order[i] === 0 ? '정면' : '뒤쪽') + ' '); };
  $('#cancel').onclick = () => { state.pending = []; location.hash = '#/videos'; };
  cleanup = () => urls.forEach(u => URL.revokeObjectURL(u));
  $('#save').onclick = async () => {
    const f = readForm(view());
    pref('last', { mode: f.mode, club: f.club, place: f.place, speed: f.speed, hand: f.hand });
    $('#save').disabled = true; $('#save').textContent = '저장하는 중…';
    const pair = pairable && $('#f-pair').checked;
    const splitLong = long && $('#f-long') && $('#f-long').checked;
    const saved = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const thumb = (await grabFrames(urls[i], [Math.min(1, (infos[i].duration || 2) / 2)]))[0];
      const rec = {
        id: store.newId(), blob: file, name: file.name, createdAt: Date.now(), thumb,
        ...f, view: pair ? (order.indexOf(i) === 0 ? 'face' : 'dtl') : (f.view || 'face'),
        duration: infos[i].duration, marks: null, marksAuto: false, shapes: [], pairId: null,
        isLong: splitLong && infos[i].duration > 15,
      };
      await store.putVideo(rec); saved.push(rec);
    }
    if (pair && saved.length === 2) {
      saved[0].pairId = saved[1].id; saved[1].pairId = saved[0].id;
      await store.putVideo(saved[0]); await store.putVideo(saved[1]);
    }
    store.askPersist();
    state.pending = [];
    const longs = saved.filter(s => s.isLong);
    if (longs.length) {
      const res = await splitSwings(longs);
      if (pair && res.length === 2 && res[0].children.length && res[1].children.length) await pairSwings(res[0], res[1]);
      location.hash = '#/videos'; return;
    }
    location.hash = '#/v/' + saved[0].id + '?auto=1';
  };
}

// 긴 영상 → 스윙 찾아 하나씩 기록
async function splitSwings(longs) {
  const an = await loadModule('analysis');
  const results = [];
  if (!an || !an.findSwings) { toast('스윙 찾기 기능을 불러오지 못했어요'); return results; }
  for (const rec of longs) {
    const entry = { rec, children: [] }; results.push(entry);
    const url = store.urlFor(rec);
    view().innerHTML = `<div class="card"><b>긴 영상에서 스윙을 찾는 중…</b><p class="dim" id="prog">0%</p></div>`;
    let swings = [];
    try { swings = await an.findSwings(url, { onProgress: p => { const el = $('#prog'); if (el) el.textContent = Math.round(p * 100) + '%'; } }); }
    catch (e) { console.warn(e); }
    if (!swings.length) { toast('스윙을 찾지 못했어요. 영상을 그대로 저장했어요.'); continue; }
    const thumbs = await grabFrames(url, swings.map(s => s.impact ?? (s.start + s.end) / 2));
    for (let k = 0; k < swings.length; k++) {
      const s = swings[k];
      const child = {
        id: store.newId(), parentId: rec.id, clip: { start: s.start, end: s.end }, createdAt: Date.now() + k,
        name: `${rec.name} · 스윙 ${k + 1}`, thumb: thumbs[k] || rec.thumb,
        club: rec.club, place: rec.place, view: rec.view, speed: rec.speed, hand: rec.hand, date: rec.date, memo: rec.memo, hit: '', monitor: {},
        duration: s.end - s.start, marks: s.impact != null ? { address: null, top: null, impact: s.impact, finish: null } : null,
        marksAuto: true, shapes: [], pairId: null,
      };
      await store.putVideo(child);
      entry.children.push({ rec: child, impact: s.impact ?? (s.start + s.end) / 2 });
    }
    rec.swingCount = swings.length; await store.putVideo(rec);
    toast(`스윙 ${swings.length}개를 찾아 저장했어요`);
  }
  return results;
}

// 긴 영상 두 개(정면·뒤쪽)의 스윙을 임팩트 시각으로 짝짓기.
// 두 카메라는 녹화 시작 시각이 달라서, 「한 영상의 임팩트 간격 = 다른 영상의 임팩트 간격」이 가장 많이 맞는 시간 차이를 찾는다.
async function pairSwings(A, B) {
  const real = (e, side) => e.impact / ((side.rec.speed || 1));   // 실제 시간(초)
  const a = A.children.map(c => ({ c, t: real(c, A) })), b = B.children.map(c => ({ c, t: real(c, B) }));
  const TOL = 0.35;
  let best = { score: -1, d: 0, err: 1e9 };
  for (const x of a) for (const y of b) {
    const d = y.t - x.t; let score = 0, err = 0;
    for (const p of a) { const m = b.reduce((m, q) => Math.min(m, Math.abs(q.t - p.t - d)), 1e9); if (m <= TOL) { score++; err += m; } }
    if (score > best.score || (score === best.score && err < best.err)) best = { score, d, err };
  }
  const usedB = new Set(); let n = 0;
  for (const p of a) {
    let pick = null, pm = TOL;
    for (const q of b) { if (usedB.has(q)) continue; const m = Math.abs(q.t - p.t - best.d); if (m <= pm) { pm = m; pick = q; } }
    if (!pick) continue;
    usedB.add(pick); n++;
    p.c.rec.pairId = pick.c.rec.id; pick.c.rec.pairId = p.c.rec.id;
    await store.putVideo(p.c.rec); await store.putVideo(pick.c.rec);
  }
  const left = (a.length - n) + (b.length - n);
  toast(n ? `정면·뒤쪽 스윙 ${n}쌍을 묶었어요${left ? ` · 짝 없는 스윙 ${left}개` : ''}` : '두 영상의 스윙 짝을 찾지 못했어요', 4000);
  return n;
}

// ── 분석 화면 ──────────────────────────────────────
async function renderAnalyze(idq) {
  const [id, q] = idq.split('?');
  const rec = await store.getVideo(id);
  if (!rec) { location.hash = '#/videos'; return; }
  setTitle(`${rec.club || ''} ${VIEWS[rec.view] || ''}`.trim() || '분석', '#/'); setTab('lib');
  const url = await srcFor(rec);
  if (!url) return renderSummaryOnly(rec);
  const clip = rec.clip || null;
  view().innerHTML = `
    <div class="an-wrap">
      <div>
        <div class="stage" id="stage"><video id="vid" src="${url}" playsinline muted preload="auto"></video></div>
        <div class="ctrl">
          <button id="play" aria-label="재생">▶</button>
          <button id="fb" aria-label="한 장면 뒤로">◀ 한 장면</button>
          <button id="ff" aria-label="한 장면 앞으로">한 장면 ▶</button>
          <div class="chips" data-group="rate">${[[0.25, '0.25배'], [0.5, '0.5배'], [1, '1배']].map(([v, l]) => `<button class="chip" data-v="${v}" aria-pressed="${v === 0.5}">${l}</button>`).join('')}</div>
          <button id="drawBtn">그리기</button>
        </div>
        <div class="timeline" id="tl"><div class="bar" id="tlbar"></div><div class="head" id="tlhead"></div></div>
        <div class="marks-legend" id="setmarks">${PH.map(([k, l]) => `<button style="--c:${PHC[k]}" data-k="${k}">지금 = ${l}</button>`).join('')}</div>
        <div class="row" style="margin-top:8px"><button id="auto" class="primary">자동 구간 찾기</button><span class="dim" id="autoMsg"></span></div>
      </div>
      <div>
        <div class="card">
          <div class="row" style="align-items:flex-end;gap:12px"><div class="big" id="ratio">-</div><div class="dim" id="ratioNote">투어 평균 약 3 : 1</div></div>
          <div class="kv"><div><span>백스윙</span><b id="kBack">-</b></div><div><span>다운스윙</span><b id="kDown">-</b></div>
            <div><span>촬영 배속</span><b id="kSpeed">${rec.speed ? rec.speed + '배' : '모름'}</b></div><div><span>클럽</span><b>${esc(rec.club || '-')}</b></div></div>
          <div class="stills" id="stills">${PH.map(([k, l]) => `<figure style="--c:${PHC[k]}"><img alt="${l}" data-k="${k}"><figcaption>${l}</figcaption></figure>`).join('')}</div>
          <div class="notes" id="notes"></div>
          <button class="primary" id="practice" hidden style="width:100%;margin-top:10px">이 템포로 연습하기</button>
        </div>
        <div class="card" style="margin-top:12px">
          <div class="row">
            <button id="cmp">비교하기</button>
            ${rec.pairId ? `<button id="pairView" class="primary">두 방향 같이 보기</button>` : `<button id="pairMake">두 방향 묶기</button>`}
            <button id="edit">정보 수정</button>
            <button id="clearVid" class="ghost">영상만 비우고 기록 남기기</button>
            <button id="del" class="danger ghost">삭제</button>
          </div>
          <p class="dim" style="margin:8px 0 0">${esc([rec.place, rec.date, rec.hit && ('맞은 위치 ' + rec.hit), rec.memo].filter(Boolean).join(' · '))}</p>
          ${monitorLine(rec)}
        </div>
      </div>
    </div>`;

  const v = $('#vid'); const tl = $('#tl');
  let alive = true, analyzing = false;   // 화면을 떠난 뒤 늦게 끝난 분석이 기록을 덮어쓰지 않게
  if (q && q.includes('auto=1')) history.replaceState(null, '', '#/v/' + id);
  let marks = rec.marks ? { ...rec.marks } : { address: null, top: null, impact: null, finish: null };
  let rate = 0.5; let raf = 0; let drawLayer = null;
  const range = () => {
    const d = v.duration || rec.duration || 1;
    return clip ? [clip.start, Math.min(clip.end, d)] : [0, d];
  };
  const pos = t => { const [a, b] = range(); return Math.max(0, Math.min(1, (t - a) / (b - a || 1))); };

  // 구간 표시점
  const mkEls = {};
  PH.forEach(([k, l]) => {
    const b = document.createElement('button'); b.className = 'mk'; b.style.setProperty('--c', PHC[k]);
    b.innerHTML = `<span>${l}</span>`; b.setAttribute('aria-label', l + ' 위치'); b.hidden = true; tl.appendChild(b); mkEls[k] = b;
    let dragging = false;
    b.addEventListener('pointerdown', e => { dragging = true; b.setPointerCapture(e.pointerId); e.stopPropagation(); });
    b.addEventListener('pointermove', e => {
      if (!dragging) return; const r = tl.getBoundingClientRect(); const [a, z] = range();
      const t = a + Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * (z - a);
      marks[k] = t; v.currentTime = t; drawMarks();
    });
    b.addEventListener('pointerup', () => { if (dragging) { dragging = false; marksChanged(false); } });
  });
  function drawMarks() {
    PH.forEach(([k]) => { const el = mkEls[k]; const t = marks[k]; el.hidden = t == null; if (t != null) el.style.left = (pos(t) * 100) + '%'; });
  }
  tl.addEventListener('pointerdown', e => {
    if (e.target.closest('.mk')) return;
    const r = tl.getBoundingClientRect(); const [a, z] = range();
    v.currentTime = a + ((e.clientX - r.left) / r.width) * (z - a);
  });
  function tick() {
    const [a, z] = range();
    if (clip && !v.paused && v.currentTime >= z) { v.currentTime = a; }
    const p = pos(v.currentTime); $('#tlhead').style.left = (p * 100) + '%'; $('#tlbar').style.width = (p * 100) + '%';
    raf = requestAnimationFrame(tick);
  }
  v.addEventListener('loadedmetadata', () => { if (clip) v.currentTime = clip.start; drawMarks(); }, { once: true });
  v.addEventListener('play', () => ($('#play').textContent = '❚❚'));
  v.addEventListener('pause', () => ($('#play').textContent = '▶'));
  $('#play').onclick = () => { if (v.paused) { const [a, z] = range(); if (v.currentTime >= z - 0.02) v.currentTime = a; v.playbackRate = rate; v.play(); } else v.pause(); };
  const step = dir => { v.pause(); v.currentTime = Math.max(0, v.currentTime + dir / 30); };
  $('#fb').onclick = () => step(-1); $('#ff').onclick = () => step(1);
  bindChips(view(), (g, val) => { if (g === 'rate') { rate = +val; v.playbackRate = rate; } });
  $('#setmarks').querySelectorAll('button').forEach(b => b.onclick = () => { marks[b.dataset.k] = v.currentTime; drawMarks(); marksChanged(false); });

  async function marksChanged(auto) {
    if (!alive) return;
    const cur = await store.getVideo(rec.id);
    if (!cur || cur.videoCleared) return;
    rec.marks = { ...marks }; rec.marksAuto = !!auto;
    await store.putVideo(rec);
    await showResult();
  }
  async function showResult() {
    const t = await tempoOf(rec);
    if (t && t.ratio) {
      $('#ratio').innerHTML = `${t.ratio.toFixed(1)} : 1<small>템포</small>`;
      $('#kBack').textContent = rec.speed ? fmt(t.back) + '초' : '배속 모름';
      $('#kDown').textContent = rec.speed ? fmt(t.down) + '초' : '배속 모름';
    } else { $('#ratio').textContent = '-'; $('#kBack').textContent = '-'; $('#kDown').textContent = '-'; }
    setPractice($('#practice'), rec, t);
    const imgs = await grabFrames(url, PH.map(([k]) => marks[k]), 240);
    PH.forEach(([k], i) => { const im = $(`#stills img[data-k="${k}"]`); if (im) { if (imgs[i]) im.src = imgs[i]; else im.removeAttribute('src'); } });
  }
  async function runAuto() {
    const an = await loadModule('analysis');
    if (!an) { $('#autoMsg').textContent = '분석 기능을 불러오지 못했어요'; return; }
    $('#auto').disabled = true; $('#autoMsg').textContent = '분석 중… 0%'; analyzing = true;
    try {
      const opt = { speed: rec.speed || 1, onProgress: p => { const m = $('#autoMsg'); if (m) m.textContent = `분석 중… ${Math.round(p * 100)}%`; } };
      if (clip) { opt.start = clip.start; opt.end = clip.end; }
      const r = await an.analyzeVideo(url, opt);
      if (!alive) { analyzing = false; return; }
      marks = { ...marks, ...r.marks };
      rec.analysis = { confidence: r.confidence, fpsGuess: r.fpsGuess, notes: r.notes };
      if (!rec.speed && an.guessSpeed) { const g = an.guessSpeed(r.fpsGuess, v.duration); if (g) { rec.speed = g; $('#kSpeed').textContent = g + '배 (추정)'; } }
      drawMarks(); await marksChanged(true);
      $('#notes').innerHTML = (r.notes || []).map(n => `<div>· ${esc(n)}</div>`).join('') +
        `<div>· 표시점이 틀리면 시간 막대의 색 막대를 끌거나 「지금 = …」 단추로 고쳐 주세요.</div>`;
      $('#autoMsg').textContent = r.confidence != null ? `확신도 ${Math.round(r.confidence * 100)}%` : '';
    } catch (e) { console.warn(e); if (alive) $('#autoMsg').textContent = '자동 분석에 실패했어요. 직접 지정해 주세요.'; }
    analyzing = false;
    if (alive) $('#auto').disabled = false;
  }
  $('#auto').onclick = runAuto;

  // 그리기
  $('#drawBtn').onclick = async () => {
    if (drawLayer) { drawLayer.destroy(); drawLayer = null; $('#drawBtn').textContent = '그리기'; return; }
    const dr = await loadModule('draw');
    if (!dr) { toast('그리기 기능을 불러오지 못했어요'); return; }
    v.pause();
    drawLayer = dr.createDrawLayer($('#stage'), v, { hand: rec.hand || 'R', shapes: rec.shapes || [],
      onChange: async s => { rec.shapes = s; await store.putVideo(rec); } });
    drawLayer.setMode(rec.view === 'dtl' ? 'align' : 'line');
    $('#drawBtn').textContent = '그리기 끄기';
    if (rec.view === 'dtl') toast('정렬 확인: 공 → 멀리 있는 타깃 순서로 눌러 주세요');
  };

  // 비교·묶음·수정·삭제
  $('#cmp').onclick = () => pickVideo('비교할 영상을 골라 주세요', x => x.id !== rec.id, o => (location.hash = `#/compare/${rec.id}/${o.id}`));
  if ($('#pairView')) $('#pairView').onclick = () => (location.hash = `#/compare/${rec.id}/${rec.pairId}`);
  if ($('#pairMake')) $('#pairMake').onclick = () => pickVideo('같은 스윙의 다른 방향 영상을 골라 주세요', x => x.id !== rec.id && !x.pairId, async o => {
    rec.pairId = o.id; o.pairId = rec.id;
    if (o.view === rec.view) o.view = rec.view === 'face' ? 'dtl' : 'face';
    await store.putVideo(rec); await store.putVideo(o); toast('두 방향으로 묶었어요'); route();
  });
  $('#edit').onclick = () => editSheet(rec);
  $('#clearVid').onclick = () => { if (analyzing) { toast('자동 분석이 끝난 뒤에 비울 수 있어요'); return; } clearVideoSheet(rec); };
  let delArmed = false;
  $('#del').onclick = async () => {
    if (!delArmed) { delArmed = true; $('#del').textContent = '한 번 더 누르면 삭제'; setTimeout(() => { delArmed = false; const d = $('#del'); if (d) d.textContent = '삭제'; }, 3000); return; }
    await store.deleteVideo(rec.id); toast('삭제했어요'); location.hash = '#/videos';
  };

  raf = requestAnimationFrame(tick);
  cleanup = () => { alive = false; cancelAnimationFrame(raf); if (drawLayer) drawLayer.destroy(); v.pause(); v.removeAttribute('src'); v.load(); };
  drawMarks(); await showResult();
  if (rec.analysis && rec.analysis.notes) $('#notes').innerHTML = rec.analysis.notes.map(n => `<div>· ${esc(n)}</div>`).join('');
  if (q && q.includes('auto=1') || (!rec.marks || rec.marks.top == null) && !rec.analysisTried) { rec.analysisTried = true; runAuto(); }
}
// 「이 템포로 연습하기」 — 실제 초를 알 때만(배속을 알아야 함)
function setPractice(btn, rec, t) {
  if (!btn) return;
  const ok = t && t.ratio > 1.2 && t.ratio < 6 && rec.speed && t.back > 0.2 && t.back < 3 && t.down > 0.08 && t.down < 1.2;
  btn.hidden = !ok;
  btn.onclick = () => {
    pref('myTempo', { mode: rec.mode || 'full', back: t.back, down: t.down, from: rec.id, date: rec.date || today() });
    location.hash = '#/tempo/mine';
  };
}
async function renderSummaryOnly(rec) {
  const t = await tempoOf(rec);
  const st = rec.stills || {};
  view().innerHTML = `
    <div class="card">
      <div class="notice" style="background:#1f2924;border-color:#2c3832;color:var(--text);padding-right:12px;margin-bottom:12px">원본 영상은 비웠어요. 구간 기록과 템포 결과만 남아 있어요.</div>
      <div class="row" style="align-items:flex-end;gap:12px"><div class="big">${t && t.ratio ? t.ratio.toFixed(1) + ' : 1<small>템포</small>' : '-'}</div><div class="dim">투어 평균 약 3 : 1</div></div>
      <div class="kv"><div><span>백스윙</span><b>${t && rec.speed ? fmt(t.back) + '초' : '-'}</b></div><div><span>다운스윙</span><b>${t && rec.speed ? fmt(t.down) + '초' : '-'}</b></div>
        <div><span>스윙 종류</span><b>${rec.mode === 'putt' ? '퍼팅' : '풀스윙'}</b></div><div><span>클럽</span><b>${esc(rec.club || '-')}</b></div></div>
      <div class="stills">${PH.map(([k, l]) => `<figure style="--c:${PHC[k]}">${st[k] ? `<img alt="${l}" src="${st[k]}">` : '<img alt="">'}<figcaption>${l}</figcaption></figure>`).join('')}</div>
      <button class="primary" id="practice" hidden style="width:100%;margin-top:10px">이 템포로 연습하기</button>
    </div>
    <div class="card" style="margin-top:12px">
      <div class="row"><button id="edit">정보 수정</button><button id="del" class="danger ghost">기록 삭제</button></div>
      <p class="dim" style="margin:8px 0 0">${esc([rec.place, rec.date, rec.memo].filter(Boolean).join(' · '))}</p>
      ${monitorLine(rec)}
    </div>`;
  setPractice($('#practice'), rec, t);
  $('#edit').onclick = () => editSheet(rec);
  let armed = false;
  $('#del').onclick = async () => {
    if (!armed) { armed = true; $('#del').textContent = '한 번 더 누르면 삭제'; setTimeout(() => { armed = false; const d = $('#del'); if (d) d.textContent = '기록 삭제'; }, 3000); return; }
    await store.deleteVideo(rec.id); toast('삭제했어요'); location.hash = '#/videos';
  };
}
async function clearVideoSheet(rec) {
  // 긴 영상에서 나온 스윙은 원본 긴 영상을 비워야 용량이 줄어든다
  const target = rec.parentId ? await store.getVideo(rec.parentId) : rec;
  if (!target || !target.blob) { toast('이미 비운 영상이에요'); return; }
  const all = await store.listVideos();
  const kids = all.filter(x => x.parentId === target.id);
  const size = target.blob.size || 0;
  const extra = rec.parentId ? `<p class="dim" style="margin:0">이 스윙은 긴 영상에서 나왔어요. 원본 긴 영상을 비우면 거기서 나온 스윙 ${kids.length}개 모두 영상이 사라지고 기록만 남아요.</p>` : '';
  sheet(`<h3>영상만 비우기</h3>
    <p style="margin:0">원본 영상만 지우고 어드레스·탑·임팩트 기록과 템포 결과는 남길까요? 폰 저장 공간을 아낄 수 있습니다.${size ? ` (약 ${fmtBytes(size)})` : ''}</p>
    <p class="dim" style="margin:0">비운 뒤에는 영상 다시 보기, 비교, 자동 분석, 그리기는 할 수 없어요. 네 장면 사진은 작게 남겨 둘게요.</p>
    ${extra}
    <div class="row"><button class="ghost" id="cc" style="flex:1">취소</button><button class="danger" id="ok" style="flex:1">영상만 비우기</button></div>`, (el, close) => {
    $('#cc', el).onclick = close;
    $('#ok', el).onclick = async () => {
      $('#ok', el).disabled = true; $('#ok', el).textContent = '정리하는 중…';
      const url = store.urlFor(target);
      const list = target.marks ? [target] : [];
      list.push(...kids.filter(k => k.marks));
      for (const r of list) {
        const pics = url ? await grabFrames(url, PH.map(([k]) => r.marks[k]), 200) : [];
        r.stills = {}; PH.forEach(([k], i) => { if (pics[i]) r.stills[k] = pics[i]; });
      }
      for (const r of [target, ...kids]) {
        const keep = list.find(x => x.id === r.id);
        if (keep) r.stills = keep.stills;
        r.videoCleared = true; if (r.id === target.id) r.blob = null;
        await store.putVideo(r);
      }
      store.revoke(target.blobId || target.id);
      close(); toast('영상을 비웠어요. 기록은 남아 있어요'); route();
    };
  });
}
function monitorLine(rec) {
  const m = rec.monitor || {}; const parts = [];
  if (m.clubSpeed) parts.push(`헤드 ${m.clubSpeed}m/s`); if (m.ballSpeed) parts.push(`볼 ${m.ballSpeed}m/s`);
  if (m.launch) parts.push(`발사각 ${m.launch}°`); if (m.spin) parts.push(`스핀 ${m.spin}rpm`); if (m.carry) parts.push(`캐리 ${m.carry}m`);
  return parts.length ? `<p class="dim" style="margin:4px 0 0">측정기: ${parts.join(' · ')}</p>` : '';
}
function editSheet(rec) {
  sheet(`<h3>정보 수정</h3><div class="form" style="max-height:70vh;overflow:auto">${formHTML(rec)}</div>
    <div class="row"><button class="primary" id="es" style="flex:1">저장</button><button class="ghost" id="ec">닫기</button></div>`, (el, close) => {
    bindChips(el);
    $('#ec', el).onclick = close;
    $('#es', el).onclick = async () => { Object.assign(rec, readForm(el)); await store.putVideo(rec); close(); toast('저장했어요'); route(); };
  });
}
async function pickVideo(title, filter, onPick) {
  const vids = (await store.listVideos()).filter(x => !x.videoCleared).filter(filter);
  sheet(`<h3>${esc(title)}</h3>${vids.length ? `<div class="list-pick">${vids.map(v => `<button data-id="${esc(v.id)}"><img src="${v.thumb || ''}" alt=""><span><b>${esc(v.club || '')} ${esc(VIEWS[v.view] || '')}</b><br><span class="dim">${esc(v.date || '')} ${esc(v.place || '')}</span></span></button>`).join('')}</div>` : '<p class="dim">고를 수 있는 영상이 없어요.</p>'}
    <button class="ghost" id="pc">닫기</button>`, (el, close) => {
    $('#pc', el).onclick = close;
    el.querySelectorAll('[data-id]').forEach(b => b.onclick = () => { close(); onPick(vids.find(x => x.id === b.dataset.id)); });
  });
}

// ── 비교 ──────────────────────────────────────────
async function renderCompare(a, b) {
  setTitle('비교', a ? '#/v/' + a : false); setTab('cmp');
  if (!a || !b) {
    view().innerHTML = `<div class="card"><b>비교할 두 영상을 차례로 골라 주세요.</b><p class="dim">지난 영상과 나란히·겹쳐 보거나, 같은 스윙의 정면·뒤쪽을 같이 볼 수 있어요.</p><button class="primary" id="p1">첫 번째 영상 고르기</button></div>
      <div class="card" style="margin-top:12px"><b>프로 시범 영상과 비교</b><p class="dim">프로님이 직접 찍은 시범 영상을 올려 두고, 같은 동작 구간끼리 맞춰서 봅니다.</p><a class="btnlink" href="#/demo">시범 영상 보기</a></div>`;
    $('#p1').onclick = () => pickVideo('첫 번째 영상', () => true, x => pickVideo('두 번째 영상', y => y.id !== x.id, y => (location.hash = `#/compare/${x.id}/${y.id}`)));
    return;
  }
  const [ra, rb] = await Promise.all([store.getVideo(a), store.getVideo(b)]);
  if (!ra || !rb) { location.hash = '#/compare'; return; }
  const cp = await loadModule('compare');
  if (!cp) { view().innerHTML = '<div class="card">비교 기능을 불러오지 못했어요.</div>'; return; }
  const pair = ra.pairId === rb.id;
  const label = r => pair ? VIEWS[r.view] : `${r.date || ''} ${r.club || ''}`.trim();
  const mk = async r => ({ url: await srcFor(r), marks: r.marks, speed: r.speed || 1, label: label(r), view: r.view, clip: r.clip || null });
  view().innerHTML = `<div id="cmpRoot"></div>`;
  const inst = cp.mountCompare($('#cmpRoot'), { a: await mk(ra), b: await mk(rb), mode: pair || ra.view !== rb.view ? 'side' : 'side' });
  cleanup = () => inst && inst.destroy && inst.destroy();
}

// ── 템포 ──────────────────────────────────────────
async function renderTempo(sub) {
  setTitle('템포 연습', false); setTab('tempo');
  const tp = await loadModule('tempo');
  if (!tp) { view().innerHTML = '<div class="card">템포 기능을 불러오지 못했어요.</div>'; return; }
  view().innerHTML = `<div id="tempoRoot"></div>`;
  const mine = pref('myTempo');
  const inst = tp.mountTempo($('#tempoRoot'), { custom: mine, useCustom: sub === 'mine' });
  if (sub === 'mine') history.replaceState(null, '', '#/tempo');
  cleanup = () => inst && inst.destroy && inst.destroy();
}

// ── 시작 ──────────────────────────────────────────
$('#fab').onclick = openAddSheet;
window.addEventListener('hashchange', route);
route();
