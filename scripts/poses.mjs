// Centimetres, with +x forward, +y up, and z across the shoulders.
const add = ([x, y, z], dx, dy, dz = 0) => [x + dx, y + dy, z + dz];
const scale = (a, k) => a.map(v => v * k);
const sub = (a, b) => a.map((v, i) => v - b[i]);
const dot = (a, b) => a.reduce((sum, v, i) => sum + v * b[i], 0);
const unit = a => scale(a, 1 / (Math.hypot(...a) || 1));
const radians = degrees => degrees * Math.PI / 180;
const polar = (p, length, degrees) => add(p, length * Math.sin(radians(degrees)), length * Math.cos(radians(degrees)));
const mid = (a, b) => a.map((v, i) => (v + b[i]) / 2);

// Solve a two-segment limb in the plane defined by the end points and bend direction.
function joint(a, b, direction, length = 30) {
  const axis = unit(sub(b, a));
  const bend = unit(sub(direction, scale(axis, dot(direction, axis))));
  const h = Math.sqrt(Math.max(0, length ** 2 - dot(sub(a, b), sub(a, b)) / 4));
  return add(mid(a, b), ...scale(bend, h));
}

export function pose(id, t) {
  const parts = [];
  const line = (a, b, r, color = 'steel', endRadius = r) => parts.push({ a, b, r, color, endRadius });
  const across = (p, span, r, color) => line(add(p, 0, 0, -span), add(p, 0, 0, span), r, color);
  const cable = (a, b) => { line(a, b, 0.9); across(b, 2, 4, 'pad'); };
  const bar = (p, size = 13) => {
    const center = [p[0], p[1], 0];
    across(center, 85, 2);
    for (const s of [-1, 1]) {
      across(add(center, 0, 0, s * 66), 3, size, 'plate');
      across(add(center, 0, 0, s * 76), 2, size * 0.54, 'steel');
    }
  };
  const db = (p, vertical = false, forward = false) => {
    const axis = vertical ? [0, 1, 0] : forward ? [1, 0, 0] : [0, 0, 1];
    const offset = d => add(p, ...scale(axis, d));
    line(offset(-13), offset(13), 2, 'grip');
    for (const s of [-1, 1]) line(offset(s * 10), offset(s * 13), 7, 'plate');
  };
  const bench = (a, b, legs = true) => {
    line(a, b, 5, 'pad');
    if (legs) for (const [x, y] of [a, b]) {
      line([x, y - 4, 0], [x, 3, 0], 3);
      across([x, 3, 0], 20, 3, 'pad');
    }
  };
  const is = (...names) => names.includes(id);
  let view = 22, tilt = 0, hip = [0, 94, 0], width = 14, seated = false;
  let ankleX = 0, ankleY = 8, shoulder, headTilt, sidePlank = false;
  const pressing = is('bb-bench', 'db-bench', 'db-squeeze-press', 'bb-incline-bench', 'db-incline-bench', 'close-grip-bench', 'skull-crusher');
  const hanging = is('pullup', 'chinup', 'hanging-leg-raise', 'knee-raise');
  const squat = is('squat', 'front-squat', 'smith-squat', 'goblet-squat', 'hack-squat');
  const hinge = is('rdl', 'db-rdl', 'deadlift', 'sumo-deadlift', 'good-morning', 'rack-pull');
  const floor = is('weighted-db-crunch', 'reverse-crunch');
  const push = is('pushup', 'plank', 'side-plank');
  const lift = is('pullup', 'chinup');
  if (pressing) {
    tilt = id.includes('incline') ? -60 : -90;
    hip = [15, 52, 0];
    bench([34, 38, 0], [8, 38, 0], false);
    bench([8, 38, 0], polar([8, 38, 0], 82, tilt));
    ankleX = 53;
    width = 22;
    view = 35;
  } else if (hanging) {
    hip = [-10 * (lift ? t : 0), 118 + (lift ? 49 * t : 0), 0];
    across([0, 230, 0], 64, 2.5);
    view = lift ? 56 : 19;
  } else if (id === 'dips') {
    hip = [-7 * t, 110 - 29 * t, 0];
    tilt = 7 + 13 * t;
    view = 32;
    for (const s of [-1, 1]) {
      const a = [0, 108, s * 28];
      line(add(a, -30, 0), add(a, 30, 0), 3);
      for (const dx of [-26, 26]) line(add(a, dx, 0), add(a, dx, -105), 2, 'pad');
    }
  } else if (squat || hinge) {
    const depth = hinge ? 1 - t : t;
    const dead = is('deadlift', 'sumo-deadlift');
    const kneeAngle = depth * (squat ? 31 : dead ? 22 : 9);
    const thighAngle = depth * (squat ? 86 : dead ? 67 : id === 'rack-pull' ? 42 : 29);
    const knee = polar([0, 8, 0], 43, kneeAngle);
    hip = polar(knee, 44, -thighAngle);
    tilt = depth * (squat ? (is('front-squat', 'goblet-squat') ? 19 : 27) : id === 'rack-pull' ? 35 : dead ? 48 : 67);
    if (id === 'sumo-deadlift') { width = 40; view = 48; tilt *= 0.87; }
    if (id === 'smith-squat') {
      hip[0] = -20 - Math.sin(radians(tilt)) * 54;
      for (const s of [-1, 1]) line([-20, 0, s * 50], [-20, 178, s * 50], 2);
    }
    if (id === 'hack-squat') {
      tilt = -26;
      hip = [-15 + 19 * t, 88 - 40 * t, 0];
      ankleX = 18;
      bench(add(hip, -15, -3), polar(add(hip, -15, -3), 72, tilt), false);
      line([-82, 174, 0], [0, 7, 0], 3);
    }
  } else if (is('lunge', 'bulgarian-split')) {
    hip = [3 + 14 * t, 84 - 36 * t, 0];
    tilt = 6 + 8 * t;
    if (id === 'bulgarian-split') bench([-70, 36, 0], [-34, 36, 0]);
  } else if (is('bb-row', 'db-row', 'tbar-row', 'pendlay-row', 'db-rear-delt-raise', 'reverse-fly', 'kickback', 'chest-supported-row')) {
    hip = [-19, 86, 0];
    tilt = is('pendlay-row') ? 88 : is('bb-row', 'tbar-row') ? 54 : 70;
    if (is('reverse-fly', 'db-rear-delt-raise')) view = 57;
    if (id === 'chest-supported-row') {
      tilt = 56;
      hip = [0, 79, 0];
      ankleX = -46;
      bench([0, 61, 0], [55, 98, 0]);
    }
  } else if (push) {
    sidePlank = id === 'side-plank';
    view = 8;
    const y = id === 'pushup' ? 64 - 45 * t : 13 + 22 * t;
    shoulder = [64 - 5 * t, y, 0];
    hip = add(shoulder, -52, -(y - 9) * 0.37);
    tilt = 90 - Math.atan2(shoulder[1] - hip[1], 52) * 180 / Math.PI;
    if (sidePlank) shoulder[1] += 13;
  } else if (id === 'ab-wheel') {
    view = 10;
    hip = polar([-53, 7, 0], 44, -16 + 81 * t);
    tilt = 64 + 11 * t;
  } else if (floor) {
    hip = [10, 12 + (id === 'reverse-crunch' ? 9 * t : 0), 0];
    tilt = id === 'reverse-crunch' ? -90 - 10 * t : -90 + 29 * t;
    headTilt = tilt + 12;
    ankleX = 65;
    view = 16;
  } else if (id === 'leg-curl') {
    hip = [0, 57, 0];
    tilt = 90;
    bench([-39, 40, 0], [60, 40, 0]);
  } else if (id === 'hip-thrust') {
    hip = [0, 19 + 34 * t, 0];
    shoulder = [-Math.sqrt(54 ** 2 - (53 - hip[1]) ** 2), 53, 0];
    tilt = -90 + 39 * (1 - t);
    headTilt = tilt + 23;
    bench([-81, 34, 0], [-48, 34, 0]);
    ankleX = 43;
  } else if (id === 'cable-crunch') {
    hip = [-13, 47, 0];
    tilt = 24 + 51 * t;
    headTilt = tilt + 14;
  } else if (is('calf-raise', 'shrug')) {
    hip[1] += id === 'calf-raise' ? t * 8 : 0;
    if (id === 'calf-raise') ankleY += 8 * t;
  } else if (is('incline-curl', 'preacher-curl', 'pec-deck', 'lat-pulldown', 'cable-row',
    'seated-calf', 'leg-press', 'leg-ext', 'machine-row', 'machine-shoulder-press',
    'machine-chest-press', 'wrist-curl', 'concentration-curl', 'reverse-pec-deck')) {
    seated = true;
    hip = [0, 53, 0];
    tilt = id === 'incline-curl' ? -32 : id === 'leg-press' ? -43 :
      is('concentration-curl', 'wrist-curl') ? 28 : id === 'lat-pulldown' ? -10 : 0;
    bench([-18, 37, 0], [27, 37, 0]);
    if (is('machine-row', 'reverse-pec-deck')) bench([18, 66, 0], [18, 98, 0], false);
    else if (!is('cable-row', 'lat-pulldown', 'preacher-curl', 'wrist-curl', 'concentration-curl', 'seated-calf')) {
      bench([-16, 46, 0], polar([-16, 46, 0], 74, tilt), false);
    }
    if (id === 'preacher-curl') bench([15, 94, 0], [43, 65, 0], false);
    if (id === 'concentration-curl') width = 31;
  }
  if (is('lateral-raise', 'lateral-raise-partial', 'cable-lateral-raise', 'cable-fly', 'pec-deck',
    'reverse-pec-deck', 'db-shoulder-press', 'machine-shoulder-press', 'lat-pulldown', 'woodchop')) view = 64;

  shoulder ??= polar(hip, 54 + (id === 'shrug' ? 7 * t : 0), tilt);
  const neck = polar(shoulder, 10, tilt);
  const head = polar(neck, 10, headTilt ?? tilt);
  line(hip, mid(hip, shoulder), 12, 'shirt', 13);
  line(mid(hip, shoulder), shoulder, 13, 'shirt', 14);
  line(shoulder, head, 6, 'skin');
  line(polar(head, -3, headTilt ?? tilt), head, 10, 'skin');
  line(polar(head, 5, headTilt ?? tilt), polar(head, 1, (headTilt ?? tilt) - 90), 9, 'hair', 7);
  const nose = polar(head, 10, (headTilt ?? tilt) + 102);
  line(head, nose, 2, 'skin');
  across(hip, 8, 12, 'shorts');
  if (!sidePlank) across(shoulder, 16, 9, 'shirt');

  for (const s of [-1, 1]) {
    const pelvis = add(hip, 0, 0, s * 9);
    let foot = [ankleX, ankleY, s * width], knee, toe;
    if (hanging || id === 'dips') {
      const raise = lift || id === 'dips' ? 0 : t;
      knee = polar(pelvis, 44, 175 - raise * 94);
      foot = polar(knee, 43, id === 'knee-raise' ? 183 : is('dips') ? 220 : 187 - 85 * raise);
    } else if (seated) {
      knee = [43, 52 + (id === 'seated-calf' ? t * 8 : 0), s * width];
      foot = add(knee, 0, -43);
      if (id === 'leg-ext') foot = polar(knee, 43, 180 - t * 84);
      if (id === 'cable-row') foot = [82, 37, s * 11];
      if (id === 'leg-press') {
        foot = [37 + 27 * t, 84 + 24 * t, s * 16];
        knee = joint(pelvis, foot, [-1, 1, 0], 44);
        line(add(foot, 2, 23), add(foot, 33, -9), 4, 'pad');
        line([38, 56, s * 28], [112, 130, s * 28], 2);
      }
      if (id === 'seated-calf') across(add(knee, -7, 11), 10, 6, 'pad');
    } else if (push) {
      foot = [-72, 9, sidePlank ? 0 : s * 8];
      knee = mid(pelvis, foot);
      toe = add(foot, 10, -5);
    } else if (is('ab-wheel', 'cable-crunch')) {
      knee = [id === 'ab-wheel' ? -53 : 0, 7, s * 11];
      foot = add(knee, -42, 6);
      toe = add(foot, -14, -8);
    } else if (id === 'leg-curl') {
      knee = add(pelvis, -44, 0);
      foot = polar(knee, 43, -90 + 90 * t);
    } else if (id === 'reverse-crunch') {
      knee = polar(pelvis, 44, 4 - 53 * t);
      foot = polar(knee, 43, 94 - 50 * t);
    } else if (is('lunge', 'bulgarian-split')) {
      foot = s < 0 ? [-46, id === 'lunge' ? 17 : 44, -12] : [48, 8, 12];
      if (s < 0) toe = add(foot, id === 'lunge' ? 14 : -15, -11);
    }
    knee ??= joint(pelvis, foot, [1, 1, 0], 44);
    toe ??= add(foot, 14, is('calf-raise', 'seated-calf') ? 5 - foot[1] : -3);
    line(pelvis, knee, 10, 'skin', 6);
    line(pelvis, mid(pelvis, knee), 11, 'shorts', 10);
    line(knee, foot, 6, 'skin', 4);
    line(foot, toe, 6, 'shoe', 4);
    if (is('leg-curl', 'leg-ext')) across(add(foot, id === 'leg-ext' ? 6 : 0, 6), 6, 6, 'pad');

    const arm = sidePlank ? add(shoulder, 0, s * 15) : add(shoulder, 0, 0, s * 17);
    let hand, elbow, bend = [-1, -1, s * 0.3];
    const offset = (x, y, z = 23) => add(shoulder, x, y, z * s);
    if (pressing) {
      if (id === 'skull-crusher') {
        elbow = polar(arm, 30, -13);
        hand = polar(elbow, 30, -120 + 106 * t);
      } else {
        const close = is('db-squeeze-press', 'close-grip-bench');
        const spread = id === 'db-squeeze-press' ? 8 : close ? 18 : id.startsWith('bb-') ? 36 : 37 - 16 * t;
        hand = offset((tilt === -90 ? 16 : 8) * (1 - t), 17 + 42 * t, spread);
        bend = [1, -1, s * (close ? 0.18 : 1)];
      }
    } else if (hanging) {
      hand = [0, 230, s * (id === 'pullup' ? 34 : 21)];
      bend = [-0.4, -1, s * (id === 'chinup' ? 0.22 : 1)];
    } else if (id === 'dips') {
      hand = [0, 108, s * 28];
      bend = [-1, 0, 0];
    } else if (push) {
      if (id === 'pushup') {
        hand = [61, 5, s * 30];
        bend = [-1, 0, s * 0.6];
      } else if (sidePlank && s > 0) {
        hand = add(hip, 0, 14);
        bend = [0, 1, 0];
      } else {
        elbow = [63, 5, sidePlank ? 0 : s * 17];
        hand = add(elbow, sidePlank ? 0 : 28, 0, sidePlank ? 29 : 0);
      }
    } else if (id === 'ab-wheel') {
      const reach = Math.sqrt(Math.max(0, 60 ** 2 - (shoulder[1] - 11) ** 2));
      hand = offset(reach, 11 - shoulder[1], 14);
      elbow = mid(arm, hand);
      const hub = [hand[0], 11, 0];
      across(hub, 3, 11, 'plate');
      across(hub, 19, 2, 'steel');
      const spoke = polar(add(hub, 0, 0, 10), 8, (hand[0] + 17) * 5);
      line(add(hub, 0, 0, 13), spoke, 1.7, 'grip');
    } else if (id === 'weighted-db-crunch') {
      hand = polar(polar(shoulder, -12, tilt), 17, tilt + 90);
      bend = [1, -1, s];
      if (s === 1) db(hand);
    } else if (is('reverse-crunch', 'leg-curl')) {
      hand = offset(id === 'leg-curl' ? 35 : 55, id === 'leg-curl' ? -22 : 5 - shoulder[1], 24);
    } else if (id === 'cable-crunch') {
      hand = polar(arm, 14, tilt + 44);
      bend = [0, -1, s * 0.25];
      cable(hand, [70, 155, 0]);
    } else if (squat || id === 'good-morning') {
      if (id === 'goblet-squat') {
        hand = polar(arm, 17, tilt + 100);
        hand[2] = 7 * s;
        bend = [0, -1, s * 0.4];
        if (s === 1) db(add(hand, 0, -10, -7), true);
      } else if (id === 'front-squat') {
        hand = offset(10, 5, 20);
        bend = [1, -0.1, 0];
      } else {
        hand = offset(-8, 7, 37);
        bend = [-0.2, -1, s * 0.25];
      }
      if (id === 'hack-squat') line(offset(-4, 12, 10), offset(10, 12, 20), 6, 'pad');
    } else if (hinge || is('shrug', 'calf-raise', 'lunge', 'bulgarian-split')) {
      const side = is('lunge', 'bulgarian-split', 'db-rdl');
      const x = side ? shoulder[0] : 15;
      hand = [x, shoulder[1] - Math.sqrt(60 ** 2 - (x - shoulder[0]) ** 2), s * (id === 'sumo-deadlift' ? 15 : 25)];
      elbow = mid(arm, hand);
      if (id === 'rack-pull') line([15, 0, s * 52], [15, 49, s * 52], 3);
      if (id === 'calf-raise') line(offset(-8, 11, 17), offset(10, 11, 17), 5, 'pad');
    } else if (is('bb-row', 'db-row', 'tbar-row', 'pendlay-row', 'chest-supported-row')) {
      hand = offset(-16 * t, -59 + 43 * t, id === 'tbar-row' ? 11 : 26);
      bend = [-1, 0.7, s * 0.25];
      if (id === 'tbar-row') {
        const center = [hand[0], hand[1], 0];
        line([-88, 3, 0], center, 2);
        across(center, 16, 2);
        across(add(center, 11, 1), 2, 13, 'plate');
      }
    } else if (is('incline-curl', 'db-curl', 'hammer-curl', 'bb-curl', 'preacher-curl', 'cable-curl', 'concentration-curl')) {
      const a = id === 'preacher-curl' ? 132 : id === 'concentration-curl' ? 157 : 177;
      elbow = polar(arm, 30, a);
      hand = polar(elbow, 30, a - 7 - 127 * t);
      if (id === 'cable-curl') cable(hand, [64, 4, 0]);
      if (id === 'concentration-curl' && s < 0) { hand = knee; elbow = joint(arm, hand, [-1, 0, 0]); }
    } else if (id === 'wrist-curl') {
      elbow = [27, 65, s * 16];
      hand = polar(add(elbow, 23, 0), 8, 130 - 82 * t);
    } else if (is('ohp', 'db-shoulder-press', 'machine-shoulder-press')) {
      hand = offset(17 - 15 * t, 8 + 51 * t, id === 'ohp' ? 28 : 38 - 16 * t);
      bend = [0.4, -1, s * 0.9];
      if (id === 'machine-shoulder-press') line(hand, [-60, 146, s * 33], 2);
    } else if (is('lateral-raise', 'lateral-raise-partial', 'cable-lateral-raise', 'front-raise')) {
      const a = radians(10 + t * (id === 'lateral-raise-partial' ? 35 : 78));
      const front = id === 'front-raise';
      hand = add(arm, (front ? 58 : 12) * Math.sin(a), -58 * Math.cos(a), s * (front ? 0 : 56) * Math.sin(a));
      bend = [-1, 0, s];
      if (id === 'cable-lateral-raise') {
        if (s === -1) { hand = add(pelvis, 0, -3, -9); elbow = mid(arm, hand); }
        else cable(hand, [22, 4, -53]);
      }
    } else if (is('reverse-fly', 'db-rear-delt-raise')) {
      const a = radians(8 + 81 * t);
      const len = id === 'reverse-fly' ? 58 : 52;
      hand = add(arm, -9, -len * Math.cos(a), s * len * Math.sin(a));
      bend = [-1, 0, s];
    } else if (is('pec-deck', 'reverse-pec-deck', 'cable-fly')) {
      const a = radians(82 - 93 * (id === 'reverse-pec-deck' ? 1 - t : t));
      hand = add(arm, 55 * Math.cos(a), -5, s * 55 * Math.sin(a));
      bend = [-1, -1, s];
      if (id === 'cable-fly') cable(hand, [-49, 154, s * 97]);
      else line(hand, add(hand, 0, 42), 2);
    } else if (is('machine-row', 'machine-chest-press', 'cable-row', 'face-pull')) {
      const reach = id === 'machine-chest-press' ? t : 1 - t;
      hand = offset(15 + 43 * reach, id === 'face-pull' ? 13 : -11, id === 'face-pull' ? 33 - 24 * reach : 24);
      bend = [-1, id === 'face-pull' ? 0 : -1, s * (id === 'face-pull' ? 1 : 0.22)];
      if (is('face-pull', 'cable-row')) cable(hand, [113, id === 'face-pull' ? 166 : 79, 0]);
      else line(hand, [70, 14, s * 24], 2);
    } else if (id === 'lat-pulldown') {
      hand = offset(17, 56 - 53 * t, 36);
      across([hand[0], hand[1], 0], 46, 2);
      cable([hand[0], hand[1], 0], [hand[0], 193, 0]);
      across([32, 64, 0], 20, 5, 'pad');
      bend = [0, -1, s];
    } else if (is('overhead-ext', 'db-oh-ext', 'tricep-pushdown', 'kickback')) {
      const a = id === 'kickback' ? -98 : id === 'tricep-pushdown' ? 180 : -8;
      elbow = polar(arm, 30, a);
      hand = polar(elbow, 30, a - (id === 'kickback' ? 92 : 106) * (1 - t));
      if (id === 'db-oh-ext') {
        hand[2] = 6 * s;
        if (s === 1) db(add(hand, 0, -9, -6), true);
      }
      if (id === 'overhead-ext') cable(hand, [-75, 8, 0]);
      if (id === 'tricep-pushdown') cable(hand, [54, 195, 0]);
    } else if (id === 'woodchop') {
      hand = [32 + 22 * Math.sin(t * Math.PI), 180 - 76 * t, -43 + 86 * t + 4 * s];
      cable(hand, [12, 203, -82]);
    } else if (id === 'hip-thrust') {
      hand = add(hip, 0, 13, s * 22);
      bend = [0, -1, s * 0.25];
    } else if (is('leg-ext', 'seated-calf', 'leg-press')) {
      hand = add(pelvis, 0, -7, s * 14);
    } else {
      throw Error('Missing exercise pose for ' + id);
    }

    elbow ??= joint(arm, hand, bend);
    line(arm, elbow, 6.8, 'skin', 4.6);
    line(arm, mid(arm, elbow), 8, 'shirt', 6.9);
    line(elbow, hand, 5.2, 'skin', 3.7);
    line(hand, hand, 5, 'skin');
    if (s === 1 && (id.startsWith('bb-') || is('squat', 'smith-squat', 'front-squat', 'deadlift', 'rdl',
      'sumo-deadlift', 'shrug', 'preacher-curl', 'rack-pull', 'close-grip-bench', 'skull-crusher',
      'ohp', 'good-morning', 'pendlay-row', 'hip-thrust'))) bar(hand, is('deadlift', 'sumo-deadlift', 'pendlay-row') ? 20 : 12);
    if (is('db-bench', 'db-incline-bench', 'db-shoulder-press', 'db-curl', 'incline-curl', 'wrist-curl',
      'front-raise', 'db-rdl') || (id === 'concentration-curl' && s === 1)) db(hand);
    if (is('db-squeeze-press', 'lunge', 'bulgarian-split', 'lateral-raise', 'lateral-raise-partial', 'reverse-fly',
      'db-rear-delt-raise', 'hammer-curl', 'db-row', 'kickback', 'chest-supported-row')) db(hand, false, true);
  }
  return { parts, angle: radians(view) };
}
