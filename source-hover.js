(function () {
  var messageType = 'lions:source-preview';
  var navigateType = 'lions:source-navigate';
  var book = document.querySelector('frame[name="commentary"]');
  var source = document.querySelector('frame[name="source"]');

  function isPreview(message) {
    return message && (message.type === messageType || message.type === navigateType) &&
      (message.type === messageType && message.line === null || typeof message.line === 'string' && /^\d{4}$/.test(message.line));
  }

  if (book && source) {
    // The parent relays messages between its own frames. No sibling DOM access
    // is required, so local file URLs work with normal browser security.
    var pending = { type: messageType, line: null };
    window.addEventListener('message', function (event) {
      if (event.source !== book.contentWindow || !isPreview(event.data)) return;
      pending = { type: messageType, line: event.data.line };
      source.contentWindow.postMessage({ type: event.data.type, line: event.data.line }, '*');
    });
    source.addEventListener('load', function () {
      source.contentWindow.postMessage(pending, '*');
    });
    book.addEventListener('load', function () {
      pending = { type: messageType, line: null };
      source.contentWindow.postMessage(pending, '*');
    });
    return;
  }

  var anchor = null;
  var overlay = null;
  var fadeTimer = null;
  var removalTimer = null;

  function positionOverlay() {
    if (!anchor || !overlay) return;
    var bounds = anchor.getBoundingClientRect();
    overlay.style.top = bounds.top + 'px';
    overlay.style.height = bounds.height + 'px';
    overlay.hidden = bounds.bottom <= 0 || bounds.top >= window.innerHeight;
  }

  function clearPreview() {
    window.clearTimeout(fadeTimer);
    window.clearTimeout(removalTimer);
    fadeTimer = null;
    removalTimer = null;
    if (overlay) overlay.remove();
    overlay = null;
    anchor = null;
  }

  window.addEventListener('message', function (event) {
    // file:// messages have an opaque origin; verify the sending window instead.
    if (window.parent === window || event.source !== window.parent || !isPreview(event.data)) return;
    clearPreview();
    if (!event.data.line) return;
    anchor = document.getElementsByName('line' + event.data.line)[0];
    if (!anchor) return;

    if (event.data.type === navigateType) {
      var hash = '#line' + event.data.line;
      if (window.location.hash !== hash) window.history.pushState(null, '', hash);
      anchor.scrollIntoView({ block: 'center' });
    }

    // Hover only highlights. A click explicitly navigates and centers the row.
    overlay = document.createElement('div');
    overlay.className = 'lions-source-hover';
    overlay.setAttribute('aria-hidden', 'true');
    document.body.appendChild(overlay);
    positionOverlay();
    fadeTimer = window.setTimeout(function () {
      overlay.classList.add('is-fading');
      removalTimer = window.setTimeout(clearPreview, 1000);
    }, 2000);
  });
  window.addEventListener('scroll', positionOverlay, { passive: true });
  window.addEventListener('resize', positionOverlay);
  window.addEventListener('pagehide', clearPreview);
})();
