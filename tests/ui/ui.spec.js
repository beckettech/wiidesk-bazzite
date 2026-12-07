const path = require('path');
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

async function boot(page, { tauri = false, channels = CHANNELS } = {}) {
    await page.addInitScript(({ tauri, channels }) => {
        localStorage.setItem('wiidesk-channels', JSON.stringify(channels));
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
            window.fetch = url => Promise.resolve({ ok: true, blob: () => Promise.resolve(url) });
            URL.createObjectURL = url => 'blob:wiidesk/' + url.split('/').pop();
            window.__TAURI__ = {
                event: { listen: (name, cb) => { window.__emit = payload => cb({ payload }); return Promise.resolve(); } },
                core: { invoke: (cmd, args) => { window.__invoked.push([cmd, args]); return Promise.resolve(); } }
            };
        }
    }, { tauri, channels });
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

const emit = (page, payload) => page.evaluate(p => window.__emit(p), payload);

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
    await emit(page, { kind: 'move', dir: 'down' });
    expect(await focusedIndex(page)).toBe(4);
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
    await emit(page, { kind: 'pointer', dx: -0.5, dy: -0.5 });
    expect(await page.evaluate(() => Nav.pointer())).toMatchObject({ x: 0, y: 0 });
    expect(await focusedIndex(page)).toBe(0);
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
