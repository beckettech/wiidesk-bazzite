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
    var icon = channelIcon(channel);
    var art = document.createElement('div');
    art.className = 'custom-art';
    if (icon) {
        art.innerHTML = mediaTag(icon, 'custom-art-icon');
        var img = art.querySelector('img');
        if (img) {
            img.alt = channel.title || '';
            img.setAttribute('onerror', 'artFallback(this)');
        }
    } else {
        art.appendChild(initialTile(channel.title));
    }
    return art.outerHTML;
}

function mergeSteamImport(channels, imported, hidden) {
    var fresh = new Map(imported.map(ch => [ch.id, ch]));
    var merged = channels
        .filter(ch => ch.source !== 'steam' || fresh.has(ch.id))
        .map(ch => {
            var latest = fresh.get(ch.id);
            if (ch.source !== 'steam' || !latest) return ch;
            return Object.assign({}, ch, { target: latest.target, steamArt: latest.art || undefined });
        });
    var known = new Set(merged.map(ch => ch.id));
    imported
        .filter(ch => !known.has(ch.id) && hidden.indexOf(ch.id) < 0)
        .forEach(ch => merged.push({ id: ch.id, title: ch.title, target: ch.target, source: 'steam', steamArt: ch.art || undefined }));
    return merged;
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