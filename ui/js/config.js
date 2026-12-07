function isVideoSrc(src) {
    return typeof src === 'string' && (src.indexOf('data:video/') === 0 || /\.(mp4|webm)(\?|$)/i.test(src));
}

function mediaTag(src, cls, autoplay) {
    if (autoplay === undefined) autoplay = true;
    if (isVideoSrc(src)) {
        return '<video src="' + src + '" class="' + (cls || '') + '"' + (autoplay ? ' autoplay' : '') + ' muted loop playsinline></video>';
    }
    return '<img src="' + src + '" class="' + (cls || '') + '" />';
}

var def_config = {
    musicVol: 0.5,
    sfxVol: 0.2,
    pointerSpeed: 1,
}

function cloneDefaults(obj) {
    return JSON.parse(JSON.stringify(obj));
}

var userConfig = WiiDeskStorage.load('wiidesk-settings', null);
if (!userConfig) {
    userConfig = cloneDefaults(def_config);
    WiiDeskStorage.save('wiidesk-settings', userConfig);
}
if (typeof userConfig.pointerSpeed !== 'number' || userConfig.pointerSpeed <= 0) {
    userConfig.pointerSpeed = def_config.pointerSpeed;
}

function setPointerSpeed(value) {
    userConfig.pointerSpeed = value;
    WiiDeskStorage.save('wiidesk-settings', userConfig);
    syncPointerSpeedButtons();
}

function syncPointerSpeedButtons() {
    var speed = userConfig.pointerSpeed || 1;
    document.querySelectorAll('#settingsPointerSpeed [data-speed]').forEach(function (btn) {
        btn.classList.toggle('selected', Number(btn.dataset.speed) === speed);
    });
}

var THEME_IMAGES = {
    '.wii-btn': 'wii-button',
    '.diary-btn': 'mail-button',
    '.left-btn': 'left-button',
    '.right-btn': 'right-button',
    '.backtowiimenu': 'backtomenu'
};

function refreshThemeImages(name) {
    var prefix = name === 'dark' ? 'dark-' : '';
    Object.keys(THEME_IMAGES).forEach(selector => {
        document.querySelectorAll(selector).forEach(el => {
            el.src = 'assets/' + prefix + THEME_IMAGES[selector] + '.png';
        });
    });
}

function applyTheme(name) {
    document.documentElement.classList.toggle('dark-theme', name === 'dark');
    localStorage.setItem('wiidesk-theme', name);
    refreshThemeImages(name);
}

document.documentElement.classList.toggle('reduce-motion', !!userConfig.reduceMotion);

applyTheme(localStorage.getItem('wiidesk-theme') || 'light');
document.addEventListener('DOMContentLoaded', () => refreshThemeImages(localStorage.getItem('wiidesk-theme') || 'light'));

var STOCK_CHANNELS = [
    { id: 'disc', title: 'Disc Channel', assets: 'assets/channels/', channelart: 'channelart/', source: 'stock' },
    { id: 'mii', title: 'Mii Channel', assets: 'assets/channels/', channelart: 'channelart/', source: 'stock' },
    { id: 'photo', title: 'Photo Channel', assets: 'assets/channels/', channelart: 'channelart/', source: 'stock' },
    { id: 'shop', title: 'Wii Shop Channel', assets: 'assets/channels/', channelart: 'channelart/', source: 'stock' },
    { id: 'news', title: 'News Channel', assets: 'assets/channels/', channelart: 'channelart/', source: 'stock', videoformat: 'mp4' }
];

var def_channels = [
    {
        id: 'youtube',
        title: 'YouTube',
        target: 'https://www.youtube.com/tv'
    },
    {
        id: 'browser',
        title: 'Web Browser',
        target: 'https://duckduckgo.com'
    }
];

var PINNED_IDS = STOCK_CHANNELS.concat(def_channels).map(function (ch) { return ch.id; });

function pinDefaultChannels(channels, extras) {
    var byId = new Map();
    STOCK_CHANNELS.concat(def_channels).concat(extras || []).concat(channels || []).forEach(function (ch) {
        if (ch && ch.id) byId.set(ch.id, ch);
    });
    var pinned = PINNED_IDS.map(function (id) { return byId.get(id); }).filter(Boolean);
    (channels || []).forEach(function (ch) {
        if (PINNED_IDS.indexOf(ch.id) < 0) pinned.push(ch);
    });
    return pinned;
}

function isPinnedChannel(id) {
    return PINNED_IDS.indexOf(id) >= 0;
}

var userChannels = WiiDeskStorage.load('wiidesk-channels', null);
if (!userChannels) {
    resetChannels();
}

function resetChannels() {
    WiiDeskStorage.save('wiidesk-hidden-imports', []);
    userChannels = pinDefaultChannels([]);
    WiiDeskStorage.save('wiidesk-channels', userChannels);
}