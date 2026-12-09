const path = require('path');
const fs = require('fs');
const { test, expect } = require('@playwright/test');

const INDEX = 'file://' + path.resolve(__dirname, '../../ui/index.html');
const SHOTS = process.env.SHOTS || path.resolve(__dirname, '../../target/ui-results/shots');

const NAMES = ['Kart Racer', 'Block Builder', 'Space Shooter', 'Puzzle Box', 'Game Streaming', 'Emulator',
    'Platformer', 'Party Game', 'Soccer', 'Rhythm', 'Farm Sim', 'Tactics', 'Fighter', 'Golf'];
const CHANNELS = NAMES.map((title, i) => ({
    id: 'game-' + i,
    title,
    target: i === 4 ? 'steam://rungameid/17552810440947990528' : 'steam://rungameid/' + (1000 + i)
}));

const BUTTON = { a: 0, b: 1, lb: 4, rb: 5, lt: 6, rt: 7, start: 9, up: 12, down: 13, left: 14, right: 15, guide: 16 };

async function boot(page, { tauri = false, channels = CHANNELS, imported = [], hidden = [], discTarget = null } = {}) {
    await page.addInitScript(({ tauri, channels, imported, hidden, discTarget }) => {
        localStorage.setItem('wiidesk-channels', JSON.stringify(channels));
        localStorage.setItem('wiidesk-hidden-imports', JSON.stringify(hidden));
        window.__played = [];
        HTMLMediaElement.prototype.play = function () {
            window.__played.push(this.src.split('/').pop());
            return Promise.resolve();
        };
        window.__pad = { buttons: new Array(17).fill(false), axes: [0, 0, 0, 0] };
        navigator.getGamepads = () => [{
            id: 'Test pad', index: 0, connected: true, mapping: 'standard',
            buttons: window.__pad.buttons.map(pressed => ({ pressed, value: pressed ? 1 : 0 })),
            axes: window.__pad.axes.slice()
        }];
        if (tauri) {
            window.__invoked = [];
            window.__imported = imported;
            window.__discTarget = discTarget;
            window.fetch = url => Promise.resolve({ ok: true, blob: () => Promise.resolve(url), text: () => Promise.resolve('') });
            URL.createObjectURL = url => 'blob:wiidesk/' + url.split('/').pop();
            window.__TAURI__ = {
                event: { listen: (name, cb) => { (window.__listeners = window.__listeners || {})[name] = cb; return Promise.resolve(); } },
                core: {
                    invoke: (cmd, args) => {
                        if (cmd === 'steam_import') return Promise.resolve(window.__imported);
                        if (cmd === 'disc_launch_target') return Promise.resolve(window.__discTarget);
                        window.__invoked.push([cmd, args]);
                        return Promise.resolve();
                    }
                }
            };
        }
    }, { tauri, channels, imported, hidden, discTarget });
    await page.goto(INDEX);
    await page.waitForFunction(() => window.Nav && Nav.focused() && Nav.focused().matches('.grid .ch'));
}

const frames = (page, n = 3) => page.evaluate(n => new Promise(done => {
    const step = () => (n-- > 0 ? requestAnimationFrame(step) : done());
    step();
}), n);

async function pad(page, name) {
    await page.evaluate(i => { window.__pad.buttons[i] = true; }, BUTTON[name]);
    await frames(page);
    await page.evaluate(i => { window.__pad.buttons[i] = false; }, BUTTON[name]);
    await frames(page);
}

const emit = (page, payload, name = 'nav') => page.evaluate(([n, p]) => window.__listeners[n]({ payload: p }), [name, payload]);

const DEFAULT_TITLES = ['Disc Channel', 'Mii Channel', 'Photo Channel', 'Wii Shop Channel', 'News Channel', 'YouTube', 'Web Browser'];

const focusTitle = (page, title) => page.evaluate(title => {
    const el = Array.from(document.querySelectorAll('.grid .ch.occupied'))
        .find(ch => (ch.querySelector('.tag') || {}).textContent === title);
    el.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, movementX: 1, movementY: 0 }));
}, title);

const focusedIndex = page => page.evaluate(() => Array.from(document.querySelectorAll('.grid .ch')).indexOf(Nav.focused()));
const focusedClass = page => page.evaluate(() => Nav.focused().className);
const played = (page, file) => page.evaluate(f => window.__played.filter(s => s === f).length, file);
const menuPage = page => page.evaluate(() => currentMenuPage);
const visible = (page, selector) => page.evaluate(s => document.querySelector(s).getClientRects().length > 0, selector);

test('menu renders the channel grid with focus on the first tile', async ({ page }) => {
    await boot(page);
    await expect(page.locator('.grid .ch.occupied')).toHaveCount(CHANNELS.length);
    await expect(page.locator('.grid .ch-c')).toHaveCount(2);
    expect(await focusedIndex(page)).toBe(0);
    expect(await played(page, 'startup.mp3')).toBe(1);
    await page.waitForTimeout(7000);
    await page.screenshot({ path: path.join(SHOTS, 'menu.png') });
});

test('D-pad moves focus, plays one hover sound per move, and pops the name pill after a delay', async ({ page }) => {
    await boot(page);
    await pad(page, 'right');
    expect(await focusedIndex(page)).toBe(1);
    expect(await played(page, 'button-hover.mp3')).toBe(1);
    const pill = page.locator('.grid .ch.focused .tag');
    await expect(pill).toHaveText('Block Builder');
    expect(Number(await pill.evaluate(el => getComputedStyle(el).opacity))).toBeLessThan(0.5);
    await expect.poll(() => pill.evaluate(el => Number(getComputedStyle(el).opacity))).toBe(1);
    await pad(page, 'down');
    expect(await focusedIndex(page)).toBe(5);
    expect(await played(page, 'button-hover.mp3')).toBe(2);
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(SHOTS, 'focus-moved.png') });
});

test('right on the last column turns to the next page and left turns back', async ({ page }) => {
    await boot(page);
    for (let i = 0; i < 3; i++) await pad(page, 'right');
    expect(await focusedIndex(page)).toBe(3);
    await pad(page, 'right');
    expect(await focusedIndex(page)).toBe(12);
    expect(await menuPage(page)).toBe(2);
    expect(await played(page, 'nextprev.mp3')).toBe(1);
    await pad(page, 'right');
    expect(await focusedIndex(page)).toBe(13);
    await pad(page, 'left');
    await pad(page, 'left');
    expect(await focusedIndex(page)).toBe(3);
    expect(await menuPage(page)).toBe(1);
    await pad(page, 'left');
    for (let i = 0; i < 3; i++) await pad(page, 'left');
    expect(await focusedIndex(page)).toBe(0);
});

test('bumpers and triggers both change pages and keep the grid position', async ({ page }) => {
    await boot(page);
    await pad(page, 'down');
    await pad(page, 'rb');
    expect(await menuPage(page)).toBe(2);
    expect(await focusedIndex(page)).toBe(16);
    await pad(page, 'rb');
    expect(await menuPage(page)).toBe(2);
    await pad(page, 'lt');
    expect(await menuPage(page)).toBe(1);
    expect(await focusedIndex(page)).toBe(4);
    await pad(page, 'rt');
    expect(await menuPage(page)).toBe(2);
    await pad(page, 'lb');
    expect(await menuPage(page)).toBe(1);
    await page.waitForTimeout(500);
    await expect.poll(() => page.evaluate(() => document.querySelector('.grid').scrollLeft)).toBe(0);
});

test('down from the bottom row reaches the dock, which moves left and right and returns up', async ({ page }) => {
    await boot(page);
    for (let i = 0; i < 3; i++) await pad(page, 'down');
    expect(await focusedClass(page)).toContain('wii-btn');
    await pad(page, 'right');
    expect(await focusedClass(page)).toContain('diary-btn');
    await pad(page, 'left');
    expect(await focusedClass(page)).toContain('wii-btn');
    await pad(page, 'up');
    expect(await focusedIndex(page)).toBe(8);
    await pad(page, 'right');
    await pad(page, 'right');
    await pad(page, 'down');
    expect(await focusedClass(page)).toContain('diary-btn');
    await pad(page, 'b');
    expect(await focusedIndex(page)).toBe(10);
    await pad(page, 'b');
    expect(await focusedIndex(page)).toBe(10);
});

test('A on the Wii dock button opens settings and B backs out to the dock', async ({ page }) => {
    await boot(page);
    for (let i = 0; i < 3; i++) await pad(page, 'down');
    await pad(page, 'a');
    await expect(page.locator('#wiiMainView')).toBeVisible();
    expect(await focusedClass(page)).toContain('mngch');
    await pad(page, 'right');
    expect(await focusedClass(page)).toContain('stngs');
    await pad(page, 'b');
    await expect(page.locator('.settings')).toBeHidden();
    await frames(page);
    expect(await focusedClass(page)).toContain('wii-btn');
});

test('A opens the Start banner, A on Start launches through Rust, and the id stays 64-bit', async ({ page }) => {
    await boot(page, { tauri: true });
    await focusTitle(page, 'Game Streaming');
    expect(await page.locator('.grid .ch.focused .tag').textContent()).toBe('Game Streaming');
    await emit(page, { kind: 'press', key: 'a' });
    await expect(page.locator('.ch-selection')).toBeVisible();
    await expect(page.locator('#previewTitle')).toHaveText('Game Streaming');
    await frames(page);
    expect(await focusedClass(page)).toContain('letsago');
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(SHOTS, 'start-banner.png') });
    await emit(page, { kind: 'press', key: 'a' });
    const invoked = await page.evaluate(() => window.__invoked);
    expect(invoked).toEqual([['launch', { target: 'steam://rungameid/17552810440947990528' }]]);
});

test('B on the banner returns to the grid, and Wii Menu does the same with A', async ({ page }) => {
    await boot(page, { tauri: true });
    await emit(page, { kind: 'press', key: 'a' });
    await expect(page.locator('.ch-selection')).toBeVisible();
    await emit(page, { kind: 'press', key: 'b' });
    await expect(page.locator('.ch-selection')).toBeHidden();
    await frames(page);
    expect(await focusedIndex(page)).toBe(0);
    await emit(page, { kind: 'press', key: 'a' });
    await expect(page.locator('.ch-selection')).toBeVisible();
    await emit(page, { kind: 'move', dir: 'left' });
    expect(await focusedClass(page)).toContain('menu-return');
    await emit(page, { kind: 'press', key: 'a' });
    await expect(page.locator('.ch-selection')).toBeHidden();
    expect(await page.evaluate(() => window.__invoked)).toEqual([]);
});

test('a channel without a target disables Start and focuses Wii Menu', async ({ page }) => {
    await boot(page, { channels: [{ id: 'empty', title: 'No Target' }] });
    await pad(page, 'a');
    await expect(page.locator('.ch-selection')).toBeVisible();
    await frames(page);
    expect(await focusedClass(page)).toContain('menu-return');
    await expect(page.locator('.letsago')).toHaveClass(/disabled-btn/);
});

test('Start opens the Wii Home menu and B or Start closes it', async ({ page }) => {
    await boot(page);
    await pad(page, 'start');
    await expect(page.locator('.home-menu')).toBeVisible();
    expect(await played(page, 'home-in.mp3')).toBe(1);
    await frames(page);
    expect(await focusedClass(page)).toContain('backtomenu');
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SHOTS, 'home-menu.png') });
    await pad(page, 'b');
    await expect(page.locator('.home-menu')).toBeHidden();
    await pad(page, 'start');
    await expect(page.locator('.home-menu')).toBeVisible();
    await pad(page, 'start');
    await expect(page.locator('.home-menu')).toBeHidden();
    expect(await focusedIndex(page)).toBe(0);
});

test('Home menu Wii Menu asks to return, and B answers No', async ({ page }) => {
    await boot(page);
    await pad(page, 'start');
    await pad(page, 'a');
    await expect(page.locator('.returndialog')).toBeVisible();
    await frames(page);
    expect(await page.evaluate(() => Nav.focused().textContent)).toBe('No');
    await pad(page, 'b');
    await expect(page.locator('.returndialog')).toBeHidden();
    await expect(page.locator('.home-menu')).toBeVisible();
});

test('Guide does nothing in the app', async ({ page }) => {
    await boot(page);
    await pad(page, 'guide');
    await expect(page.locator('.home-menu')).toBeHidden();
    expect(await focusedIndex(page)).toBe(0);
    expect(await played(page, 'button-hover.mp3')).toBe(0);
});

test('right stick moves the pointer, hover focuses once, and A activates what is under it', async ({ page }) => {
    await boot(page);
    await expect(page.locator('#pointer')).toBeHidden();
    await page.evaluate(() => { window.__pad.axes[2] = 0.5; });
    await page.waitForFunction(() => Nav.pointer().shown && Nav.focused().matches('.grid .ch.occupied') &&
        Array.from(document.querySelectorAll('.grid .ch')).indexOf(Nav.focused()) !== 0);
    await page.evaluate(() => { window.__pad.axes[2] = 0; });
    const title = await page.locator('.grid .ch.focused .tag').textContent();
    await frames(page);
    await expect(page.locator('#pointer')).toBeVisible();
    const box = await page.locator('.grid .ch.focused').boundingBox();
    const at = await page.evaluate(() => Nav.pointer());
    expect(at.x).toBeGreaterThanOrEqual(box.x);
    expect(at.x).toBeLessThanOrEqual(box.x + box.width);
    expect(at.y).toBeGreaterThanOrEqual(box.y);
    expect(at.y).toBeLessThanOrEqual(box.y + box.height);
    const hovers = await played(page, 'button-hover.mp3');
    await frames(page, 10);
    expect(await played(page, 'button-hover.mp3')).toBe(hovers);
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(SHOTS, 'pointer.png') });
    await pad(page, 'a');
    await expect(page.locator('.ch-selection')).toBeVisible();
    await expect(page.locator('#previewTitle')).toHaveText(title);
});

test('a D-pad move snaps the pointer onto the newly focused tile', async ({ page }) => {
    await boot(page, { tauri: true });
    await emit(page, { kind: 'pointer', dx: 0.0, dy: 0.0001 });
    await emit(page, { kind: 'move', dir: 'right' });
    const box = await page.locator('.grid .ch.focused').boundingBox();
    const at = await page.evaluate(() => Nav.pointer());
    expect(Math.round(at.x)).toBe(Math.round(box.x + box.width / 2));
    expect(Math.round(at.y)).toBe(Math.round(box.y + box.height / 2));
});

test('A with the pointer over empty space activates the D-pad focus', async ({ page }) => {
    await boot(page, { tauri: true });
    await focusTitle(page, 'Kart Racer');
    await emit(page, { kind: 'pointer', dx: -0.5, dy: -0.5 });
    expect(await page.evaluate(() => Nav.pointer())).toMatchObject({ x: 0, y: 0 });
    expect(await page.locator('.grid .ch.focused .tag').textContent()).toBe('Kart Racer');
    await emit(page, { kind: 'press', key: 'a' });
    await expect(page.locator('#previewTitle')).toHaveText('Kart Racer');
});

test('left stick moves focus and never moves the pointer', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => { window.__pad.axes[0] = 0.9; });
    await frames(page);
    await page.evaluate(() => { window.__pad.axes[0] = 0; });
    await frames(page);
    expect(await focusedIndex(page)).toBe(1);
    await expect(page.locator('#pointer')).toBeHidden();
});

test('inside Tauri only Rust events drive the menu, so a browser pad press does not double up', async ({ page }) => {
    await boot(page, { tauri: true });
    await pad(page, 'right');
    await pad(page, 'a');
    expect(await focusedIndex(page)).toBe(0);
    await expect(page.locator('.ch-selection')).toBeHidden();
    await emit(page, { kind: 'move', dir: 'right' });
    expect(await focusedIndex(page)).toBe(1);
    expect(await played(page, 'button-hover.mp3')).toBe(1);
});

test('keyboard arrows, Enter, Backspace and Escape follow the same map', async ({ page }) => {
    await boot(page);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowDown');
    expect(await focusedIndex(page)).toBe(5);
    await page.keyboard.press('PageDown');
    expect(await menuPage(page)).toBe(2);
    await page.keyboard.press('PageUp');
    await page.keyboard.press('Enter');
    await expect(page.locator('.ch-selection')).toBeVisible();
    await page.keyboard.press('Backspace');
    await expect(page.locator('.ch-selection')).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(page.locator('.home-menu')).toBeVisible();
});

test('launching outside the app explains why instead of failing silently', async ({ page }) => {
    await boot(page);
    await pad(page, 'a');
    await frames(page);
    await pad(page, 'a');
    await expect(page.locator('#wiiDialogOverlay')).toBeVisible();
    await expect(page.locator('#wiiDialogMessage')).toContainText('needs the WiiDesk app');
    await pad(page, 'b');
    await expect(page.locator('#wiiDialogOverlay')).toBeHidden();
});

const clockAt = async (page, when) => {
    await page.clock.install({ time: when });
    await page.goto(INDEX);
    await page.clock.runFor(1000);
};

test('the clock is 12-hour with AM/PM and the date is month/day', async ({ page }) => {
    await boot(page);
    await clockAt(page, new Date(2026, 11, 6, 21, 5));
    await expect(page.locator('#hour')).toHaveText('9:05 PM');
    await expect(page.locator('#date')).toHaveText('Sun 12/6');
    await expect(page.locator('#date2')).toHaveText('Sun 12/6');
});

test('midnight and noon read 12 AM and 12 PM, single-digit minutes keep their zero', async ({ page }) => {
    await boot(page);
    const fmt = d => page.evaluate(ms => [formatTime(new Date(ms)), formatDate(new Date(ms))], d.getTime());
    expect(await fmt(new Date(2026, 0, 31, 0, 30))).toEqual(['12:30 AM', 'Sat 1/31']);
    expect(await fmt(new Date(2026, 8, 9, 12, 0))).toEqual(['12:00 PM', 'Wed 9/9']);
    expect(await fmt(new Date(2026, 5, 15, 23, 59))).toEqual(['11:59 PM', 'Mon 6/15']);
});

const ART = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="460" height="215"><rect width="460" height="215" fill="#d94"/><circle cx="230" cy="107" r="70" fill="#fff"/></svg>');
const IMPORTED = [
    { id: 'shortcut-4086832152', title: 'Heroic', target: 'steam://rungameid/17552810437114855424', art: ART },
    { id: 'steam-620', title: 'Portal 2', target: 'steam://rungameid/620', art: 'steam-art/missing/header.jpg' },
    { id: 'steam-400', title: 'Portal', target: 'steam://rungameid/400', art: null }
];
const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem('wiidesk-channels')));
const tileTitles = page => page.evaluate(() => Array.from(document.querySelectorAll('.grid .ch.occupied .tag')).map(t => t.textContent));

test('imported Steam games follow the manual channels and show art or a clean fallback tile', async ({ page }) => {
    await boot(page, { tauri: true, channels: CHANNELS.slice(0, 2), imported: IMPORTED });
    const titles = DEFAULT_TITLES.concat(['Kart Racer', 'Block Builder', 'Heroic', 'Portal 2', 'Portal']);
    await page.waitForFunction(n => document.querySelectorAll('.grid .ch.occupied').length === n, titles.length);
    expect(await tileTitles(page)).toEqual(titles);
    await expect(page.locator('.grid .ch.occupied').nth(9).locator('img.custom-art-icon')).toHaveAttribute('src', ART);
    await expect(page.locator('.grid .ch.occupied').nth(10).locator('.custom-art-initial')).toHaveText('P');
    await expect(page.locator('.grid .ch.occupied').nth(11).locator('.custom-art-initial')).toHaveText('P');
    await page.waitForFunction(() => document.querySelectorAll('.grid .ch.occupied img.custom-art-icon').length === 1);
    expect((await stored(page)).map(ch => ch.id)).toEqual([
        'disc', 'mii', 'photo', 'shop', 'news', 'youtube', 'browser',
        'game-0', 'game-1', 'shortcut-4086832152', 'steam-620', 'steam-400'
    ]);
});

test('an imported shortcut launches with its full 64-bit id', async ({ page }) => {
    await boot(page, { tauri: true, channels: [], imported: IMPORTED });
    await page.waitForFunction(n => document.querySelectorAll('.grid .ch.occupied').length === n, DEFAULT_TITLES.length + 3);
    await focusTitle(page, 'Heroic');
    await emit(page, { kind: 'press', key: 'a' });
    await emit(page, { kind: 'press', key: 'a' });
    expect(await page.evaluate(() => window.__invoked)).toEqual([['launch', { target: 'steam://rungameid/17552810437114855424' }]]);
});

test('a reimport keeps manual order, refreshes art, drops uninstalled games and honors removed ones', async ({ page }) => {
    const saved = [
        { id: 'steam-400', title: 'Portal', target: 'steam://rungameid/400', source: 'steam' },
        { id: 'game-0', title: 'Kart Racer', target: 'steam://rungameid/1000' },
        { id: 'steam-gone', title: 'Uninstalled', target: 'steam://rungameid/9', source: 'steam' },
        { id: 'steam-620', title: 'My Portal Name', target: 'steam://rungameid/620', source: 'steam' }
    ];
    await boot(page, { tauri: true, channels: saved, imported: IMPORTED, hidden: ['shortcut-4086832152'] });
    await page.waitForFunction(n => document.querySelectorAll('.grid .ch.occupied').length === n, DEFAULT_TITLES.length + 3);
    expect(await tileTitles(page)).toEqual(DEFAULT_TITLES.concat(['Portal', 'Kart Racer', 'My Portal Name']));
    expect((await stored(page)).find(ch => ch.id === 'steam-620').steamArt).toBe('steam-art/missing/header.jpg');
});

test('removing an imported channel hides it from later imports, and a reset brings it back', async ({ page }) => {
    await boot(page, { tauri: true, channels: [], imported: IMPORTED });
    await page.waitForFunction(n => document.querySelectorAll('.grid .ch.occupied').length === n, DEFAULT_TITLES.length + 3);
    await page.evaluate(() => {
        cmChannels = userChannels.filter(ch => ch.id !== 'shortcut-4086832152');
        cmPersist();
    });
    expect(await page.evaluate(() => WiiDeskStorage.load('wiidesk-hidden-imports', []))).toEqual(['shortcut-4086832152']);
    await page.evaluate(async () => {
        userChannels = mergeImports(userChannels, window.__imported.map(steamChannel), WiiDeskStorage.load('wiidesk-hidden-imports', []));
        renderMainMenuGrid();
    });
    expect(await tileTitles(page)).toEqual(DEFAULT_TITLES.concat(['Portal 2', 'Portal']));
    await page.evaluate(async () => {
        resetChannels();
        await importSteam();
        renderMainMenuGrid();
    });
    expect(await tileTitles(page)).toEqual([
        'Disc Channel', 'Mii Channel', 'Photo Channel', 'Wii Shop Channel', 'News Channel',
        'YouTube', 'Web Browser', 'Heroic', 'Portal 2', 'Portal'
    ]);
});

test('without the app nothing is imported and the saved channels stay as they are', async ({ page }) => {
    await boot(page, { channels: CHANNELS.slice(0, 3), imported: IMPORTED });
    await expect(page.locator('.grid .ch.occupied')).toHaveCount(3);
});

test('every @keyframes rule in the stylesheet is used', () => {
    const css = fs.readFileSync(path.resolve(__dirname, '../../ui/css/style.css'), 'utf8');
    const unused = [...css.matchAll(/@keyframes\s+([\w-]+)/g)]
        .map(m => m[1])
        .filter(name => css.split(name).length < 3);
    expect(unused).toEqual([]);
});

const LOOP = 'file://' + path.resolve(__dirname, 'fixtures/loop.webm');
const HERO = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="620"><rect width="1920" height="620" fill="#36c"/></svg>');
const MOTION = [
    { id: 'steam-1', title: 'Hero Game', target: 'steam://rungameid/1', source: 'steam', steamArt: ART, steamHero: HERO },
    { id: 'steam-2', title: 'Loop Game', target: 'steam://rungameid/2', source: 'steam', steamArt: ART, loopSrc: LOOP },
    { id: 'steam-3', title: 'Plain Game', target: 'steam://rungameid/3', source: 'steam', steamArt: ART },
    { id: 'steam-4', title: 'No Art', target: 'steam://rungameid/4', source: 'steam' }
];
const tileMedia = (page, index) => page.evaluate(i => {
    const el = document.querySelectorAll('.grid .ch.occupied')[i].querySelector('.custom-art-icon');
    return el && { tag: el.tagName, src: el.getAttribute('src'), kenburns: el.classList.contains('kenburns'), paused: el.paused };
}, index);

test('the focused channel pans its hero art, and the tile art comes back when focus leaves', async ({ page }) => {
    await boot(page, { channels: MOTION });
    expect(await tileMedia(page, 0)).toMatchObject({ src: HERO, kenburns: true });
    await pad(page, 'right');
    expect(await tileMedia(page, 0)).toMatchObject({ src: ART, kenburns: false });
});

test('a channel without a hero pans its tile art, and one with no art has nothing to pan', async ({ page }) => {
    await boot(page, { channels: MOTION });
    await pad(page, 'right');
    await pad(page, 'right');
    expect(await tileMedia(page, 2)).toMatchObject({ src: ART, kenburns: true });
    await pad(page, 'right');
    expect(await tileMedia(page, 3)).toBeNull();
});

test('a loop starts when its channel gets focus and is paused again when focus leaves', async ({ page }) => {
    await boot(page, { channels: MOTION });
    expect(await tileMedia(page, 1)).toMatchObject({ tag: 'VIDEO', src: LOOP, kenburns: false });
    expect(await played(page, 'loop.webm')).toBe(0);
    await pad(page, 'right');
    expect(await played(page, 'loop.webm')).toBe(1);
    await pad(page, 'right');
    expect((await tileMedia(page, 1)).paused).toBe(true);
    expect(await played(page, 'loop.webm')).toBe(1);
});

test('reduced motion keeps loops paused and the hero still', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await boot(page, { channels: MOTION });
    expect(await tileMedia(page, 0)).toMatchObject({ src: ART, kenburns: false });
    await pad(page, 'right');
    expect(await played(page, 'loop.webm')).toBe(0);
});

test('the reduce-motion setting stops the pan without the OS preference', async ({ page }) => {
    await boot(page, { channels: MOTION });
    await page.evaluate(() => { userConfig.reduceMotion = true; });
    await pad(page, 'right');
    await pad(page, 'left');
    expect(await tileMedia(page, 0)).toMatchObject({ kenburns: false });
});

test('opening a channel with a loop previews the loop, and one without previews the hero', async ({ page }) => {
    await boot(page, { channels: MOTION });
    await pad(page, 'a');
    await expect(page.locator('#videoSpec')).toHaveAttribute('src', HERO);
    await pad(page, 'b');
    await pad(page, 'right');
    await pad(page, 'a');
    await page.waitForFunction(src => document.getElementById('videoSpecVid').getAttribute('src') === src, LOOP);
});

const STOCK = [
    { id: 'disc', title: 'Disc Channel', assets: 'assets/channels/', channelart: 'channelart/', source: 'stock' },
    { id: 'mii', title: 'Mii Channel', assets: 'assets/channels/', channelart: 'channelart/', source: 'stock' }
];

test('stock channels from the pack go first, draw their own art page, and stay even if hidden', async ({ page }) => {
    await boot(page, { channels: CHANNELS.slice(0, 2) });
    const pinned = ['disc', 'mii', 'photo', 'shop', 'news', 'youtube', 'browser', 'game-0', 'game-1'];
    const merged = await page.evaluate(stock => mergeImports(userChannels, stock, []).map(ch => ch.id), STOCK);
    expect(merged).toEqual(pinned);
    const hidden = await page.evaluate(stock => mergeImports(userChannels, stock, ['mii']).map(ch => ch.id), STOCK);
    expect(hidden).toEqual(pinned);
    const html = await page.evaluate(stock => channelArtHtml(stock[0]), STOCK);
    expect(html).toBe('<iframe src="channelart/disc/channel.html" tabindex="-1"></iframe>');
});

test('youtube and browser tiles use pack channel art and fall back to a letter if the file is missing', async ({ page }) => {
    await boot(page, { channels: [{ id: 'youtube', title: 'YouTube', target: 'https://www.youtube.com/tv' }] });
    const html = await page.evaluate(() => channelArtHtml({ id: 'youtube', title: 'YouTube' }));
    expect(html).toContain('channelart/youtube.png');
    expect(html).toContain('artFallback(this)');
    const letter = await page.evaluate(() => channelArtHtml({ id: 'no-such-channel', title: 'Zelda' }));
    expect(letter).toContain('channelart/no-such-channel.png');
    await page.evaluate(() => {
        const img = document.createElement('img');
        img.alt = 'Zelda';
        document.body.appendChild(img);
        artFallback(img);
    });
    await expect(page.locator('body > .custom-art-initial')).toHaveText('Z');
});

test('reset and the channel manager keep the stock set in its upstream slots', async ({ page }) => {
    await boot(page, { channels: CHANNELS.slice(0, 1) });
    const afterReset = await page.evaluate(() => {
        resetChannels();
        return userChannels.map(ch => ch.id);
    });
    expect(afterReset).toEqual(['disc', 'mii', 'photo', 'shop', 'news', 'youtube', 'browser']);
    const afterManager = await page.evaluate(() => {
        cmChannels = [{ id: 'youtube', title: 'YouTube', target: 'https://www.youtube.com/tv' }].concat(userChannels);
        cmPersist();
        return userChannels.map(ch => ch.id);
    });
    expect(afterManager).toEqual(['disc', 'mii', 'photo', 'shop', 'news', 'youtube', 'browser']);
    const blocked = await page.evaluate(() => {
        cmChannels = userChannels.slice();
        cmRemoveChannelAt(0);
        return userChannels[0].id;
    });
    expect(blocked).toBe('disc');
});

test('the Disc Channel starts Dolphin, and the Dolphin and Moonlight launchers stay off the menu', async ({ page }) => {
    const DOLPHIN = 'steam://rungameid/9584365790463787008';
    const imported = [
        { id: 'shortcut-11', title: 'Mario Kart Wii', target: 'steam://rungameid/10222941433543786496' },
        { id: 'shortcut-12', title: 'Hogwarts Legacy', target: 'steam://rungameid/15966534093915553792' }
    ];
    await boot(page, { tauri: true, channels: [], imported, discTarget: DOLPHIN });
    await page.waitForFunction(n => document.querySelectorAll('.grid .ch.occupied').length === n, DEFAULT_TITLES.length + 2);
    expect(await tileTitles(page)).toEqual(DEFAULT_TITLES.concat(['Mario Kart Wii', 'Hogwarts Legacy']));
    expect((await stored(page)).find(ch => ch.id === 'disc').target).toBe(DOLPHIN);
    await focusTitle(page, 'Disc Channel');
    await emit(page, { kind: 'press', key: 'a' });
    await expect(page.locator('.ch-selection')).toBeVisible();
    await expect(page.locator('.letsago')).not.toHaveClass(/disabled-btn/);
    await emit(page, { kind: 'press', key: 'a' });
    expect(await page.evaluate(() => window.__invoked)).toEqual([['launch', { target: DOLPHIN }]]);
});

test('without a Dolphin shortcut the Disc Channel has no Start action', async ({ page }) => {
    await boot(page, { tauri: true, channels: [], imported: [], discTarget: null });
    const disc = (await stored(page)).find(ch => ch.id === 'disc');
    expect(disc.target).toBeUndefined();
    await focusTitle(page, 'Disc Channel');
    await emit(page, { kind: 'press', key: 'a' });
    await expect(page.locator('.letsago')).toHaveClass(/disabled-btn/);
    await emit(page, { kind: 'press', key: 'a' });
    expect(await page.evaluate(() => window.__invoked)).toEqual([]);
});

test('the pointer over an empty slot, even one on the next page, changes neither focus nor page', async ({ page }) => {
    await boot(page, { tauri: true, channels: CHANNELS.slice(0, 2) });
    await emit(page, { kind: 'pointer', dx: 0, dy: 0.0001 });
    const target = await page.evaluate(() => {
        const slots = Array.from(document.querySelectorAll('.grid .ch.blank'))
            .map(el => el.getBoundingClientRect())
            .filter(r => r.left < innerWidth && r.right > 0);
        const r = slots[slots.length - 1];
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    const at = await page.evaluate(() => Nav.pointer());
    await emit(page, { kind: 'pointer', dx: (Math.min(target.x, 1919) - at.x) / 1920, dy: (target.y - at.y) / 1920 });
    expect(await page.evaluate(() => document.elementFromPoint(Nav.pointer().x, Nav.pointer().y).closest('.ch').classList.contains('blank'))).toBe(true);
    expect(await menuPage(page)).toBe(1);
    expect(await page.evaluate(() => Nav.focused().classList.contains('blank'))).toBe(false);
});

test('every class and id in the stylesheets is used by the markup or scripts, or by the pack-only splash', () => {
    const read = f => fs.readFileSync(path.join(__dirname, '../../ui', f), 'utf8');
    const css = ['css/style.css', 'css/base.css'].map(read).join('').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{[^}]*\}/g, '{}');
    const src = ['index.html', ...fs.readdirSync(path.join(__dirname, '../../ui/js')).map(f => 'js/' + f)].map(read).join('');
    const packOnly = ['warning', 'warning-container', 'warn-icon', 'desc'];
    const unused = [...new Set([...css.matchAll(/[.#]([a-zA-Z_][\w-]*)/g)].map(m => m[1]))]
        .filter(name => !src.includes(name) && !packOnly.includes(name));
    expect(unused).toEqual([]);
});

test('the dashed add tile stays reachable by D-pad and on screen at the end of a long list', async ({ page }) => {
    const many = Array.from({ length: 40 }, (_, i) => ({ id: 'game-' + i, title: 'Game ' + i, target: 'steam://rungameid/' + (2000 + i) }));
    await boot(page, { channels: many });
    await page.click('.wii-btn');
    await page.click('#openChannelManagerBtn');
    await page.waitForFunction(() => Nav.focused() && Nav.focused().closest('#channelManagerView'));
    const wrap = page.locator('.cm-wrap');
    expect(await wrap.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
    const add = page.locator('.cm-add-tile');
    expect(await add.evaluate(el => el.getBoundingClientRect().bottom > innerHeight)).toBe(true);
    for (let i = 0; i < 80 && !(await add.evaluate(el => el.classList.contains('focused'))); i++) await pad(page, 'down');
    await expect(add).toHaveClass(/focused/);
    const box = await add.evaluate(el => {
        const r = el.getBoundingClientRect();
        const bar = document.querySelector('#channelManagerView .bottombar').getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, barTop: bar.top };
    });
    expect(box.top).toBeGreaterThan(0);
    expect(box.bottom).toBeLessThanOrEqual(box.barTop);
    await page.screenshot({ path: path.join(SHOTS, 'manager-add-tile.png') });
});

test('the Edit screen shows Steam art for a Steam game, the hero for its preview, and a ? only when there is none', async ({ page }) => {
    const channels = [
        { id: 'steam-1', title: 'Hero Game', target: 'steam://rungameid/1', source: 'steam', steamArt: ART, steamHero: HERO },
        { id: 'steam-3', title: 'Plain Game', target: 'steam://rungameid/3', source: 'steam', steamArt: ART },
        { id: 'custom-1', title: 'Mine', target: 'steam://rungameid/4', customArt: { icon: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' } },
        { id: 'custom-2', title: 'Bare', target: 'steam://rungameid/5' }
    ];
    await boot(page, { channels });
    await page.evaluate(() => { cmChannels = userChannels.slice(); cmRenderGrid(); });
    const edit = async title => {
        const index = await page.evaluate(t => cmChannels.findIndex(ch => ch.title === t), title);
        await page.evaluate(i => cmOpenEditModal(i), index);
        return page.evaluate(() => ({
            icon: document.querySelector('#cmIconPreview img') && document.querySelector('#cmIconPreview img').getAttribute('src'),
            wide: document.querySelector('#cmPreviewImagePreview img') && document.querySelector('#cmPreviewImagePreview img').getAttribute('src'),
            iconText: document.getElementById('cmIconPreview').textContent
        }));
    };
    expect(await edit('Hero Game')).toMatchObject({ icon: ART, wide: HERO });
    expect(await edit('Plain Game')).toMatchObject({ icon: ART, wide: ART });
    expect(await edit('Mine')).toMatchObject({ icon: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==' });
    await edit('Bare');
    await page.waitForFunction(() => document.getElementById('cmIconPreview').textContent === '?');
    await page.evaluate(() => cmOpenEditModal(cmChannels.findIndex(ch => ch.title === 'Hero Game')));
    await page.screenshot({ path: path.join(SHOTS, 'edit-steam-art.png') });
    await page.click('#cmSave');
    expect((await stored(page)).find(ch => ch.id === 'steam-1').steamArt).toBe(ART);
});

const splashState = page => page.evaluate(() => ({
    warning: !!document.querySelector('.splash .warning') && document.querySelector('.splash .warning').getClientRects().length > 0,
    welcome: !!document.querySelector('.welcomeback') && document.querySelector('.welcomeback').getClientRects().length > 0
}));

test('a cold start still waits on the health warning, and shows no welcome-back screen', async ({ page }) => {
    await page.route('**/assets/splash.html', route => route.fulfill({ body: '<div class="warning">warning</div>' }));
    await boot(page);
    expect(await splashState(page)).toEqual({ warning: true, welcome: false });
});

test('HOME > Wii Menu > Yes reloads into the welcome-back screen, which gives way to the menu after 7 s', async ({ page }) => {
    await page.route('**/assets/splash.html', route => route.fulfill({ body: '<div class="warning">warning</div>' }));
    await boot(page);
    await Promise.all([page.waitForEvent('load'), page.evaluate(() => rm2())]);
    expect(await splashState(page)).toEqual({ warning: false, welcome: true });
    expect(await page.evaluate(() => sessionStorage.getItem('wiidesk-skipwarn'))).toBeNull();
    await expect.poll(async () => (await splashState(page)).welcome, { timeout: 9000 }).toBe(false);
    await expect(page.locator('.main-menu')).not.toHaveClass(/disabled/);
});

test('while a game runs the menu music stays off, and game-over brings back the welcome-back screen and the music', async ({ page }) => {
    await boot(page, { tauri: true });
    await page.evaluate(() => { document.querySelector('.splash').innerHTML = '<div class="warning">warning</div>'; });
    await page.evaluate(() => { bgMusicToggle(true); gameStarted(); bgMusicToggle(true); });
    expect(await page.evaluate(() => ({ held: musicHeld, paused: bgMusicAudio.paused }))).toEqual({ held: true, paused: true });
    await emit(page, true, 'game-over');
    expect((await splashState(page)).welcome).toBe(true);
    expect(await page.evaluate(() => musicHeld)).toBe(false);
    await expect.poll(async () => (await splashState(page)).welcome, { timeout: 9000 }).toBe(false);
});

test('a launch that never started brings the menu back without the welcome-back screen', async ({ page }) => {
    await boot(page, { tauri: true });
    await page.evaluate(() => gameStarted());
    await emit(page, false, 'game-over');
    expect((await splashState(page)).welcome).toBe(false);
    expect(await page.evaluate(() => musicHeld)).toBe(false);
});

test('Edit shows the built-in channel art page for a stock channel and its preview video in the wide box', async ({ page }) => {
    await boot(page, { channels: CHANNELS.slice(0, 2) });
    await page.evaluate(stock => { cmChannels = mergeImports(userChannels, stock, []); cmRenderGrid(); }, [
        { id: 'news', title: 'News Channel', assets: 'assets/channels/', channelart: 'channelart/', videoformat: 'mp4', source: 'stock' },
        { id: 'mii', title: 'Mii Channel', assets: 'assets/channels/', channelart: 'channelart/', source: 'stock' }
    ]);
    const previews = title => page.evaluate(t => {
        cmOpenEditModal(cmChannels.findIndex(ch => ch.title === t));
        const icon = document.querySelector('#cmIconPreview iframe');
        const wide = document.querySelector('#cmPreviewImagePreview img, #cmPreviewImagePreview video');
        return {
            icon: icon && icon.getAttribute('src'),
            wide: wide && wide.getAttribute('src'),
            iconText: document.getElementById('cmIconPreview').textContent
        };
    }, title);
    expect(await previews('Mii Channel')).toEqual({ icon: 'channelart/mii/channel.html', wide: 'assets/channels/mii/video.gif', iconText: '' });
    expect(await previews('News Channel')).toMatchObject({ icon: 'channelart/news/channel.html', wide: 'assets/channels/news/video.mp4' });
});

test('the Message Board opens on the Memo with a Back button that returns to the menu', async ({ page }) => {
    await boot(page);
    await page.click('.diary-btn');
    await expect(page.locator('.msgboard .memo .title')).toHaveText('Memo');
    await expect(page.locator('.msgboard .memo .lines span')).toHaveText(['This is a nice sample letter,', 'with multiple lines.']);
    await expect(page.locator('.msgboard .opened .back')).toBeVisible();
    await page.click('.msgboard .opened .back');
    await expect(page.locator('.msgboard')).toBeHidden();
    await page.click('.diary-btn');
    await expect(page.locator('.msgboard')).toBeVisible();
    await pad(page, 'b');
    await expect(page.locator('.msgboard')).toBeHidden();
});

test('the welcome-back screen uses upstream markup: inside .splash, with the tip at the bottom and the animation 70vw wide from 10vh down', async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('wiidesk-skipwarn', 'true'));
    await boot(page);
    const layout = await page.evaluate(() => {
        const welcome = document.querySelector('.welcomeback');
        const tip = welcome.querySelector('.tip').getBoundingClientRect();
        const gif = welcome.querySelector('img.channels');
        const style = getComputedStyle(gif);
        return {
            insideSplash: welcome.parentElement.classList.contains('splash'),
            tip: welcome.querySelector('.tip').textContent.replace(/\s+/g, ' ').trim(),
            homeIcon: !!welcome.querySelector('.tip svg.home-icon'),
            tipOpacity: getComputedStyle(welcome.querySelector('.tip')).opacity,
            tipSizeVw: Math.round(parseFloat(getComputedStyle(welcome.querySelector('.tip')).fontSize) / innerWidth * 1000) / 10,
            tipBottomGap: Math.round((innerHeight - tip.bottom) / innerHeight * 100),
            tipCentered: Math.abs(tip.left + tip.width / 2 - innerWidth / 2) < 2,
            gifWidth: Math.round(parseFloat(style.width) / innerWidth * 100),
            gifTop: Math.round(parseFloat(style.top) / innerHeight * 100)
        };
    });
    expect(layout).toEqual({
        insideSplash: true,
        tip: 'Press the HOME Button to open the Wii menu',
        homeIcon: true,
        tipOpacity: '1',
        tipSizeVw: 2.2,
        tipBottomGap: 5,
        tipCentered: true,
        gifWidth: 70,
        gifTop: 10
    });
});

test('any button dismisses the welcome-back screen early, and nothing behind it opens', async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('wiidesk-skipwarn', 'true'));
    await boot(page);
    expect((await splashState(page)).welcome).toBe(true);
    await pad(page, 'a');
    expect((await splashState(page)).welcome).toBe(false);
    await expect(page.locator('.main-menu')).not.toHaveClass(/disabled/);
    await expect(page.locator('.home-menu')).toBeHidden();
});

test('A from Rust dismisses the welcome-back screen, and so does ESC', async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('wiidesk-skipwarn', 'true'));
    await boot(page, { tauri: true });
    expect((await splashState(page)).welcome).toBe(true);
    await emit(page, { kind: 'press', key: 'a' });
    expect((await splashState(page)).welcome).toBe(false);
    await page.evaluate(() => sessionStorage.setItem('wiidesk-skipwarn', 'true'));
    await page.reload();
    await page.waitForFunction(() => window.Nav);
    expect((await splashState(page)).welcome).toBe(true);
    await page.keyboard.press('Escape');
    expect((await splashState(page)).welcome).toBe(false);
});

test('the welcome-back screen stays up past 3 s and leaves by 7 s', async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('wiidesk-skipwarn', 'true'));
    await boot(page);
    await page.waitForTimeout(4000);
    expect((await splashState(page)).welcome).toBe(true);
    await expect.poll(async () => (await splashState(page)).welcome, { timeout: 4500 }).toBe(false);
});

test('a D-pad move also dismisses the welcome-back screen', async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('wiidesk-skipwarn', 'true'));
    await boot(page);
    expect((await splashState(page)).welcome).toBe(true);
    await pad(page, 'right');
    expect((await splashState(page)).welcome).toBe(false);
    await page.evaluate(() => sessionStorage.setItem('wiidesk-skipwarn', 'true'));
    await page.reload();
    await page.waitForFunction(() => window.Nav);
    expect((await splashState(page)).welcome).toBe(true);
    await page.mouse.move(400, 400);
    await page.mouse.move(420, 410);
    expect((await splashState(page)).welcome).toBe(true);
});

const nextArrow = page => page.evaluate(() => {
    const next = document.querySelector('.next');
    const shown = el => !!el && el.getClientRects().length > 0;
    return { visible: shown(next), plus: next.classList.contains('last') && shown(next.querySelector('.plus')), arrow: shown(next.querySelector('.def')) || shown(next.querySelector('.hover')), page: currentMenuPage };
});

test('the last page shows the plus circle instead of the next arrow, and earlier pages keep the arrow', async ({ page }) => {
    await boot(page);
    expect(await nextArrow(page)).toEqual({ visible: true, plus: false, arrow: true, page: 1 });
    await page.evaluate(() => Nav.page(1));
    expect(await nextArrow(page)).toEqual({ visible: true, plus: true, arrow: false, page: 2 });
    await page.evaluate(() => Nav.page(-1));
    expect(await nextArrow(page)).toEqual({ visible: true, plus: false, arrow: true, page: 1 });
});

test('pressing A on the last-page plus circle stays on the last page', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => Nav.page(1));
    await page.click('.next');
    expect(await menuPage(page)).toBe(2);
});

test('Manage Channels help uses controller buttons, not mouse words', async ({ page }) => {
    await boot(page);
    const hint = await page.locator('.cm-hint').innerText();
    expect(hint).not.toMatch(/drag|click/i);
    for (const button of ['D-pad', 'A', 'B']) expect(hint).toContain(button);
});

test('Edit dialog helper notes sit on their own line under the field name', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => cmOpenAddModal());
    const subs = await page.$$eval('.cm-modal .cm-field-label .cm-sub', els => els.map(el => {
        const label = el.parentElement;
        const range = document.createRange();
        range.selectNodeContents(label.firstChild);
        return { display: getComputedStyle(el).display, belowLabel: el.getBoundingClientRect().top >= range.getBoundingClientRect().bottom - 1, fits: el.scrollWidth <= el.clientWidth + 1 };
    }));
    expect(subs.length).toBe(3);
    for (const sub of subs) expect(sub).toEqual({ display: 'block', belowLabel: true, fits: true });
});
