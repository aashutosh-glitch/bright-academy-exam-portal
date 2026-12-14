function driveVideoPreview(value) {
  const input = String(value ?? '').trim();
  const match = /^https:\/\/drive\.google\.com(\/[^?#\\\s]*)(?:\?[^#\\\s]*)?$/i.exec(input);
  if (!match || input.length > 2048) return '';

  const path = match[1];
  const file = /^\/file\/d\/([A-Za-z0-9_-]+)(?:\/(?:view|preview))?\/?$/.exec(path);
  const query = new URL(input).searchParams;
  const queryKeys = new Set();
  for (const [key, value] of query) {
    if (!['id', 'usp', 'export', 'resourcekey', 'authuser'].includes(key) ||
        queryKeys.has(key) || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) return '';
    queryKeys.add(key);
  }
  if (file && query.has('id')) return '';
  const ids = /^\/(?:open|uc)\/?$/.test(path) ? query.getAll('id') : [];
  const id = file?.[1] || (ids.length === 1 ? ids[0] : '');
  return /^[A-Za-z0-9_-]{10,128}$/.test(id) ? `https://drive.google.com/file/d/${id}/preview` : '';
}

function reviewVideoFrame(url, title) {
  const frame = document.createElement('iframe');
  frame.className = 'drive-review-frame';
  frame.title = title;
  frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
  frame.allow = 'autoplay';
  frame.allowFullscreen = true;
  frame.loading = 'lazy';
  frame.referrerPolicy = 'no-referrer';
  frame.src = url;
  return frame;
}

function driveReviewVideoHTML(value) {
  const url = driveVideoPreview(value);
  if (!url) return '';
  return `<details class="drive-review-video" data-preview="${url}">
    <summary>Watch Review Video</summary>
    <div class="drive-review-player"></div>
  </details>`;
}

function toggleDriveReviewVideo(details) {
  const player = details.querySelector('.drive-review-player');
  if (!details.open) {
    player.replaceChildren();
    return;
  }
  const url = driveVideoPreview(details.dataset.preview);
  if (url && !player.firstChild) player.append(reviewVideoFrame(url, 'Teacher review video'));
}

if (typeof document !== 'undefined') {
  document.addEventListener('toggle', event => {
    if (event.target.matches?.('details.drive-review-video')) toggleDriveReviewVideo(event.target);
  }, true);
}
