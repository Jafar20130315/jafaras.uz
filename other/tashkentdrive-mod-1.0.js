// ==UserScript==
// @name         Tashkent Drive · Garage
// @description  Ездите на любом служебном машине на игре tashkentdrive.com
// @namespace    td-mod
// @version      1.1
// @author       Jafar, jafaras.uz
// @match        https://tashkentdrive.com/*
// @run-at       document-start
// @grant        none
// @inject-into  page
// ==/UserScript==

(() => {
  'use strict';
  if (window.tdGarage) return;
  window.tdGarage = true;
  const LS = localStorage, KEY = 'td-mod-cfg';
  const json = (k, d) => { try { return JSON.parse(LS.getItem(k)) ?? d; } catch { return d; } };
  const cfg = Object.assign({ car: '', zoom: 1, beacons: true, hidden: false }, json(KEY, {}));
  const save = () => { try { LS.setItem(KEY, JSON.stringify(cfg)); } catch {} };

  const CARS = {
    onix: 'ДПС · Agat', malibu: 'ДПС · Miami 2', cobalt: 'ДПС · Wolfram', tracker: 'ДПС · Detektiv',
    gentra: 'ДПС · Katta Bola', ppx: 'ППС · Caesar', guard: 'ППС · Wolfram', nexia: 'ППС · Reflexia 2',
    dispatch: 'Дежурная · Damask', tourist: 'Турполиция', ambulance: 'Скорая 103', fire: 'Пожарная 101', tow: 'Эвакуатор',
    'bus-y12': 'Автобус 12 м', 'bus-e9': 'Автобус 9 м', cola: 'Грузовик Coca-Cola', 'van-43': 'Маршрутка №43', 'van-22': 'Маршрутка №22'
  };
  if (cfg.car && !CARS[cfg.car]) cfg.car = '';
  const isTransit = id => /^(bus|van)-/.test(id);

  const realNow = performance.now.bind(performance), raf = window.requestAnimationFrame.bind(window);
  performance.setResourceTimingBufferSize(3000);

  let mainText;
  async function fetchText(url) {
    const r = await fetch(url);
    if (!r.ok) throw Error('не скачался ' + url.split('/').pop());
    return r.text();
  }
  async function chunk(name) {
    const re = new RegExp(`assets/${name}-[\\w-]+\\.js`);
    let url = performance.getEntriesByType('resource').map(e => e.name).find(n => re.test(n));
    if (!url) {
      const main = document.querySelector('script[src*="/assets/main-"]');
      if (!main) throw Error('main.js не найден');
      mainText ||= await fetchText(main.src);
      const m = mainText.match(re);
      if (!m) throw Error('не найден файл ' + name);
      url = location.origin + '/' + m[0];
    }
    return import(url);
  }

  let game = null, hooked = false, hookTries = 0, status = 'Начните поездку.';
  async function hook() {
    if (hooked || hookTries >= 5 || !performance.getEntriesByType('resource').some(e => /\/assets\/game-[\w-]+\.js/.test(e.name))) return;
    hooked = true;
    try {
      const mod = await chunk('game');
      const proto = Object.values(mod).find(v => v?.Game)?.Game.prototype;
      if (!proto) throw Error('класс Game не найден');
      for (const [name, d] of Object.entries(Object.getOwnPropertyDescriptors(proto))) {
        if (name === 'constructor' || typeof d.value !== 'function') continue;
        proto[name] = function (...args) { if (this.cars) game = this; return d.value.apply(this, args); };
      }
      status = 'Игра подключена.';
    } catch (e) { hooked = false; hookTries++; status = 'Ошибка: ' + e.message; console.error('[td-mod]', e); }
  }
  setInterval(hook, 500);

  async function makeCola(night) {
    const names = performance.getEntriesByType('resource').map(e => e.name);
    const main = document.querySelector('script[src*="/assets/main-"]');
    if (!main) throw Error('main.js не найден');
    mainText ||= await fetchText(main.src);
    let text = mainText + names.join(' ');
    for (const re of [/assets\/game-[\w-]+\.js/, /assets\/keeper-[\w-]+\.js/]) {
      const m = text.match(re);
      if (m) text += await fetchText('/' + m[0]);
    }
    let Karavan;
    for (const file of new Set(text.match(/(?<![\w-])index-[\w-]+\.js/g) || [])) {
      try { Karavan = (await import(location.origin + '/assets/' + file)).i?.Karavan; } catch {}
      if (Karavan) break;
    }
    if (!Karavan) throw Error('модуль колонны не найден');
    const k = new Karavan(null, { model: {}, time: 0 }, night, () => {}, 1, () => {}, false);
    await k.load({ path: Array.from({ length: 120 }, (_, i) => [0, -i]), slow: [], bars: [] }, 60);
    return k;
  }
  const colaShape = o => ({ y: 0, sway: 0, roll: 0, steer: 0, hazard: false, ...o });

  const BASE = { onix: 'onix', malibu: 'malibu', cobalt: 'cobalt', tracker: 'tracker', gentra: 'gentra',
    ppx: 'chazor', guard: 'cobalt', nexia: 'nexia', dispatch: 'damas', tourist: 'tracker' };
  const myCar = () => json('td-last-31', {}).car;

  let hookedScene = null;
  function hookCamera(player) {
    let scene = player;
    while (scene.parent) scene = scene.parent;
    if (!scene.isScene || scene === hookedScene) return;
    hookedScene = scene;
    const before = scene.onBeforeRender, after = scene.onAfterRender;
    let saved = null;
    scene.onBeforeRender = function (...a) {
      before.apply(this, a);
      const cam = a[2], car = game?.cars?.[0];
      if (!car?.matrixWorld || !cam?.isPerspectiveCamera || cam.parent && cam.parent !== scene) return;
      const e = car.matrixWorld.elements, dx = cam.position.x - e[12], dz = cam.position.z - e[14], d = Math.hypot(dx, dz);
      if (d > 16) return;
      const inside = d < 3, view = skin?.view;
      if (view) { view.native = inside && view.interior; skin.root.visible = !view.native; }
      const back = view?.back || 0, noCabin = inside && view && !view.interior;
      const k = (1 + back / 7) * cfg.zoom;
      if (!noCabin && (inside || Math.abs(k - 1) < .02)) return;
      saved = { cam, p: cam.position.clone(), q: cam.quaternion.clone() };
      if (noCabin) {
        const far = (7 + back) * cfg.zoom;
        cam.position.set(e[12] + e[8] * far, e[13] + far * .38, e[14] + e[10] * far);
        cam.lookAt(e[12], e[13] + 1.4, e[14]);
      } else cam.position.set(e[12] + dx * k, cam.position.y + (k - 1) * 2, e[14] + dz * k);
      cam.updateMatrixWorld();
    };
    scene.onAfterRender = function (...a) {
      after.apply(this, a);
      if (!saved) return;
      saved.cam.position.copy(saved.p); saved.cam.quaternion.copy(saved.q); saved.cam.updateMatrixWorld(); saved = null;
    };
  }
  addEventListener('wheel', e => {
    const hud = document.getElementById('hud');
    if (!hud || hud.hidden || document.querySelector('dialog[open]') || !(e.target instanceof Element) || e.target.tagName !== 'CANVAS' || e.ctrlKey) return;
    cfg.zoom = Math.max(.75, Math.min(2.5, cfg.zoom * Math.exp(e.deltaY * .001)));
    save();
  }, { passive: true });

  let skin = null, loading = false;
  const hide = (o, view) => Object.defineProperty(o, 'visible', { configurable: true, get: () => view.native, set() {} });
  const show = o => Object.defineProperty(o, 'visible', { configurable: true, writable: true, enumerable: true, value: true });

  function remove() {
    if (!skin) return;
    skin.hidden.forEach(({ o, was }) => { show(o); o.visible = was; });
    skin.root.removeFromParent();
    skin.drop?.();
    skin = null;
    prev = null;
  }

  async function wear(player, id) {
    loading = true;
    try {
      let root, update, drop;
      let parent = player;
      if (id === 'cola') {
        const k = await makeCola(!!game.night);
        root = k.column.root; parent = player.parent;
        drop = () => k.dispose();
        let trailer = null, roll = 0;
        update = (s, dt, time) => {
          trailer ??= s.yaw;
          const bend = () => Math.atan2(Math.sin(s.yaw - trailer), Math.cos(s.yaw - trailer));
          trailer += s.speed * Math.sin(bend()) / 8.7 * dt;
          if (Math.abs(bend()) > 1.3) trailer = s.yaw - Math.sign(bend()) * 1.3;
          roll -= s.speed * dt / .54;
          k.column.set([colaShape({ x: s.x - Math.sin(s.yaw) * 3.06, y: s.y, z: s.z + Math.cos(s.yaw) * 3.06,
            yaw: s.yaw, yaw2: trailer, steer: s.steer, roll })], time, s);
        };
      } else if (isTransit(id)) {
        const t = await chunk('trafficTransit');
        await t.p([id]);
        root = t.m(id);
        update = (s, dt, time, night) => t.u(root, { ...s, steer: s.steer / .36, condition: {} }, dt, time, night);
      } else {
        const p = await chunk('patrolGear');
        const car = new p.E(id);
        await car.ready;
        root = car.root; root.visible = true; drop = () => car.free();
        update = (s, dt, time, night) => {
          car.pose(0, 0, 0, s.speed, s.steer, 0, dt, cfg.beacons, time, night, false);
          p.r(time, night);
        };
      }
      if (game?.cars?.[0] !== player || cfg.car !== id) { drop?.(); return; }
      const hidden = ['body', 'wheels', 'distant'].map(k => player.userData.car?.[k]).filter(Boolean).map(o => ({ o, was: o.visible }));
      const view = { native: false, interior: !!BASE[id] && BASE[id] === myCar(),
        back: id === 'cola' ? 18 : id === 'fire' || id === 'tow' || isTransit(id) ? 13 : 0 };
      hidden.forEach(({ o }) => hide(o, view));
      parent.add(root);
      skin = { id, player, root, update, drop, hidden, view };
      status = 'На вас: ' + CARS[id];
    } catch (e) {
      status = 'Ошибка: ' + e.message;
      if (cfg.car === id) { cfg.car = ''; save(); }
      console.error('[td-mod]', e);
    }
    loading = false;
  }

  let prev = null, time = 0, lastPlayer = null;
  function tick() {
    raf(tick);
    const player = game?.cars?.[0];
    if (skin && (skin.player !== player || skin.id !== cfg.car)) remove();
    if (!player?.matrixWorld) return;
    if (player !== lastPlayer) { lastPlayer = player; prev = null; }
    hookCamera(player);
    if (!skin && cfg.car && !loading) { wear(player, cfg.car); return; }
    if (!skin) return;
    const e = player.matrixWorld.elements, now = realNow();
    const cur = { x: e[12], y: e[13], z: e[14], yaw: Math.atan2(-e[8], e[10]), now };
    if (prev && Math.hypot(cur.x - prev.x, cur.z - prev.z) > 40) prev = null;
    const dt = prev ? Math.min(.05, (now - prev.now) / 1000) : 0;
    let speed = 0, steer = 0;
    if (dt > 0) {
      const dx = cur.x - prev.x, dz = cur.z - prev.z;
      speed = (dx * Math.sin(cur.yaw) - dz * Math.cos(cur.yaw)) / dt;
      const turn = Math.atan2(Math.sin(cur.yaw - prev.yaw), Math.cos(cur.yaw - prev.yaw)) / dt;
      if (Math.abs(speed) > 1) steer = Math.max(-.6, Math.min(.6, Math.atan(2.7 * turn / speed)));
    }
    const braking = prev && Math.abs(speed) < Math.abs(prev.speed || 0) - 2 * dt;
    prev = { ...cur, speed }; time += dt;
    const night = !!game.night;
    try { skin.update({ x: cur.x, y: cur.y, z: cur.z, yaw: cur.yaw, speed, steer, braking }, dt || 1 / 60, time, night); }
    catch (err) { console.error('[td-mod]', err); status = 'Ошибка анимации: ' + err.message; cfg.car = ''; save(); remove(); }
  }
  raf(tick);

  function apply(id) {
    const last = json('td-last-31', null), base = BASE[id];
    const owned = !!base && (base === last?.car || base === cfg.own || (json('td-garage-31', {}).cars || []).includes(base));
    cfg.car = id;
    status = id ? 'Применено.' : 'Своя машина.';
    let next = null;
    if (last && owned && base !== last.car) { cfg.own ??= last.car; next = cfg.switched = base; }
    else if (!owned && cfg.own && (!id || base)) {
      if (last?.car === cfg.switched) next = cfg.own;
      delete cfg.own; delete cfg.switched;
    }
    save();
    if (!next || !last) return;
    LS.setItem('td-last-31', JSON.stringify({ ...last, car: next }));
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) { if (k !== 'td-last-31') set.call(this, k, v); };
    setTimeout(() => location.reload(), 250);
  }

  function place(box, id) {
    let b = box.querySelector(':scope > .tdApply');
    if (!b) {
      b = document.createElement('button');
      b.type = 'button'; b.className = 'tdApply';
      b.onclick = e => { e.stopPropagation(); apply(cfg.car === b.dataset.id ? '' : b.dataset.id); };
      box.append(b);
    }
    const text = cfg.car === id ? 'Применено ✓ · снять' : 'Применить';
    if (b.hidden !== !CARS[id]) b.hidden = !CARS[id];
    if (b.dataset.id !== (id || '')) b.dataset.id = id || '';
    if (b.textContent !== text) b.textContent = text;
  }
  const EXTRA = [['cola', 'Coca-Cola', 'Грузовик'], ['bus-y12', 'Транспорт', 'Автобус 12 м'],
    ['bus-e9', 'Транспорт', 'Автобус 9 м'], ['van-43', 'Транспорт', 'Маршрутка №43'], ['van-22', 'Транспорт', 'Маршрутка №22']];
  const ANGLES = [[.62, .16], [0, .06], [Math.PI / 2, .05], [Math.PI, .06], [-Math.PI / 2, .05], [.5, 1.2]];
  let shown = null;

  function closeShown() {
    if (!shown) return;
    shown.closed = true;
    shown.view?.drop();
    if (shown.gameCanvas) shown.gameCanvas.style.visibility = '';
    shown.dlg.querySelectorAll('.tdItem').forEach(b => b.setAttribute('aria-pressed', 'false'));
    shown = null;
  }

  async function openShown(dlg, [id, group, name]) {
    closeShown();
    const bay = dlg.querySelector('.sgBay');
    const me = shown = { id, dlg, yaw: .62, rise: .16, zoom: 1, gameCanvas: bay.querySelector('canvas:not(.tdPreview)') };
    if (me.gameCanvas) me.gameCanvas.style.visibility = 'hidden';
    dlg.querySelectorAll('[data-sg^="item-"], .tdItem').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.td === id)));
    dlg.querySelectorAll('[data-sg="beacons"], [data-sg="extra"]').forEach(b => { b.hidden = true; });
    try {
      dlg.querySelector('.sgName small').textContent = group;
      dlg.querySelector('.sgName h2').textContent = name;
      dlg.querySelector('.sgName p').textContent = 'Тяните, чтобы повернуть. Колесо мыши меняет масштаб.';
      const view = await createView(id);
      if (me.closed || !view) return view?.drop();
      me.view = view;
      const c = view.canvas;
      c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab';
      if (getComputedStyle(bay).position === 'static') bay.style.position = 'relative';
      bay.append(c);
      let last = null;
      c.onpointerdown = e => { c.setPointerCapture(e.pointerId); last = [e.clientX, e.clientY]; };
      c.onpointermove = e => {
        if (!last) return;
        me.yaw += (e.clientX - last[0]) * .008;
        me.rise = Math.max(0, Math.min(1.3, me.rise + (e.clientY - last[1]) * .005));
        last = [e.clientX, e.clientY];
      };
      c.onpointerup = c.onpointercancel = () => { last = null; };
      c.onwheel = e => { e.preventDefault(); me.zoom = Math.max(.6, Math.min(2.5, me.zoom * Math.exp(-e.deltaY * .0012))); };
    } catch (e) { status = 'Ошибка предпросмотра: ' + e.message; console.error('[td-mod]', e); closeShown(); }
  }

  (function drawShown() {
    raf(drawShown);
    if (!shown) return;
    if (!shown.dlg.isConnected || shown.dlg.querySelector('[data-sg^="item-"][aria-pressed="true"]')) return closeShown();
    const bay = shown.dlg.querySelector('.sgBay');
    if (shown.view && bay.clientWidth) shown.view.draw(bay.clientWidth, bay.clientHeight, shown.yaw, shown.rise, shown.zoom);
  })();

  function buttons() {
    const dlg = document.getElementById('serviceGallery');
    const list = dlg?.querySelector('.sgList'), bar = dlg?.querySelector('.sgDo');
    if (!list || !bar) return;
    if (!list.querySelector('.tdItem')) {
      for (const item of EXTRA) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'tdItem'; b.dataset.td = item[0];
        b.setAttribute('aria-pressed', 'false');
        const small = document.createElement('small');
        small.textContent = item[1];
        b.append(small, item[2]);
        b.onclick = e => { e.stopPropagation(); openShown(dlg, item); };
        list.insertBefore(b, list.querySelector('[data-sg="item-camera"]'));
      }
      dlg.addEventListener('click', e => {
        const m = e.target.closest('[data-sg^="view-"]');
        if (m && shown) [shown.yaw, shown.rise] = ANGLES[+m.dataset.sg.slice(5)];
      });
    }
    place(bar, shown?.id || list.querySelector('[data-sg^="item-"][aria-pressed="true"]')?.dataset.sg.slice(5));
  }
  setInterval(buttons, 200);

  let view = null, making = false, broken = '', covered = null;
  async function makeView(id) {
    making = true;
    const v = await createView(id);
    making = false;
    if (!v) { broken = id; return; }
    if (cfg.car !== id) { v.drop(); return; }
    view?.drop();
    view = v;
  }
  async function createView(id) {
    try {
      const [T, light] = await Promise.all([chunk('three\\.module'), chunk('studioLight')]);
      const gl = new T.WebGLRenderer({ antialias: true, alpha: true });
      gl.toneMapping = T.ACESFilmicToneMapping;
      const scene = new T.Scene(), cam = new T.PerspectiveCamera(26, 1, .1, 300), env = light.s(gl);
      scene.environment = env.texture;
      const sun = new T.DirectionalLight(16772310, 2); sun.position.set(-3, 5, -4);
      scene.add(sun, new T.HemisphereLight(16775922, 9276040, 1));
      let root, size, step = () => {}, free = () => {};
      if (id === 'cola') {
        const k = await makeCola(false);
        root = k.column.root; free = () => k.dispose(); size = [18.5, 2.6, 4];
        k.column.set([colaShape({ x: 0, z: -1.8, yaw: 0, yaw2: 0 })], 0, { x: 0, z: 0 });
      } else if (isTransit(id)) {
        const t = await chunk('trafficTransit');
        await t.p([id]);
        root = t.m(id);
        size = { 'bus-y12': [12.17, 2.55, 3.3], 'bus-e9': [8.94, 2.42, 3.3] }[id] || [5.99, 2.1, 2.68];
      } else {
        const g = await chunk('patrolGear'), car = new g.E(id);
        await car.ready;
        root = car.root; root.visible = true; free = () => car.free();
        size = [id === 'fire' ? 12.1 : car.length, car.width, { fire: 4.7, tow: 2.9, ambulance: 2.5 }[id] || 1.72];
        step = time => { car.pose(0, 0, 0, 0, 0, 0, 1 / 30, cfg.beacons, time, false, false); g.r(time, false); };
      }
      scene.add(root);
      gl.domElement.className = 'tdPreview';
      return {
        id, canvas: gl.domElement,
        draw(w, h, yaw = .62, rise = .16, zoom = 1) {
          const ratio = Math.min(devicePixelRatio || 1, 1.5);
          gl.setPixelRatio(ratio); gl.setSize(w, h, false);
          step(realNow() / 1000);
          const [len, wide, high] = size, tan = Math.tan(cam.fov * Math.PI / 360);
          cam.aspect = w / h; cam.updateProjectionMatrix();
          const span = Math.abs(Math.sin(yaw)) * len + Math.abs(Math.cos(yaw)) * wide;
          const dist = Math.max(span * .57 / (tan * cam.aspect), (high + Math.sin(rise) * len * .55) * .6 / tan) + len * .32;
          const far = dist / zoom;
          cam.position.set(-Math.sin(yaw) * Math.cos(rise) * far, high * .45 + Math.sin(rise) * far, -Math.cos(yaw) * Math.cos(rise) * far);
          cam.lookAt(0, high * .45, 0);
          gl.render(scene, cam);
        },
        drop() { root.removeFromParent(); free(); env.dispose(); gl.dispose(); gl.forceContextLoss(); gl.domElement.remove(); }
      };
    } catch (e) { status = 'Ошибка предпросмотра: ' + e.message; console.error('[td-mod]', e); return null; }
  }
  function uncover() { if (covered) covered.style.visibility = ''; covered = null; view?.canvas.remove(); }
  function onHome() {
    const hud = document.getElementById('hud');
    if (hud && !hud.hidden || document.querySelector('dialog[open]')) return false;
    return [...document.querySelectorAll('button, a, [role="button"]')].some(b => {
      if (!/^(Гараж|Garaj|Garage)/.test(b.textContent.trim())) return false;
      const r = b.getBoundingClientRect();
      return r.width > 0 && b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    });
  }
  function heroCar() {
    const x = innerWidth * (innerWidth > innerHeight ? .35 : .5), y = innerHeight * (innerWidth > innerHeight ? .68 : .35);
    return [...document.querySelectorAll('img, canvas')].filter(e => {
      if (e.classList.contains('tdPreview') || /tashkent|sky/i.test(e.getAttribute('src') || '')) return false;
      const r = e.getBoundingClientRect();
      return r.width > 250 && r.height > 120 && r.left <= x && r.right >= x && r.top <= y && r.bottom >= y;
    }).pop();
  }
  function preview() {
    if (document.hidden) return;
    if (view && view.id !== cfg.car) { uncover(); view.drop(); view = null; }
    if (!cfg.car || !onHome()) return uncover();
    const target = covered?.isConnected ? covered : heroCar();
    if (!target) return uncover();
    if (!view) { if (!making && broken !== cfg.car) makeView(cfg.car); return; }
    if (covered !== target) { uncover(); covered = target; }
    const c = view.canvas;
    let r = target.getBoundingClientRect();
    if (r.width > innerWidth * .6 && innerWidth > innerHeight)
      r = { left: innerWidth * .04, top: innerHeight * .28, width: innerWidth * .62, height: innerHeight * .72 };
    if (c.previousElementSibling !== target) target.after(c);
    c.style.cssText = `position:fixed;pointer-events:none;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;z-index:${getComputedStyle(target).zIndex}`;
    target.style.visibility = 'hidden';
    view.draw(Math.round(r.width), Math.round(r.height), .7, .1, 1);
  }
  setInterval(preview, 120);
  addEventListener('keydown', e => {
    if (!e.altKey || e.code !== 'KeyG') return;
    e.preventDefault();
    const tag = n => n.tagName.toLowerCase() + (n.id ? '#' + n.id : '') + [...n.classList].map(c => '.' + c).join('');
    const items = [...document.querySelectorAll('img, canvas, iframe')].map(n => {
      const r = n.getBoundingClientRect(), path = [];
      for (let p = n; p && p !== document.body && path.length < 5; p = p.parentElement) path.push(tag(p));
      return `${path.join(' < ')} [${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)}] ${n.getAttribute('src') || ''}`.slice(0, 250);
    });
    const hero = heroCar();
    const report = [`v1.1 car=${cfg.car} home=${onHome()} view=${!!view} hero=${hero ? tag(hero) : 'нет'} status=${status}`,
      `окно ${innerWidth}x${innerHeight}`, ...items].join('\n');
    (navigator.clipboard ? navigator.clipboard.writeText(report) : Promise.reject())
      .then(() => alert('Отчёт скопирован. Вставьте его в чат.'), () => prompt('Скопируйте отчёт:', report));
  });

  const MODES = ['', 'WAIL', 'YELP', 'HI-LO'];
  const LO = 520, HI = 1480, SWEEP = { 1: [2.35, 1.85], 2: [.17, .145] };
  let audio = null, siren = null, mode = 0;
  const muted = () => LS.getItem('td-muted') === '1';
  function ctx() {
    audio ||= new AudioContext();
    if (audio.state === 'suspended') audio.resume();
    return audio;
  }

  function chain() {
    const a = ctx(), nodes = [], sources = [];
    const node = (type, set = {}) => {
      const n = a['create' + type]();
      for (const [k, v] of Object.entries(set)) n[k] instanceof AudioParam ? n[k].value = v : n[k] = v;
      nodes.push(n);
      return n;
    };
    const pitch = node('ConstantSource', { offset: 600 });
    sources.push(pitch);
    const rough = node('Oscillator', { type: 'sine', frequency: 23 });
    const roughDepth = node('Gain', { gain: 5 });
    rough.connect(roughDepth);
    sources.push(rough);
    const mix = node('Gain', { gain: 1 });
    for (const [type, detune, level] of [['square', -4, .55], ['sawtooth', 7, .3]]) {
      const o = node('Oscillator', { type, detune, frequency: 0 });
      const g = node('Gain', { gain: level });
      pitch.connect(o.frequency);
      roughDepth.connect(o.frequency);
      o.connect(g).connect(mix);
      sources.push(o);
    }
    const drive = node('WaveShaper', { curve: Float32Array.from({ length: 2048 }, (_, i) => Math.tanh(2.6 * (i / 1023.5 - 1))), oversample: '4x' });
    const horn = [
      node('BiquadFilter', { type: 'highpass', frequency: 420, Q: .7 }),
      node('BiquadFilter', { type: 'peaking', frequency: 1050, Q: 1.6, gain: 8 }),
      node('BiquadFilter', { type: 'peaking', frequency: 2450, Q: 2.4, gain: 5 }),
      node('BiquadFilter', { type: 'lowpass', frequency: 4600, Q: .8 })
    ];
    const body = [mix, drive, ...horn].reduce((x, y) => (x.connect(y), y));
    const amp = node('Gain', { gain: .62 });
    const lift = node('Gain', { gain: .00022 });
    body.connect(amp);
    pitch.connect(lift);
    lift.connect(amp.gain);
    const comp = node('DynamicsCompressor', { threshold: -20, knee: 12, ratio: 5, attack: .004, release: .14 });
    amp.connect(comp);
    const out = node('Gain', { gain: 0 });
    comp.connect(out);
    const wide = [[.009, -.55], [.014, .55]];
    for (const [delayTime, pan] of wide) {
      const d = node('Delay', { delayTime }), p = node('StereoPanner', { pan });
      comp.connect(d).connect(p).connect(out);
    }
    for (const [time, level] of [[.087, .2], [.215, .12]]) {
      const delay = node('Delay', { delayTime: time }), damp = node('BiquadFilter', { type: 'lowpass', frequency: 2100 }),
        wall = node('Gain', { gain: level }), back = node('Gain', { gain: .28 });
      comp.connect(delay).connect(damp).connect(wall).connect(out);
      damp.connect(back).connect(delay);
    }
    out.connect(a.destination);
    sources.forEach(s => s.start());
    return {
      pitch: pitch.offset, out,
      stop(at) { sources.forEach(s => s.stop(at)); },
      dispose() { nodes.forEach(n => n.disconnect()); }
    };
  }

  function setSiren(next) {
    mode = next;
    if (!mode) {
      if (!siren) return;
      const s = siren; siren = null;
      clearInterval(s.timer);
      const t = audio.currentTime;
      s.out.gain.cancelScheduledValues(t);
      s.out.gain.setTargetAtTime(0, t, .06);
      s.stop(t + .5);
      setTimeout(s.dispose, 900);
      return;
    }
    if (muted()) { mode = 0; return; }
    ctx();
    if (siren) { siren.dirty = true; return; }
    const s = siren = { ...chain(), rising: true, hi: false, nextAt: 0, schedMode: 0, speed: 0, urgent: 0, dirty: true };
    s.out.gain.setTargetAtTime(.14, audio.currentTime, .05);
    s.timer = setInterval(() => {
      const speed = Math.abs(prev?.speed || 0);
      if (s.speed - speed > .35 && speed > 4) s.urgent = 30;
      s.speed = speed;
      const eff = mode === 1 && s.urgent-- > 0 ? 2 : mode;
      const t = audio.currentTime, f = s.pitch;
      if (s.dirty || eff !== s.schedMode) {
        const cur = f.value;
        f.cancelScheduledValues(t);
        f.setValueAtTime(cur, t);
        s.schedMode = eff;
        s.dirty = false;
        if (eff === 3) {
          s.hi = false;
          f.linearRampToValueAtTime(660, t + .05);
          s.nextAt = t + .05;
        } else {
          s.rising = cur < (LO + HI) / 2;
          f.linearRampToValueAtTime(s.rising ? LO : HI, t + .07);
          s.nextAt = t + .07;
        }
      }
      const horizon = t + .6;
      while (s.nextAt < horizon) {
        const t0 = Math.max(s.nextAt, t);
        if (eff === 3) {
          const from = s.hi ? 940 : 660, to = s.hi ? 660 : 940;
          f.setValueAtTime(from, t0);
          f.linearRampToValueAtTime(to, t0 + .05);
          s.hi = !s.hi;
          s.nextAt = t0 + .55;
        } else {
          const [up, down] = SWEEP[eff];
          const dur = s.rising ? up : down;
          f.setValueAtTime(s.rising ? LO : HI, t0);
          f.linearRampToValueAtTime(s.rising ? HI : LO, t0 + dur);
          s.rising = !s.rising;
          s.nextAt = t0 + dur;
        }
      }
    }, 50);
  }

  function quack() {
    if (muted()) return;
    const v = chain(), t = audio.currentTime, f = v.pitch;
    v.out.gain.setValueAtTime(0, t);
    v.out.gain.linearRampToValueAtTime(.16, t + .02);
    f.setValueAtTime(430, t);
    f.exponentialRampToValueAtTime(1150, t + .09);
    f.exponentialRampToValueAtTime(470, t + .3);
    v.out.gain.setTargetAtTime(0, t + .27, .03);
    v.stop(t + .5);
    setTimeout(v.dispose, 900);
  }

  const held = {};
  function signal(kind, on) {
    if (!on) { held[kind]?.(); delete held[kind]; return; }
    if (held[kind] || muted()) return;
    const a = ctx(), t = a.currentTime;
    let out, stop, dispose;
    if (kind === 'bass') {
      const nodes = [], srcs = [];
      out = a.createGain(); out.gain.value = 0;
      out.gain.setTargetAtTime(.24, t, .02);
      const low = a.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 680; low.Q.value = .9;
      const sat = a.createWaveShaper();
      sat.curve = Float32Array.from({ length: 1024 }, (_, i) => Math.tanh(2 * (i / 511.5 - 1)));
      low.connect(sat).connect(out).connect(a.destination);
      for (const [type, f, detune] of [['sawtooth', 146, -5], ['sawtooth', 185, 6], ['sine', 73, 0]]) {
        const o = a.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = detune;
        o.connect(low); o.start(); srcs.push(o);
      }
      nodes.push(out, low, sat);
      stop = at => srcs.forEach(s => s.stop(at));
      dispose = () => nodes.forEach(n => n.disconnect());
    } else {
      const v = chain();
      out = v.out;
      v.pitch.setValueAtTime(1500, t);
      const lfo = a.createOscillator(), depth = a.createGain();
      lfo.frequency.value = 11; depth.gain.value = 520;
      lfo.connect(depth).connect(v.pitch);
      lfo.start();
      out.gain.setTargetAtTime(.12, t, .03);
      stop = at => { v.stop(at); lfo.stop(at); };
      dispose = () => { v.dispose(); depth.disconnect(); };
    }
    held[kind] = () => {
      const at = a.currentTime;
      out.gain.cancelScheduledValues(at);
      out.gain.setTargetAtTime(0, at, .035);
      stop(at + .25);
      setTimeout(dispose, 600);
    };
  }

  const svg = p => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const ICON = {
    light: svg('<path d="M7 18v-5a5 5 0 0 1 10 0v5M4 18h16v3H4zM12 2v3M3 7l2 2m16-2-2 2"/>'),
    quack: svg('<path d="M4 10v4h3l5 4V6L7 10zM16 12h5"/>'),
    bass: svg('<path d="M3 12h2l2-6 4 12 4-12 2 6h4"/>'),
    high: svg('<path d="M3 12h2l1-5 2 10 2-10 2 10 2-10 2 10 2-10 1 5h2"/>'),
    siren: svg('<path d="M3 9v6h4l6 5V4L7 9zM16 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>')
  };

  function ui() {
    const css = document.createElement('style');
    css.textContent = `
      .tdApply{min-height:44px;border:0!important;border-radius:12px;background:#c7ff36!important;color:#101507!important;font:800 14px system-ui,sans-serif;cursor:pointer}
      .tdApply[hidden]{display:none}
      .tdItem[aria-pressed=true]{border-color:#c7ff36!important;color:#c7ff36}
      .tdApply{padding:0 20px;margin-left:8px}
      #tdDuty{position:fixed;left:50%;top:calc(10px + env(safe-area-inset-top));transform:translateX(-50%);z-index:2000;display:flex;gap:6px;padding:6px;border-radius:18px;background:#0b0e14d9;border:1px solid #ffffff1f;backdrop-filter:blur(10px)}
      #tdDuty[hidden]{display:none}
      #tdDuty button{position:relative;width:62px;height:58px;display:grid;place-content:center;justify-items:center;gap:3px;border:0;border-radius:13px;background:#ffffff0f;color:#eef1f6;cursor:pointer;touch-action:none;user-select:none}
      #tdDuty span{font:800 10px/1 inherit;letter-spacing:.02em}
      #tdDuty kbd{position:absolute;top:3px;right:5px;font:700 9px inherit;opacity:.5}
      #tdDuty button[aria-pressed=true]{background:#c7ff36;color:#101507}
      @media(max-width:520px){#tdDuty button{width:52px}#tdDuty kbd{display:none}}`;
    document.head.append(css);

    const duty = document.createElement('div');
    duty.id = 'tdDuty'; duty.hidden = true;
    duty.style.fontFamily = getComputedStyle(document.body).fontFamily;
    duty.innerHTML = [['light', 'Маячки', ';'], ['siren', 'Сирена', "'"], ['quack', 'Кряк', '/'], ['bass', 'BASS', ','], ['high', 'HIGH', '.']]
      .map(([i, t, k]) => `<button type="button" data-a="${i}">${ICON[i]}<span>${t}</span><kbd>${k}</kbd></button>`).join('');
    const [lightBtn, sirenBtn, quackBtn, bassBtn, highBtn] = duty.children;
    const press = (kind, btn, on) => { signal(kind, on); btn.setAttribute('aria-pressed', !!held[kind]); };
    for (const [kind, btn] of [['bass', bassBtn], ['high', highBtn]]) {
      btn.onpointerdown = e => { btn.setPointerCapture(e.pointerId); press(kind, btn, true); };
      btn.onpointerup = btn.onpointercancel = btn.onlostpointercapture = () => press(kind, btn, false);
    }
    quackBtn.onclick = () => { quack(); quackBtn.blur(); };
    addEventListener('keyup', e => {
      if (e.code === 'Comma') press('bass', bassBtn, false);
      if (e.code === 'Period') press('high', highBtn, false);
    }, true);
    addEventListener('blur', () => { press('bass', bassBtn, false); press('high', highBtn, false); });
    document.body.append(duty);
    const note = document.createElement('div');
    note.style.cssText = 'position:fixed;left:12px;bottom:56px;z-index:2147483647;max-width:80vw;padding:8px 14px;border-radius:10px;background:#0b0e14ee;border:1px solid #c7ff36;color:#eef1f6;font:700 13px system-ui;pointer-events:none';
    let last = status, hideAt = 0;
    setInterval(() => {
      if (status !== last) { last = status; if (status.startsWith('Ошибка')) hideAt = Date.now() + 8000; }
      const dlg = document.querySelector('dialog[open]'), host = dlg || document.body;
      if (Date.now() > hideAt) return note.remove();
      note.textContent = 'Garage: ' + last;
      if (note.parentNode !== host) host.append(note);
    }, 300);
    const paint = () => { lightBtn.setAttribute('aria-pressed', cfg.beacons); sirenBtn.setAttribute('aria-pressed', !!siren); sirenBtn.querySelector('span').textContent = MODES[mode] || 'Сирена'; };
    const lights = () => { cfg.beacons = !cfg.beacons; save(); paint(); };
    const horn = () => { setSiren((mode + 1) % MODES.length); paint(); };
    lightBtn.onclick = () => { lights(); lightBtn.blur(); };
    sirenBtn.onclick = () => { horn(); sirenBtn.blur(); };

    const ACT = { Semicolon: 'light', Quote: 'siren', Slash: 'quack', Comma: 'bass', Period: 'high' };
    addEventListener('keydown', e => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t instanceof HTMLElement && (/INPUT|SELECT|TEXTAREA/.test(t.tagName) || t.isContentEditable)) return;
      if (duty.hidden || document.querySelector('dialog[open]')) return;
      const act = ACT[e.code];
      if (!act) return;
      e.preventDefault();
      if (act === 'light') lights();
      else if (act === 'siren') horn();
      else if (act === 'quack') quack();
      else press(act, act === 'bass' ? bassBtn : highBtn, true);
    }, true);

    setInterval(() => {
      const hud = document.getElementById('hud');
      const driving = !!hud && !hud.hidden;
      duty.hidden = !(driving && skin && skin.id !== 'cola' && !isTransit(skin.id));
      if (duty.hidden || document.hidden || muted()) { setSiren(0); press('bass', bassBtn, false); press('high', highBtn, false); }
      paint();
    }, 300);
  }
  document.readyState === 'loading' ? addEventListener('DOMContentLoaded', ui) : ui();
})();
