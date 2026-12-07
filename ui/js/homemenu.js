var homeMenuMusicWasOn = false;

function homeMenuOpen() {
    return $('.home-menu').css('display') !== 'none';
}

function toggleHomeMenu() {
    if (!homeMenuOpen()) {
        homeMenuMusicWasOn = !bgMusicAudio.paused;
        bgMusicToggle(false);
        playSFX('home-in.mp3', userConfig.sfxVol);
        $(".home-menu").css("display", "grid");
        return;
    }
    $(".home-menu").addClass("fadeOut");
    setTimeout(() => {
        $(".home-menu").css("display", "none");
        $(".home-menu").removeClass("fadeOut");
    }, 250);
    playSFX('button-cancel.mp3', userConfig.sfxVol);
    if (homeMenuMusicWasOn) bgMusicToggle(true);
}

window.addEventListener("load", () => {
    document.body.insertAdjacentHTML("beforeend", `
        <div class="home-menu" data-back=".close-pause-menu">
            <div class="bar-top close-pause-menu" data-nav>
                <span>HOME Menu</span>
                <img src="assets/home-close.png" alt="Close" />
            </div>
            <div class="in-between">
                <a class="buttonlike backtomenu" data-nav-default>Wii Menu</a>
            </div>
            <div class="bar-bottom">
                <img src="assets/remote.png" class="remote" alt="" />
                <div>
                    <div class="battery">
                        <div><span>P1</span><img src="assets/power-full.png" alt="" /></div>
                        <div><span>P2</span><img src="assets/power-empty.png" alt="" /></div>
                        <div><span>P3</span><img src="assets/power-empty.png" alt="" /></div>
                        <div><span>P4</span><img src="assets/power-empty.png" alt="" /></div>
                    </div>
                    <div class="text">Wii Remote Settings</div>
                </div>
            </div>
        </div>
        <div class="returndialog" data-back=".closedialog">
            <div class="msgbox">
                <div class="text">
                    Return to the Wii Menu?<br>
                    (Anything not saved will be lost.)
                </div>
                <div class="actions">
                    <a onclick="rm2();">Yes</a>
                    <a class="closedialog" data-nav-default onclick="playSFX('button-cancel.mp3', userConfig.sfxVol)">No</a>
                </div>
            </div>
        </div>
    `);

    $(".close-pause-menu").click(() => {
        if (homeMenuOpen()) toggleHomeMenu();
    });

    $(".backtomenu").click(() => {
        $(".returndialog").css("display", "flex");
        playSFX('button-select-big.mp3', userConfig.sfxVol);
    });

    $(".closedialog").click(() => {
        $(".returndialog").css("display", "none");
    });
});