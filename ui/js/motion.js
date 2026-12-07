var Motion = (function () {
    function reduced() {
        return !!userConfig.reduceMotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }

    function channelOf(el) {
        return el && el.matches('.ch.occupied') ? userChannels.find(ch => ch.id == el.dataset.id) : null;
    }

    function hydrate() {
        document.querySelectorAll('.grid video[data-loop]').forEach(function (video) {
            blobUrl(video.dataset.loop).then(function (url) {
                video.src = url;
            });
        });
    }

    function art(el) {
        return el.querySelector('.custom-art-icon');
    }

    function start(el) {
        var channel = channelOf(el);
        var media = el && art(el);
        if (!channel || !media || reduced()) return;
        if (media.tagName === 'VIDEO') {
            media.play().catch(function () {});
        } else if (!channel.loopSrc) {
            if (channel.steamHero) {
                media.dataset.tile = media.getAttribute('src');
                media.src = channel.steamHero;
            }
            media.classList.add('kenburns');
        }
    }

    function stop(el) {
        var media = el && art(el);
        if (!media) return;
        if (media.tagName === 'VIDEO') {
            media.pause();
            media.currentTime = 0;
            return;
        }
        media.classList.remove('kenburns');
        if (media.dataset.tile) {
            media.src = media.dataset.tile;
            delete media.dataset.tile;
        }
    }

    function focus(previous, next) {
        stop(previous);
        start(next);
    }

    return { hydrate: hydrate, focus: focus, reduced: reduced };
})();
