/*
 * 道具与氮气强化系统（原创）
 * 在赛道可行驶区域自动采样布置道具盒；支持氮气槽、护盾、涡轮
 * 基于 HexGL (MIT) 改造新增
 */
(function(global) {
  var bkcore = global.bkcore = global.bkcore || {};
  bkcore.hexgl = bkcore.hexgl || {};

  var TYPES = {
    nitro:  { color: 0x00d9ff, label: '氮气瓶' },
    shield: { color: 0x55ff88, label: '护盾' },
    turbo:  { color: 0xff7a2b, label: '涡轮' }
  };

  var state = {
    scene: null,
    shipControls: null,
    items: [],
    nitro: 100,
    nitroMax: 100,
    nitroHeld: false,
    heldItem: null,
    turboTimer: 0,
    shieldTimer: 0,
    lastTime: 0,
    hud: null,
    active: true
  };

  function secondsNow() { return Date.now() / 1000; }

  function makeHUD() {
    var d = document.createElement('div');
    d.id = 'nitro-hud';
    d.innerHTML = '<div class="nitro-label">氮气 <span id="nitro-pct">100%</span></div>' +
                  '<div class="nitro-track"><div id="nitro-fill"></div></div>' +
                  '<div class="item-label">道具：<span id="item-name">无</span></div>';
    document.body.appendChild(d);
    return d;
  }

  function sampleRoad(spawn, collisionMap, heightMap, pixelRatio, heightScale, heightBias) {
    var pts = [];
    var W = collisionMap.pixels.width;
    var H = collisionMap.pixels.height;
    var rad = 7; // 要求周围 7 像素都是道路，确保位于赛道中心区
    for (var py = 24; py < H - 24; py += 34) {
      for (var px = 24; px < W - 24; px += 34) {
        var c = collisionMap.getPixel(px, py);
        if (c.r < 250) continue;
        var ok = true;
        for (var dy = -rad; dy <= rad && ok; dy += 7) {
          for (var dx = -rad; dx <= rad; dx += 7) {
            if (collisionMap.getPixel(px + dx, py + dy).r < 250) { ok = false; break; }
          }
        }
        if (!ok) continue;
        var wx = (px - W / 2) / pixelRatio;
        var wz = (py - H / 2) / pixelRatio;
        if (Math.hypot(wx - spawn.x, wz - spawn.z) < 120) continue;
        var h = heightMap.getPixelFBilinear(px, py) / heightScale + heightBias;
        if (h > 1600) continue;
        // 与已有点保持间距，均匀铺开
        var tooClose = false;
        for (var k = 0; k < pts.length; k++) {
          var ddx = pts[k].x - wx, ddz = pts[k].z - wz;
          if (ddx * ddx + ddz * ddz < 260 * 260) { tooClose = true; break; }
        }
        if (tooClose) continue;
        pts.push({ x: wx, y: h, z: wz });
      }
    }
    // 打散后取前 20 个，避免集中在同一段
    pts.sort(function(a, b) { return ((Math.sin(a.x * 0.013 + a.z * 0.017) + 1) % 1) - ((Math.sin(b.x * 0.013 + b.z * 0.017) + 1) % 1); });
    return pts.slice(0, 20);
  }

  global.HexGLItems = {
    init: function(ctx) {
      this.reset();
      state.scene = ctx.scene;
      state.shipControls = ctx.shipControls;
      state.hud = makeHUD();
      state.lastTime = secondsNow();
      state.active = true;

      var collisionMap = ctx.shipControls.collisionMap;
      var heightMap = ctx.shipControls.heightMap;
      var pr = ctx.shipControls.collisionPixelRatio;
      var pts = sampleRoad(ctx.spawn, collisionMap, heightMap, pr,
                           ctx.shipControls.heightScale, ctx.shipControls.heightBias);

      var types = ['nitro', 'shield', 'turbo'];
      var geo = new THREE.CubeGeometry(1.6, 1.6, 1.6);
      for (var i = 0; i < pts.length; i++) {
        var type = types[i % 3];
        var mat = new THREE.MeshBasicMaterial({ color: TYPES[type].color, transparent: true, opacity: 0.85 });
        var mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(pts[i].x, pts[i].y + 0.9, pts[i].z);
        state.scene.add(mesh);
        state.items.push({ mesh: mesh, type: type, x: pts[i].x, y: pts[i].y, z: pts[i].z, cooldown: 0, phase: i * 0.7 });
      }
      this.syncUI();
    },

    resetState: function() {
      state.nitro = 100;
      state.nitroHeld = false;
      state.heldItem = null;
      state.turboTimer = 0;
      state.shieldTimer = 0;
      for (var i = 0; i < state.items.length; i++) state.items[i].cooldown = 0;
      if (state.shipControls) state.shipControls.shield = state.shipControls.maxShield;
      this.syncUI();
    },

    reset: function() {
      state.nitro = 100;
      state.nitroHeld = false;
      state.heldItem = null;
      state.turboTimer = 0;
      state.shieldTimer = 0;
      for (var i = 0; i < state.items.length; i++) {
        if (state.items[i].mesh && state.items[i].mesh.parent) state.items[i].mesh.parent.remove(state.items[i].mesh);
      }
      state.items = [];
      if (state.hud && state.hud.parentNode) state.hud.parentNode.removeChild(state.hud);
      state.hud = null;
    },

    setNitroHeld: function(on) { state.nitroHeld = !!on; },

    useItem: function() {
      if (!state.active || !state.heldItem || !state.shipControls) return false;
      var sc = state.shipControls;
      var type = state.heldItem;
      state.heldItem = null;
      if (type === 'nitro') {
        state.nitro = Math.min(state.nitroMax, state.nitro + 45);
      } else if (type === 'shield') {
        sc.shield = sc.maxShield;
        state.shieldTimer = 4.0;
      } else if (type === 'turbo') {
        state.turboTimer = 2.5;
        bkcore.Audio.play('boost');
      }
      this.syncUI();
      return true;
    },

    syncUI: function() {
      var pct = Math.round(state.nitro);
      if (state.hud) {
        document.getElementById('nitro-pct').innerHTML = pct + '%';
        document.getElementById('nitro-fill').style.width = pct + '%';
        document.getElementById('item-name').innerHTML = state.heldItem ? TYPES[state.heldItem].label : '无';
      }
      if (global.TouchUI) global.TouchUI.setStatus(pct, state.heldItem ? TYPES[state.heldItem].label : '无');
    },

    update: function() {
      if (!state.active || !state.shipControls) return;
      var now = secondsNow();
      var dt = Math.min(0.1, now - state.lastTime);
      state.lastTime = now;
      var sc = state.shipControls;

      // 氮气消耗与回充
      var usingNitro = (state.nitroHeld || sc.key.nitro) && state.nitro > 1 && sc.active && !sc.destroyed;
      if (usingNitro) {
        state.nitro = Math.max(0, state.nitro - 34 * dt);
        sc.boost = Math.max(sc.boost, sc.boosterSpeed * 0.55);
      } else {
        state.nitro = Math.min(state.nitroMax, state.nitro + 5.5 * dt);
      }

      // 涡轮与护盾计时
      if (state.turboTimer > 0) {
        state.turboTimer -= dt;
        sc.boost = Math.max(sc.boost, sc.boosterSpeed * 0.85);
      }
      if (state.shieldTimer > 0) {
        state.shieldTimer -= dt;
        sc.shield = sc.maxShield;
      }
      sc.shieldInvuln = state.shieldTimer;

      // 道具盒旋转、浮动与拾取
      var pos = sc.dummy.position;
      for (var i = 0; i < state.items.length; i++) {
        var it = state.items[i];
        if (it.cooldown > 0) {
          it.cooldown -= dt;
          it.mesh.visible = false;
          continue;
        }
        it.mesh.visible = true;
        it.mesh.rotation.x += dt * 1.1;
        it.mesh.rotation.y += dt * 1.6;
        it.mesh.position.y = it.y + 0.9 + Math.sin(now * 2 + it.phase) * 0.25;
        var dx = pos.x - it.x, dy = pos.y - (it.y + 0.9), dz = pos.z - it.z;
        if (dx * dx + dy * dy + dz * dz < 9) {
          state.heldItem = it.type;
          it.cooldown = 9.0;
          it.mesh.visible = false;
          bkcore.Audio.play('boost');
          this.syncUI();
        }
      }
      this.syncUI();
    }
  };

  // 键盘快捷键：空格/Shift 氮气，F 使用道具
  var origKeyDown = null;
  document.addEventListener('DOMContentLoaded', function() {
    setTimeout(function() {
      if (!bkcore.hexgl.ShipControls) return;
      var proto = bkcore.hexgl.ShipControls.prototype;
      // 通过原型修饰追加按键处理，不改动原速度/转向参数
      var origControl = proto.control;
      proto.control = function(mesh) {
        origControl.call(this, mesh);
        var self = this;
        this.key.nitro = false;
        function down(e) {
          if (e.keyCode === 32 || e.keyCode === 16) self.key.nitro = true;
          if (e.keyCode === 70 && global.HexGLItems) global.HexGLItems.useItem();
        }
        function up(e) {
          if (e.keyCode === 32 || e.keyCode === 16) self.key.nitro = false;
        }
        document.addEventListener('keydown', down, false);
        document.addEventListener('keyup', up, false);
      };
    }, 0);
  });
})(window);
