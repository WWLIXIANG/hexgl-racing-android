/*
 * 极速霓虹 · 3D 赛车 - 启动与界面控制
 * 基于 HexGL (MIT) 改造，保留原作者版权声明
 */
(function() {
  var $ = function(id) { return document.getElementById(id); };
  var u = bkcore.Utils.getURLParameter;
  var isTouch = bkcore.Utils.isTouchDevice();

  var TRACKS = [
    { id: 'Cityscape', label: '云都高架' },
    { id: 'NeonCanyon', label: '霓虹峡谷' }
  ];

  var CARS = bkcore.vehicles.CARS || [];

  var OPTIONS = [
    { key: 'track',      prefix: '赛道：', values: TRACKS.map(function(t){ return t.id; }), labels: TRACKS.map(function(t){ return t.label; }), def: 0 },
    { key: 'controlType',prefix: '操控：', values: [1, 0, 3],                              labels: ['触屏', '键盘', '手柄'],              def: isTouch ? 0 : 1 },
    { key: 'quality',    prefix: '画质：', values: [0, 1, 2, 3],                           labels: ['流畅', '标准', '高清', '极致'],       def: isTouch ? 1 : 2 },
    { key: 'hud',        prefix: '仪表：', values: [0, 1],                                 labels: ['关', '开'],                          def: 1 },
    { key: 'godmode',    prefix: '无敌：', values: [0, 1],                                 labels: ['关', '开'],                          def: 0 },
    { key: 'car',        prefix: '车辆：', values: CARS.map(function(c){ return c.id; }),   labels: CARS.map(function(c){ return c.label; }), def: 0 }
  ];

  var state = {};
  OPTIONS.forEach(function(o) {
    var q = u(o.key);
    var idx = (q != null && !isNaN(Number(q))) ? Number(q) : o.def;
    if (o.key === 'car' && u('car') && isNaN(Number(u('car')))) {
      var m = CARS.map(function(c){ return c.id; }).indexOf(u('car'));
      if (m >= 0) idx = m;
    }
    state[o.key] = idx % o.values.length;
    var el = $('s-' + o.key);
    if (!el) return;
    function render() {
      el.innerHTML = o.prefix + o.labels[state[o.key]];
    }
    render();
    el.onclick = function() {
      state[o.key] = (state[o.key] + 1) % o.values.length;
      render();
    };
  });

  function val(key) {
    for (var i = 0; i < OPTIONS.length; i++) {
      if (OPTIONS[i].key === key) return OPTIONS[i].values[state[key]];
    }
    return null;
  }

  function fmt(ms) {
    if (ms == null || isNaN(ms)) return '--';
    var t = bkcore.Timer.msToTimeString(Math.round(ms));
    return t.m + "'" + t.s + '"' + t.ms.slice(0, 3);
  }

  function readBoard(track) {
    try {
      var raw = localStorage.getItem('hexgl-board-' + track);
      return raw ? JSON.parse(raw) : [];
    } catch (e) { return []; }
  }

  function writeBoard(track, list) {
    try { localStorage.setItem('hexgl-board-' + track, JSON.stringify(list.slice(0, 5))); }
    catch (e) {}
  }

  window.HexGLResult = {
    show: function(data) {
      var nh = $('nitro-hud');
      if (nh) nh.style.display = 'none';
      var finished = data.result === 1; // Gameplay.results.FINISH
      $('result-status').innerHTML = finished ? '完赛！' : '赛车损毁';
      $('result-label').innerHTML = finished ? '总用时' : '本次成绩';
      $('time').innerHTML = finished ? fmt(data.finishTime) : '--';

      var laps = data.lapTimes || [];
      var validLaps = laps.filter(function(v) { return typeof v === 'number' && v > 0; });
      var bestLap = validLaps.length ? Math.min.apply(null, validLaps) : null;
      $('result-laps').innerHTML = finished
        ? '第 1 圈：' + fmt(laps[0]) + '　第 2 圈：' + fmt(laps[1]) + '　第 3 圈：' + fmt(laps[2]) +
          (bestLap != null ? '<br>最佳单圈：' + fmt(bestLap) : '')
        : '撞毁前坚持 ' + fmt(data.finishTime);

      var board = readBoard(data.trackName);
      var isRecord = false;
      if (finished && data.finishTime > 0) {
        isRecord = (board.length === 0 || data.finishTime < board[0].time);
        board.push({ time: Math.round(data.finishTime), date: new Date().toLocaleDateString('zh-CN') });
        board.sort(function(a, b) { return a.time - b.time; });
        writeBoard(data.trackName, board);
      }
      $('result-record').innerHTML = isRecord ? '★ 新纪录！已保存到本机排行榜' : '';

      var html = '<div class="board-title">本机最佳成绩 TOP 5</div>';
      if (board.length === 0) html += '<div>暂无完赛记录</div>';
      else board.forEach(function(r, i) {
        html += '<div class="board-row' + (i === 0 ? ' best' : '') + '"><span>' + (i + 1) + '. ' + (r.date || '') + '</span><span>' + fmt(r.time) + '</span></div>';
      });
      $('result-board').innerHTML = html;
    }
  };

  function helpText(controlType) {
    if (controlType === 1) return '右侧按住加速 · 左侧摇杆转向 · 三指重开 · 四指返回菜单';
    if (controlType === 3) return '左摇杆转向 · 扳机加速 · Select 重开';
    return '↑ 加速 · ← → 转向 · A / Q 左漂 · D / E 右漂 · ESC 重开';
  }

  function init(controlType, quality, hud, godmode, trackId, carId) {
    window.hexGLConfig = { car: carId };
    var hexGL = new bkcore.hexgl.HexGL({
      document: document,
      width: window.innerWidth,
      height: window.innerHeight,
      container: $('main'),
      overlay: $('overlay'),
      gameover: $('step-5'),
      quality: quality,
      difficulty: 0,
      hud: hud === 1,
      controlType: controlType,
      godmode: godmode,
      track: trackId
    });
    window.hexGL = hexGL;
    var progressbar = $('progressbar');
    function startRace() {
      hexGL.load({
        onLoad: function() {
          hexGL.init();
          $('step-3').style.display = 'none';
          $('step-4').style.display = 'block';
          hexGL.start();
        },
        onError: function(s) {
          console.error('Error loading ' + s + '.');
          $('loading-title').innerHTML = '加载失败：' + s;
        },
        onProgress: function(p, t, n) {
          progressbar.style.width = '' + (p.loaded / p.total * 100) + '%';
        }
      });
    }
    bkcore.vehicles.RaceCar.preload(carId, startRace);
  }

  $('s-credits').onclick = function() {
    $('step-1').style.display = 'none';
    $('credits').style.display = 'block';
  };
  $('credits').onclick = function() {
    $('step-1').style.display = 'block';
    $('credits').style.display = 'none';
  };

  var retryBtn = $('btn-retry');
  var menuBtn = $('btn-menu');
  if (retryBtn) retryBtn.onclick = function(e) { e.stopPropagation(); window.location.reload(); };
  if (menuBtn) menuBtn.onclick = function(e) { e.stopPropagation(); window.location.reload(); };
  $('step-5').onclick = function() { window.location.reload(); };

  hasWebGL = function() {
    var canvas = document.createElement('canvas');
    try { return !!(canvas.getContext('webgl') || canvas.getContext('experimental-webgl')); }
    catch (e) { return false; }
  };

  if (!hasWebGL()) {
    $('start').innerHTML = '当前浏览器不支持 WebGL';
    $('start').onclick = function() {};
  } else {
    $('start').onclick = function() {
      var controlType = val('controlType');
      $('step-1').style.display = 'none';
      $('step-2').style.display = 'block';
      $('help-icon').style.backgroundImage = 'url(css/help-' + controlType + '.png)';
      $('help-text').innerHTML = helpText(controlType);
      $('step-2').style.display = 'block';
    };
  }

  $('step-2').onclick = function() {
    $('step-2').style.display = 'none';
    $('step-3').style.display = 'block';
    if (val('controlType') === 1 || u('touchui') === '1') {
      document.body.classList.add('touch-mode');
    }
    try {
      if (screen.orientation && screen.orientation.lock) {
        var lock = screen.orientation.lock('landscape');
        if (lock && lock.catch) lock.catch(function() {});
      }
    } catch (e) {}
    init(
      val('controlType'),
      val('quality'),
      val('hud'),
      val('godmode'),
      val('track'),
      val('car')
    );
  };
})();
