document.addEventListener('DOMContentLoaded', function () {
  var pattern = /\b\d{4}\b/g;
  var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  var textNodes = [];
  var node;

  while ((node = walker.nextNode())) {
    var parent = node.parentElement;
    if (!parent || /^(SCRIPT|STYLE|TEXTAREA)$/.test(parent.tagName)) continue;
    if (parent.closest('pre, .verbatim, .Verbatim, .lstlisting')) continue;
    pattern.lastIndex = 0;
    if (pattern.test(node.nodeValue)) textNodes.push(node);
  }

  textNodes.forEach(function (textNode) {
    var text = textNode.nodeValue;
    var fragment = document.createDocumentFragment();
    var insideLink = Boolean(textNode.parentElement.closest('a'));
    var last = 0;
    var match;

    pattern.lastIndex = 0;
    while ((match = pattern.exec(text))) {
      fragment.appendChild(document.createTextNode(text.slice(last, match.index)));

      var reference = document.createElement(insideLink ? 'span' : 'a');
      var target = '../all.html#line' + match[0];
      reference.className = 'line-reference';
      reference.textContent = match[0];
      reference.title = 'Open source line ' + match[0];
      reference.setAttribute('aria-label', 'Open source line ' + match[0]);

      if (insideLink) {
        reference.setAttribute('role', 'link');
        reference.setAttribute('tabindex', '0');
        reference.setAttribute('data-source-href', target);
      } else {
        reference.href = target;
        reference.target = 'source';
      }

      fragment.appendChild(reference);
      last = pattern.lastIndex;
    }

    fragment.appendChild(document.createTextNode(text.slice(last)));
    textNode.parentNode.replaceChild(fragment, textNode);
  });

  function referenceLine(reference) {
    if (!reference) return null;
    var href = reference.getAttribute('data-source-href') || reference.getAttribute('href');
    var url = new URL(href, document.baseURI);
    var sourceURL = new URL('../all.html', document.baseURI);
    var match = /^#line(\d{4})$/.exec(url.hash);
    url.hash = '';
    return match && url.href === sourceURL.href ? match[1] : null;
  }

  function openSourceReference(event) {
    var reference = sourceReference(event.target);
    if (!reference) return;
    var embedded = reference.hasAttribute('data-source-href');
    if (event.type === 'keydown' && (!embedded || event.key !== 'Enter' && event.key !== ' ')) return;
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    var line = referenceLine(reference);
    if (!line || window.parent === window && !embedded) return;
    event.preventDefault();
    event.stopPropagation();
    if (window.parent !== window) {
      window.parent.postMessage({ type: 'lions:source-navigate', line: line }, '*');
    } else {
      window.open(reference.getAttribute('data-source-href'), 'source');
    }
  }

  document.addEventListener('click', openSourceReference);
  document.addEventListener('keydown', openSourceReference);

  var previewLine = null;

  function sourceReference(target) {
    var element = target && (target.nodeType === 1 ? target : target.parentElement);
    return element && element.closest('[data-source-href], a[href]');
  }

  function clearPreview() {
    previewLine = null;
    if (window.parent !== window) {
      window.parent.postMessage({ type: 'lions:source-preview', line: null }, '*');
    }
  }

  // Only the latest interaction owns the preview. A clicked link can keep
  // DOM focus, but leaving a later hover must not restore its highlight.
  function updatePreview(target) {
    var line = referenceLine(sourceReference(target));
    if (line === previewLine) return;
    previewLine = line;
    if (window.parent !== window) {
      window.parent.postMessage({ type: 'lions:source-preview', line: line }, '*');
    }
  }

  document.addEventListener('mouseover', function (event) {
    updatePreview(event.target);
  });
  document.addEventListener('mouseout', function (event) {
    updatePreview(event.relatedTarget);
  });
  document.addEventListener('focusin', function (event) {
    updatePreview(event.target);
  });
  document.addEventListener('focusout', function (event) {
    updatePreview(event.relatedTarget);
  });
  window.addEventListener('pagehide', clearPreview);
});
