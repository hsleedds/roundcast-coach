// 라운드캐스트 코치 — 스윙 비교에 쓰는 공통 이름표(구간 9개 · 비교 항목)
// 관절 추적 엔진이 연결되면 이 이름표를 그대로 써서 값을 채운다. (엔진 연결 전: 시간 항목만 계산)

export const PHASES9 = [
  ['address', '어드레스'], ['takeaway', '테이크어웨이'], ['backswing', '백스윙'],
  ['top', '탑'], ['transition', '전환'], ['downswing', '다운스윙'],
  ['impact', '임팩트'], ['follow', '팔로스루'], ['finish', '피니시'],
];
export const PHASE_NAME = Object.fromEntries(PHASES9);

// 비교 항목. src: 'time' = 구간 시각으로 계산(지금 됨) · 'pose' = 관절 추적 엔진 필요
// est: 한 대 카메라로는 추정값인 항목
export const METRICS = [
  { key: 'backTime', name: '백스윙 시간', unit: '초', src: 'time' },
  { key: 'downTime', name: '다운스윙 시간', unit: '초', src: 'time' },
  { key: 'tempo', name: '템포 (백스윙 : 다운스윙)', unit: ': 1', src: 'time' },
  { key: 'throughTime', name: '임팩트 → 피니시', unit: '초', src: 'time' },
  { key: 'shoulderTilt', name: '어깨선 기울기', unit: '°', src: 'pose' },
  { key: 'hipTilt', name: '골반선 기울기', unit: '°', src: 'pose' },
  { key: 'turn', name: '어깨·골반 회전', unit: '°', src: 'pose', est: true },
  { key: 'spine', name: '상체 숙임', unit: '°', src: 'pose' },
  { key: 'head', name: '머리 움직임', unit: '', src: 'pose' },
  { key: 'hipSway', name: '골반 좌우 이동', unit: '', src: 'pose' },
  { key: 'knee', name: '무릎 굽힘', unit: '°', src: 'pose' },
  { key: 'elbow', name: '팔꿈치 굽힘', unit: '°', src: 'pose' },
  { key: 'hands', name: '양손 경로', unit: '', src: 'pose' },
  { key: 'order', name: '하체·상체 움직임 순서', unit: '', src: 'pose' },
  { key: 'heel', name: '뒤꿈치 들리는 때', unit: '', src: 'pose' },
];

// 예전 기록의 4구간(marks)을 9구간(marks9)의 시작값으로
export function marks9Of(rec) {
  const m = { ...(rec.marks9 || {}) };
  const old = rec.marks || {};
  for (const k of ['address', 'top', 'impact', 'finish']) if (m[k] == null && old[k] != null) m[k] = old[k];
  return m;
}

// 두 영상에 모두 찍혀 있고 순서가 맞는 구간만 (시간 맞추기의 기준점)
export function commonAnchors(ma, mb) {
  const out = [];
  for (const [k] of PHASES9) {
    const a = ma[k], b = mb[k];
    if (a == null || b == null) continue;
    const last = out[out.length - 1];
    if (last && (a <= last.a || b <= last.b)) continue; // 순서가 어긋난 표시는 건너뜀
    out.push({ k, a, b });
  }
  return out;
}

// 영상 A의 시각 → 같은 동작의 영상 B 시각 (기준점 사이를 곧게 이어 맞춤). slope = 그 구간의 속도 비
export function warp(anchors, t) {
  const n = anchors.length;
  if (n === 0) return { t, slope: 1 };
  if (n === 1) return { t: anchors[0].b + (t - anchors[0].a), slope: 1 };
  let i = 0;
  while (i < n - 2 && t > anchors[i + 1].a) i++;
  const p = anchors[i], q = anchors[i + 1];
  const slope = (q.b - p.b) / (q.a - p.a);
  return { t: p.b + (t - p.a) * slope, slope };
}

// 구간 시각으로 계산하는 값. speed = 촬영 배속(슬로모션 4배면 4, 모르면 0)
export function timeMetrics(m, speed) {
  const s = Number(speed) || 0;
  const start = m.takeaway != null ? m.takeaway : m.address;
  const out = { backTime: null, downTime: null, tempo: null, throughTime: null, startKey: m.takeaway != null ? 'takeaway' : 'address', speedKnown: s > 0 };
  const back = start != null && m.top != null ? m.top - start : null;
  const down = m.top != null && m.impact != null ? m.impact - m.top : null;
  const thr = m.impact != null && m.finish != null ? m.finish - m.impact : null;
  if (back > 0 && down > 0) out.tempo = back / down;     // 비율은 촬영 속도와 무관
  if (s > 0) {
    if (back > 0) out.backTime = back / s;
    if (down > 0) out.downTime = down / s;
    if (thr > 0) out.throughTime = thr / s;
  }
  return out;
}
