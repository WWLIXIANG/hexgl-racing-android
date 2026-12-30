/*
 * 第二条赛道：霓虹峡谷（程序化闭环赛道，原创）
 * 运行时生成 collision / height / analyser 三张图与 3D 赛道网格
 * 基于 HexGL (MIT) 改造新增
 */
(function(global) {
  var bkcore = global.bkcore = global.bkcore || {};
  bkcore.hexgl = bkcore.hexgl || {};
  bkcore.hexgl.tracks = bkcore.hexgl.tracks || {};

  var SIZE = 2048;
  var PR = SIZE / 6000.0;
  var ROAD_HALF = 36;      // 道路半宽（世界单位）
  var HEIGHT_SCALE = 10.0;
  var HEIGHT_BIAS = 1.5;
  var SEGMENTS = 480;

  function buildPath() {
    var raw = [];
    for (var i = 0; i < SEGMENTS; i++) {
      var t = i / SEGMENTS * Math.PI * 2;
      raw.push({
        x: 2050 * Math.cos(t) + 420 * Math.cos(3 * t) + 180 * Math.sin(2 * t),
        z: 1850 * Math.sin(t) + 330 * Math.sin(2 * t) - 240 * Math.cos(3 * t) + 240,
        y: 200 + 30 * Math.sin(2 * t) + 18 * Math.cos(3 * t)
      });
    }
    // 旋转整条路径，使起点切线朝 +Z，从而 spawnRotation 保持 {0,0,0}
    var dx = raw[1].x - raw[SEGMENTS - 1].x;
    var dz = raw[1].z - raw[SEGMENTS - 1].z;
    var ang = Math.atan2(dx, dz); // 需要旋转 -ang
    var ca = Math.cos(-ang), sa = Math.sin(-ang);
    var path = [];
    for (var j = 0; j < SEGMENTS; j++) {
      var p = raw[j];
      var rx = p.x * ca - p.z * sa;
      var rz = p.x * sa + p.z * ca;
      path.push({ x: rx, y: p.y, z: rz });
    }
    for (var k = 0; k < SEGMENTS; k++) {
      var prev = path[(k - 1 + SEGMENTS) % SEGMENTS];
      var next = path[(k + 1) % SEGMENTS];
      var tx = next.x - prev.x, tz = next.z - prev.z;
      var len = Math.sqrt(tx * tx + tz * tz) || 1;
      path[k].tx = tx / len;
      path[k].tz = tz / len;
      // 右法线（垂直于切线）
      path[k].nx = -path[k].tz;
      path[k].nz = path[k].tx;
    }
    return path;
  }

  function encodeHeight(worldY) {
    // heightCheck 解码为 value/scale + heightBias，车辆原点需高于路面 HEIGHT_BIAS 才能使车轮贴地
    var v = Math.round(worldY * HEIGHT_SCALE);
    return [v % 255, Math.floor(v / 255) % 255, Math.floor(v / 65025) % 255];
  }

  function makeMaps(path) {
    var col = new Uint8ClampedArray(SIZE * SIZE * 4);
    var hgt = new Uint8ClampedArray(SIZE * SIZE * 4);
    var ana = new Uint8ClampedArray(SIZE * SIZE * 4);
    var i, p;
    // 高度图背景填白色（超出阈值 => 无效区域）
    for (i = 0; i < hgt.length; i += 4) {
      hgt[i] = 255; hgt[i + 1] = 255; hgt[i + 2] = 255; hgt[i + 3] = 255;
      ana[i + 3] = 255; col[i + 3] = 255;
    }

    function setPixel(arr, x, y, r, g, b) {
      if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
      var idx = (y * SIZE + x) * 4;
      arr[idx] = r; arr[idx + 1] = g; arr[idx + 2] = b; arr[idx + 3] = 255;
    }

    function disc(cx, cy, radius, arr, r, g, b) {
      var x0 = Math.max(0, Math.floor(cx - radius)), x1 = Math.min(SIZE - 1, Math.ceil(cx + radius));
      var y0 = Math.max(0, Math.floor(cy - radius)), y1 = Math.min(SIZE - 1, Math.ceil(cy + radius));
      var rr = radius * radius;
      for (var yy = y0; yy <= y1; yy++) {
        for (var xx = x0; xx <= x1; xx++) {
          var ddx = xx - cx, ddy = yy - cy;
          if (ddx * ddx + ddy * ddy <= rr) setPixel(arr, xx, yy, r, g, b);
        }
      }
    }

    var radius = ROAD_HALF * PR;
    for (i = 0; i < SEGMENTS; i++) {
      var a = path[i], b = path[(i + 1) % SEGMENTS];
      var ax = SIZE / 2 + a.x * PR, ay = SIZE / 2 + a.z * PR;
      var bx = SIZE / 2 + b.x * PR, by = SIZE / 2 + b.z * PR;
      var dist = Math.hypot(bx - ax, by - ay);
      var steps = Math.max(1, Math.ceil(dist / 3));
      for (var s = 0; s <= steps; s++) {
        var f = s / steps;
        var cx = ax + (bx - ax) * f, cy = ay + (by - ay) * f;
        var wy = a.y + (b.y - a.y) * f;
        var hc = encodeHeight(wy);
        disc(cx, cy, radius, col, 255, 255, 255);
        disc(cx, cy, radius, hgt, hc[0], hc[1], hc[2]);
        disc(cx, cy, radius, ana, 255, 255, 255);
      }
    }

    // 加速带（红色：R=255, G<127, B<127）
    for (i = 0; i < 6; i++) {
      p = path[Math.floor((i + 0.5) / 6 * SEGMENTS)];
      var bx2 = SIZE / 2 + p.x * PR, by2 = SIZE / 2 + p.z * PR;
      for (var u = -radius * 0.75; u <= radius * 0.75; u += 1.5) {
        disc(bx2 + p.nx * u, by2 + p.nz * u, 3.2, col, 255, 0, 0);
      }
    }

    // 检查点：0=起点/终点，1、2 沿赛道顺序
    var cpIndex = [0, Math.floor(SEGMENTS / 3), Math.floor(SEGMENTS * 2 / 3)];
    for (var c = 0; c < 3; c++) {
      p = path[cpIndex[c]];
      var cx2 = SIZE / 2 + p.x * PR, cy2 = SIZE / 2 + p.z * PR;
      for (var u2 = -radius * 0.9; u2 <= radius * 0.9; u2 += 1.2) {
        disc(cx2 + p.nx * u2, cy2 + p.nz * u2, 2.6, ana, 255, 255, c);
      }
    }

    function toDataURL(arr) {
      var cv = document.createElement('canvas');
      cv.width = SIZE; cv.height = SIZE;
      var ctx = cv.getContext('2d');
      var img = new ImageData(arr, SIZE, SIZE);
      ctx.putImageData(img, 0, 0);
      return cv.toDataURL('image/png');
    }
    return {
      collision: toDataURL(col),
      height: toDataURL(hgt),
      analyser: toDataURL(ana)
    };
  }

  function buildRoadGeometry(path, halfWidth, yOffset, sideOffset) {
    var geo = new THREE.Geometry();
    var n = path.length;
    for (var i = 0; i < n; i++) {
      var a = path[i], b = path[(i + 1) % n];
      var aL = new THREE.Vector3(a.x + a.nx * (sideOffset - halfWidth), a.y + yOffset, a.z + a.nz * (sideOffset - halfWidth));
      var aR = new THREE.Vector3(a.x + a.nx * (sideOffset + halfWidth), a.y + yOffset, a.z + a.nz * (sideOffset + halfWidth));
      var bL = new THREE.Vector3(b.x + b.nx * (sideOffset - halfWidth), b.y + yOffset, b.z + b.nz * (sideOffset - halfWidth));
      var bR = new THREE.Vector3(b.x + b.nx * (sideOffset + halfWidth), b.y + yOffset, b.z + b.nz * (sideOffset + halfWidth));
      var k = geo.vertices.length;
      geo.vertices.push(aL, aR, bL, bR);
      geo.faces.push(new THREE.Face3(k, k + 1, k + 2));
      geo.faces.push(new THREE.Face3(k + 1, k + 3, k + 2));
    }
    geo.computeVertexNormals();
    return geo;
  }

  function buildWallGeometry(path, side, height) {
    var geo = new THREE.Geometry();
    var n = path.length;
    for (var i = 0; i < n; i++) {
      var a = path[i], b = path[(i + 1) % n];
      var off = side * (ROAD_HALF + 1.5);
      var a0 = new THREE.Vector3(a.x + a.nx * off, a.y - 0.5, a.z + a.nz * off);
      var a1 = new THREE.Vector3(a.x + a.nx * off, a.y + height, a.z + a.nz * off);
      var b0 = new THREE.Vector3(b.x + b.nx * off, b.y - 0.5, b.z + b.nz * off);
      var b1 = new THREE.Vector3(b.x + b.nx * off, b.y + height, b.z + b.nz * off);
      var k = geo.vertices.length;
      geo.vertices.push(a0, a1, b0, b1);
      geo.faces.push(new THREE.Face3(k, k + 1, k + 2));
      geo.faces.push(new THREE.Face3(k + 1, k + 3, k + 2));
    }
    geo.computeVertexNormals();
    return geo;
  }

  bkcore.hexgl.tracks.NeonCanyon = {
    lib: null,
    materials: {},
    name: 'NeonCanyon',
    path: null,
    checkpoints: { list: [0, 1, 2], start: 0, last: 2 },
    spawn: { x: 0, y: 0, z: 0 },
    spawnRotation: { x: 0, y: 0, z: 0 },
    analyser: null,
    pixelRatio: PR,

    load: function(opts, quality) {
      if (!this.path) this.path = buildPath();
      this.spawn = { x: this.path[0].x, y: this.path[0].y + HEIGHT_BIAS, z: this.path[0].z };
      if (!this.maps) this.maps = makeMaps(this.path);
      var low = quality < 2;
      this.lib = new bkcore.threejs.Loader(opts);
      this.lib.load({
        textures: {
          'hex': low ? 'textures/hud/hex.jpg' : 'textures.full/hud/hex.jpg',
          'spark': low ? 'textures/particles/spark.png' : 'textures.full/particles/spark.png',
          'cloud': low ? 'textures/particles/cloud.png' : 'textures.full/particles/cloud.png',
          'booster.diffuse': low ? 'textures/ships/feisar/booster/booster.png' : 'textures.full/ships/feisar/booster/booster.png',
          'booster.sprite': low ? 'textures/ships/feisar/booster/boostersprite.jpg' : 'textures.full/ships/feisar/booster/boostersprite.jpg'
        },
        texturesCube: {
          'skybox.dawnclouds': low ? 'textures/skybox/dawnclouds/%1.jpg' : 'textures.full/skybox/dawnclouds/%1.jpg'
        },
        geometries: {
          'booster': 'geometries/booster/booster.js'
        },
        analysers: {
          'track.collision': this.maps.collision,
          'track.height': this.maps.height,
          'track.analyser': this.maps.analyser
        },
        images: {
          'hud.bg': low ? 'textures/hud/hud-bg.png' : 'textures.full/hud/hud-bg.png',
          'hud.speed': low ? 'textures/hud/hud-fg-speed.png' : 'textures.full/hud/hud-fg-speed.png',
          'hud.shield': low ? 'textures/hud/hud-fg-shield.png' : 'textures.full/hud/hud-fg-shield.png'
        },
        sounds: {
          bg: { src: 'audio/bg.ogg', loop: true },
          crash: { src: 'audio/crash.ogg', loop: false },
          destroyed: { src: 'audio/destroyed.ogg', loop: false },
          boost: { src: 'audio/boost.ogg', loop: false },
          wind: { src: 'audio/wind.ogg', loop: true }
        }
      });
    },

    buildMaterials: function(quality) {
      this.materials.road = new THREE.MeshPhongMaterial({
        color: 0x4a617c, ambient: 0x2a3d52, specular: 0x6688aa, shininess: 35, doubleSided: true
      });
      this.materials.wall = new THREE.MeshBasicMaterial({ color: 0x00e5ff, doubleSided: true });
      this.materials.wallAlt = new THREE.MeshBasicMaterial({ color: 0xff7a2b, doubleSided: true });
      this.materials.arch = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
      this.materials.archAlt = new THREE.MeshBasicMaterial({ color: 0xff7a2b });
      this.materials.start = new THREE.MeshBasicMaterial({ color: 0xffd166 });
      this.materials.booster = new THREE.MeshBasicMaterial({
        map: this.lib.get('textures', 'booster.diffuse'), transparent: true
      });
    },

    buildScenes: function(ctx, quality) {
      this.analyser = this.lib.get('analysers', 'track.analyser');
      var path = this.path;

      // SKYBOX
      var sceneCube = new THREE.Scene();
      var cameraCube = new THREE.PerspectiveCamera(70, ctx.width / ctx.height, 1, 6000);
      sceneCube.add(cameraCube);
      var skyshader = THREE.ShaderUtils.lib['cube'];
      skyshader.uniforms['tCube'].texture = this.lib.get('texturesCube', 'skybox.dawnclouds');
      var skymaterial = new THREE.ShaderMaterial({
        fragmentShader: skyshader.fragmentShader,
        vertexShader: skyshader.vertexShader,
        uniforms: skyshader.uniforms,
        depthWrite: false
      });
      var cube = new THREE.Mesh(new THREE.CubeGeometry(100, 100, 100), skymaterial);
      cube.flipSided = true;
      sceneCube.add(cube);
      ctx.manager.add('sky', sceneCube, cameraCube);

      // MAIN SCENE
      var camera = new THREE.PerspectiveCamera(70, ctx.width / ctx.height, 1, 60000);
      var scene = new THREE.Scene();
      scene.add(camera);
      scene.add(new THREE.AmbientLight(0xbbbbbb));
      var sun = new THREE.DirectionalLight(0xffffff, 1.5, 30000);
      sun.position.set(-4000, 1200, 1800);
      sun.lookAt(new THREE.Vector3());
      scene.add(sun);

      // 3D 赛道与护栏
      var road = new THREE.Mesh(buildRoadGeometry(path, ROAD_HALF, 0, 0), this.materials.road);
      scene.add(road);
      scene.add(new THREE.Mesh(buildWallGeometry(path, -1, 7.0), this.materials.wall));
      scene.add(new THREE.Mesh(buildWallGeometry(path, 1, 7.0), this.materials.wallAlt));
      // 路面中心发光导向线与两侧边线
      scene.add(new THREE.Mesh(buildRoadGeometry(path, 0.45, 0.08, 0), this.materials.arch));
      scene.add(new THREE.Mesh(buildRoadGeometry(path, 0.85, 0.10, -(ROAD_HALF - 0.8)), this.materials.wall));
      scene.add(new THREE.Mesh(buildRoadGeometry(path, 0.85, 0.10,  (ROAD_HALF - 0.8)), this.materials.wallAlt));

      // 霓虹拱门
      var pillarGeo = new THREE.CubeGeometry(1.4, 14, 1.4);
      var beamGeo = new THREE.CubeGeometry(ROAD_HALF * 2 + 4, 1.4, 1.4);
      for (var i = 8; i < SEGMENTS; i += 18) {
        var p = path[i];
        var mat = (Math.floor(i / 18)) % 2 === 0 ? this.materials.arch : this.materials.archAlt;
        var ang = Math.atan2(p.tx, p.tz);
        var g = new THREE.Object3D();
        g.position.set(p.x, p.y, p.z);
        g.rotation.y = ang;
        var pl = new THREE.Mesh(pillarGeo, mat);
        pl.position.set(-ROAD_HALF - 2, 7, 0);
        var pr = new THREE.Mesh(pillarGeo, mat);
        pr.position.set(ROAD_HALF + 2, 7, 0);
        var bm = new THREE.Mesh(beamGeo, mat);
        bm.position.set(0, 14, 0);
        g.add(pl); g.add(pr); g.add(bm);
        scene.add(g);
      }
      // 起点门（置于出发点前方，开局即可看到）
      var p0 = path[8];
      var startGate = new THREE.Object3D();
      startGate.position.set(p0.x, p0.y, p0.z);
      startGate.rotation.y = Math.atan2(p0.tx, p0.tz);
      var sBeam = new THREE.Mesh(beamGeo, this.materials.start);
      sBeam.position.set(0, 15, 0);
      startGate.add(sBeam);
      scene.add(startGate);

      // 赛车
      var ship = bkcore.vehicles.RaceCar.create({
        style: window.hexGLConfig ? window.hexGLConfig.car : 'scifi',
        color: 0x0f3d66, accent: 0xff551a
      });
      if (quality > 2) {
        (function setShadows(node) {
          if (node instanceof THREE.Mesh) { node.castShadow = true; node.receiveShadow = true; }
          for (var ci = 0; ci < node.children.length; ci++) setShadows(node.children[ci]);
        })(ship);
      }
      ship.position.set(this.spawn.x, this.spawn.y, this.spawn.z);
      scene.add(ship);
      var car = ship;

      var booster = ctx.createMesh(ship, this.lib.get('geometries', 'booster'), 0, -0.90, -4.15, this.materials.booster);
      booster.depthWrite = false;
      var boosterSprite = new THREE.Sprite({
        map: this.lib.get('textures', 'booster.sprite'),
        blending: THREE.AdditiveBlending,
        useScreenCoordinates: false,
        color: 0xffffff
      });
      boosterSprite.scale.set(0.02, 0.02, 0.02);
      booster.add(boosterSprite);
      var boosterLight = new THREE.PointLight(0x00a2ff, 4.0, 60);
      boosterLight.position.set(0, -0.90, -4.3);
      if (quality > 0) ship.add(boosterLight);

      // 操控与物理
      var shipControls = new bkcore.hexgl.ShipControls(ctx);
      shipControls.collisionMap = this.lib.get('analysers', 'track.collision');
      shipControls.collisionPixelRatio = PR;
      shipControls.collisionDetection = true;
      shipControls.heightMap = this.lib.get('analysers', 'track.height');
      shipControls.heightPixelRatio = PR;
      shipControls.heightBias = HEIGHT_BIAS;
      shipControls.heightScale = HEIGHT_SCALE;
      shipControls.control(ship);
      ctx.components.shipControls = shipControls;
      ctx.tweakShipControls();
      if (window.TouchUI) window.TouchUI.setTouchController(shipControls.touchController);

      var fxParams = {
        scene: scene, shipControls: shipControls, booster: booster,
        boosterSprite: boosterSprite, boosterLight: boosterLight, useParticles: false
      };
      ctx.components.shipEffects = new bkcore.hexgl.ShipEffects(fxParams);

      ctx.components.cameraChase = new bkcore.hexgl.CameraChase({
        target: ship, camera: camera, cameraCube: ctx.manager.get('sky').camera,
        lerp: 0.5, yoffset: 5.5, zoffset: 14.0, viewOffset: 12.0
      });

      ctx.manager.add('game', scene, camera, function(delta, renderer) {
        if (delta > 25 && this.objects.lowFPS < 1000) this.objects.lowFPS++;
        var dt = delta / 16.6;
        this.objects.components.shipControls.update(dt);
        if (car._updateWheels) car._updateWheels(this.objects.components.shipControls.getRealSpeed());
        this.objects.components.shipEffects.update(dt);
        this.objects.components.cameraChase.update(dt, this.objects.components.shipControls.getSpeedRatio());
        this.objects.composers.game.render(dt);
        if (this.objects.hud) this.objects.hud.update(
          this.objects.components.shipControls.getRealSpeed(100),
          this.objects.components.shipControls.getRealSpeedRatio(),
          this.objects.components.shipControls.getShield(100),
          this.objects.components.shipControls.getShieldRatio()
        );
        if (this.objects.components.shipControls.getShieldRatio() < 0.2)
          this.objects.extras.vignetteColor.setHex(0x992020);
        else
          this.objects.extras.vignetteColor.setHex(0x458ab1);
      }, {
        components: ctx.components, composers: ctx.composers, extras: ctx.extras,
        quality: quality, hud: ctx.hud, time: 0.0, lowFPS: 0
      });
    }
  };
})(window);
