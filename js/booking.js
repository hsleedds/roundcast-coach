// 레슨 예약 — 프로가 시간표를 열고, 학생이 빈 칸을 골라 신청. 레슨 뒤 「체크할 점」 보내기.
// 시험판: 서버 없이 이 폰 안(localStorage)에만 저장, 한 폰에서 프로·학생 화면을 바꿔 가며 봄.
// 나중에 Supabase(RoundCast) 표 lesson_slots_settings / lesson_bookings 로 옮길 모양 그대로.

const $ = (s, el = document) => el.querySelector(s);
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'rc.booking.v1';
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const ME = { id: 'me', name: '나' };                       // 시험판의 학생(대표님)
const CHECK_IDEAS = ['셋업 때 공 위치', '백스윙 3 : 다운 1 템포', '탑에서 왼팔 펴기', '체중을 왼발로 옮기기', '피니시에서 3초 서 있기', '머리 높이 그대로'];

const p2 = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const toTime = m => `${p2(Math.floor(m / 60))}:${p2(m % 60)}`;
const at = (date, time) => new Date(`${date}T${time}:00`);
const label = date => { const d = new Date(date + 'T00:00:00'); return `${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]})`; };
const ampm = t => { const m = toMin(t); const h = Math.floor(m / 60); return `${h < 12 ? '오전' : '오후'} ${((h + 11) % 12) + 1}:${p2(m % 60)}`; };
function weekKey(date) { const d = new Date(date + 'T00:00:00'); const mon = addDays(d, -((d.getDay() + 6) % 7)); return ymd(mon); }
const ACTIVE = s => s === 'requested' || s === 'confirmed';
const ST = { requested: ['승인 기다림', 'warn'], confirmed: ['확정', 'ok'], declined: ['거절됨', 'bad'], cancelled: ['취소함', 'dim'], done: ['레슨 끝', 'ok'] };

// ── 저장 ─────────────────────────────────────────
let mem = null;
function seed() {
  const days = {};
  for (let i = 0; i < 7; i++) days[i] = { on: i !== 1, start: i === 0 || i === 6 ? '08:00' : '10:00', end: i === 0 || i === 6 ? '14:00' : '21:00' };
  const t = new Date(); const b = [];
  const demo = [['학생 B', 1, '10:30'], ['학생 C', 1, '12:00'], ['학생 D', 2, '19:00'], ['학생 B', 3, '20:00'], ['학생 E', 4, '11:00']];
  demo.forEach(([n, dd, tm], i) => {
    const date = ymd(addDays(t, dd));
    const wd = new Date(date + 'T00:00:00').getDay();
    if (!days[wd].on) return;
    b.push({ id: 'd' + i, studentId: 'demo' + n, studentName: n, date, time: tm, status: i === 4 ? 'requested' : 'confirmed', checks: [], createdAt: Date.now() });
  });
  return {
    mode: 'student',
    settings: { proName: '김코치 프로', intro: '강남 실내 연습장 · 초보부터 싱글까지', slotMin: 30, weeklyLimit: 1, confirm: 'approve', cancelHours: 24, days, closed: [] },
    bookings: b,
  };
}
function load() {
  if (mem) return mem;
  try { mem = JSON.parse(localStorage.getItem(KEY)); } catch (e) { mem = null; }
  if (!mem || !mem.settings) mem = seed();
  return mem;
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) {} }

// ── 계산 ─────────────────────────────────────────
function slotsFor(date) {
  const s = load().settings;
  const wd = new Date(date + 'T00:00:00').getDay();
  const day = s.days[wd];
  if (!day || !day.on || s.closed.includes(date)) return [];
  const out = [];
  for (let m = toMin(day.start); m + s.slotMin <= toMin(day.end); m += s.slotMin) out.push(toTime(m));
  return out;
}
function bookingAt(date, time) { return load().bookings.find(b => b.date === date && b.time === time && ACTIVE(b.status)); }
function myWeekCount(date) { return load().bookings.filter(b => b.studentId === ME.id && ACTIVE(b.status) && weekKey(b.date) === weekKey(date)).length; }
function firstOpenDay() {
  for (let i = 0; i < 14; i++) {
    const x = ymd(addDays(new Date(), i));
    if (slotsFor(x).some(t => at(x, t) > Date.now() && !bookingAt(x, t))) return x;
  }
  return ymd(new Date());
}
function canCancel(b) { return ACTIVE(b.status) && (at(b.date, b.time) - Date.now()) / 36e5 >= load().settings.cancelHours; }

// ── 공통 조각 ─────────────────────────────────────
function sheet(html, onMount) {
  const back = document.createElement('div'); back.className = 'sheet-back';
  back.innerHTML = `<div class="sheet" role="dialog">${html}</div>`;
  back.addEventListener('click', e => { if (e.target === back) back.remove(); });
  document.body.appendChild(back);
  const close = () => back.remove();
  onMount && onMount(back.firstElementChild, close);
  return close;
}
function toast(msg) { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 2600); }
const stat = s => `<span class="bk-st ${ST[s][1]}">${ST[s][0]}</span>`;

// ── 화면 ─────────────────────────────────────────
let host = null, selDate = null, proTab = 'list';
export function render(el) {
  host = el; load();
  if (!selDate) selDate = firstOpenDay();
  draw();
  return () => { host = null; };
}
function draw() {
  if (!host) return;
  const d = load();
  host.innerHTML = `<div class="bk">
    <div class="bk-mode" role="tablist">
      <button class="chip" data-mode="student" aria-pressed="${d.mode === 'student'}">학생 화면</button>
      <button class="chip" data-mode="pro" aria-pressed="${d.mode === 'pro'}">프로 화면</button>
    </div>
    <p class="dim bk-note">시험판 — 이 폰 안에만 저장돼요. 한 폰에서 학생·프로 화면을 바꿔 가며 볼 수 있어요.</p>
    <div id="bkBody"></div></div>`;
  host.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { d.mode = b.dataset.mode; save(); draw(); });
  d.mode === 'pro' ? drawPro($('#bkBody', host)) : drawStudent($('#bkBody', host));
}

// 학생 ───────────────────────────────────────────
function drawStudent(el) {
  const d = load(), s = d.settings;
  const days = Array.from({ length: 14 }, (_, i) => ymd(addDays(new Date(), i)));
  const now = Date.now();
  const slots = slotsFor(selDate);
  const mine = d.bookings.filter(b => b.studentId === ME.id).sort((a, b) => at(a.date, a.time) - at(b.date, b.time));
  const upcoming = mine.filter(b => at(b.date, b.time) >= now - 36e5 && b.status !== 'done');
  const past = mine.filter(b => b.status === 'done').reverse();
  el.innerHTML = `
    <section class="card bk-pro">
      <b>${esc(s.proName)}</b><div class="dim">${esc(s.intro)}</div>
      <div class="bk-rule">한 주에 <b>${s.weeklyLimit ? s.weeklyLimit + '번' : '횟수 제한 없이'}</b> 신청할 수 있어요.${s.weeklyLimit ? ' 더 원하면 프로에게 직접 요청해 주세요.' : ''}
      ${s.cancelHours ? `<br>취소는 레슨 <b>${s.cancelHours}시간 전</b>까지.` : ''}</div>
    </section>
    <h3 class="bk-h">날짜</h3>
    <div class="bk-days">${days.map(x => {
      const dt = new Date(x + 'T00:00:00'); const open = slotsFor(x).length > 0;
      return `<button class="bk-day" data-d="${x}" aria-pressed="${x === selDate}" ${open ? '' : 'disabled'}><small>${WD[dt.getDay()]}</small><b>${dt.getDate()}</b></button>`;
    }).join('')}</div>
    <h3 class="bk-h">${label(selDate)} 시간</h3>
    ${slots.length ? `<div class="bk-grid">${slots.map(t => {
      const b = bookingAt(selDate, t); const pastSlot = at(selDate, t) < now;
      const mineHere = b && b.studentId === ME.id;
      const cls = mineHere ? 'mine' : b ? 'taken' : '';
      return `<button class="bk-slot ${cls}" data-t="${t}" ${(b && !mineHere) || pastSlot ? 'disabled' : ''}><small>${ampm(t).split(' ')[0]}</small>${ampm(t).split(' ')[1]}${mineHere ? '<i>내 예약</i>' : ''}</button>`;
    }).join('')}</div>` : `<div class="empty">이 날은 레슨이 없어요.</div>`}
    <h3 class="bk-h">내 예약</h3>
    ${upcoming.length ? upcoming.map(b => `<div class="card bk-item">
        <div><b>${label(b.date)} ${ampm(b.time)}</b> ${stat(b.status)}</div>
        ${ACTIVE(b.status) ? `<button class="ghost" data-cancel="${b.id}" ${canCancel(b) ? '' : 'disabled'}>${canCancel(b) ? '취소' : '취소 기한 지남'}</button>` : ''}
      </div>`).join('') : '<p class="dim">아직 예약이 없어요. 위에서 빈 시간을 눌러 신청하세요.</p>'}
    ${past.length ? `<h3 class="bk-h">프로가 보낸 체크할 점</h3>${past.map(b => `<div class="card bk-check">
        <div class="dim">${label(b.date)} 레슨</div>
        <ul>${b.checks.map(c => `<li>${esc(c)}</li>`).join('')}</ul>
        <p class="dim">Roundcast 연습 때 이 항목을 자동으로 검사해요(연결 예정).</p></div>`).join('')}` : ''}`;
  el.querySelectorAll('.bk-day').forEach(b => b.onclick = () => { selDate = b.dataset.d; draw(); });
  el.querySelectorAll('.bk-slot').forEach(b => b.onclick = () => askBook(selDate, b.dataset.t));
  el.querySelectorAll('[data-cancel]').forEach(b => b.onclick = () => {
    const bk = d.bookings.find(x => x.id === b.dataset.cancel);
    sheet(`<h3>${label(bk.date)} ${ampm(bk.time)} 예약을 취소할까요?</h3><div class="row"><button class="ghost" data-x>그대로 두기</button><button class="primary" data-ok>취소하기</button></div>`, (s, close) => {
      $('[data-x]', s).onclick = close;
      $('[data-ok]', s).onclick = () => { bk.status = 'cancelled'; save(); close(); toast('취소했어요. 프로에게 알림이 가요.'); draw(); };
    });
  });
}
function askBook(date, time) {
  const d = load(), s = d.settings;
  const mine = bookingAt(date, time);
  if (mine) return;
  if (s.weeklyLimit && myWeekCount(date) >= s.weeklyLimit) {
    return sheet(`<h3>이번 주는 이미 ${s.weeklyLimit}번 신청했어요</h3><p class="dim">더 받고 싶으면 프로에게 직접 요청해 주세요.</p><button class="primary" data-x>알겠어요</button>`, (el, close) => { $('[data-x]', el).onclick = close; });
  }
  sheet(`<h3>${label(date)} ${ampm(time)} 레슨</h3>
    <p class="dim">${esc(s.proName)} · ${s.slotMin}분 · ${s.confirm === 'auto' ? '바로 확정돼요' : '프로가 승인하면 확정돼요'}</p>
    <div class="row"><button class="ghost" data-x>닫기</button><button class="primary" data-ok>신청하기</button></div>`, (el, close) => {
    $('[data-x]', el).onclick = close;
    $('[data-ok]', el).onclick = () => {
      d.bookings.push({ id: 'b' + Date.now(), studentId: ME.id, studentName: ME.name, date, time, status: s.confirm === 'auto' ? 'confirmed' : 'requested', checks: [], createdAt: Date.now() });
      save(); close(); toast(s.confirm === 'auto' ? '예약이 확정됐어요.' : '신청했어요. 프로가 승인하면 알려 드려요.'); draw();
    };
  });
}

// 프로 ───────────────────────────────────────────
function drawPro(el) {
  el.innerHTML = `<div class="bk-mode sub">
      <button class="chip" data-pt="list" aria-pressed="${proTab === 'list'}">신청·레슨</button>
      <button class="chip" data-pt="set" aria-pressed="${proTab === 'set'}">시간 설정</button>
    </div><div id="bkPro"></div>`;
  el.querySelectorAll('[data-pt]').forEach(b => b.onclick = () => { proTab = b.dataset.pt; draw(); });
  proTab === 'set' ? drawSettings($('#bkPro', el)) : drawProList($('#bkPro', el));
}
function drawProList(el) {
  const d = load(); const now = Date.now();
  const req = d.bookings.filter(b => b.status === 'requested').sort((a, b) => at(a.date, a.time) - at(b.date, b.time));
  const conf = d.bookings.filter(b => b.status === 'confirmed').sort((a, b) => at(a.date, a.time) - at(b.date, b.time));
  const byDate = {}; conf.forEach(b => (byDate[b.date] ||= []).push(b));
  el.innerHTML = `
    <h3 class="bk-h">승인 기다리는 신청 ${req.length ? `<span class="bk-n">${req.length}</span>` : ''}</h3>
    ${req.length ? req.map(b => `<div class="card bk-item">
        <div><b>${esc(b.studentName)}</b> · ${label(b.date)} ${ampm(b.time)}</div>
        <div class="row"><button class="ghost" data-no="${b.id}">거절</button><button class="primary" data-yes="${b.id}">승인</button></div></div>`).join('') : '<p class="dim">새 신청이 없어요.</p>'}
    <h3 class="bk-h">확정된 레슨</h3>
    ${Object.keys(byDate).length ? Object.entries(byDate).map(([dt, list]) => `<div class="bk-dgroup"><div class="dim">${label(dt)}</div>
      ${list.map(b => `<div class="card bk-item"><div><b>${ampm(b.time)}</b> · ${esc(b.studentName)}</div>
        <button class="${at(b.date, b.time) <= now ? 'primary' : 'ghost'}" data-done="${b.id}">레슨 끝 · 체크할 점</button></div>`).join('')}</div>`).join('') : '<p class="dim">확정된 레슨이 없어요.</p>'}
    <p class="dim">알림(신청·승인·취소·전날 알림)은 서버 연결 뒤 앱 푸시로 보내요(무료).</p>`;
  el.querySelectorAll('[data-yes]').forEach(b => b.onclick = () => { d.bookings.find(x => x.id === b.dataset.yes).status = 'confirmed'; save(); toast('승인했어요.'); draw(); });
  el.querySelectorAll('[data-no]').forEach(b => b.onclick = () => { d.bookings.find(x => x.id === b.dataset.no).status = 'declined'; save(); toast('거절했어요.'); draw(); });
  el.querySelectorAll('[data-done]').forEach(b => b.onclick = () => writeChecks(d.bookings.find(x => x.id === b.dataset.done)));
}
function writeChecks(bk) {
  const picked = new Set(bk.checks);
  sheet(`<h3>${esc(bk.studentName)} · ${label(bk.date)} 레슨의 체크할 점</h3>
    <p class="dim">학생이 연습할 때마다 확인할 항목이에요. 눌러서 고르거나 직접 적어 주세요.</p>
    <div class="chips">${CHECK_IDEAS.map(c => `<button class="chip" data-c="${esc(c)}" aria-pressed="${picked.has(c)}">${esc(c)}</button>`).join('')}</div>
    <textarea id="ckFree" placeholder="직접 적기 (한 줄에 하나)"></textarea>
    <div class="row"><button class="ghost" data-x>닫기</button><button class="primary" data-ok>학생에게 보내기</button></div>`, (el, close) => {
    el.querySelectorAll('[data-c]').forEach(c => c.onclick = () => {
      const v = c.dataset.c; picked.has(v) ? picked.delete(v) : picked.add(v); c.setAttribute('aria-pressed', picked.has(v));
    });
    $('[data-x]', el).onclick = close;
    $('[data-ok]', el).onclick = () => {
      const free = $('#ckFree', el).value.split('\n').map(x => x.trim()).filter(Boolean);
      const list = [...picked, ...free];
      if (!list.length) return toast('체크할 점을 하나 이상 골라 주세요.');
      bk.checks = list; bk.status = 'done'; save(); close(); toast('학생에게 보냈어요.'); draw();
    };
  });
}
function drawSettings(el) {
  const d = load(), s = d.settings;
  const times = []; for (let m = 6 * 60; m <= 23 * 60; m += 30) times.push(toTime(m));
  const opt = (v, cur) => times.map(t => `<option value="${t}" ${t === cur ? 'selected' : ''}>${t}</option>`).join('');
  const chips = (key, vals, fmt) => `<div class="chips">${vals.map(v => `<button class="chip" data-k="${key}" data-v="${v}" aria-pressed="${s[key] === v}">${fmt(v)}</button>`).join('')}</div>`;
  el.innerHTML = `<div class="form bk-set">
    <div><label>프로 이름 · 소개</label><input id="sName" value="${esc(s.proName)}"><input id="sIntro" value="${esc(s.intro)}" style="margin-top:6px"></div>
    <div><label>요일별 레슨 시간</label>
      ${[1, 2, 3, 4, 5, 6, 0].map(w => { const day = s.days[w]; return `<div class="bk-wd">
        <button class="chip" data-wd="${w}" aria-pressed="${day.on}">${WD[w]}</button>
        <select data-ws="${w}" ${day.on ? '' : 'disabled'}>${opt(0, day.start)}</select><span class="dim">~</span>
        <select data-we="${w}" ${day.on ? '' : 'disabled'}>${opt(0, day.end)}</select></div>`; }).join('')}</div>
    <div><label>한 칸 길이</label>${chips('slotMin', [30, 50, 60], v => v + '분')}</div>
    <div><label>학생 한 명이 한 주에 신청할 수 있는 횟수</label>${chips('weeklyLimit', [1, 2, 3, 0], v => v ? v + '번' : '제한 없음')}</div>
    <div><label>신청이 오면</label>${chips('confirm', ['approve', 'auto'], v => v === 'auto' ? '바로 확정' : '내가 승인')}</div>
    <div><label>학생 취소 기한</label>${chips('cancelHours', [0, 12, 24, 48], v => v ? v + '시간 전' : '언제든')}</div>
    <div><label>쉬는 날</label><div class="row"><input type="date" id="sClosed" min="${ymd(new Date())}" style="flex:1"><button class="ghost" id="sAddClosed">추가</button></div>
      <div class="chips" style="margin-top:6px">${s.closed.map(c => `<button class="chip" data-rmc="${c}">${label(c)} ✕</button>`).join('') || '<span class="dim">없음</span>'}</div></div>
    <button class="ghost danger" id="sReset">시험 기록 처음으로</button>
  </div>`;
  $('#sName', el).onchange = e => { s.proName = e.target.value.trim() || s.proName; save(); };
  $('#sIntro', el).onchange = e => { s.intro = e.target.value.trim(); save(); };
  el.querySelectorAll('[data-wd]').forEach(b => b.onclick = () => { const w = b.dataset.wd; s.days[w].on = !s.days[w].on; save(); draw(); });
  el.querySelectorAll('[data-ws]').forEach(x => x.onchange = () => { s.days[x.dataset.ws].start = x.value; save(); });
  el.querySelectorAll('[data-we]').forEach(x => x.onchange = () => { s.days[x.dataset.we].end = x.value; save(); });
  el.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { const k = b.dataset.k; const v = b.dataset.v; s[k] = isNaN(+v) ? v : +v; save(); draw(); });
  $('#sAddClosed', el).onclick = () => { const v = $('#sClosed', el).value; if (v && !s.closed.includes(v)) { s.closed.push(v); s.closed.sort(); save(); draw(); } };
  el.querySelectorAll('[data-rmc]').forEach(b => b.onclick = () => { s.closed = s.closed.filter(c => c !== b.dataset.rmc); save(); draw(); });
  $('#sReset', el).onclick = () => { mem = seed(); save(); selDate = firstOpenDay(); toast('처음 상태로 돌렸어요.'); draw(); };
}
