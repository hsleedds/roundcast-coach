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
const ST = { requested: ['프로 확인 중', 'warn'], confirmed: ['잡힘', 'ok'], declined: ['거절됨', 'bad'], cancelled: ['취소함', 'dim'], done: ['레슨 끝', 'ok'] };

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
// 우리 방식: 「이번 주 / 다음 주」 한 주 카드(날마다 남은 칸 막대) → 하루를 위에서 아래로 내려가는 줄(오전·오후·저녁)
//           → 시간을 누르면 아래에 「이 시간으로 할게요」 막대.
let weekOff = 0, pick = null;
const PARTS = [['오전', 0, 12 * 60], ['오후', 12 * 60, 17 * 60], ['저녁', 17 * 60, 24 * 60]];
function weekDays(off) {
  const t = new Date(); const mon = addDays(t, -((t.getDay() + 6) % 7) + off * 7);
  return Array.from({ length: 7 }, (_, i) => ymd(addDays(mon, i)));
}
function freeCount(date) { const now = Date.now(); return slotsFor(date).filter(t => at(date, t) > now && !bookingAt(date, t)).length; }
function leftThisWeek(date) { const s = load().settings; return s.weeklyLimit ? Math.max(0, s.weeklyLimit - myWeekCount(date)) : Infinity; }
const hm = t => { const m = toMin(t); return `${((Math.floor(m / 60) + 11) % 12) + 1}:${p2(m % 60)}`; };
function drawStudent(el) {
  const d = load(), s = d.settings, now = Date.now();
  if (weekKey(selDate) !== weekDays(weekOff)[0]) weekOff = weekKey(selDate) === weekDays(1)[0] ? 1 : 0;
  const days = weekDays(weekOff);
  const maxFree = Math.max(1, ...days.map(freeCount));
  const left = leftThisWeek(selDate);
  const slots = slotsFor(selDate).filter(t => at(selDate, t) > now - s.slotMin * 6e4);
  const mine = d.bookings.filter(b => b.studentId === ME.id).sort((a, b) => at(a.date, a.time) - at(b.date, b.time));
  const upcoming = mine.filter(b => at(b.date, b.time) >= now - 36e5 && b.status !== 'done');
  const past = mine.filter(b => b.status === 'done').reverse();
  const cancelTxt = !s.cancelHours ? '취소는 언제든 할 수 있어요.' : s.cancelHours % 24 === 0 ? `레슨 ${s.cancelHours / 24 === 1 ? '하루' : s.cancelHours / 24 + '일'} 전까지 취소할 수 있어요.` : `레슨 ${s.cancelHours}시간 전까지 취소할 수 있어요.`;
  const leftTxt = left === Infinity ? '이번 주는 원하는 만큼 잡을 수 있어요.' : left > 0 ? `이번 주 레슨 <b>${left}번</b> 남았어요.` : '이번 주 레슨은 다 잡았어요. 더 필요하면 프로님께 말씀해 주세요.';
  el.innerHTML = `
    <section class="bk-coach">
      <div><b>${esc(s.proName)}</b><span class="dim"> · ${esc(s.intro)}</span></div>
      <div class="bk-left">${leftTxt}</div>
      <div class="dim">${cancelTxt}</div>
    </section>
    <div class="bk-weeks"><button class="chip" data-w="0" aria-pressed="${weekOff === 0}">이번 주</button><button class="chip" data-w="1" aria-pressed="${weekOff === 1}">다음 주</button></div>
    <div class="bk-week">${days.map(x => {
      const dt = new Date(x + 'T00:00:00'); const n = freeCount(x);
      return `<button class="bk-wcol" data-d="${x}" aria-pressed="${x === selDate}" ${n ? '' : 'disabled'}>
        <span class="wd">${WD[dt.getDay()]}</span><span class="dd">${dt.getDate()}</span>
        <span class="bar"><i style="height:${Math.round(n / maxFree * 100)}%"></i></span><span class="n">${n ? n + '칸' : '–'}</span></button>`;
    }).join('')}</div>
    <h3 class="bk-h">${label(selDate)}</h3>
    ${slots.length ? PARTS.map(([nm, a, b]) => {
      const list = slots.filter(t => toMin(t) >= a && toMin(t) < b);
      if (!list.length) return '';
      return `<div class="bk-part"><div class="bk-pname">${nm}</div><ol class="bk-line">${list.map(t => {
        const bk = bookingAt(selDate, t); const isMine = bk && bk.studentId === ME.id;
        const st = isMine ? 'mine' : bk ? 'full' : left === 0 ? 'full' : 'open';
        const txt = isMine ? '내 레슨' : bk ? '예약됨' : left === 0 ? '' : '비어 있음';
        return `<li class="bk-row ${st} ${pick === t ? 'on' : ''}"><button data-t="${t}" ${st === 'open' ? '' : 'disabled'}>
          <span class="tm">${hm(t)}</span><span class="dot"></span><span class="tx">${txt}</span></button></li>`;
      }).join('')}</ol></div>`;
    }).join('') : `<div class="empty">이 날은 잡을 수 있는 시간이 없어요.</div>`}
    <h3 class="bk-h">내 레슨</h3>
    ${upcoming.length ? upcoming.map(b => `<div class="card bk-item">
        <div><b>${label(b.date)} ${ampm(b.time)}</b> ${stat(b.status)}</div>
        ${ACTIVE(b.status) ? `<button class="ghost" data-cancel="${b.id}" ${canCancel(b) ? '' : 'disabled'}>${canCancel(b) ? '취소' : '취소 기한 지남'}</button>` : ''}
      </div>`).join('') : '<p class="dim">잡힌 레슨이 없어요.</p>'}
    ${past.length ? `<h3 class="bk-h">프로가 보낸 체크할 점</h3>${past.map(b => `<div class="card bk-check">
        <div class="dim">${label(b.date)} 레슨</div>
        <ul>${b.checks.map(c => `<li>${esc(c)}</li>`).join('')}</ul>
        <p class="dim">Roundcast 연습 때 이 항목을 자동으로 검사해요(연결 예정).</p></div>`).join('')}` : ''}
    <div class="bk-pickbar" ${pick ? '' : 'hidden'}>
      <div><b>${label(selDate)} ${pick ? ampm(pick) : ''}</b><div class="dim">${s.slotMin}분 · ${s.confirm === 'auto' ? '바로 잡혀요' : '프로님이 확인하면 잡혀요'}</div></div>
      <button class="primary" data-go>이 시간으로 할게요</button>
    </div>`;
  el.querySelectorAll('[data-w]').forEach(b => b.onclick = () => {
    weekOff = +b.dataset.w; pick = null;
    const open = weekDays(weekOff).find(x => freeCount(x));
    selDate = open || weekDays(weekOff)[0]; draw();
  });
  el.querySelectorAll('.bk-wcol').forEach(b => b.onclick = () => { selDate = b.dataset.d; pick = null; draw(); });
  el.querySelectorAll('.bk-row button').forEach(b => b.onclick = () => { pick = pick === b.dataset.t ? null : b.dataset.t; draw(); });
  const go = $('[data-go]', el);
  if (go) go.onclick = () => {
    if (!pick || bookingAt(selDate, pick)) return;
    d.bookings.push({ id: 'b' + Date.now(), studentId: ME.id, studentName: ME.name, date: selDate, time: pick, status: s.confirm === 'auto' ? 'confirmed' : 'requested', checks: [], createdAt: Date.now() });
    save(); pick = null; toast(s.confirm === 'auto' ? '레슨이 잡혔어요.' : '보냈어요. 프로님이 확인하면 알려 드려요.'); draw();
  };
  el.querySelectorAll('[data-cancel]').forEach(b => b.onclick = () => {
    const bk = d.bookings.find(x => x.id === b.dataset.cancel);
    sheet(`<h3>${label(bk.date)} ${ampm(bk.time)} 레슨을 취소할까요?</h3><div class="row"><button class="ghost" data-x>그대로 두기</button><button class="primary" data-ok>취소하기</button></div>`, (sh, close) => {
      $('[data-x]', sh).onclick = close;
      $('[data-ok]', sh).onclick = () => { bk.status = 'cancelled'; save(); close(); toast('취소했어요. 프로님께 알림이 가요.'); draw(); };
    });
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
