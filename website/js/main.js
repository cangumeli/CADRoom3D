(function () {
  var root = document.documentElement;

  document.getElementById('theme-toggle').addEventListener('click', function () {
    var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    root.setAttribute('data-theme', next);
    try { localStorage.setItem('theme', next); } catch (e) {}
  });

  // YouTube refuses embeds without a referrer, so from file:// the cover just links out.
  var video = document.querySelector('.video');
  var videoLink = video.querySelector('.video-link');
  if (/^https?:$/.test(location.protocol)) {
    videoLink.removeAttribute('target');
    videoLink.addEventListener('click', function (e) {
      e.preventDefault();
      var f = document.createElement('iframe');
      f.src = 'https://www.youtube-nocookie.com/embed/' + video.dataset.youtube + '?rel=0&autoplay=1';
      f.title = 'CADRoom3D video';
      f.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
      f.referrerPolicy = 'strict-origin-when-cross-origin';
      f.allowFullscreen = true;
      video.replaceChildren(f);
    });
  } else {
    var note = '<p class="gallery-note">The interactive 3D results need the page to be served over http.<br>' +
      'Run <code>python3 -m http.server</code> in this folder and open <code>http://localhost:8000</code>.</p>';
    document.getElementById('gallery').innerHTML = note;
    document.getElementById('compare').innerHTML = note;
    document.getElementById('planes').innerHTML = note;
  }

  var toc = document.getElementById('toc');
  var btn = document.getElementById('toc-btn');
  var links = Array.prototype.slice.call(toc.querySelectorAll('.toc-menu a'));
  var targets = links.map(function (a) { return document.querySelector(a.getAttribute('href')); });

  function setOpen(open) {
    toc.classList.toggle('open', open);
    btn.setAttribute('aria-expanded', String(open));
  }

  btn.addEventListener('click', function (e) {
    e.stopPropagation();
    setOpen(!toc.classList.contains('open'));
  });
  document.addEventListener('click', function (e) {
    if (!toc.contains(e.target)) setOpen(false);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && toc.classList.contains('open')) { setOpen(false); btn.focus(); }
  });
  links.forEach(function (a, i) {
    a.addEventListener('click', function (e) {
      setOpen(false);
      if (!targets[i]) return;
      e.preventDefault();
      targets[i].scrollIntoView({ block: 'start' });
      try { history.replaceState(null, '', a.getAttribute('href')); } catch (err) {}
    });
  });

  function highlightCurrent() {
    var y = window.scrollY + window.innerHeight * 0.35, idx = 0;
    targets.forEach(function (t, i) { if (t && t.getBoundingClientRect().top + window.scrollY <= y) idx = i; });
    if (window.innerHeight + window.scrollY >= root.scrollHeight - 2) idx = targets.length - 1;
    links.forEach(function (a, i) { a.classList.toggle('active', i === idx); });
  }
  window.addEventListener('scroll', highlightCurrent, { passive: true });
  window.addEventListener('resize', highlightCurrent);
  highlightCurrent();

  // Sticky header: slide away while scrolling down, come back on any scroll up.
  var header = document.querySelector('header');
  var lastY = Math.max(window.scrollY, 0);
  var pending = false;
  function updateHeader() {
    pending = false;
    var y = Math.max(window.scrollY, 0);
    header.classList.toggle('is-scrolled', y > 0);
    if (Math.abs(y - lastY) < 8) return;
    var hide = y > lastY && y > header.offsetHeight && !toc.classList.contains('open');
    header.classList.toggle('is-hidden', hide);
    lastY = y;
  }
  window.addEventListener('scroll', function () {
    if (!pending) { pending = true; requestAnimationFrame(updateHeader); }
  }, { passive: true });
  updateHeader();
})();
