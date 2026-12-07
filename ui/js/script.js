var DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function formatDate(date) {
    return `${DAY_NAMES[date.getDay()]} ${date.getMonth() + 1}/${date.getDate()}`;
}

function formatTime(date) {
    var hours = date.getHours();
    var minutes = date.getMinutes().toString().padStart(2, '0');
    return `${hours % 12 || 12}:${minutes} ${hours < 12 ? 'AM' : 'PM'}`;
}

function showDateTime() {
    var date = new Date();
    document.getElementById("hour").innerText = formatTime(date);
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
    setTimeout(() => location.reload(), 1500);
}

function startup() {
    var menu = document.querySelector('.main-menu');
    menu.classList.remove('disabled');
    menu.style.animation = 'fadeIn .5s';
    setTimeout(() => { menu.style.animation = ''; }, 500);

    playSFX('startup.mp3', userConfig.musicVol);
    bgMusicToggle();
}