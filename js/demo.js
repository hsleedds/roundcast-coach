// 라운드캐스트 코치 — 프로 시범 영상 보관 · 구간(9개) 손으로 맞추기 · 본인/프로/차이 표
// 관절 추적 엔진 없이 되는 부분만. 영상은 이 폰 안에만 저장한다(서버 전송 없음).
import * as store from './store.js';
import { PHASES9, PHASE_NAME, METRICS, marks9Of, commonAnchors, warp, timeMetrics } from './swingdata.js';

const GROUPS = ['드라이버', '우드·유틸', '아이언', '어프로치', '퍼터'];
const VIEWS = { face: '정면', dtl: '뒤쪽' };
const HANDS = { R: '오른손잡이', L: '왼손잡이' };
const SPEEDS = [[1, '보통'], [4, '슬로 4배'], [8, '슬로 8배'], [32, '슬로 32배'], [0, '모름']];
const buzz = (ms = 12) => { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const $ = (s, el) => el.querySelector(s);

let styled = false;
function style() {
  if (styled) return; styled = true;
  const s = document.createElement('style');
  s.textContent = `
.dm{display:grid;gap:12px}
.dm [hidden]{display:none!important}
.dm h3{margin:0;font-size:18px}
.dm-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.dm-list{display:grid;gap:8px}
.dm-item{display:flex;gap:12px;align-items:center;text-align:left;font-weight:400;padding:8px;background:var(--panel);border:1px solid var(--line);border-radius:14px;width:100%}
.dm-item img{width:54px;height:72px;object-fit:cover;border-radius:8px;background:#000;flex:none}
.dm-item b{font-size:16px}
.dm-item .go{margin-left:auto;color:var(--accent);font-weight:700;flex:none}
.dm-tag{display:inline-block;font-size:12px;font-weight:700;padding:2px 8px;border-radius:999px;background:rgba(201,168,106,.16);color:var(--accent);margin-right:4px}
.dm-tag.w{background:rgba(255,138,76,.18);color:#ffb48a}
.dm-seg{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.dm-seg button{padding:8px 4px}
.dm-stage{display:grid;grid-template-columns:1fr 1fr;gap:6px}
.dm-stage.one{grid-template-columns:1fr}
.dm-cell{position:relative;background:#000;border-radius:12px;overflow:hidden;height:min(40vh,420px)}
.dm-stage.one .dm-cell{height:min(46vh,520px)}
.dm-cell video{width:100%;height:100%;object-fit:contain;display:block;background:#000}
.dm-cell video.flip{transform:scaleX(-1)}
.dm-cell span{position:absolute;left:8px;top:8px;background:rgba(12,26,20,.82);border-radius:999px;padding:3px 10px;font-size:13px;font-weight:700}
.dm-bar{position:relative;height:44px;touch-action:none;cursor:pointer}
.dm-bar .tr{position:absolute;left:0;right:0;top:20px;height:4px;border-radius:2px;background:var(--line)}
.dm-bar .fl{position:absolute;left:0;top:20px;height:4px;border-radius:2px;background:var(--accent)}
.dm-bar .hd{position:absolute;top:12px;width:20px;height:20px;margin-left:-10px;border-radius:50%;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.6)}
.dm-bar i{position:absolute;top:6px;width:3px;height:12px;margin-left:-1.5px;border-radius:1px;background:var(--accent)}
.dm-ph{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
.dm-ph button{display:grid;gap:1px;padding:6px 4px;font-size:14px;line-height:1.25;min-height:52px}
.dm-ph button small{font-size:12px;font-weight:500;opacity:.85;font-variant-numeric:tabular-nums}
.dm-ph button.sel{outline:2px solid var(--accent);outline-offset:1px}
.dm-ph button.set{border-color:var(--accent)}
.dm-ph button:disabled{opacity:.35}
.dm-time{margin-left:auto;color:var(--dim);font-size:14px;font-variant-numeric:tabular-nums}
.dm-tbl{width:100%;border-collapse:collapse;font-size:15px}
.dm-tbl th,.dm-tbl td{padding:9px 6px;border-bottom:1px solid var(--line);text-align:right;font-variant-numeric:tabular-nums}
.dm-tbl th:first-child,.dm-tbl td:first-child{text-align:left}
.dm-tbl th{font-size:13px;color:var(--dim);font-weight:600}
.dm-tbl td.wait{color:var(--dim);font-size:13px;text-align:center}
.dm-tbl .est{font-size:11px;color:var(--accent);border:1px solid var(--accent);border-radius:999px;padding:0 5px;margin-left:4px;vertical-align:1px}
.dm-form{display:grid;gap:12px}
.dm-form video{width:100%;max-height:36vh;background:#000;border-radius:12px}
.dm-check{display:flex;gap:10px;align-items:flex-start;color:var(--text);font-size:15px}
.dm-check input{width:24px;min-height:24px;flex:none;margin-top:1px}
@media (min-width:700px){.dm-cell{height:min(56vh,620px)}.dm-ph{grid-template-columns:repeat(9,1fr)}}
`;
  document.head.appendChild(s);
}

function thumbOf(url) {
  return new Promise(res => {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    let done = false; const fin = d => { if (done) return; done = true; v.removeAttribute('src'); v.load(); res(d); };
    v.addEventListener('loadeddata', () => { v.currentTime = Math.min(1, (v.duration || 2) / 2); }, { once: true });
    v.addEventListener('seeked', () => {
      try {
        const w = 240, h = Math.round(w * (v.videoHeight / v.videoWidth || 1.33));
        const c = document.createElement('canvas'); c.width = w; c.height = h;
        c.getContext('2d').drawImage(v, 0, 0, w, h);
        fin({ thumb: c.toDataURL('image/jpeg', 0.72), duration: v.duration });
      } catch (e) { fin({ thumb: '', duration: v.duration || 0 }); }
    }, { once: true });
    v.addEventListener('error', () => fin({ thumb: '', duration: 0 }), { once: true });
    setTimeout(() => fin({ thumb: '', duration: v.duration || 0 }), 12000);
  });
}
const chipsHTML = (group, list, cur) => `<div class="chips" data-g="${group}">${list.map(([v, n]) => `<button type="button" class="chip" data-v="${v}" aria-pressed="${String(v) === String(cur)}">${n}</button>`).join('')}</div>`;
function bindChips(el, onChange) {
  el.querySelectorAll('.chips[data-g]').forEach(g => g.addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    buzz();
    g.querySelectorAll('.chip').forEach(x => x.setAttribute('aria-pressed', x === b));
    onChange && onChange(g.dataset.g, b.dataset.v);
  }));
}
const chipVal = (el, g) => { const b = el.querySelector(`.chips[data-g="${g}"] .chip[aria-pressed="true"]`); return b ? b.dataset.v : null; };
const fmtT = t => (t == null ? '' : t.toFixed(2) + '초');

export async function render(root, ctx) {
  style();
  if (ctx.a && ctx.b) return renderMatch(root, ctx);
  if (ctx.a) return renderPick(root, ctx);
  return renderList(root, ctx);
}

// ── 1. 시범 영상 보관함 ─────────────────────────────
const filt = { group: '전체', view: '전체', hand: '전체' };
async function renderList(root, ctx) {
  const { esc, toast, sheet } = ctx;
  const all = await store.listVideos({ demo: true });
  const shown = all.filter(v => (filt.group === '전체' || v.demoGroup === filt.group) && (filt.view === '전체' || v.view === filt.view) && (filt.hand === '전체' || v.hand === filt.hand));
  root.innerHTML = `<div class="dm">
    <div class="card"><b>프로님이 직접 찍은 시범 영상</b>
      <p class="dim" style="margin:6px 0 10px">클럽별 · 정면/뒤쪽 · 오른손/왼손으로 나눠 보관해요. 학생 영상과 같은 동작 구간끼리 맞춰 비교합니다. 영상은 이 폰 안에만 저장돼요.</p>
      <button class="primary" id="add">시범 영상 올리기</button></div>
    ${all.length ? `
    ${chipsHTML('group', [['전체', '전체'], ...GROUPS.map(g => [g, g])], filt.group)}
    <div class="dm-row">${chipsHTML('view', [['전체', '방향 전체'], ['face', '정면'], ['dtl', '뒤쪽']], filt.view)}</div>
    <div class="dm-row">${chipsHTML('hand', [['전체', '손 전체'], ['R', '오른손'], ['L', '왼손']], filt.hand)}</div>
    <div class="dm-list">${shown.map(v => `<button class="dm-item" data-id="${esc(v.id)}"><img src="${v.thumb || ''}" alt="">
      <span><b>${esc(v.title || v.demoGroup || '시범 영상')}</b><br><span class="dm-tag">${esc(v.demoGroup || '')}</span><span class="dm-tag">${VIEWS[v.view] || ''}</span><span class="dm-tag">${HANDS[v.hand] || ''}</span></span>
      <span class="go">비교 ›</span></button>`).join('') || '<div class="empty">이 조건에 맞는 시범 영상이 없어요.</div>'}</div>` : `<div class="empty"><p style="font-size:18px;color:var(--text);margin:0 0 6px">아직 시범 영상이 없어요</p><p style="margin:0">위 「시범 영상 올리기」로 첫 영상을 올려 주세요.</p></div>`}
  </div>`;
  bindChips(root, (g, v) => { filt[g] = v; renderList(root, ctx); });
  $('#add', root).onclick = () => {
    buzz();
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'video/*';
    i.onchange = () => { if (i.files && i.files[0]) renderAdd(root, ctx, i.files[0]); };
    i.click();
  };
  root.querySelectorAll('.dm-item').forEach(b => {
    b.onclick = () => { buzz(); location.hash = '#/demo/' + b.dataset.id; };
    b.oncontextmenu = e => { e.preventDefault(); askDelete(b.dataset.id); };
  });
  function askDelete(id) {
    sheet(`<h3>이 시범 영상을 지울까요?</h3><p class="dim" style="margin:0">지우면 되돌릴 수 없어요.</p><button class="primary" id="y">지우기</button><button class="ghost" id="n">그만두기</button>`, (el, close) => {
      $('#n', el).onclick = close;
      $('#y', el).onclick = async () => { await store.deleteVideo(id); close(); toast('지웠어요'); renderList(root, ctx); };
    });
  }
  return null;
}

async function renderAdd(root, ctx, file) {
  const { toast } = ctx;
  const url = URL.createObjectURL(file);
  const last = (() => { try { return JSON.parse(localStorage.getItem('rc.demoLast')) || {}; } catch (e) { return {}; } })();
  root.innerHTML = `<div class="dm dm-form">
    <video src="${url}" muted playsinline controls preload="metadata"></video>
    <div><label>이름 (예: 7번 아이언 기본 스윙)</label><input id="t" maxlength="40" placeholder="시범 영상 이름"></div>
    <div><label>클럽</label>${chipsHTML('group', GROUPS.map(g => [g, g]), last.group || '아이언')}</div>
    <div><label>찍은 방향</label>${chipsHTML('view', [['face', '정면'], ['dtl', '뒤쪽']], last.view || 'face')}</div>
    <div><label>치는 손</label>${chipsHTML('hand', [['R', '오른손잡이'], ['L', '왼손잡이']], last.hand || 'R')}</div>
    <div><label>촬영 속도</label>${chipsHTML('speed', SPEEDS, last.speed ?? 1)}</div>
    <label class="dm-check"><input type="checkbox" id="ok"> 내가 직접 찍었거나, 찍힌 분에게 앱에서 보여 주고 분석해도 된다는 허락을 받은 영상입니다.</label>
    <div class="dm-row"><button class="primary" id="save" style="flex:1" disabled>저장</button><button class="ghost" id="no">취소</button></div>
    <p class="dim" style="margin:0">인터넷에서 내려받은 다른 사람의 영상은 올리지 않습니다.</p>
  </div>`;
  bindChips(root);
  const ok = $('#ok', root), save = $('#save', root);
  ok.onchange = () => { save.disabled = !ok.checked; };
  $('#no', root).onclick = () => { URL.revokeObjectURL(url); renderList(root, ctx); };
  save.onclick = async () => {
    buzz(); save.disabled = true; save.textContent = '저장하는 중…';
    const f = { group: chipVal(root, 'group'), view: chipVal(root, 'view'), hand: chipVal(root, 'hand'), speed: Number(chipVal(root, 'speed')) };
    try { localStorage.setItem('rc.demoLast', JSON.stringify(f)); } catch (e) {}
    const { thumb, duration } = await thumbOf(url);
    const d = new Date(), p = n => String(n).padStart(2, '0');
    await store.putVideo({
      id: store.newId(), isDemo: true, blob: file, name: file.name, createdAt: Date.now(), thumb, duration,
      title: $('#t', root).value.trim() || `${f.group} ${VIEWS[f.view]}`, demoGroup: f.group, club: f.group === '퍼터' ? '퍼터' : f.group,
      view: f.view, hand: f.hand, speed: f.speed, rightsOk: true, date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`,
      marks: null, marks9: {}, shapes: [], pairId: null,
    });
    URL.revokeObjectURL(url);
    toast('시범 영상을 저장했어요'); renderList(root, ctx);
  };
  return null;
}

// ── 2. 비교할 내(학생) 영상 고르기 ────────────────────
async function renderPick(root, ctx) {
  const { esc } = ctx;
  const demo = await store.getVideo(ctx.a);
  if (!demo || !demo.isDemo) { location.hash = '#/demo'; return null; }
  const vids = (await store.listVideos()).filter(v => !v.videoCleared && !v.isLong && !v.parentId);
  const score = v => (v.view === demo.view ? 0 : 2) + (v.hand === demo.hand ? 0 : 1);
  vids.sort((x, y) => score(x) - score(y));
  root.innerHTML = `<div class="dm">
    <div class="card dm-row" style="flex-wrap:nowrap"><img src="${demo.thumb || ''}" alt="" style="width:54px;height:72px;object-fit:cover;border-radius:8px;background:#000">
      <span><b>${esc(demo.title)}</b><br><span class="dm-tag">${esc(demo.demoGroup || '')}</span><span class="dm-tag">${VIEWS[demo.view]}</span><span class="dm-tag">${HANDS[demo.hand]}</span></span></div>
    <p class="dim" style="margin:0">같은 방향에서 찍은 영상끼리 비교해야 정확해요. 정면은 정면끼리, 뒤쪽은 뒤쪽끼리.</p>
    <div class="dm-list">${vids.map(v => `<button class="dm-item" data-id="${esc(v.id)}"><img src="${v.thumb || ''}" alt="">
      <span><b>${esc([v.club, v.place].filter(Boolean).join(' · ') || '내 영상')}</b><br><span class="dim">${esc(v.date || '')}</span><br>
      <span class="dm-tag${v.view !== demo.view ? ' w' : ''}">${VIEWS[v.view] || ''}${v.view !== demo.view ? ' · 방향 다름' : ''}</span>${v.hand && v.hand !== demo.hand ? '<span class="dm-tag w">치는 손 다름</span>' : ''}</span>
      <span class="go">고르기 ›</span></button>`).join('') || '<div class="empty">영상함에 영상이 없어요. 「영상함」에서 먼저 스윙 영상을 올려 주세요.</div>'}</div>
  </div>`;
  root.querySelectorAll('.dm-item').forEach(b => b.onclick = () => { buzz(); location.hash = `#/demo/${demo.id}/${b.dataset.id}`; });
  return null;
}

// ── 3. 구간 맞추기 · 나란히 보기 · 본인/프로/차이 ────────
async function renderMatch(root, ctx) {
  const { esc, toast } = ctx;
  const [pro, me] = await Promise.all([store.getVideo(ctx.a), store.getVideo(ctx.b)]);
  if (!pro || !me) { location.hash = '#/demo'; return null; }
  const src = async r => (r.parentId ? store.urlFor(await store.getVideo(r.parentId)) : store.urlFor(r));
  const S = { me: { rec: me, m: marks9Of(me), lab: '본인' }, pro: { rec: pro, m: marks9Of(pro), lab: '프로' } };
  const urls = { me: await src(me), pro: await src(pro) };
  const flipDefault = !!(me.hand && pro.hand && me.hand !== pro.hand);
  let tab = 'me', sel = 'address', rate = 0.25, playing = false, loop = false, flip = flipDefault, raf = 0;

  root.innerHTML = `<div class="dm">
    <div class="dm-seg" role="tablist"><button data-tab="me">① 본인 구간</button><button data-tab="pro">② 프로 구간</button><button data-tab="both">③ 나란히</button></div>
    ${me.view !== pro.view ? '<div class="notice">두 영상의 찍은 방향이 달라요. 정면은 정면끼리, 뒤쪽은 뒤쪽끼리 비교해야 정확해요.</div>' : ''}
    <div class="dm-stage">
      <div class="dm-cell" data-c="me"><video muted playsinline preload="auto" src="${urls.me}"></video><span>본인</span></div>
      <div class="dm-cell" data-c="pro"><video muted playsinline preload="auto" src="${urls.pro}"></video><span>프로</span></div>
    </div>
    <div class="dm-bar"><div class="tr"></div><div class="fl"></div><div class="hd"></div></div>
    <div class="dm-row">
      <button data-a="back" aria-label="한 장면 뒤로">◀</button>
      <button data-a="play" class="primary" style="min-width:76px">재생</button>
      <button data-a="fwd" aria-label="한 장면 앞으로">▶</button>
      ${[0.125, 0.25, 0.5, 1].map(r => `<button data-r="${r}">${r}배</button>`).join('')}
      <span class="dm-time"></span>
    </div>
    <div id="help" class="dim"></div>
    <div class="dm-ph">${PHASES9.map(([k, n]) => `<button data-k="${k}"><span>${n}</span><small></small></button>`).join('')}</div>
    <div class="dm-row" id="markRow"><button class="primary" id="mark" style="flex:1"></button><button class="ghost" id="clear">지우기</button></div>
    <div class="dm-row" id="bothRow"><button id="loop" aria-pressed="false">이 구간 반복</button><button id="flip" aria-pressed="false">프로 좌우 뒤집기</button></div>
    <div id="tbl"></div>
  </div>`;

  const V = { me: $('[data-c="me"] video', root), pro: $('[data-c="pro"] video', root) };
  const stage = $('.dm-stage', root), bar = $('.dm-bar', root);
  const cur = () => (tab === 'pro' ? 'pro' : 'me');      // 시간 막대의 기준 영상
  const dur = k => V[k].duration || S[k].rec.duration || 1;
  const anchors = () => commonAnchors(S.me.m, S.pro.m);

  function syncPro(force) {
    const an = anchors();
    const w = warp(an, V.me.currentTime);
    const want = clamp(w.t, 0, dur('pro') - 0.001);
    const base = rate * w.slope;
    const diff = want - V.pro.currentTime;
    if (!playing || force || Math.abs(diff) > 0.25 || base < 0.07 || base > 15) {
      if (!V.pro.paused) V.pro.pause();
      if (Math.abs(diff) > 0.004) V.pro.currentTime = want;
    } else {
      V.pro.playbackRate = clamp(base * (1 + clamp(diff * 4, -0.3, 0.3)), 0.0625, 16);
      if (V.pro.paused) V.pro.play().catch(() => {});
    }
  }
  function seek(t) {
    const k = cur();
    V[k].currentTime = clamp(t, 0, dur(k) - 0.001);
    if (tab === 'both') syncPro(true);
    draw();
  }
  function loopRange() {
    const an = anchors(); const i = an.findIndex(x => x.k === sel);
    if (i < 0 || i >= an.length - 1) return null;
    return [an[i].a, an[i + 1].a];
  }
  function tick() {
    if (!playing) return;
    const k = cur(), v = V[k];
    if (tab === 'both') {
      const lr = loop && loopRange();
      if (lr && v.currentTime >= lr[1]) { v.currentTime = lr[0]; syncPro(true); }
      else syncPro(false);
    }
    if (v.ended) { pause(); return; }
    draw(); raf = requestAnimationFrame(tick);
  }
  function play() {
    const k = cur(), v = V[k];
    if (v.currentTime >= dur(k) - 0.05) v.currentTime = 0;
    const lr = tab === 'both' && loop && loopRange();
    if (lr && (v.currentTime < lr[0] || v.currentTime >= lr[1])) v.currentTime = lr[0];
    playing = true; v.playbackRate = rate; v.play().catch(() => {});
    $('[data-a="play"]', root).textContent = '멈춤';
    raf = requestAnimationFrame(tick);
  }
  function pause() {
    playing = false; cancelAnimationFrame(raf);
    V.me.pause(); V.pro.pause();
    $('[data-a="play"]', root).textContent = '재생';
    if (tab === 'both') syncPro(true);
    draw();
  }

  function draw() {
    const k = cur(), t = V[k].currentTime || 0, d = dur(k);
    const p = clamp(t / d * 100, 0, 100);
    $('.fl', bar).style.width = p + '%'; $('.hd', bar).style.left = p + '%';
    $('.dm-time', root).textContent = `${S[k].lab} ${t.toFixed(2)} / ${d.toFixed(2)}초`;
  }
  function drawMarks() {
    bar.querySelectorAll('i').forEach(x => x.remove());
    const k = cur(), d = dur(k);
    for (const [ph] of PHASES9) {
      const t = S[k].m[ph]; if (t == null) continue;
      const i = document.createElement('i'); i.style.left = clamp(t / d * 100, 0, 100) + '%'; bar.appendChild(i);
    }
  }
  function drawPhases() {
    const an = anchors();
    root.querySelectorAll('.dm-ph button').forEach(b => {
      const k = b.dataset.k, sm = b.querySelector('small');
      if (tab === 'both') {
        const ok = an.some(x => x.k === k);
        b.disabled = !ok; b.classList.toggle('set', ok);
        sm.textContent = ok ? '맞춤' : '표시 없음';
      } else {
        const t = S[tab].m[k];
        b.disabled = false; b.classList.toggle('set', t != null);
        sm.textContent = t != null ? fmtT(t) : '아직';
      }
      b.classList.toggle('sel', k === sel);
    });
    const mk = $('#mark', root);
    if (tab !== 'both') mk.textContent = `지금 장면을 「${PHASE_NAME[sel]}」로 찍기`;
    $('#clear', root).disabled = tab === 'both' || S[cur()].m[sel] == null;
  }
  function setTab(t) {
    pause();
    tab = t;
    root.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === tab));
    stage.classList.toggle('one', tab !== 'both');
    $('[data-c="me"]', root).hidden = tab === 'pro';
    $('[data-c="pro"]', root).hidden = tab === 'me';
    $('#markRow', root).hidden = tab === 'both';
    $('#bothRow', root).hidden = tab !== 'both';
    V.pro.classList.toggle('flip', flip && tab === 'both');
    const n = anchors().length;
    $('#help', root).textContent = tab === 'both'
      ? (n >= 2 ? `두 영상에 함께 찍힌 구간 ${n}개를 기준으로, 속도가 달라도 같은 동작끼리 맞춰 보여 줘요.` : '①과 ②에서 같은 구간을 2개 이상 찍으면 같은 동작끼리 맞춰져요. (어드레스·탑·임팩트부터 권해요)')
      : '영상을 움직여 장면을 맞춘 뒤, 아래에서 구간을 고르고 「찍기」를 누르세요. 찍힌 구간을 누르면 그 장면으로 가요.';
    if (tab === 'both') { const an = anchors(); if (an.length && !an.some(x => x.k === sel)) sel = an[0].k; syncPro(true); }
    drawMarks(); drawPhases(); draw(); drawTable();
  }

  function drawTable() {
    const el = $('#tbl', root);
    if (tab !== 'both') { el.innerHTML = ''; return; }
    const a = timeMetrics(S.me.m, me.speed), b = timeMetrics(S.pro.m, pro.speed);
    const num = (v, dg) => (v == null ? '–' : v.toFixed(dg));
    const rows = METRICS.map(mt => {
      const name = `${mt.name}${mt.est ? '<span class="est">추정</span>' : ''}`;
      if (mt.src === 'pose') return `<tr><td>${name}</td><td class="wait" colspan="3">동작 분석 연결 뒤 표시</td></tr>`;
      const dg = mt.key === 'tempo' ? 1 : 2, x = a[mt.key], y = b[mt.key];
      const diff = x != null && y != null ? (x - y > 0 ? '+' : '') + (x - y).toFixed(dg) : '–';
      return `<tr><td>${name}</td><td>${num(x, dg)}</td><td>${num(y, dg)}</td><td>${diff}</td></tr>`;
    }).join('');
    const notes = [];
    if (!a.speedKnown || !b.speedKnown) notes.push('촬영 속도가 「모름」인 영상은 시간(초)을 계산하지 않아요. 템포 비율은 속도와 상관없이 나와요.');
    if (a.startKey !== b.startKey) notes.push('백스윙 시작 기준이 서로 달라요(한쪽은 테이크어웨이, 한쪽은 어드레스). 같은 구간을 찍으면 더 정확해요.');
    el.innerHTML = `<div class="card"><h3>본인 · 프로 · 차이</h3>
      <table class="dm-tbl"><thead><tr><th>항목</th><th>본인</th><th>프로</th><th>차이</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="dim" style="margin:10px 0 0">차이는 「다르다」는 뜻이지 「틀렸다」는 뜻이 아니에요. 체형과 스윙 방식에 따라 달라질 수 있으니 프로님의 설명과 함께 보세요.</p>
      ${notes.map(n => `<p class="dim" style="margin:6px 0 0">${n}</p>`).join('')}</div>`;
  }

  async function saveMarks(k) {
    const rec = S[k].rec; rec.marks9 = { ...S[k].m };
    await store.updateVideo(rec.id, { marks9: rec.marks9 });
  }

  const onClick = async e => {
    const t = e.target.closest('button'); if (!t || !root.contains(t)) return;
    buzz();
    if (t.dataset.tab) return setTab(t.dataset.tab);
    if (t.dataset.r) { rate = Number(t.dataset.r); V[cur()].playbackRate = rate; root.querySelectorAll('[data-r]').forEach(x => x.setAttribute('aria-pressed', Number(x.dataset.r) === rate)); return; }
    if (t.dataset.a === 'play') return playing ? pause() : play();
    if (t.dataset.a === 'back' || t.dataset.a === 'fwd') { pause(); return seek(V[cur()].currentTime + (t.dataset.a === 'fwd' ? 1 : -1) / 30); }
    if (t.dataset.k) {
      sel = t.dataset.k; pause();
      if (tab === 'both') { const an = anchors().find(x => x.k === sel); if (an) seek(an.a); }
      else if (S[tab].m[sel] != null) seek(S[tab].m[sel]);
      return drawPhases();
    }
    if (t.id === 'mark') {
      pause();
      const k = cur(), now = V[k].currentTime, m = S[k].m;
      const idx = PHASES9.findIndex(x => x[0] === sel);
      const before = PHASES9.slice(0, idx).map(x => m[x[0]]).filter(x => x != null);
      const after = PHASES9.slice(idx + 1).map(x => m[x[0]]).filter(x => x != null);
      if ((before.length && now <= Math.max(...before)) || (after.length && now >= Math.min(...after))) { toast('구간 순서가 맞지 않아요. 앞 구간보다 뒤, 뒤 구간보다 앞 장면이어야 해요.'); return; }
      m[sel] = now; await saveMarks(k);
      toast(`${S[k].lab} 「${PHASE_NAME[sel]}」 찍었어요`);
      if (idx < PHASES9.length - 1 && m[PHASES9[idx + 1][0]] == null) sel = PHASES9[idx + 1][0];
      drawMarks(); return drawPhases();
    }
    if (t.id === 'clear') { const k = cur(); delete S[k].m[sel]; await saveMarks(k); drawMarks(); return drawPhases(); }
    if (t.id === 'loop') { loop = !loop; t.setAttribute('aria-pressed', loop); if (loop && !loopRange()) toast('고른 구간과 그다음 구간이 두 영상에 모두 찍혀 있어야 반복돼요'); return; }
    if (t.id === 'flip') { flip = !flip; t.setAttribute('aria-pressed', flip); V.pro.classList.toggle('flip', flip); return; }
  };
  root.addEventListener('click', onClick);

  let scrub = false;
  const scrubTo = e => { const r = bar.getBoundingClientRect(); seek(clamp((e.clientX - r.left) / r.width, 0, 1) * dur(cur())); };
  bar.onpointerdown = e => { scrub = true; bar.setPointerCapture(e.pointerId); pause(); scrubTo(e); };
  bar.onpointermove = e => { if (scrub) scrubTo(e); };
  bar.onpointerup = () => { scrub = false; };

  const onMeta = () => { drawMarks(); draw(); };
  V.me.addEventListener('loadedmetadata', onMeta); V.pro.addEventListener('loadedmetadata', onMeta);
  V.me.addEventListener('seeked', draw); V.pro.addEventListener('seeked', draw);
  const onHide = () => { if (document.hidden) pause(); };
  document.addEventListener('visibilitychange', onHide);

  root.querySelectorAll('[data-r]').forEach(x => x.setAttribute('aria-pressed', Number(x.dataset.r) === rate));
  $('#flip', root).setAttribute('aria-pressed', flip);
  setTab('me');

  return () => {
    pause(); root.removeEventListener('click', onClick);
    document.removeEventListener('visibilitychange', onHide);
    for (const k of ['me', 'pro']) { V[k].removeAttribute('src'); V[k].load(); }
  };
}
