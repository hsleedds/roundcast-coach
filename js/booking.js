// 레슨 예약 — 현장 레슨과 원격(영상 피드백) 레슨을 따로 열고, 학생이 신청하면 프로가 승인.
//   현장 레슨        : 프로가 연 시간 칸에 신청
//   원격 · 약속 시간 : 영상·질문을 먼저 올리고, 원격용 시간 칸에 신청 → 그 시간에 통화·채팅
//   원격 · 기한 답장 : 영상·질문을 올리고 날짜만 골라 신청 → 승인 뒤 정한 시간 안에 프로가 답장
// 현장과 원격·약속 시간은 프로 한 사람의 시간이라 서로 겹치면 자동으로 닫힌다.
// 시험판: 서버 없이 이 폰 안(localStorage)에만 저장, 한 폰에서 프로·학생 화면을 바꿔 가며 봄.
// 나중에 Supabase(RoundCast) 표 lesson_settings / lesson_bookings 로 옮길 모양 그대로.

const $ = (s, el = document) => el.querySelector(s);
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'rc.booking.v2';
const WD = ['일', '월', '화', '수', '목', '금', '토'];
const ME = { id: 'me', name: '나' };                       // 시험판의 학생(대표님)
const CHECK_IDEAS = ['셋업 때 공 위치', '백스윙 3 : 다운 1 템포', '탑에서 왼팔 펴기', '체중을 왼발로 옮기기', '피니시에서 3초 서 있기', '머리 높이 그대로'];
const KINDS = {
  field: { name: '현장 레슨', short: '현장', slot: true, remote: false },
  remoteSlot: { name: '원격 · 약속 시간', short: '원격·시간', slot: true, remote: true },
  remoteReply: { name: '원격 · 기한 답장', short: '원격·답장', slot: false, remote: true },
};
const CONTACT = { call: '전화', chat: '채팅', both: '전화·채팅' };

const p2 = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const toTime = m => `${p2(Math.floor(m / 60))}:${p2(m % 60)}`;
const at = (date, time) => new Date(`${date}T${time || '00:00'}:00`);
const label = date => { const d = new Date(date + 'T00:00:00'); return `${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]})`; };
const ampm = t => { const m = toMin(t); const h = Math.floor(m / 60); return `${h < 12 ? '오전' : '오후'} ${((h + 11) % 12) + 1}:${p2(m % 60)}`; };
const hm = t => { const m = toMin(t); return `${((Math.floor(m / 60) + 11) % 12) + 1}:${p2(m % 60)}`; };
function weekKey(date) { const d = new Date(date + 'T00:00:00'); const mon = addDays(d, -((d.getDay() + 6) % 7)); return ymd(mon); }
const ACTIVE = s => s === 'requested' || s === 'confirmed';
const ST = { requested: ['프로 확인 중', 'warn'], confirmed: ['잡힘', 'ok'], declined: ['거절됨', 'bad'], cancelled: ['취소함', 'dim'], done: ['끝', 'ok'] };
const fmtLeft = ms => { if (ms <= 0) return '기한 지남'; const h = Math.floor(ms / 36e5); return h >= 24 ? `${Math.floor(h / 24)}일 ${h % 24}시간 남음` : `${h}시간 ${Math.floor(ms % 36e5 / 6e4)}분 남음`; };

// ── 저장 ─────────────────────────────────────────
let mem = null;
const videos = new Map();                                    // 시험판: 이번에 고른 영상(이 화면이 열려 있는 동안만 미리 보기)
function days(fn) { const o = {}; for (let i = 0; i < 7; i++) o[i] = fn(i); return o; }
function seed() {
  const t = new Date(); const b = [];
  const s = {
    proName: '김코치 프로', intro: '강남 실내 연습장 · 초보부터 싱글까지', closed: [],
    field: { on: true, place: '강남 실내 연습장 3번 타석', slotMin: 30, weeklyLimit: 1, confirm: 'approve', cancelHours: 24,
      days: days(i => ({ on: i !== 1, start: i === 0 || i === 6 ? '08:00' : '10:00', end: i === 0 || i === 6 ? '14:00' : '19:00' })) },
    remoteSlot: { on: true, contact: 'both', slotMin: 20, weeklyLimit: 1, confirm: 'approve', cancelHours: 12,
      days: days(i => ({ on: i >= 1 && i <= 5, start: '19:00', end: '22:00' })) },
    remoteReply: { on: true, perDay: 3, replyHours: 48, weeklyLimit: 2, confirm: 'approve',
      days: days(i => ({ on: i !== 0 })) },
  };
  const demo = [['field', '학생 B', 1, '10:30', 'confirmed'], ['field', '학생 C', 1, '12:00', 'confirmed'],
    ['remoteSlot', '학생 D', 2, '19:20', 'confirmed'], ['field', '학생 B', 3, '18:00', 'confirmed'],
    ['field', '학생 E', 4, '11:00', 'requested'], ['remoteReply', '학생 C', 0, null, 'requested'],
    ['remoteReply', '학생 F', 0, null, 'confirmed']];
  demo.forEach(([kind, n, dd, tm, st], i) => {
    const date = ymd(addDays(t, dd));
    const wd = new Date(date + 'T00:00:00').getDay();
    if (!s[kind].days[wd].on) return;
    const bk = { id: 'd' + i, kind, studentId: 'demo' + n, studentName: n, date, time: tm, status: st, checks: [], createdAt: Date.now() - 3 * 36e5 };
    if (KINDS[kind].remote) { bk.video = { name: `${n} 드라이버 정면.mp4` }; bk.question = '다운스윙 때 오른쪽 어깨가 먼저 나오는 것 같아요.'; }
    if (kind === 'remoteReply' && st === 'confirmed') { bk.approvedAt = Date.now() - 20 * 36e5; bk.dueAt = bk.approvedAt + 48 * 36e5; }
    b.push(bk);
  });
  return { mode: 'student', kind: 'field', settings: s, bookings: b };
}
function load() {
  if (mem) return mem;
  try { mem = JSON.parse(localStorage.getItem(KEY)); } catch (e) { mem = null; }
  if (!mem || !mem.settings || !mem.settings.field) mem = seed();
  return mem;
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch (e) {} }

// ── 계산 ─────────────────────────────────────────
const S = () => load().settings;
function dayOpen(kind, date) {
  const s = S(), k = s[kind]; const wd = new Date(date + 'T00:00:00').getDay();
  return k.on && k.days[wd] && k.days[wd].on && !s.closed.includes(date);
}
function slotsFor(kind, date) {
  if (!KINDS[kind].slot || !dayOpen(kind, date)) return [];
  const k = S()[kind], day = k.days[new Date(date + 'T00:00:00').getDay()], out = [];
  for (let m = toMin(day.start); m + k.slotMin <= toMin(day.end); m += k.slotMin) out.push(toTime(m));
  return out;
}
const lenOf = b => S()[b.kind].slotMin;
// 현장·원격 약속 시간은 프로 한 사람의 시간 — 겹치는 잡힌 예약이 있으면 막힘
function blocking(date, time, len) {
  const a = toMin(time), z = a + len;
  return load().bookings.find(b => KINDS[b.kind].slot && ACTIVE(b.status) && b.date === date && b.time &&
    toMin(b.time) < z && toMin(b.time) + lenOf(b) > a);
}
function replyCount(date) { return load().bookings.filter(b => b.kind === 'remoteReply' && ACTIVE(b.status) && b.date === date).length; }
function replyLeft(date) { return dayOpen('remoteReply', date) ? Math.max(0, S().remoteReply.perDay - replyCount(date)) : 0; }
function freeCount(kind, date) {
  if (kind === 'remoteReply') return date < ymd(new Date()) ? 0 : replyLeft(date);
  const now = Date.now(), len = S()[kind].slotMin;
  return slotsFor(kind, date).filter(t => at(date, t) > now && !blocking(date, t, len)).length;
}
function myWeekCount(kind, date) { return load().bookings.filter(b => b.kind === kind && b.studentId === ME.id && ACTIVE(b.status) && weekKey(b.date) === weekKey(date)).length; }
function leftThisWeek(kind, date) { const w = S()[kind].weeklyLimit; return w ? Math.max(0, w - myWeekCount(kind, date)) : Infinity; }
function canCancel(b) {
  if (!ACTIVE(b.status)) return false;
  if (b.kind === 'remoteReply') return b.status === 'requested';
  return (at(b.date, b.time) - Date.now()) / 36e5 >= S()[b.kind].cancelHours;
}
function firstOpenDay(kind) {
  for (let i = 0; i < 14; i++) { const x = ymd(addDays(new Date(), i)); if (freeCount(kind, x)) return x; }
  return ymd(new Date());
}
function weekDays(off) {
  const t = new Date(); const mon = addDays(t, -((t.getDay() + 6) % 7) + off * 7);
  return Array.from({ length: 7 }, (_, i) => ymd(addDays(mon, i)));
}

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
const kindTag = k => `<span class="bk-kind ${KINDS[k].remote ? 'remote' : ''}">${KINDS[k].short}</span>`;
const whenOf = b => b.kind === 'remoteReply' ? `${label(b.date)} 접수` : `${label(b.date)} ${ampm(b.time)}`;
function videoLine(b) {
  if (!b.video) return '';
  const url = videos.get(b.id);
  return `<div class="bk-att">${url ? `<video src="${url}" controls playsinline muted></video>` : ''}
    <div><span class="dim">영상</span> ${esc(b.video.name)}</div>${b.question ? `<div><span class="dim">질문</span> ${esc(b.question)}</div>` : ''}</div>`;
}

// ── 화면 ─────────────────────────────────────────
let host = null, selDate = null, weekOff = 0, pick = null, proTab = 'list', proFilter = 'all', draft = null;
const PARTS = [['오전', 0, 12 * 60], ['오후', 12 * 60, 17 * 60], ['저녁', 17 * 60, 24 * 60]];
export function render(el) {
  host = el; load();
  const d = load();
  if (!S()[d.kind] || !S()[d.kind].on) d.kind = Object.keys(KINDS).find(k => S()[k].on) || 'field';
  if (!selDate) selDate = firstOpenDay(d.kind);
  draw();
  return () => { host = null; };
}
function draw() {
  if (!host) return;
  const d = load();
  host.innerHTML = `<div class="bk">
    <div class="bk-mode">
      <button class="chip" data-mode="student" aria-pressed="${d.mode === 'student'}">학생 화면</button>
      <button class="chip" data-mode="pro" aria-pressed="${d.mode === 'pro'}">프로 화면</button>
    </div>
    <p class="dim bk-note">시험판 — 이 폰 안에만 저장돼요. 한 폰에서 학생·프로 화면을 바꿔 가며 볼 수 있어요.</p>
    <div id="bkBody"></div></div>`;
  host.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { d.mode = b.dataset.mode; pick = null; save(); draw(); });
  d.mode === 'pro' ? drawPro($('#bkBody', host)) : drawStudent($('#bkBody', host));
}

// 학생 ───────────────────────────────────────────
function drawStudent(el) {
  const d = load(), s = S(), kind = d.kind, K = KINDS[kind], k = s[kind], now = Date.now();
  const on = Object.keys(KINDS).filter(x => s[x].on);
  if (weekKey(selDate) !== weekDays(weekOff)[0]) weekOff = weekKey(selDate) === weekDays(1)[0] ? 1 : 0;
  const wdays = weekDays(weekOff);
  const maxFree = Math.max(1, ...wdays.map(x => freeCount(kind, x)));
  const left = leftThisWeek(kind, selDate);
  const mine = d.bookings.filter(b => b.studentId === ME.id).sort((a, b) => at(a.date, a.time) - at(b.date, b.time));
  const upcoming = mine.filter(b => b.status !== 'done' && (b.kind === 'remoteReply' ? ACTIVE(b.status) || at(b.date) > now - 864e5 : at(b.date, b.time) >= now - 36e5));
  const done = mine.filter(b => b.status === 'done').reverse();
  const cancelTxt = kind === 'remoteReply' ? '프로님이 확인하기 전까지 취소할 수 있어요.'
    : !k.cancelHours ? '취소는 언제든 할 수 있어요.' : k.cancelHours % 24 === 0 ? `레슨 ${k.cancelHours / 24 === 1 ? '하루' : k.cancelHours / 24 + '일'} 전까지 취소할 수 있어요.` : `레슨 ${k.cancelHours}시간 전까지 취소할 수 있어요.`;
  const leftTxt = left === Infinity ? `이번 주 ${K.name}은 원하는 만큼 신청할 수 있어요.` : left > 0 ? `이번 주 ${K.name} <b>${left}번</b> 남았어요.` : `이번 주 ${K.name}은 다 신청했어요. 더 필요하면 프로님께 말씀해 주세요.`;
  const how = kind === 'field' ? `장소 · ${esc(k.place)}` : kind === 'remoteSlot' ? `올린 영상을 보며 약속 시간에 ${CONTACT[k.contact]}로 진행해요 · ${k.slotMin}분` : `영상을 올리면 프로님이 확인한 뒤 ${k.replyHours}시간 안에 답장해요`;
  let body = '';
  if (K.slot) {
    const slots = slotsFor(kind, selDate).filter(t => at(selDate, t) > now - k.slotMin * 6e4);
    body = slots.length ? PARTS.map(([nm, a, b]) => {
      const list = slots.filter(t => toMin(t) >= a && toMin(t) < b);
      if (!list.length) return '';
      return `<div class="bk-part"><div class="bk-pname">${nm}</div><ol class="bk-line">${list.map(t => {
        const bk = blocking(selDate, t, k.slotMin); const isMine = bk && bk.studentId === ME.id && bk.kind === kind && bk.time === t;
        const st = isMine ? 'mine' : bk ? 'full' : left === 0 ? 'full' : 'open';
        const txt = isMine ? '내 레슨' : bk ? '예약됨' : left === 0 ? '' : '비어 있음';
        return `<li class="bk-row ${st} ${pick === t ? 'on' : ''}"><button data-t="${t}" ${st === 'open' ? '' : 'disabled'}>
          <span class="tm">${hm(t)}</span><span class="dot"></span><span class="tx">${txt}</span></button></li>`;
      }).join('')}</ol></div>`;
    }).join('') : `<div class="empty">이 날은 잡을 수 있는 시간이 없어요.</div>`;
  } else {
    const n = selDate < ymd(new Date()) ? 0 : replyLeft(selDate);
    body = n && left ? `<button class="bk-dayask ${pick ? 'on' : ''}" data-day>${label(selDate)} 접수 · 남은 자리 <b>${n}</b></button>`
      : `<div class="empty">${!dayOpen(kind, selDate) ? '이 날은 접수를 받지 않아요.' : left === 0 ? '이번 주 신청 횟수를 다 썼어요.' : '이 날 접수 자리가 다 찼어요.'}</div>`;
  }
  const ready = !K.remote || (draft && draft.video);
  el.innerHTML = `
    ${on.length > 1 ? `<div class="bk-kinds">${on.map(x => `<button class="chip" data-kind="${x}" aria-pressed="${x === kind}">${KINDS[x].name}</button>`).join('')}</div>` : ''}
    <section class="bk-coach">
      <div><b>${esc(s.proName)}</b><span class="dim"> · ${esc(s.intro)}</span></div>
      <div class="dim">${how}</div>
      <div class="bk-left">${leftTxt}</div>
      <div class="dim">${cancelTxt}</div>
    </section>
    ${K.remote ? `<section class="card bk-upload">
      <b>1. 영상과 질문 올리기</b>
      <label class="bk-file"><input type="file" accept="video/*" id="bkVid" hidden><span>${draft && draft.video ? '✓ ' + esc(draft.video.name) : '스윙 영상 고르기'}</span></label>
      <textarea id="bkQ" placeholder="프로님께 묻고 싶은 점 (예: 다운스윙 때 어깨가 먼저 나와요)">${esc(draft ? draft.question : '')}</textarea>
      <div class="dim">${kind === 'remoteSlot' ? '2. 아래에서 약속 시간을 골라 주세요.' : '2. 아래에서 접수할 날을 골라 주세요.'}</div>
    </section>` : ''}
    <div class="bk-weeks"><button class="chip" data-w="0" aria-pressed="${weekOff === 0}">이번 주</button><button class="chip" data-w="1" aria-pressed="${weekOff === 1}">다음 주</button></div>
    <div class="bk-week">${wdays.map(x => {
      const dt = new Date(x + 'T00:00:00'); const n = freeCount(kind, x);
      return `<button class="bk-wcol" data-d="${x}" aria-pressed="${x === selDate}" ${n ? '' : 'disabled'}>
        <span class="wd">${WD[dt.getDay()]}</span><span class="dd">${dt.getDate()}</span>
        <span class="bar"><i style="height:${Math.round(n / maxFree * 100)}%"></i></span><span class="n">${n ? n + (K.slot ? '칸' : '자리') : '–'}</span></button>`;
    }).join('')}</div>
    <h3 class="bk-h">${label(selDate)}</h3>
    ${body}
    <h3 class="bk-h">내 레슨</h3>
    ${upcoming.length ? upcoming.map(b => `<div class="card bk-item col">
        <div class="bk-itop"><div>${kindTag(b.kind)} <b>${whenOf(b)}</b> ${stat(b.status)}</div>
        ${ACTIVE(b.status) ? `<button class="ghost" data-cancel="${b.id}" ${canCancel(b) ? '' : 'disabled'}>${canCancel(b) ? '취소' : '취소 기한 지남'}</button>` : ''}</div>
        ${b.kind === 'remoteReply' && b.status === 'confirmed' ? `<div class="dim">프로님 답장까지 ${fmtLeft(b.dueAt - now)}</div>` : ''}
        ${b.kind === 'remoteSlot' && b.status === 'confirmed' ? `<div class="dim">약속 시간에 ${CONTACT[s.remoteSlot.contact]}로 연락이 와요.</div>` : ''}
        ${videoLine(b)}
      </div>`).join('') : '<p class="dim">잡힌 레슨이 없어요.</p>'}
    ${done.length ? `<h3 class="bk-h">프로님이 보낸 답과 체크할 점</h3>${done.map(b => `<div class="card bk-check">
        <div class="dim">${kindTag(b.kind)} ${label(b.date)}</div>
        ${b.reply ? `<p class="bk-reply">${esc(b.reply)}</p>` : ''}
        ${b.checks.length ? `<ul>${b.checks.map(c => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
        <p class="dim">Roundcast 연습 때 체크할 점을 자동으로 확인해요(연결 예정).</p></div>`).join('')}` : ''}
    <div class="bk-pickbar" ${pick ? '' : 'hidden'}>
      <div><b>${K.slot ? `${label(selDate)} ${pick ? ampm(pick) : ''}` : `${label(selDate)} 접수`}</b>
        <div class="dim">${K.name} · ${k.confirm === 'auto' ? '바로 잡혀요' : '프로님이 확인하면 잡혀요'}${ready ? '' : ' · 영상을 먼저 골라 주세요'}</div></div>
      <button class="primary" data-go ${ready ? '' : 'disabled'}>${K.slot ? '이 시간으로 할게요' : '이 날로 보낼게요'}</button>
    </div>`;
  el.querySelectorAll('[data-kind]').forEach(b => b.onclick = () => { d.kind = b.dataset.kind; pick = null; selDate = firstOpenDay(d.kind); save(); draw(); });
  el.querySelectorAll('[data-w]').forEach(b => b.onclick = () => {
    weekOff = +b.dataset.w; pick = null;
    selDate = weekDays(weekOff).find(x => freeCount(kind, x)) || weekDays(weekOff)[0]; draw();
  });
  el.querySelectorAll('.bk-wcol').forEach(b => b.onclick = () => { selDate = b.dataset.d; pick = null; draw(); });
  el.querySelectorAll('.bk-row button').forEach(b => b.onclick = () => { pick = pick === b.dataset.t ? null : b.dataset.t; draw(); });
  const dayBtn = $('[data-day]', el); if (dayBtn) dayBtn.onclick = () => { pick = pick ? null : 'day'; draw(); };
  const vid = $('#bkVid', el);
  if (vid) vid.onchange = () => {
    const f = vid.files[0]; if (!f) return;
    draft = draft || { question: '' }; draft.video = { name: f.name, size: f.size };
    if (draft.url) URL.revokeObjectURL(draft.url); draft.url = URL.createObjectURL(f); draw();
  };
  const q = $('#bkQ', el); if (q) q.oninput = () => { draft = draft || {}; draft.question = q.value; };
  const go = $('[data-go]', el);
  if (go) go.onclick = () => {
    if (!pick) return;
    if (K.slot && blocking(selDate, pick, k.slotMin)) return toast('방금 다른 예약이 잡혔어요.');
    const bk = { id: 'b' + Date.now(), kind, studentId: ME.id, studentName: ME.name, date: selDate, time: K.slot ? pick : null,
      status: k.confirm === 'auto' ? 'confirmed' : 'requested', checks: [], createdAt: Date.now() };
    if (K.remote) {
      bk.video = draft.video; bk.question = (draft.question || '').trim();
      if (draft.url) videos.set(bk.id, draft.url);
      draft = null;
    }
    if (bk.status === 'confirmed' && kind === 'remoteReply') { bk.approvedAt = Date.now(); bk.dueAt = bk.approvedAt + k.replyHours * 36e5; }
    d.bookings.push(bk); save(); pick = null;
    toast(bk.status === 'confirmed' ? '레슨이 잡혔어요.' : '보냈어요. 프로님이 확인하면 알려 드려요.'); draw();
  };
  el.querySelectorAll('[data-cancel]').forEach(b => b.onclick = () => {
    const bk = d.bookings.find(x => x.id === b.dataset.cancel);
    sheet(`<h3>${KINDS[bk.kind].name} · ${whenOf(bk)}을 취소할까요?</h3><div class="row"><button class="ghost" data-x>그대로 두기</button><button class="primary" data-ok>취소하기</button></div>`, (sh, close) => {
      $('[data-x]', sh).onclick = close;
      $('[data-ok]', sh).onclick = () => { bk.status = 'cancelled'; save(); close(); toast('취소했어요. 프로님께 알림이 가요.'); draw(); };
    });
  });
}

// 프로 ───────────────────────────────────────────
function drawPro(el) {
  const n = load().bookings.filter(b => b.status === 'requested').length;
  el.innerHTML = `<div class="bk-mode sub">
      <button class="chip" data-pt="list" aria-pressed="${proTab === 'list'}">신청·레슨${n ? ` <span class="bk-n">${n}</span>` : ''}</button>
      <button class="chip" data-pt="set" aria-pressed="${proTab === 'set'}">시간 설정</button>
    </div><div id="bkPro"></div>`;
  el.querySelectorAll('[data-pt]').forEach(b => b.onclick = () => { proTab = b.dataset.pt; draw(); });
  proTab === 'set' ? drawSettings($('#bkPro', el)) : drawProList($('#bkPro', el));
}
function drawProList(el) {
  const d = load(), s = S(), now = Date.now();
  const keep = b => proFilter === 'all' || (proFilter === 'field' ? b.kind === 'field' : KINDS[b.kind].remote);
  const tOf = b => b.kind === 'remoteReply' ? (b.dueAt || +at(b.date)) : +at(b.date, b.time);
  const req = d.bookings.filter(b => b.status === 'requested' && keep(b)).sort((a, b) => tOf(a) - tOf(b));
  const replies = d.bookings.filter(b => b.status === 'confirmed' && b.kind === 'remoteReply' && keep(b)).sort((a, b) => a.dueAt - b.dueAt);
  const conf = d.bookings.filter(b => b.status === 'confirmed' && KINDS[b.kind].slot && keep(b)).sort((a, b) => tOf(a) - tOf(b));
  const byDate = {}; conf.forEach(b => (byDate[b.date] ||= []).push(b));
  el.innerHTML = `
    <div class="bk-kinds">${[['all', '전체'], ['field', '현장'], ['remote', '원격']].map(([v, t]) => `<button class="chip" data-f="${v}" aria-pressed="${proFilter === v}">${t}</button>`).join('')}</div>
    <h3 class="bk-h">확인할 신청 ${req.length ? `<span class="bk-n">${req.length}</span>` : ''}</h3>
    ${req.length ? req.map(b => `<div class="card bk-item col">
        <div class="bk-itop"><div>${kindTag(b.kind)} <b>${esc(b.studentName)}</b> · ${whenOf(b)}</div>
        <div class="row"><button class="ghost" data-no="${b.id}">거절</button><button class="primary" data-yes="${b.id}">승인</button></div></div>
        ${videoLine(b)}</div>`).join('') : '<p class="dim">새 신청이 없어요.</p>'}
    ${replies.length ? `<h3 class="bk-h">답장할 원격 레슨</h3>${replies.map(b => `<div class="card bk-item col">
        <div class="bk-itop"><div>${kindTag(b.kind)} <b>${esc(b.studentName)}</b> <span class="${b.dueAt - now < 6 * 36e5 ? 'warn' : 'dim'}">${fmtLeft(b.dueAt - now)}</span></div>
        <button class="primary" data-reply="${b.id}">답장하기</button></div>${videoLine(b)}</div>`).join('')}` : ''}
    <h3 class="bk-h">잡힌 레슨</h3>
    ${Object.keys(byDate).length ? Object.entries(byDate).map(([dt, list]) => `<div class="bk-dgroup"><div class="dim">${label(dt)}</div>
      ${list.map(b => `<div class="card bk-item col"><div class="bk-itop"><div>${kindTag(b.kind)} <b>${ampm(b.time)}</b> · ${esc(b.studentName)}</div>
        <button class="${at(b.date, b.time) <= now ? 'primary' : 'ghost'}" data-done="${b.id}">레슨 끝 · 체크할 점</button></div>
        ${b.kind === 'remoteSlot' ? `<div class="row bk-contact">${s.remoteSlot.contact !== 'chat' ? `<button class="ghost" data-call="${b.id}">전화 걸기</button>` : ''}${s.remoteSlot.contact !== 'call' ? `<button class="ghost" data-chat="${b.id}">채팅</button>` : ''}</div>${videoLine(b)}` : ''}
      </div>`).join('')}</div>`).join('') : '<p class="dim">잡힌 레슨이 없어요.</p>'}
    <p class="dim">알림(신청·승인·취소·전날·답장 기한)은 서버 연결 뒤 앱 푸시로 보내요.</p>`;
  el.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { proFilter = b.dataset.f; draw(); });
  el.querySelectorAll('[data-yes]').forEach(b => b.onclick = () => {
    const bk = d.bookings.find(x => x.id === b.dataset.yes);
    if (KINDS[bk.kind].slot) {
      const clash = d.bookings.find(x => x !== bk && KINDS[x.kind].slot && x.status === 'confirmed' && x.date === bk.date &&
        toMin(x.time) < toMin(bk.time) + lenOf(bk) && toMin(x.time) + lenOf(x) > toMin(bk.time));
      if (clash) return toast(`같은 시간에 ${KINDS[clash.kind].name}이 이미 잡혀 있어요.`);
    }
    bk.status = 'confirmed';
    if (bk.kind === 'remoteReply') { bk.approvedAt = Date.now(); bk.dueAt = bk.approvedAt + s.remoteReply.replyHours * 36e5; }
    save(); toast('승인했어요.'); draw();
  });
  el.querySelectorAll('[data-no]').forEach(b => b.onclick = () => { d.bookings.find(x => x.id === b.dataset.no).status = 'declined'; save(); toast('거절했어요.'); draw(); });
  el.querySelectorAll('[data-done]').forEach(b => b.onclick = () => finish(d.bookings.find(x => x.id === b.dataset.done), false));
  el.querySelectorAll('[data-reply]').forEach(b => b.onclick = () => finish(d.bookings.find(x => x.id === b.dataset.reply), true));
  el.querySelectorAll('[data-call]').forEach(b => b.onclick = () => toast('서버 연결 뒤 서로 번호를 가린 채 전화가 연결돼요.'));
  el.querySelectorAll('[data-chat]').forEach(b => b.onclick = () => toast('레슨방 채팅은 서버 연결 뒤 열려요.'));
}
// 레슨 끝(체크할 점) / 원격 답장(글 + 체크할 점)
function finish(bk, isReply) {
  const picked = new Set(bk.checks);
  sheet(`<h3>${esc(bk.studentName)} · ${isReply ? '원격 레슨 답장' : label(bk.date) + ' 레슨의 체크할 점'}</h3>
    ${isReply ? `${videoLine(bk)}<textarea id="ckReply" placeholder="영상을 보고 설명해 주세요">${esc(bk.reply || '')}</textarea>
      <p class="dim">영상 위 그림·목소리 설명은 레슨방 연결 때 붙어요.</p>` : ''}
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
      const reply = isReply ? $('#ckReply', el).value.trim() : '';
      if (isReply && !reply) return toast('답장 내용을 적어 주세요.');
      if (!isReply && !list.length) return toast('체크할 점을 하나 이상 골라 주세요.');
      bk.checks = list; bk.reply = reply; bk.status = 'done'; save(); close(); toast('학생에게 보냈어요.'); draw();
    };
  });
}

// 시간 설정 ─────────────────────────────────────────
function drawSettings(el) {
  const s = S();
  const times = []; for (let m = 6 * 60; m <= 23 * 60; m += 30) times.push(toTime(m));
  const opt = cur => times.map(t => `<option value="${t}" ${t === cur ? 'selected' : ''}>${t}</option>`).join('');
  const chips = (kind, key, vals, fmt) => `<div class="chips">${vals.map(v => `<button class="chip" data-kind="${kind}" data-k="${key}" data-v="${v}" aria-pressed="${s[kind][key] === v}">${fmt(v)}</button>`).join('')}</div>`;
  const weekRows = kind => [1, 2, 3, 4, 5, 6, 0].map(w => { const day = s[kind].days[w]; return `<div class="bk-wd">
      <button class="chip" data-kind="${kind}" data-wd="${w}" aria-pressed="${day.on}">${WD[w]}</button>
      <select data-kind="${kind}" data-ws="${w}" ${day.on ? '' : 'disabled'}>${opt(day.start)}</select><span class="dim">~</span>
      <select data-kind="${kind}" data-we="${w}" ${day.on ? '' : 'disabled'}>${opt(day.end)}</select></div>`; }).join('');
  const dayChips = kind => `<div class="chips">${[1, 2, 3, 4, 5, 6, 0].map(w => `<button class="chip" data-kind="${kind}" data-wd="${w}" aria-pressed="${s[kind].days[w].on}">${WD[w]}</button>`).join('')}</div>`;
  const weekly = kind => chips(kind, 'weeklyLimit', [1, 2, 3, 0], v => v ? v + '번' : '제한 없음');
  const confirm = kind => chips(kind, 'confirm', ['approve', 'auto'], v => v === 'auto' ? '바로 확정' : '내가 승인');
  const sec = (kind, desc, inner) => `<section class="bk-sec ${s[kind].on ? '' : 'off'}">
      <div class="bk-sechead"><div><b>${KINDS[kind].name}</b><div class="dim">${desc}</div></div>
      <button class="chip" data-toggle="${kind}" aria-pressed="${s[kind].on}">${s[kind].on ? '받는 중' : '안 받음'}</button></div>
      ${s[kind].on ? `<div class="form">${inner}</div>` : ''}</section>`;
  el.innerHTML = `<div class="form bk-set">
    <div><label>프로 이름 · 소개</label><input id="sName" value="${esc(s.proName)}"><input id="sIntro" value="${esc(s.intro)}" style="margin-top:6px"></div>
    ${sec('field', '연습장에서 직접 하는 레슨', `
      <div><label>장소</label><input id="sPlace" value="${esc(s.field.place)}"></div>
      <div><label>요일별 시간</label>${weekRows('field')}</div>
      <div><label>한 칸 길이</label>${chips('field', 'slotMin', [30, 50, 60], v => v + '분')}</div>
      <div><label>학생 한 명이 한 주에 신청할 수 있는 횟수</label>${weekly('field')}</div>
      <div><label>신청이 오면</label>${confirm('field')}</div>
      <div><label>학생 취소 기한</label>${chips('field', 'cancelHours', [0, 12, 24, 48], v => v ? v + '시간 전' : '언제든')}</div>`)}
    ${sec('remoteSlot', '영상을 미리 받고, 약속 시간에 통화·채팅', `
      <div><label>요일별 시간</label>${weekRows('remoteSlot')}</div>
      <div><label>한 칸 길이</label>${chips('remoteSlot', 'slotMin', [15, 20, 30], v => v + '분')}</div>
      <div><label>연락 방법</label>${chips('remoteSlot', 'contact', ['call', 'chat', 'both'], v => CONTACT[v])}</div>
      <div><label>학생 한 명이 한 주에 신청할 수 있는 횟수</label>${weekly('remoteSlot')}</div>
      <div><label>신청이 오면</label>${confirm('remoteSlot')}</div>
      <div><label>학생 취소 기한</label>${chips('remoteSlot', 'cancelHours', [0, 6, 12, 24], v => v ? v + '시간 전' : '언제든')}</div>
      <p class="dim">현장 레슨과 같은 시간에 잡히면 다른 쪽 칸은 자동으로 닫혀요.</p>`)}
    ${sec('remoteReply', '영상을 받고 정한 시간 안에 답장', `
      <div><label>접수 받는 요일</label>${dayChips('remoteReply')}</div>
      <div><label>하루에 받는 건수</label>${chips('remoteReply', 'perDay', [1, 2, 3, 5, 10], v => v + '건')}</div>
      <div><label>답장 기한 (승인한 때부터)</label>${chips('remoteReply', 'replyHours', [24, 48, 72], v => v + '시간')}</div>
      <div><label>학생 한 명이 한 주에 신청할 수 있는 횟수</label>${weekly('remoteReply')}</div>
      <div><label>신청이 오면</label>${confirm('remoteReply')}</div>`)}
    <div><label>쉬는 날 (모든 레슨)</label><div class="row"><input type="date" id="sClosed" min="${ymd(new Date())}" style="flex:1"><button class="ghost" id="sAddClosed">추가</button></div>
      <div class="chips" style="margin-top:6px">${s.closed.map(c => `<button class="chip" data-rmc="${c}">${label(c)} ✕</button>`).join('') || '<span class="dim">없음</span>'}</div></div>
    <button class="ghost danger" id="sReset">시험 기록 처음으로</button>
  </div>`;
  $('#sName', el).onchange = e => { s.proName = e.target.value.trim() || s.proName; save(); };
  $('#sIntro', el).onchange = e => { s.intro = e.target.value.trim(); save(); };
  const pl = $('#sPlace', el); if (pl) pl.onchange = e => { s.field.place = e.target.value.trim(); save(); };
  el.querySelectorAll('[data-toggle]').forEach(b => b.onclick = () => {
    const k = b.dataset.toggle;
    if (s[k].on && Object.keys(KINDS).filter(x => s[x].on).length === 1) return toast('레슨 종류를 하나는 열어 두세요.');
    s[k].on = !s[k].on; save(); draw();
  });
  el.querySelectorAll('[data-wd]').forEach(b => b.onclick = () => { const k = b.dataset.kind, w = b.dataset.wd; s[k].days[w].on = !s[k].days[w].on; save(); draw(); });
  el.querySelectorAll('[data-ws]').forEach(x => x.onchange = () => { s[x.dataset.kind].days[x.dataset.ws].start = x.value; save(); });
  el.querySelectorAll('[data-we]').forEach(x => x.onchange = () => { s[x.dataset.kind].days[x.dataset.we].end = x.value; save(); });
  el.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { const k = b.dataset.kind, key = b.dataset.k, v = b.dataset.v; s[k][key] = isNaN(+v) ? v : +v; save(); draw(); });
  $('#sAddClosed', el).onclick = () => { const v = $('#sClosed', el).value; if (v && !s.closed.includes(v)) { s.closed.push(v); s.closed.sort(); save(); draw(); } };
  el.querySelectorAll('[data-rmc]').forEach(b => b.onclick = () => { s.closed = s.closed.filter(c => c !== b.dataset.rmc); save(); draw(); });
  $('#sReset', el).onclick = () => { mem = seed(); save(); pick = null; draft = null; selDate = firstOpenDay(mem.kind); toast('처음 상태로 돌렸어요.'); draw(); };
}
