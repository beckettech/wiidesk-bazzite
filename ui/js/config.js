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
}

function cloneDefaults(obj) {
    return JSON.parse(JSON.stringify(obj));
}

var userConfig = WiiDeskStorage.load('wiidesk-settings', null);
if (!userConfig) {
    userConfig = cloneDefaults(def_config);
    WiiDeskStorage.save('wiidesk-settings', userConfig);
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
]

var userChannels = WiiDeskStorage.load('wiidesk-channels', null);
if (!userChannels) {
    resetChannels();
}

function resetChannels() {
    WiiDeskStorage.save('wiidesk-hidden-imports', []);
    WiiDeskStorage.save('wiidesk-channels', def_channels);
    userChannels = cloneDefaults(def_channels);
}