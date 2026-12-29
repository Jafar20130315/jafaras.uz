// ==UserScript==
// @name         Tashkent Drive · Garage
// @description  Ездите на любом служебном машине на игре tashkentdrive.com
// @namespace    td-mod
// @version      1.3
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
  const cfg = Object.assign({ car: '', zoom: 1, beacons: true, hidden: false, vol: 1, min: false, pos: null, chipPos: null, off: false }, json(KEY, {}));
  cfg.vol = Math.max(.3, Math.min(2, +cfg.vol || 1));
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
    const report = [`v1.3 car=${cfg.car} off=${!!cfg.off} home=${onHome()} view=${!!view} hero=${hero ? tag(hero) : 'нет'} status=${status}`,
      `окно ${innerWidth}x${innerHeight}`, ...items].join('\n');
    (navigator.clipboard ? navigator.clipboard.writeText(report) : Promise.reject())
      .then(() => alert('Отчёт скопирован. Вставьте его в чат.'), () => prompt('Скопируйте отчёт:', report));
  });

  const MODES = ['', 'WAIL-1', 'WAIL-2', 'YELP', 'HI-LO', 'PHSR', 'WA.WA'];
  const TONES = {
    1: { up: 2.35, down: 1.85, lo: 520, hi: 1480 },
    2: { up: 1.05, down: .85, lo: 560, hi: 1400 },
    3: { up: .17, down: .145, lo: 520, hi: 1480 },
    5: { up: .06, down: .05, lo: 700, hi: 1250 }
  };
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
    for (const [delayTime, pan] of [[.009, -.55], [.014, .55]]) {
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
    s.out.gain.setTargetAtTime(.14 * cfg.vol, audio.currentTime, .05);
    s.timer = setInterval(() => {
      const speed = Math.abs(prev?.speed || 0);
      if (s.speed - speed > .35 && speed > 4) s.urgent = 30;
      s.speed = speed;
      const eff = (mode === 1 || mode === 2) && s.urgent-- > 0 ? 3 : mode;
      const t = audio.currentTime, f = s.pitch;
      if (s.dirty || eff !== s.schedMode) {
        const cur = f.value;
        f.cancelScheduledValues(t);
        f.setValueAtTime(cur, t);
        s.schedMode = eff;
        s.dirty = false;
        if (eff === 4) {
          s.hi = false;
          f.linearRampToValueAtTime(460, t + .06);
          s.nextAt = t + .06;
        } else if (eff === 6) {
          f.linearRampToValueAtTime(950, t + .06);
          s.nextAt = t + .06;
        } else {
          const p = TONES[eff];
          s.rising = cur < (p.lo + p.hi) / 2;
          f.linearRampToValueAtTime(s.rising ? p.lo : p.hi, t + .07);
          s.nextAt = t + .07;
        }
      }
      const horizon = t + .6;
      while (s.nextAt < horizon) {
        const t0 = Math.max(s.nextAt, t);
        if (eff === 4) {
          const from = s.hi ? 620 : 460, to = s.hi ? 460 : 620;
          f.setValueAtTime(from, t0);
          f.linearRampToValueAtTime(to, t0 + .05);
          s.hi = !s.hi;
          s.nextAt = t0 + .5;
        } else if (eff === 6) {
          f.setValueAtTime(950, t0);
          f.linearRampToValueAtTime(480, t0 + .22);
          f.setValueAtTime(480, t0 + .3);
          f.linearRampToValueAtTime(950, t0 + .56);
          s.nextAt = t0 + .64;
        } else {
          const p = TONES[eff], dur = s.rising ? p.up : p.down;
          f.setValueAtTime(s.rising ? p.lo : p.hi, t0);
          f.linearRampToValueAtTime(s.rising ? p.hi : p.lo, t0 + dur);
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
    v.out.gain.linearRampToValueAtTime(.16 * cfg.vol, t + .02);
    f.setValueAtTime(430, t);
    f.exponentialRampToValueAtTime(1150, t + .09);
    f.exponentialRampToValueAtTime(470, t + .3);
    v.out.gain.setTargetAtTime(0, t + .27, .03);
    v.stop(t + .5);
    setTimeout(v.dispose, 900);
  }

  function airHorn(spec, level, breathFreq, breathLevel, lpFreq) {
    const a = ctx(), t = a.currentTime, nodes = [], srcs = [];
    const out = a.createGain();
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(level * 1.3, t + .035);
    out.gain.setTargetAtTime(level, t + .035, .06);
    const sat = a.createWaveShaper();
    sat.curve = Float32Array.from({ length: 1024 }, (_, i) => Math.tanh(2.2 * (i / 511.5 - 1)));
    sat.oversample = '2x';
    const lp = a.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = lpFreq; lp.Q.value = .7;
    sat.connect(lp).connect(out).connect(a.destination);
    const wob = a.createOscillator(); wob.frequency.value = 5.3;
    const wobDepth = a.createGain(); wobDepth.gain.value = 2.5;
    wob.connect(wobDepth); wob.start(); srcs.push(wob);
    for (const [type, f, detune, g] of spec) {
      const o = a.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = detune;
      const gn = a.createGain(); gn.gain.value = g;
      wobDepth.connect(o.frequency);
      o.connect(gn).connect(sat); o.start(); srcs.push(o);
      nodes.push(gn);
    }
    const buf = a.createBuffer(1, a.sampleRate, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = a.createBufferSource(); noise.buffer = buf; noise.loop = true;
    const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = breathFreq; bp.Q.value = .8;
    const ng = a.createGain(); ng.gain.value = breathLevel;
    noise.connect(bp).connect(ng).connect(sat); noise.start(); srcs.push(noise);
    nodes.push(out, sat, lp, wob, wobDepth, noise, bp, ng);
    return () => {
      const at = a.currentTime;
      out.gain.cancelScheduledValues(at);
      out.gain.setTargetAtTime(0, at, .04);
      srcs.forEach(s => s.stop(at + .3));
      setTimeout(() => nodes.forEach(n => n.disconnect()), 700);
    };
  }

  const held = {};
  function signal(kind, on) {
    if (!on) { held[kind]?.(); delete held[kind]; return; }
    if (held[kind] || muted()) return;
    held[kind] = kind === 'bass'
      ? airHorn([['sawtooth', 146, -5, .5], ['sawtooth', 185, 6, .45], ['sine', 73, 0, .6]], .26, 500, .05, 900)
      : airHorn([['sawtooth', 740, -4, .4], ['sawtooth', 932, 5, .35], ['square', 370, 0, .25]], .16, 1800, .035, 3400);
  }

  const svg = p => `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const ICON = {
    light: svg('<path d="M7 18v-5a5 5 0 0 1 10 0v5M4 18h16v3H4zM12 2v3M3 7l2 2m16-2-2 2"/>'),
    quack: svg('<path d="M4 10v4h3l5 4V6L7 10zM16 12h5"/>'),
    high: svg('<path d="M4 9v6h4l5 4V5L8 9zM16 10a3 3 0 0 1 0 4"/>'),
    bass: svg('<path d="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M18.5 7a7 7 0 0 1 0 10"/>'),
    volp: svg('<path d="M4 9v6h4l5 4V5L8 9zM17 9v6M14 12h6"/>'),
    volm: svg('<path d="M4 9v6h4l5 4V5L8 9zM14 12h6"/>'),
    wail1: svg('<path d="M2 12c3-9 6-9 9 0s6 9 9 0"/>'),
    wail2: svg('<path d="M2 12c2-7 4-7 6 0s4 7 6 0 4-7 6 0"/>'),
    yelp: svg('<path d="M2 12l2-6 3 12 3-12 3 12 3-12 3 12 2-6"/>'),
    hilo: svg('<path d="M2 16V8h5v8h5V8h5v8h5"/>'),
    phsr: svg('<path d="M2 12l1.5-5 2 10 2-10 2 10 2-10 2 10 2-10 2 10 1.5-5"/>'),
    wawa: svg('<path d="M2 8c1 8 3 8 4 0 1-5 2-5 3 0 1 8 3 8 4 0 1-5 2-5 3 0"/>'),
    stop: svg('<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>'),
    power: svg('<path d="M12 3v8M6.3 6.3a8 8 0 1 0 11.4 0"/>'),
    auto: svg('<path d="M20 12a8 8 0 1 1-2.34-5.66M20 3v4h-4"/>'),
    hide: svg('<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><path d="M1 1l22 22"/>')
  };

  function ui() {
    const css = document.createElement('style');
    css.textContent = `
      .tdApply{min-height:44px;border:0!important;border-radius:12px;background:#c7ff36!important;color:#101507!important;font:800 14px system-ui,sans-serif;cursor:pointer}
      .tdApply[hidden]{display:none}
      .tdItem[aria-pressed=true]{border-color:#c7ff36!important;color:#c7ff36}
      .tdApply{padding:0 20px;margin-left:8px}
      #tdDuty{position:fixed;right:12px;top:calc(12px + env(safe-area-inset-top));z-index:2000;display:grid;grid-template-columns:repeat(3,60px);gap:6px;padding:9px;border-radius:20px;background:#0c0e12f0;border:1px solid #ffffff24;box-shadow:0 10px 30px #0009;backdrop-filter:blur(10px)}
      #tdDuty[hidden]{display:none}
      #tdDuty .tdScreen{grid-column:1/-1;display:flex;justify-content:space-between;align-items:center;gap:8px;padding:5px 9px;border-radius:9px;background:#141a10;border:1px solid #c7ff3633;color:#c7ff36;font-family:ui-monospace,Menlo,Consolas,monospace;font-weight:700;font-size:10px;line-height:1.2;letter-spacing:.04em;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none}
      #tdDuty .tdScreen:active{cursor:grabbing}
      #tdDuty .tdScreen button{width:26px;height:26px;flex:none;background:transparent;color:#c7ff36;border-radius:8px}
      #tdDuty .tdScreen button svg{width:15px;height:15px}
      #tdDuty .tdScreen button:active{transform:none;background:#c7ff3626}
      #tdDuty button{position:relative;height:50px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;border:0;border-radius:11px;background:#eef0f3;color:#14171c;cursor:pointer;touch-action:none;user-select:none;font-family:inherit;font-weight:800;font-size:9px;line-height:1;letter-spacing:.02em;padding:0}
      #tdDuty button svg{width:19px;height:19px}
      #tdDuty button[data-a="stop"] svg,#tdDuty button[data-a="power"] svg{color:#d21f2f}
      #tdDuty kbd{position:absolute;top:3px;right:5px;font-family:inherit;font-weight:700;font-size:8px;line-height:1;opacity:.45}
      #tdDuty button[aria-pressed=true]{background:#c7ff36;color:#101507}
      #tdDuty button[data-a="stop"][aria-pressed=true]{background:#d21f2f;color:#fff}
      #tdDuty button[data-a="stop"][aria-pressed=true] svg{color:#fff}
      #tdDuty button:active{transform:translateY(1px)}
      #tdDuty.min{grid-template-columns:44px;padding:6px;border-radius:50%}
      #tdDuty.min>*:not([data-a="power"]){display:none}
      #tdDuty.min [data-a="power"]{width:44px;height:44px;border-radius:50%;cursor:grab}
      #tdChip{position:fixed;right:12px;top:calc(12px + env(safe-area-inset-top));z-index:2000;width:42px;height:42px;display:flex;align-items:center;justify-content:center;border:1px solid #c7ff3655;border-radius:50%;background:#0c0e12cc;color:#c7ff36;cursor:grab;touch-action:none;user-select:none;-webkit-user-select:none;box-shadow:0 6px 18px #0008;backdrop-filter:blur(8px);opacity:.78;padding:0}
      #tdChip[hidden]{display:none}
      #tdChip svg{width:20px;height:20px}
      #tdChip:active{opacity:1;cursor:grabbing}
      @media(max-width:520px){#tdDuty{grid-template-columns:repeat(3,52px);right:8px}#tdDuty button{height:46px}#tdDuty kbd{display:none}}`;
    document.head.append(css);

    const duty = document.createElement('div');
    duty.id = 'tdDuty'; duty.hidden = true;
    duty.classList.toggle('min', !!cfg.min);
    duty.style.fontFamily = getComputedStyle(document.body).fontFamily;
    const BTN = [
      ['high', 'HIGH', '.'], ['vol+', 'VOL+', '='], ['bass', 'BASS', ','],
      ['m5', 'PHSR', ''], ['vol-', 'VOL−', '-'], ['m6', 'WA.WA', ''],
      ['m3', 'YELP', ''], ['stop', 'STOP', '`'], ['m4', 'HI-LO', ''],
      ['m1', 'WAIL-1', ''], ['power', '', ''], ['m2', 'WAIL-2', ''],
      ['lights', 'Маячки', ';'], ['quack', 'Кряк', '/'], ['auto', 'AUTO', "'"]
    ];
    const screen = document.createElement('div');
    screen.className = 'tdScreen';
    const scrMode = document.createElement('span'), scrVol = document.createElement('span');
    const hideBtn = document.createElement('button');
    hideBtn.type = 'button';
    hideBtn.title = 'Скрыть панель (\\)';
    hideBtn.setAttribute('aria-label', 'Скрыть панель');
    hideBtn.innerHTML = ICON.hide;
    screen.append(scrMode, scrVol, hideBtn);
    duty.append(screen);
    const btnMap = new Map();
    for (const [a, label, k] of BTN) {
      const b = document.createElement('button');
      b.type = 'button'; b.dataset.a = a;
      b.setAttribute('aria-pressed', 'false');
      b.innerHTML = ICON[a[0] === 'm' ? { m1: 'wail1', m2: 'wail2', m3: 'yelp', m4: 'hilo', m5: 'phsr', m6: 'wawa' }[a] : a === 'vol+' ? 'volp' : a === 'vol-' ? 'volm' : a === 'lights' ? 'light' : a]
        + (label ? `<span>${label}</span>` : '') + (k ? `<kbd>${k}</kbd>` : '');
      duty.append(b);
      btnMap.set(a, b);
    }
    const bassBtn = btnMap.get('bass'), highBtn = btnMap.get('high');
    const press = (kind, on) => { signal(kind, on); btnMap.get(kind).setAttribute('aria-pressed', !!held[kind]); };
    for (const kind of ['bass', 'high']) {
      const btn = btnMap.get(kind);
      btn.onpointerdown = e => { btn.setPointerCapture(e.pointerId); press(kind, true); };
      btn.onpointerup = btn.onpointercancel = btn.onlostpointercapture = () => press(kind, false);
    }
    addEventListener('keyup', e => {
      if (e.code === 'Comma') press('bass', false);
      if (e.code === 'Period') press('high', false);
    }, true);
    addEventListener('blur', () => { press('bass', false); press('high', false); });
    document.body.append(duty);

    const chip = document.createElement('button');
    chip.id = 'tdChip'; chip.type = 'button'; chip.hidden = true;
    chip.title = 'Показать пульт (\\)';
    chip.setAttribute('aria-label', 'Показать пульт сирены');
    chip.innerHTML = ICON.light;
    document.body.append(chip);

    const setPos = (el, key, x, y) => {
      x = Math.max(4, Math.min(innerWidth - el.offsetWidth - 4, x));
      y = Math.max(4, Math.min(innerHeight - el.offsetHeight - 4, y));
      el.style.left = x + 'px'; el.style.top = y + 'px';
      el.style.right = 'auto'; el.style.bottom = 'auto';
      cfg[key] = { x: Math.round(x), y: Math.round(y) };
    };
    const applyPos = (el, key) => {
      const p = cfg[key];
      if (!p || !isFinite(p.x) || !isFinite(p.y)) return;
      if (el.offsetWidth) setPos(el, key, p.x, p.y);
      else { el.style.left = p.x + 'px'; el.style.top = p.y + 'px'; el.style.right = 'auto'; el.style.bottom = 'auto'; }
    };
    function makeDrag(el, handle, key, opt = {}) {
      let st = null, moved = false;
      handle.addEventListener('pointerdown', e => {
        moved = false;
        if (st || (opt.when && !opt.when())) return;
        if (opt.skip && e.target.closest('button')) return;
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        const r = el.getBoundingClientRect();
        st = { id: e.pointerId, sx: e.clientX, sy: e.clientY, ox: r.left, oy: r.top };
        try { handle.setPointerCapture(e.pointerId); } catch {}
      });
      handle.addEventListener('pointermove', e => {
        if (!st || e.pointerId !== st.id) return;
        const dx = e.clientX - st.sx, dy = e.clientY - st.sy;
        if (!moved && Math.hypot(dx, dy) < 6) return;
        moved = true;
        setPos(el, key, st.ox + dx, st.oy + dy);
        e.preventDefault();
      });
      const end = e => {
        if (!st || e.pointerId !== st.id) return;
        st = null;
        if (moved) save();
      };
      handle.addEventListener('pointerup', end);
      handle.addEventListener('pointercancel', end);
      handle.addEventListener('lostpointercapture', end);
      return () => moved;
    }
    makeDrag(duty, screen, 'pos', { skip: true });
    const powerMoved = makeDrag(duty, btnMap.get('power'), 'pos', { when: () => cfg.min });
    const chipMoved = makeDrag(chip, chip, 'chipPos');
    hideBtn.onclick = e => { e.stopPropagation(); cfg.off = true; save(); sync(); };
    chip.onclick = () => { if (chipMoved()) return; cfg.off = false; save(); sync(); chip.blur(); };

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

    const paint = () => {
      scrMode.textContent = MODES[mode] || 'OFF';
      scrVol.textContent = 'VOL ' + Math.round(cfg.vol * 100) + '%';
      for (const [a, b] of btnMap) {
        const on = a === 'lights' ? cfg.beacons
          : a === 'stop' ? !!siren
          : a === 'high' || a === 'bass' ? !!held[a]
          : a[0] === 'm' ? mode === +a.slice(1) : false;
        b.setAttribute('aria-pressed', on);
      }
    };
    const volume = d => {
      cfg.vol = Math.max(.3, Math.min(2, Math.round((cfg.vol + d) * 100) / 100));
      save();
      if (siren) siren.out.gain.setTargetAtTime(.14 * cfg.vol, audio.currentTime, .05);
    };
    const act = a => {
      if (a === 'lights') { cfg.beacons = !cfg.beacons; save(); }
      else if (a === 'quack') quack();
      else if (a === 'stop') setSiren(0);
      else if (a === 'auto') setSiren((mode + 1) % MODES.length);
      else if (a === 'power') { cfg.min = !cfg.min; save(); duty.classList.toggle('min', cfg.min); applyPos(duty, 'pos'); }
      else if (a === 'vol+') volume(.15);
      else if (a === 'vol-') volume(-.15);
      else if (a[0] === 'm') { const m = +a.slice(1); setSiren(mode === m ? 0 : m); }
      paint();
    };
    for (const [a, b] of btnMap) {
      if (a === 'bass' || a === 'high') continue;
      b.onclick = () => { if (a === 'power' && powerMoved()) return; act(a); b.blur(); };
    }

    const sync = () => {
      const hud = document.getElementById('hud');
      const driving = !!hud && !hud.hidden;
      const active = driving && skin && skin.id !== 'cola' && !isTransit(skin.id);
      duty.hidden = !active || !!cfg.off;
      chip.hidden = !active || !cfg.off;
      if (duty.hidden || document.hidden || muted()) { setSiren(0); press('bass', false); press('high', false); }
      if (!duty.hidden) applyPos(duty, 'pos');
      if (!chip.hidden) applyPos(chip, 'chipPos');
      paint();
    };

    const ACT = { Semicolon: 'lights', Quote: 'auto', Slash: 'quack', Backquote: 'stop', Minus: 'vol-', Equal: 'vol+' };
    addEventListener('keydown', e => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (t instanceof HTMLElement && (/INPUT|SELECT|TEXTAREA/.test(t.tagName) || t.isContentEditable)) return;
      if (document.querySelector('dialog[open]')) return;
      if (e.code === 'Backslash') {
        if (!duty.hidden || !chip.hidden) { e.preventDefault(); cfg.off = !cfg.off; save(); sync(); }
        return;
      }
      if (duty.hidden) return;
      if (e.code === 'Comma' || e.code === 'Period') {
        e.preventDefault();
        press(e.code === 'Comma' ? 'bass' : 'high', true);
        return;
      }
      const a = ACT[e.code];
      if (!a) return;
      e.preventDefault();
      act(a);
    }, true);

    addEventListener('resize', () => {
      if (!duty.hidden) applyPos(duty, 'pos');
      if (!chip.hidden) applyPos(chip, 'chipPos');
    });
    applyPos(duty, 'pos'); applyPos(chip, 'chipPos');
    sync();
    setInterval(sync, 300);
  }
  document.readyState === 'loading' ? addEventListener('DOMContentLoaded', ui) : ui();
})();
