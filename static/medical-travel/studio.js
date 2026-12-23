(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const device = $('device');
  const zoom = $('zoom');
  const area = $('preview-area');
  const slot = $('frame-slot');
  const shell = $('device-shell');
  const app = $('app');
  const rotate = $('rotate');
  const appURL = '/static/medical-travel/app.html';
  const preference = 'growa.medical-travel.studio.device';
  const sizes = { iphone: [390, 844], 'iphone-max': [430, 932], android: [412, 915], compact: [360, 800], tablet: [768, 1024] };
  let rotated = false;

  try {
    const value = localStorage.getItem(preference);
    if (Object.hasOwn(sizes, value)) device.value = value;
  } catch {
    // The controls still work when browser storage is unavailable.
  }

  function resize() {
    const size = sizes[device.value];
    const width = size[rotated ? 1 : 0];
    const height = size[rotated ? 0 : 1];
    const outerWidth = width + 18;
    const outerHeight = height + 48;
    const fit = Math.max(.2, Math.min(1, (area.clientWidth - 30) / outerWidth, (area.clientHeight - 30) / outerHeight));
    const scale = zoom.value === 'fit' ? fit : Number(zoom.value);
    app.width = width;
    app.height = height;
    shell.style.width = `${outerWidth}px`;
    shell.style.transform = `scale(${scale})`;
    slot.style.width = `${outerWidth * scale}px`;
    slot.style.height = `${outerHeight * scale}px`;
    const percent = `${Math.round(scale * 100)}%`;
    $('dimensions').textContent = `${width} × ${height} · ${percent}`;
    $('inspector-size').textContent = `${width} × ${height} px`;
    $('inspector-orientation').textContent = rotated ? 'Landscape' : 'Portrait';
    $('inspector-zoom').textContent = percent;
    rotate.setAttribute('aria-pressed', String(rotated));
  }

  device.addEventListener('change', () => {
    rotated = false;
    try { localStorage.setItem(preference, device.value); } catch {}
    resize();
  });
  zoom.addEventListener('change', resize);
  rotate.addEventListener('click', () => { rotated = !rotated; resize(); });
  $('reload').addEventListener('click', () => {
    $('preview-status').textContent = 'Reloading preview…';
    app.src = `${appURL}?preview=${Date.now()}`;
  });
  app.addEventListener('load', () => {
    $('preview-status').textContent = app.contentDocument?.getElementById('root') ? 'Web preview' : 'Preview unavailable';
  });
  new ResizeObserver(resize).observe(area);
  resize();
})();
