var DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function formatDate(date) {
    return `${DAY_NAMES[date.getDay()]} ${date.getMonth() + 1}/${date.getDate()}`;
}

function formatTime(date) {
    var hours = date.getHours();
    var minutes = date.getMinutes().toString().padStart(2, '0');
    return `${hours % 12 || 12}:${minutes} ${hours < 12 ? 'AM' : 'PM'}`;
}

function clockHtml(date) {
    var parts = formatTime(date).split(' ');
    return `${parts[0]}<small> ${parts[1]}</small>`;
}

function showDateTime() {
    var date = new Date();
    document.getElementById("hour").innerHTML = clockHtml(date);
    document.getElementById("date").innerText = formatDate(date);
    document.getElementById("date2").innerText = formatDate(date);
}

function startDateTime() {
    setInterval(showDateTime, 1000);
}

function zip() {
    bgMusicToggle();
    playSFXMulti(userConfig.sfxVol, ['channel-open.mp3', 'button-select.mp3']);
}

function rm2() {
    playSFX('returntomenu.mp3', userConfig.sfxVol);
    setTimeout(() => {document.body.classList.add("fadeOut");}, 1000);
    setTimeout(() => {
        sessionStorage.setItem('wiidesk-skipwarn', 'true');
        location.reload();
    }, 1500);
}

function detectPack() {
    var probe = new Image();
    probe.onload = () => document.documentElement.classList.add('pack');
    probe.src = 'assets/cursor.png';
}

function fetchText(path) {
    return fetch(path)
        .then(r => (r.ok ? r.text() : ''))
        .catch(() => '');
}

function splashGate() {
    return fetchText('assets/splash.html').then(markup => {
        var splash = document.querySelector('.splash');
        if (!markup || !splash) return false;
        splash.innerHTML = markup;
        splash.classList.remove('disabled');
        return new Promise(done => {
            window.splashRelease = () => {
                window.splashRelease = null;
                playSFX('button-select.mp3', userConfig.sfxVol);
                splash.style.opacity = '0';
                setTimeout(() => {
                    splash.classList.add('disabled');
                    done(true);
                }, 3000);
            };
        });
    });
}

async function cameBack() {
    if (sessionStorage.getItem('wiidesk-skipwarn')) {
        sessionStorage.removeItem('wiidesk-skipwarn');
        return showWelcomeBack();
    }
    if (!window.__TAURI__) return false;
    var marked = await window.__TAURI__.core.invoke('take_return_marker').catch(() => false);
    return marked ? showWelcomeBack() : false;
}

function showWelcomeBack() {
    var welcome = document.querySelector('.welcomeback');
    welcome.closest('.splash').classList.remove('disabled');
    welcome.classList.remove('disabled');
    return new Promise(done => {
        var finish = () => {
            clearTimeout(timer);
            window.splashRelease = null;
            welcome.closest('.splash').classList.add('disabled');
            done(true);
        };
        var timer = setTimeout(finish, 3000);
        window.splashRelease = key => {
            if (key === 'start') finish();
        };
    });
}

function startup() {
    var menu = document.querySelector('.main-menu');
    menu.classList.remove('disabled');
    menu.style.animation = 'fadeIn .5s';
    setTimeout(() => { menu.style.animation = ''; }, 500);

    playSFX('startup.mp3', userConfig.musicVol);
    bgMusicToggle();
}
