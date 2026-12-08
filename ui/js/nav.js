var Nav = (function () {
    var LAYERS = ['.returndialog', '.home-menu', '#wiiDialogOverlay', '#cmModalOverlay', '.ch-selection',
        '#channelManagerView', '#settingsView', '#wiiMainView', '.msgboard'];
    var MAIN_TARGETS = '.grid .ch, .prev, .next, .wii-btn, .diary-btn';
    var LAYER_TARGETS = '[data-nav], a, button, input, textarea, select, .cm-launch-type label';
    var DOCK = '.wii-btn, .diary-btn';
    var PER_PAGE = 12;
    var COLS = 4;

    var focused = null;
    var mainFocus = null;
    var lastCell = 0;
    var labelTimer = null;
    var pointer = { x: 0, y: 0, shown: false, pressing: false };

    function shown(el) {
        return !!el && el.getClientRects().length > 0;
    }

    function layer() {
        for (var i = 0; i < LAYERS.length; i++) {
            var el = document.querySelector(LAYERS[i]);
            if (shown(el)) return el;
        }
        return null;
    }

    function cells() {
        return Array.from(document.querySelectorAll('.grid .ch'));
    }

    function navTarget(el, root) {
        var target = el && el.closest(root ? LAYER_TARGETS : MAIN_TARGETS);
        if (!target || !shown(target) || target.classList.contains('blank')) return null;
        var inLayer = root ? root.contains(target) : !target.closest(LAYERS.join(','));
        return inLayer ? target : null;
    }

    function targets(root) {
        return Array.from(root.querySelectorAll(LAYER_TARGETS)).filter(shown);
    }

    function defaultTarget(root, list) {
        var preferred = root.querySelector('[data-nav-default]');
        return shown(preferred) && !preferred.classList.contains('disabled-btn') ? preferred : list[0];
    }

    function focus(el, opts) {
        opts = opts || {};
        if (!el || el === focused) return;
        var previous = focused;
        if (previous) previous.classList.remove('focused');
        focused = el;
        el.classList.add('focused');
        Motion.focus(previous, el);

        var index = cells().indexOf(el);
        if (index >= 0) {
            lastCell = index;
            showPage(Math.floor(index / PER_PAGE) + 1);
        }
        if (!layer()) mainFocus = el;

        clearTimeout(labelTimer);
        if (!opts.silent) {
            playSFX('button-hover.mp3', userConfig.sfxVol);
            if (el.matches('.ch.occupied, ' + DOCK)) {
                labelTimer = setTimeout(() => playSFX('vwoop.mp3', userConfig.sfxVol), 500);
            }
        }
        if (!opts.fromPointer) {
            if (layer()) el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
            snapPointer(el);
        }
        if (el.matches('input, textarea, select')) el.focus();
        else if (document.activeElement && document.activeElement.matches('input, textarea, select')) {
            document.activeElement.blur();
        }
    }

    function sync() {
        var root = layer();
        if (root) {
            var list = targets(root);
            if (list.indexOf(focused) < 0) focus(defaultTarget(root, list), { silent: true });
        } else if (!shown(focused) || focused.closest(LAYERS.join(','))) {
            focus(shown(mainFocus) ? mainFocus : cells()[lastCell], { silent: true });
        }
    }

    function moveSpatial(root, dir) {
        var list = targets(root);
        if (list.indexOf(focused) < 0) return focus(defaultTarget(root, list));
        var from = focused.getBoundingClientRect();
        var fx = from.left + from.width / 2;
        var fy = from.top + from.height / 2;
        var best = null;
        var bestScore = Infinity;
        list.forEach(function (el) {
            if (el === focused) return;
            var r = el.getBoundingClientRect();
            var dx = r.left + r.width / 2 - fx;
            var dy = r.top + r.height / 2 - fy;
            var along = { left: -dx, right: dx, up: -dy, down: dy }[dir];
            if (along <= 1) return;
            var score = along + 2 * Math.abs(dir === 'left' || dir === 'right' ? dy : dx);
            if (score < bestScore) {
                bestScore = score;
                best = el;
            }
        });
        focus(best);
    }

    function move(dir) {
        var root = layer();
        if (root) return moveSpatial(root, dir);

        var all = cells();
        var i = all.indexOf(focused);
        if (i < 0 && focused && focused.matches(DOCK)) {
            if (dir === 'up') focus(all[lastCell]);
            if (dir === 'left') focus(document.querySelector('.wii-btn'));
            if (dir === 'right') focus(document.querySelector('.diary-btn'));
            return;
        }
        if (i < 0) return focus(all[lastCell]);

        var page = Math.floor(i / PER_PAGE);
        var pages = all.length / PER_PAGE;
        var col = i % COLS;
        var row = Math.floor((i % PER_PAGE) / COLS);
        if (dir === 'left') {
            if (col > 0) i -= 1;
            else if (page > 0) i -= PER_PAGE - (COLS - 1);
            else return;
        } else if (dir === 'right') {
            if (col < COLS - 1) i += 1;
            else if (page < pages - 1) i += PER_PAGE - (COLS - 1);
            else return;
        } else if (dir === 'up') {
            if (row === 0) return;
            i -= COLS;
        } else if (dir === 'down') {
            if (row === PER_PAGE / COLS - 1) return focus(document.querySelector(col < 2 ? '.wii-btn' : '.diary-btn'));
            i += COLS;
        }
        focus(all[i]);
    }

    function page(delta) {
        if (layer() || !showPage(currentMenuPage + delta)) return;
        lastCell = (currentMenuPage - 1) * PER_PAGE + lastCell % PER_PAGE;
        if (!focused || !focused.matches(DOCK)) focus(cells()[lastCell], { silent: true });
    }

    function pointerTarget() {
        if (!pointer.shown) return null;
        return navTarget(document.elementFromPoint(pointer.x, pointer.y), layer());
    }

    function drawPointer() {
        var el = document.getElementById('pointer');
        document.documentElement.classList.add('pointer-on');
        el.classList.toggle('shown', true);
        el.classList.toggle('pressing', !!pointer.pressing);
        var scale = pointer.pressing ? 0.9 : 1;
        el.style.transform = 'translate(' + pointer.x + 'px, ' + pointer.y + 'px) scale(' + scale + ')';
    }

    function setPointerPressed(down) {
        if (!pointer.shown || pointer.pressing === !!down) return;
        pointer.pressing = !!down;
        drawPointer();
    }

    function magnetPointer() {
        if (!pointer.shown) return;
        var root = layer();
        var list = root
            ? targets(root)
            : Array.from(document.querySelectorAll('.grid .ch.occupied, .wii-btn, .diary-btn')).filter(shown);
        var best = null;
        var bestD = Infinity;
        list.forEach(function (el) {
            var r = el.getBoundingClientRect();
            var cx = r.left + r.width / 2;
            var cy = r.top + r.height / 2;
            var d = Math.hypot(cx - pointer.x, cy - pointer.y);
            var reach = Math.max(r.width, r.height) * 0.55;
            if (d < reach && d < bestD) {
                bestD = d;
                best = { cx: cx, cy: cy, reach: reach };
            }
        });
        if (!best || bestD < 4) return;
        var pull = (1 - bestD / best.reach) * 0.18;
        pointer.x += (best.cx - pointer.x) * pull;
        pointer.y += (best.cy - pointer.y) * pull;
        drawPointer();
        focus(pointerTarget(), { fromPointer: true });
    }

    function snapPointer(el) {
        if (!pointer.shown) return;
        var r = el.getBoundingClientRect();
        pointer.x = r.left + r.width / 2;
        pointer.y = r.top + r.height / 2;
        drawPointer();
    }

    function movePointer(dx, dy) {
        if (!pointer.shown) {
            pointer.shown = true;
            pointer.x = innerWidth / 2;
            pointer.y = innerHeight / 2;
        }
        var speed = userConfig.pointerSpeed || 1;
        pointer.x = Math.min(innerWidth - 1, Math.max(0, pointer.x + dx * speed * innerWidth));
        pointer.y = Math.min(innerHeight - 1, Math.max(0, pointer.y + dy * speed * innerWidth));
        drawPointer();
        focus(pointerTarget(), { fromPointer: true });
        var step = Math.hypot(dx, dy);
        if (step > 0.0005 && step < 0.05) magnetPointer();
    }

    function pokePress() {
        if (!pointer.shown) return;
        pointer.pressing = true;
        drawPointer();
        clearTimeout(pointer.pressTimer);
        pointer.pressTimer = setTimeout(function () {
            pointer.pressing = false;
            drawPointer();
        }, 120);
    }

    function activate() {
        var el = pointerTarget() || focused;
        pokePress();
        if (!el) return;
        focus(el, { fromPointer: true });
        (el.querySelector('.onhover') || el).click();
    }

    function back() {
        var root = layer();
        if (root) {
            var button = Array.from(root.querySelectorAll(root.dataset.back)).find(shown);
            if (button) button.click();
        } else if (focused && focused.matches(DOCK)) {
            focus(cells()[lastCell]);
        }
    }

    var PRESS = {
        a: activate,
        b: back,
        start: () => toggleHomeMenu(),
        prev: () => page(-1),
        next: () => page(1)
    };

    function handle(event) {
        if (window.splashRelease) {
            if (event.kind === 'press' || event.kind === 'move') window.splashRelease(event.key);
            return;
        }
        sync();
        if (event.kind === 'move') move(event.dir);
        else if (event.kind === 'pointer') movePointer(event.dx, event.dy);
        else if (event.kind === 'press' && PRESS[event.key]) PRESS[event.key]();
    }

    var KEYS = {
        ArrowUp: { kind: 'move', dir: 'up' },
        ArrowDown: { kind: 'move', dir: 'down' },
        ArrowLeft: { kind: 'move', dir: 'left' },
        ArrowRight: { kind: 'move', dir: 'right' },
        Enter: { kind: 'press', key: 'a' },
        Backspace: { kind: 'press', key: 'b' },
        Escape: { kind: 'press', key: 'start' },
        PageUp: { kind: 'press', key: 'prev' },
        PageDown: { kind: 'press', key: 'next' }
    };

    document.addEventListener('keydown', function (e) {
        var event = KEYS[e.key];
        if (!event || (e.target.matches('input, textarea') && e.key !== 'Escape')) return;
        e.preventDefault();
        if (!e.repeat || event.kind === 'move') handle(event);
    });

    document.addEventListener('click', function () {
        if (window.splashRelease) window.splashRelease();
    }, true);

    document.addEventListener('mousemove', function (e) {
        if (!e.movementX && !e.movementY) return;
        sync();
        focus(navTarget(e.target, layer()), { fromPointer: true });
    });

    new MutationObserver(sync).observe(document.documentElement, {
        subtree: true,
        attributes: true,
        attributeFilter: ['class', 'style']
    });

    var PAD_BUTTONS = { 0: 'a', 1: 'b', 4: 'prev', 5: 'next', 6: 'prev', 7: 'next', 9: 'start' };
    var PAD_DIRS = { 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
    var REPEAT_DELAY = 400;
    var REPEAT_RATE = 120;
    var pad = { down: {}, stick: null, held: null, next: 0, last: 0 };

    function stickDir(x, y, current) {
        if (Math.max(Math.abs(x), Math.abs(y)) < (current ? 0.3 : 0.5)) return null;
        if (Math.abs(x) > Math.abs(y)) return x > 0 ? 'right' : 'left';
        return y > 0 ? 'down' : 'up';
    }

    function pollGamepad(now) {
        var gp = Array.from(navigator.getGamepads ? navigator.getGamepads() : []).find(Boolean);
        if (gp) {
            Object.keys(PAD_BUTTONS).forEach(function (i) {
                var down = !!(gp.buttons[i] && gp.buttons[i].pressed);
                if (down && !pad.down[i]) handle({ kind: 'press', key: PAD_BUTTONS[i] });
                pad.down[i] = down;
            });
            setPointerPressed(!!(gp.buttons[0] && gp.buttons[0].pressed));

            pad.stick = stickDir(gp.axes[0] || 0, gp.axes[1] || 0, pad.stick);
            var dpad = Object.keys(PAD_DIRS).find(i => gp.buttons[i] && gp.buttons[i].pressed);
            var dir = dpad ? PAD_DIRS[dpad] : pad.stick;
            if (!dir) {
                pad.held = null;
            } else if (dir !== pad.held) {
                pad.held = dir;
                pad.next = now + REPEAT_DELAY;
                handle({ kind: 'move', dir: dir });
            } else if (now >= pad.next) {
                pad.next += REPEAT_RATE;
                handle({ kind: 'move', dir: dir });
            }

            var rx = gp.axes[2] || 0;
            var ry = gp.axes[3] || 0;
            var magnitude = Math.hypot(rx, ry);
            var dt = Math.min(0.1, (now - pad.last) / 1000);
            if (magnitude >= 0.12 && pad.last) {
                var tilt = Math.min(1, (magnitude - 0.12) / 0.88);
                var speed = userConfig.pointerSpeed || 1;
                var distance = tilt * tilt * 1.2 * speed * dt;
                handle({ kind: 'pointer', dx: rx / magnitude * distance, dy: ry / magnitude * distance });
            }
        }
        pad.last = now;
        requestAnimationFrame(pollGamepad);
    }

    if (window.__TAURI__) {
        window.__TAURI__.event.listen('nav', e => handle(e.payload));
    } else {
        requestAnimationFrame(pollGamepad);
    }

    return {
        handle: handle,
        page: page,
        focused: () => focused,
        pointer: () => pointer
    };
})();
