/*
 * 手机触屏虚拟操控界面
 * 基于 HexGL (MIT) 改造新增
 */
(function() {
  var ui = null;

  function el(tag, id, cls, html) {
    var d = document.createElement(tag);
    if (id) d.id = id;
    if (cls) d.className = cls;
    if (html) d.innerHTML = html;
    return d;
  }

  window.TouchUI = {
    init: function(opts) {
      this.destroy();
      var root = el('div', 'touch-ui', '');
      var stickBase = el('div', 'touch-stick-base', 'touch-stick-base', '<div class="stick-ring"></div>');
      var stickKnob = el('div', '', 'touch-stick-knob', '');
      stickBase.appendChild(stickKnob);

      var gas = el('div', 'touch-gas', 'touch-btn touch-gas', '<span>加速</span>');
      var nitro = el('div', 'touch-nitro', 'touch-btn touch-nitro', '<span>氮气</span><small>0%</small>');
      var item = el('div', 'touch-item', 'touch-btn touch-item', '<span>道具</span><small>无</small>');

      root.appendChild(stickBase);
      root.appendChild(stickKnob);
      root.appendChild(item);
      root.appendChild(nitro);
      root.appendChild(gas);
      (opts && opts.container ? opts.container : document.body).appendChild(root);

      ui = {
        root: root,
        stickBase: stickBase,
        stickKnob: stickKnob,
        gas: gas,
        nitro: nitro,
        item: item,
        onNitro: opts && opts.onNitro,
        onItem: opts && opts.onItem,
        nitroHeld: false,
        gasHeld: false
      };

      function bindButton(node, onDown, onUp) {
        function down(e) {
          e.stopPropagation();
          e.preventDefault();
          node.classList.add('pressed');
          onDown && onDown();
        }
        function up(e) {
          e.stopPropagation();
          e.preventDefault();
          node.classList.remove('pressed');
          onUp && onUp();
        }
        node.addEventListener('touchstart', down, false);
        node.addEventListener('touchend', up, false);
        node.addEventListener('touchcancel', up, false);
      }

      bindButton(nitro, function() {
        ui.nitroHeld = true;
        ui.onNitro && ui.onNitro(true);
      }, function() {
        ui.nitroHeld = false;
        ui.onNitro && ui.onNitro(false);
      });

      bindButton(item, function() {
        ui.onItem && ui.onItem();
      }, null);

      bindButton(gas, function() {
        ui.gasHeld = true;
        if (opts && opts.onGas) opts.onGas(true);
      }, function() {
        ui.gasHeld = false;
        if (opts && opts.onGas) opts.onGas(false);
      });

      var baseRect = null;
      function refreshBase() { baseRect = stickBase.getBoundingClientRect(); }
      window.addEventListener('resize', refreshBase, false);
      refreshBase();

      document.addEventListener('touchstart', function(e) {
        if (ui.touchController && ui.touchController.stickID >= 0) {
          ui.stickActive = true;
          refreshBase();
        }
      }, false);

      ui.refreshBase = refreshBase;
      return ui;
    },

    setTouchController: function(tc) {
      if (ui) ui.touchController = tc;
    },

    setStatus: function(nitroPct, itemName) {
      if (!ui) return;
      ui.nitro.querySelector('small').innerHTML = Math.round(nitroPct || 0) + '%';
      ui.item.querySelector('small').innerHTML = itemName || '无';
      ui.nitro.classList.toggle('ready', (nitroPct || 0) >= 15);
      ui.item.classList.toggle('ready', !!(itemName && itemName !== '无'));
    },

    update: function() {
      if (!ui) return;
      var tc = ui.touchController;
      if (tc && tc.stickID >= 0) {
        var base = ui.stickBase.getBoundingClientRect();
        var bx = base.left + base.width / 2;
        var by = base.top + base.height / 2;
        var dx = Math.max(-42, Math.min(42, tc.stickVector.x));
        var dy = Math.max(-42, Math.min(42, tc.stickVector.y));
        ui.stickKnob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
      } else {
        ui.stickKnob.style.transform = 'translate(0px,0px)';
      }
    },

    destroy: function() {
      if (ui && ui.root && ui.root.parentNode) ui.root.parentNode.removeChild(ui.root);
      ui = null;
    }
  };
})();
