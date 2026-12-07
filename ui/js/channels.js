function channelIcon(channel) {
    return (channel.customArt && channel.customArt.icon) || channel.steamArt || '';
}

function initialTile(title) {
    var span = document.createElement('span');
    span.className = 'custom-art-initial';
    span.textContent = (title || '?').charAt(0).toUpperCase();
    return span;
}

function artFallback(img) {
    img.replaceWith(initialTile(img.alt));
}

function channelArtHtml(channel) {
    if (channel.channelart) {
        return '<iframe src="' + channel.channelart + channel.id + '/channel.html" tabindex="-1"></iframe>';
    }
    var icon = channelIcon(channel);
    var art = document.createElement('div');
    art.className = 'custom-art';
    if (channel.loopSrc && isVideoSrc(channel.loopSrc)) {
        var video = document.createElement('video');
        video.className = 'custom-art-icon';
        ['muted', 'loop', 'playsinline'].forEach(name => video.setAttribute(name, ''));
        video.setAttribute('preload', 'metadata');
        video.dataset.loop = channel.loopSrc;
        art.appendChild(video);
    } else if (channel.loopSrc || icon) {
        icon = channel.loopSrc || icon;
        art.innerHTML = mediaTag(icon, 'custom-art-icon');
        var img = art.querySelector('img');
        if (img) {
            img.alt = channel.title || '';
            img.setAttribute('onerror', 'artFallback(this)');
        }
    } else {
        art.innerHTML = mediaTag('channelart/' + channel.id + '.png', 'custom-art-icon');
        var img = art.querySelector('img');
        if (img) {
            img.alt = channel.title || '';
            img.setAttribute('onerror', 'artFallback(this)');
        }
    }
    return art.outerHTML;
}

function channelPreviews(channel) {
    var art = channel.customArt || {};
    if (channel.channelart && !art.icon) {
        var stock = channel.assets ? channel.assets + channel.id + '/' : '';
        return {
            iconHtml: channelArtHtml(channel),
            wide: art.previewImage || stock + 'video.' + (channel.videoformat || 'gif')
        };
    }
    var icon = art.icon || channel.steamArt || 'channelart/' + channel.id + '.png';
    return { icon: icon, wide: art.previewImage || channel.steamHero || icon };
}

function steamChannel(entry) {
    return { id: entry.id, title: entry.title, target: entry.target, source: 'steam', steamArt: entry.art || undefined, steamHero: entry.hero || undefined, loopSrc: entry.loop || undefined };
}

function mergeImports(channels, imported, hidden) {
    var fresh = new Map(imported.map(ch => [ch.id, ch]));
    var merged = channels
        .filter(ch => !ch.source || fresh.has(ch.id))
        .map(ch => {
            var latest = fresh.get(ch.id);
            if (!ch.source || !latest) return ch;
            return Object.assign({}, ch, { target: latest.target, steamArt: latest.steamArt, steamHero: latest.steamHero, loopSrc: latest.loopSrc });
        });
    var known = new Set(merged.map(ch => ch.id));
    var added = imported.filter(ch => !known.has(ch.id) && (isPinnedChannel(ch.id) || hidden.indexOf(ch.id) < 0));
    return pinDefaultChannels(added.filter(ch => ch.source === 'stock').concat(merged, added.filter(ch => ch.source !== 'stock')), imported);
}

function applyDiscTarget(channels, discTarget) {
    return channels.map(function (ch) {
        if (ch.id !== 'disc') return ch;
        if (discTarget) return Object.assign({}, ch, { target: discTarget });
        var copy = Object.assign({}, ch);
        delete copy.target;
        return copy;
    });
}

function makeChannel(channeljson) {

    var target = document.querySelector('.grid .ch.blank');

    target.classList.remove('blank');
    target.classList.add('occupied');

    target.setAttribute('data-id' , channeljson.id);

    target.insertAdjacentHTML('afterbegin',

    `
    ${channelArtHtml(channeljson)}
    <div class="onhover" onclick="zip()"></div>
    <span class="tag"></span>
    `
    )
    target.querySelector('.tag').textContent = channeljson.title;
}