var bgMusicAudio = new Audio();
bgMusicAudio.loop = true;
bgMusicAudio.volume = userConfig ? userConfig.musicVol : 0.5;

var mediaUrls = {};
var musicHeld = false;

function blobUrl(path) {
    // why: docs/adr/0002-sound-through-blob-urls.md
    if (!window.__TAURI__) return Promise.resolve(path);
    return mediaUrls[path] = mediaUrls[path] || fetch(path)
        .then(r => r.ok ? r.blob() : Promise.reject(new Error(path + ': ' + r.status)))
        .then(blob => URL.createObjectURL(blob));
}

function soundUrl(name) {
    return blobUrl('audio/' + name);
}

function bgMusicToggle(forceToggle) {
    if (musicHeld) return;
    var play = forceToggle !== undefined ? forceToggle : bgMusicAudio.paused;
    if (!play) return bgMusicAudio.pause();
    soundUrl('bg-music.mp3')
        .then(url => {
            if (!bgMusicAudio.src) bgMusicAudio.src = url;
            return bgMusicAudio.play();
        })
        .catch(e => console.log('BG music play failed:', e));
}

function playSFX(name, vol) {
    if (document.hidden) return;
    if (!name) return console.log('playSFX: No file name provided');
    if (vol === undefined) vol = 0.5;

    soundUrl(name)
        .then(url => {
            var sfx = new Audio(url);
            sfx.volume = vol;
            return sfx.play();
        })
        .catch(e => console.log('SFX play failed:', name, e));
}

function playSFXMulti(vol, names) {
    names.forEach(name => playSFX(name, vol));
}
