function showDateTime() {
    var hourDiv = document.getElementById("hour");
    var dateDiv = document.getElementById("date");
    var dateDiary = document.getElementById("date2");

    var date = new Date();
    var dayList = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    var today = `${dayList[date.getDay()]} ${date.getDate()}/${date.getMonth() + 1}`;
    var time = date.getHours() + ":" + date.getMinutes().toString().padStart(2, '0');

    hourDiv.innerText = time;
    dateDiv.innerText = today;
    dateDiary.innerText = today;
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