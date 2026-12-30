/*
 * 写实风格 GT 赛车（程序化生成，原创）
 * 前进方向 +Z；车轮底部 y = -1.5，配合赛道 heightBias=1.5 贴地行驶
 * 基于 HexGL (MIT) 改造新增
 */
(function(global) {
  var bkcore = global.bkcore = global.bkcore || {};
  bkcore.vehicles = bkcore.vehicles || {};

  // 可选车型：两套 GLB 低模 PBR 跑车 + 原始程序化 GT 作为兼容回退
  bkcore.vehicles.CARS = [
    { id: 'scifi',   label: '科幻概念超跑', url: 'assets/cars/scifi-concept.glb' },
    { id: 'pagani',  label: '碳纤维超跑',   url: 'assets/cars/pagani-carbon.glb' },
    { id: 'classic', label: '经典 GT',      url: null }
  ];

  var templates = {};

  function findCar(id) {
    for (var i = 0; i < bkcore.vehicles.CARS.length; i++) {
      if (bkcore.vehicles.CARS[i].id === id) return bkcore.vehicles.CARS[i];
    }
    return bkcore.vehicles.CARS[0];
  }

  function box(parent, w, h, d, x, y, z, mat, rx) {
    var m = new THREE.Mesh(new THREE.CubeGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    parent.add(m);
    return m;
  }

  bkcore.vehicles.RaceCar = {
    // 预加载指定车型的 GLB，供 hexGL.load 完成后同步实例化
    preload: function(style, onDone, onError) {
      var car = findCar(style);
      if (!car.url || templates[car.id]) { if (onDone) onDone(); return; }
      if (!bkcore.loaders || !bkcore.loaders.GLBLoader) {
        if (onDone) onDone(); return;
      }
      bkcore.loaders.GLBLoader.load(car.url, function(tpl) {
        templates[car.id] = tpl;
        if (onDone) onDone();
      }, function(err) {
        console.warn('GLB load failed: ' + car.url, err);
        if (onError) onError(err);
        if (onDone) onDone();
      });
    },

    create: function(opts) {
      opts = opts || {};
      var style = opts.style || (window.hexGLConfig && window.hexGLConfig.car) || 'scifi';
      var car = findCar(style);
      if (car.url && templates[car.id]) {
        return bkcore.loaders.GLBLoader.instantiate(templates[car.id]);
      }
      return this.createClassic(opts);
    },

    createClassic: function(opts) {
      opts = opts || {};
      var group = new THREE.Object3D();
      var bodyColor = opts.color != null ? opts.color : 0x0f3d66;
      var accentColor = opts.accent != null ? opts.accent : 0xff551a;

      var paint = new THREE.MeshPhongMaterial({
        color: bodyColor, ambient: 0x1a2633, specular: 0x334455, shininess: 30
      });
      var darkPaint = new THREE.MeshPhongMaterial({
        color: 0x101820, ambient: 0x0a0f14, specular: 0x334455, shininess: 30
      });
      var accent = new THREE.MeshPhongMaterial({
        color: accentColor, ambient: 0x331100, specular: 0x773311, shininess: 30
      });
      var glass = new THREE.MeshPhongMaterial({
        color: 0x06121f, ambient: 0x050a10, specular: 0x66aacc, shininess: 60,
        transparent: true, opacity: 0.9
      });
      var tireMat = new THREE.MeshLambertMaterial({ color: 0x0b0c0e, ambient: 0x050506 });
      var rimMat = new THREE.MeshPhongMaterial({ color: 0x778899, ambient: 0x222b33, specular: 0x99aabb, shininess: 45 });
      var lampMat = new THREE.MeshBasicMaterial({ color: 0xfff0c4 });
      var tailMat = new THREE.MeshBasicMaterial({ color: 0xff2a1a });
      var carbonMat = new THREE.MeshPhongMaterial({ color: 0x141a20, ambient: 0x080b0e, specular: 0x223344, shininess: 25 });

      // 底盘与车身
      box(group, 3.15, 0.22, 7.2, 0, -1.12, 0, carbonMat);
      box(group, 3.25, 0.62, 6.4, 0, -0.72, -0.15, paint);
      box(group, 2.75, 0.42, 2.1, 0, -0.86, 3.05, paint, -0.08);   // 前鼻
      box(group, 2.95, 0.38, 2.4, 0, -0.46, -1.95, paint, 0.06);   // 引擎盖
      box(group, 1.85, 0.14, 1.65, 0, 0.30, -0.10, paint);          // 车顶
      box(group, 1.92, 0.62, 2.35, 0, -0.04, 0.28, glass, -0.18);   // 座舱风挡

      // 前唇、侧裙、后扩散器
      box(group, 3.25, 0.12, 0.55, 0, -1.08, 3.92, carbonMat);
      box(group, 0.28, 0.22, 4.9, -1.80, -1.02, 0.0, carbonMat);
      box(group, 0.28, 0.22, 4.9,  1.80, -1.02, 0.0, carbonMat);
      box(group, 2.85, 0.28, 0.55, 0, -1.02, -3.62, carbonMat);

      // 翼子板与轮拱
      box(group, 0.55, 0.46, 1.95, -1.72, -0.58,  2.35, paint);
      box(group, 0.55, 0.46, 1.95,  1.72, -0.58,  2.35, paint);
      box(group, 0.60, 0.50, 2.05, -1.74, -0.56, -2.35, paint);
      box(group, 0.60, 0.50, 2.05,  1.74, -0.56, -2.35, paint);

      // 赛车涂装条纹与进气口
      box(group, 0.30, 0.03, 4.7, 0, -0.43, 1.0, accent, -0.02);
      box(group, 0.24, 0.03, 2.2, 0, -0.24, -2.1, accent, 0.06);
      box(group, 0.42, 0.28, 0.12, -0.95, -0.86, -3.38, darkPaint);
      box(group, 0.42, 0.28, 0.12,  0.95, -0.86, -3.38, darkPaint);
      // 后视镜
      box(group, 0.34, 0.14, 0.20, -1.35, -0.12, 1.20, carbonMat);
      box(group, 0.34, 0.14, 0.20,  1.35, -0.12, 1.20, carbonMat);

      // 尾翼（支架 + 主翼 + 端板）
      box(group, 0.12, 0.82, 0.34, -1.02, 0.45, -3.45, carbonMat);
      box(group, 0.12, 0.82, 0.34,  1.02, 0.45, -3.45, carbonMat);
      box(group, 3.55, 0.10, 0.78, 0, 0.88, -3.55, carbonMat, 0.14);
      box(group, 0.08, 0.42, 0.80, -1.78, 0.86, -3.55, accent);
      box(group, 0.08, 0.42, 0.80,  1.78, 0.86, -3.55, accent);

      // 前灯与尾灯
      box(group, 0.62, 0.14, 0.08, -1.00, -0.78, 4.02, lampMat);
      box(group, 0.62, 0.14, 0.08,  1.00, -0.78, 4.02, lampMat);
      box(group, 0.72, 0.16, 0.08, -1.02, -0.50, -3.38, tailMat);
      box(group, 0.72, 0.16, 0.08,  1.02, -0.50, -3.38, tailMat);

      // 排气管
      var pipeGeo = new THREE.CylinderGeometry(0.15, 0.15, 0.35, 12);
      [-0.62, 0.62].forEach(function(px) {
        var pipe = new THREE.Mesh(pipeGeo, rimMat);
        pipe.rotation.x = Math.PI / 2;
        pipe.position.set(px, -0.90, -3.62);
        group.add(pipe);
      });

      // 四个车轮：半径 0.75，轮心 y=-0.75，轮底 y=-1.5 贴地
      var wheels = [];
      var tireGeo = new THREE.CylinderGeometry(0.75, 0.75, 0.56, 18);
      var rimGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.60, 12);
      var hubGeo = new THREE.CubeGeometry(0.64, 0.12, 0.12);
      [[-1.98, 2.35], [1.98, 2.35], [-2.02, -2.35], [2.02, -2.35]].forEach(function(p) {
        var wheel = new THREE.Object3D();
        wheel.position.set(p[0], -0.75, p[1]);
        var tire = new THREE.Mesh(tireGeo, tireMat);
        tire.rotation.z = Math.PI / 2;
        wheel.add(tire);
        var rim = new THREE.Mesh(rimGeo, rimMat);
        rim.rotation.z = Math.PI / 2;
        wheel.add(rim);
        // 轮辐（便于看出车轮转动）
        for (var i = 0; i < 3; i++) {
          var spoke = new THREE.Mesh(hubGeo, darkPaint);
          spoke.rotation.x = i * Math.PI / 3;
          wheel.add(spoke);
        }
        group.add(wheel);
        wheels.push(wheel);
      });

      group._wheels = wheels;
      group._updateWheels = function(speed) {
        for (var i = 0; i < wheels.length; i++) {
          wheels[i].rotation.x -= speed * 0.18;
        }
      };
      return group;
    }
  };
})(window);
