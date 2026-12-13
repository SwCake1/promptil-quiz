export function clipMarkup(video, escape) {
  if (!video || !/^[A-Za-z0-9_-]{11}$/.test(video.youtubeId)) return '';
  const id = video.youtubeId;
  return `<details class="reveal-clip" data-youtube-id="${id}">
    <summary>Клип «${escape(video.title)}»</summary>
    <div class="clip-screen"></div>
    <a href="https://www.youtube.com/watch?v=${id}" target="_blank" rel="noopener noreferrer">Открыть на YouTube</a>
    ${video.audioPreviewUrl ? `<div class="clip-audio">
      <a href="${escape(video.appleMusicUrl)}" target="_blank" rel="noopener noreferrer">Фрагмент песни в Apple Music</a>
      <audio controls preload="none" src="${escape(video.audioPreviewUrl)}" aria-label="30 секунд из песни Aserejé"></audio>
    </div>` : ''}
  </details>`;
}

// Create the remote frame only when someone opens the clip. Removing it
// on close also stops its audio while the host discusses the answer.
document.addEventListener('toggle', event => {
  const details = event.target;
  if (!details.matches?.('details.reveal-clip') || !details.isConnected) return;
  const screen = details.querySelector('.clip-screen');
  screen.replaceChildren();
  if (!details.open) {
    details.querySelector('audio')?.pause();
    return;
  }
  const frame = document.createElement('iframe');
  frame.title = details.querySelector('summary').textContent;
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.allow = 'encrypted-media; picture-in-picture; fullscreen';
  frame.allowFullscreen = true;
  frame.src = 'https://www.youtube-nocookie.com/embed/' + details.dataset.youtubeId + '?playsinline=1';
  screen.append(frame);
}, true);
