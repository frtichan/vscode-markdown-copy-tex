(function () {
  'use strict';

  console.log('[MathCopy] preview.js loaded');

  // ── LaTeX ソース抽出 ──────────────────────────────────────────
  function getLatexSource(el) {
    // 方法1: querySelector で annotation を探す
    var annotation = el.querySelector('annotation[encoding="application/x-tex"]');
    if (annotation) {
      console.log('[MathCopy] annotation found:', annotation.textContent.trim().slice(0, 60));
      return annotation.textContent.trim();
    }

    // 方法2: 属性なしで annotation タグを全探索（encoding 属性が微妙に違うケース対策）
    var allAnnotations = el.querySelectorAll('annotation');
    for (var i = 0; i < allAnnotations.length; i++) {
      var enc = allAnnotations[i].getAttribute('encoding') || '';
      if (enc.indexOf('tex') >= 0) {
        return allAnnotations[i].textContent.trim();
      }
    }

    // 方法3: .katex-mathml 内の全要素を走査してタグ名 'annotation' を探す
    //        (querySelector が MathML 名前空間を解決できないブラウザ対策)
    var mathml = el.querySelector('.katex-mathml');
    if (mathml) {
      var walker = document.createTreeWalker(mathml, NodeFilter.SHOW_ELEMENT);
      var node;
      while ((node = walker.nextNode())) {
        var tag = node.tagName ? node.tagName.toLowerCase() : '';
        if (tag === 'annotation') {
          console.log('[MathCopy] annotation found via TreeWalker:', node.textContent.trim().slice(0, 60));
          return node.textContent.trim();
        }
      }
      console.log('[MathCopy] katex-mathml found but no annotation. innerHTML[:200]:', mathml.innerHTML.slice(0, 200));
    } else {
      console.log('[MathCopy] no katex-mathml. el.className:', el.className, 'innerHTML[:200]:', el.innerHTML.slice(0, 200));
    }

    return null;
  }

  // ── 数式要素の判定 ────────────────────────────────────────────
  // VSCode は .math.math-inline / .math.math-block のラッパーを
  // 出力する場合と、.katex を直接出力する場合がある

  function isMathContainer(el) {
    if (!el.classList) return false;
    // パターン A: <span class="math math-inline"> or <span class="math math-block">
    if (el.classList.contains('math') &&
        (el.classList.contains('math-inline') || el.classList.contains('math-block') ||
         el.classList.contains('math-display'))) {
      return true;
    }
    // パターン B: <span class="math-inline"> or <span class="math-block"> (math なし)
    if (el.classList.contains('math-inline') || el.classList.contains('math-block')) {
      return true;
    }
    // パターン C: <span class="katex"> が直接数式コンテナ
    if (el.classList.contains('katex')) {
      return true;
    }
    // パターン D: <span class="katex-display"> KaTeX のブロック数式ラッパー
    if (el.classList.contains('katex-display')) {
      return true;
    }
    return false;
  }

  function isBlockMathContainer(el) {
    if (!el.classList) return false;
    // .katex-display が自分自身または親にあればブロック数式
    if (el.classList.contains('math-block') || el.classList.contains('math-display') ||
        el.classList.contains('katex-display')) {
      return true;
    }
    // .katex 要素の場合、親が .katex-display かどうかで判定
    if (el.classList.contains('katex') && el.parentElement &&
        el.parentElement.classList && el.parentElement.classList.contains('katex-display')) {
      return true;
    }
    return false;
  }

  // KaTeX 内部要素（数式コンテナ内で再帰しないようスキップ）
  // ※ katex 自体は isMathContainer で処理するのでここには含めない
  var SKIP_CLASSES = ['katex-html', 'katex-mathml'];

  // ── DOM → テキスト変換 ────────────────────────────────────────
  var _logN = 0;  // ログ出力数の上限

  function nodeToText(node) {
    if (node.nodeType === 3) return node.textContent;  // テキストノード
    if (node.nodeType !== 1) return '';                // 要素以外は無視

    var el = node;

    // aria-hidden な要素はスキップ（KaTeX 視覚スパン）
    if (el.getAttribute && el.getAttribute('aria-hidden') === 'true') return '';

    if (el.classList) {
      if (_logN < 30) {
        _logN++;
        console.log('[MathCopy] node:', el.tagName, '|', el.className.slice(0, 60));
      }

      // 数式コンテナ
      if (isMathContainer(el)) {
        var block = isBlockMathContainer(el);
        var src = getLatexSource(el);
        if (src !== null) {
          var result = block ? '$$' + src + '$$' : '$' + src + '$';
          console.log('[MathCopy] math → ', result.slice(0, 60));
          return result;
        }
        // LaTeX が取れない場合は空にする（文字化けよりまし）
        console.log('[MathCopy] math container but no LaTeX found → skipping');
        return '';
      }

      // KaTeX 内部要素はスキップ
      for (var i = 0; i < SKIP_CLASSES.length; i++) {
        if (el.classList.contains(SKIP_CLASSES[i])) return '';
      }
    }

    // 子ノードを再帰処理
    var text = '';
    for (var j = 0; j < el.childNodes.length; j++) {
      text += nodeToText(el.childNodes[j]);
    }

    // ブロック要素に末尾改行を付与
    var tag = el.tagName ? el.tagName.toLowerCase() : '';
    if (['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'br'].indexOf(tag) >= 0) {
      if (text && text[text.length - 1] !== '\n') text += '\n';
    }

    return text;
  }

  // ── コピーイベント ────────────────────────────────────────────
  document.addEventListener('copy', function (e) {
    _logN = 0;  // ログカウントをリセット
    console.log('[MathCopy] copy event fired');

    var selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;

    var range = selection.getRangeAt(0);
    var fragment = range.cloneContents();

    // 数式要素が含まれるかチェック（.katex-mathml もここで拾える）
    var hasMath = fragment.querySelector('.math, .math-inline, .math-block, .katex, [class*="math"]');
    console.log('[MathCopy] hasMath:', !!hasMath, hasMath ? hasMath.className : '');
    if (!hasMath) return;

    // DocumentFragment (nodeType=11) は直接処理できないので子ノードをループ
    var text = '';
    for (var ci = 0; ci < fragment.childNodes.length; ci++) {
      text += nodeToText(fragment.childNodes[ci]);
    }
    text = text.replace(/\n{3,}/g, '\n\n').trim();

    console.log('[MathCopy] Reconstructed text:', JSON.stringify(text));
    if (!text) return;

    // clipboardData で上書き（copy イベント内で同期的に動作）
    if (e.clipboardData && e.clipboardData.setData) {
      e.clipboardData.setData('text/plain', text);
      e.preventDefault();
      console.log('[MathCopy] Clipboard set via clipboardData');
      return;
    }

    // フォールバック: navigator.clipboard（非同期）
    e.preventDefault();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text)
        .then(function () { console.log('[MathCopy] Clipboard set via navigator.clipboard'); })
        .catch(function (err) { console.error('[MathCopy] clipboard failed:', err); });
    }
  }, true);

})();
