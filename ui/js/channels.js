function channelArtHtml(channel) {
    var icon = channel.customArt && channel.customArt.icon
        ? mediaTag(channel.customArt.icon, 'custom-art-icon')
        : `<span class="custom-art-initial">${(channel.title || '?').charAt(0).toUpperCase()}</span>`;
    return `<div class="custom-art">${icon}</div>`;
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