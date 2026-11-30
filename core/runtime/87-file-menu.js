/**
 * Part 87: 文件、图片和产出物的右键菜单。
 * 产出物不在工作区 file:// 上，按当前对话 id 到 brain 目录定位真实文件，再让 daemon 用访达打开所在目录。
 */
  const AGY_FILE_LINK_SEL =
    '[data-uri^="file://"], a[href^="file://"], [data-path], [data-file-path], [data-artifact-path], [data-testid*="artifact"]';
  let agyFileMenuEl = null;
  let agyFileToastEl = null;
  let agyFileToastTimer = 0;
  const agyFilePending = new Map();
  let agyFileSeq = 0;

  function agyFileOwnText(el) {
    if (!el || !el.childNodes) return '';
    let text = '';
    for (let i = 0; i < el.childNodes.length; i++) {
      if (el.childNodes[i].nodeType === 3) text += el.childNodes[i].nodeValue || '';
    }
    return text.trim().replace(/\s+/g, ' ');
  }

  function agyFileIsArtifact(el) {
    if (!el || !el.getAttribute) return false;
    const blob = (el.getAttribute('data-testid') || '') + ' ' + (el.className || '');
    return /artifact|工件/i.test(blob);
  }

  function agyFileReadName(start) {
    let cur = start;
    for (let depth = 0; depth < 8 && cur && cur.getAttribute; depth++) {
      const attrs = ['data-filename', 'data-artifact-name', 'data-file-name', 'data-name', 'title', 'aria-label', 'alt'];
      for (let i = 0; i < attrs.length; i++) {
        const name = __agyLib.artifactFileName(cur.getAttribute(attrs[i]));
        if (name) return name;
      }
      const own = __agyLib.artifactFileName(agyFileOwnText(cur));
      if (own) return own;
      if (agyFileIsArtifact(cur) && cur.querySelector) {
        const heading = cur.querySelector('h1, h2, h3, [data-testid*="title"], [class*="file-title"]');
        const named = __agyLib.artifactFileName(heading && heading.textContent);
        if (named) return named;
      }
      cur = cur.parentElement;
    }
    return '';
  }

  function agyFileFiberCandidates(start) {
    const out = [];
    let cur = start;
    for (let depth = 0; depth < 6 && cur; depth++) {
      const names = Object.keys(cur);
      for (let i = 0; i < names.length; i++) {
        if (names[i].indexOf('__reactProps$') === 0) __agyLib.collectPathCandidates(cur[names[i]], 0, out);
      }
      const fiberName = names.find((name) => name.indexOf('__reactFiber$') === 0);
      let node = fiberName ? cur[fiberName] : null;
      let steps = 0;
      while (node && steps < 18) {
        steps += 1;
        if (node.memoizedProps) __agyLib.collectPathCandidates(node.memoizedProps, 0, out);
        node = node.return || null;
      }
      cur = cur.parentElement;
    }
    return __agyLib.uniqueStrings(out).slice(0, 8);
  }

  function agyFileAttrCandidates(start) {
    const out = [];
    let cur = start;
    for (let depth = 0; depth < 8 && cur && cur.getAttribute; depth++) {
      const attrs = ['data-uri', 'href', 'data-path', 'data-file-path', 'data-artifact-path', 'src'];
      for (let i = 0; i < attrs.length; i++) {
        const value = cur.getAttribute(attrs[i]);
        if (__agyLib.looksLikeLocalPath(value)) out.push(String(value).trim());
      }
      cur = cur.parentElement;
    }
    return out;
  }

  function agyFileTarget(target) {
    const origin = target && target.nodeType === 3 ? target.parentElement : target;
    if (!origin || !origin.closest) return null;
    target = origin;
    if (target.closest('.agy-file-menu, #agy-pixel-pets, #agy-settings-pane, .ces-set, .monaco-editor, .xterm')) return null;
    const link = target.closest(AGY_FILE_LINK_SEL);
    const step = target.closest('[data-testid="user-input-step"], [data-testid="agent-response"], [data-testid*="artifact"]');
    let image = target.closest('img');
    if (!image && step) {
      const media = target.closest('[data-testid="user-message-media-scroll"] button, [data-testid*="artifact"]');
      image = media && media.querySelector ? media.querySelector('img') : null;
    }
    if (!link && !image && !step) return null;
    const anchor = link || image || step;
    const paths = __agyLib.uniqueStrings(agyFileAttrCandidates(anchor).concat(agyFileFiberCandidates(anchor))).slice(0, 8);
    const name = agyFileReadName(anchor);
    const cascadeId = __agyLib.parseActiveCascadeId(location.pathname || '');
    const artifact = name && cascadeId ? { cascadeId, name } : null;
    if (!paths.length && !artifact) return null;
    return { paths, artifact, anchor };
  }

  function agyFileToast(message, isError) {
    if (!agyFileToastEl) {
      agyFileToastEl = document.createElement('div');
      agyFileToastEl.className = 'agy-file-toast';
      agyFileToastEl.setAttribute('data-agy-no-i18n', '');
      document.body.appendChild(agyFileToastEl);
    }
    agyFileToastEl.textContent = message;
    agyFileToastEl.setAttribute('data-tone', isError ? 'error' : 'ok');
    agyFileToastEl.setAttribute('data-open', '1');
    if (agyFileToastTimer) clearTimeout(agyFileToastTimer);
    agyFileToastTimer = window.setTimeout(() => {
      if (agyFileToastEl) agyFileToastEl.removeAttribute('data-open');
    }, 2200);
  }

  function agyFileCall(action, payload) {
    return new Promise((resolve) => {
      if (typeof window.__agyFileAction !== 'function') {
        resolve({ ok: false, error: '后台未连接' });
        return;
      }
      const reqId = 'agy-f-' + Date.now() + '-' + (++agyFileSeq);
      const timer = window.setTimeout(() => {
        agyFilePending.delete(reqId);
        resolve({ ok: false, error: '定位超时' });
      }, 5000);
      agyFilePending.set(reqId, (res) => {
        clearTimeout(timer);
        agyFilePending.delete(reqId);
        resolve(res || { ok: false, error: '没有返回结果' });
      });
      try {
        window.__agyFileAction(JSON.stringify(Object.assign({ reqId, action }, payload)));
      } catch (e) {
        clearTimeout(timer);
        agyFilePending.delete(reqId);
        resolve({ ok: false, error: '无法调用后台' });
      }
    });
  }

  window.__agy_on_file_action = (reqId, res) => {
    const cb = agyFilePending.get(String(reqId || ''));
    if (cb) cb(res);
  };

  function agyFileCloseMenu() {
    if (agyFileMenuEl) {
      agyFileMenuEl.remove();
      agyFileMenuEl = null;
    }
  }

  function agyFileCopyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).then(() => true, () => false);
    }
    return Promise.resolve(false);
  }

  function agyFileOpenMenu(x, y, info) {
    agyFileCloseMenu();
    const menu = document.createElement('div');
    menu.className = 'agy-file-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('data-agy-no-i18n', '');
    const reveal = document.createElement('button');
    reveal.type = 'button';
    reveal.className = 'agy-file-menu-item';
    reveal.textContent = '在访达中显示';
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'agy-file-menu-item';
    copy.textContent = '复制路径';
    reveal.addEventListener('click', async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      agyFileCloseMenu();
      const res = await agyFileCall('reveal', { paths: info.paths, artifact: info.artifact });
      if (!res || res.ok === false) agyFileToast((res && res.error) || '无法打开所在目录', true);
      else agyFileToast('已在访达中显示');
    });
    copy.addEventListener('click', async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      agyFileCloseMenu();
      const res = await agyFileCall('resolve', { paths: info.paths, artifact: info.artifact });
      const text = res && res.ok && res.path ? res.path : info.paths[0] || '';
      if (!text) {
        agyFileToast((res && res.error) || '没有可复制的路径', true);
        return;
      }
      const copied = await agyFileCopyText(text);
      agyFileToast(copied ? '已复制路径' : '复制失败', !copied);
    });
    menu.appendChild(reveal);
    menu.appendChild(copy);
    document.body.appendChild(menu);
    const rect = menu.getBoundingClientRect();
    const left = Math.max(8, Math.min(x, window.innerWidth - rect.width - 8));
    const top = Math.max(8, Math.min(y, window.innerHeight - rect.height - 8));
    menu.style.left = left + 'px';
    menu.style.top = top + 'px';
    agyFileMenuEl = menu;
  }

  function agyFileOnContextMenu(ev) {
    const info = agyFileTarget(ev.target);
    if (!info) return;
    ev.preventDefault();
    ev.stopPropagation();
    agyFileOpenMenu(ev.clientX, ev.clientY, info);
  }

  function agyFileOnPointerDown(ev) {
    if (!agyFileMenuEl) return;
    if (ev.target && agyFileMenuEl.contains(ev.target)) return;
    agyFileCloseMenu();
  }

  function agyFileMenuStart() {
    document.addEventListener('contextmenu', agyFileOnContextMenu, true);
    document.addEventListener('pointerdown', agyFileOnPointerDown, true);
    window.addEventListener('blur', agyFileCloseMenu);
    window.addEventListener('resize', agyFileCloseMenu);
  }

  function agyFileMenuDispose() {
    document.removeEventListener('contextmenu', agyFileOnContextMenu, true);
    document.removeEventListener('pointerdown', agyFileOnPointerDown, true);
    window.removeEventListener('blur', agyFileCloseMenu);
    window.removeEventListener('resize', agyFileCloseMenu);
    agyFileCloseMenu();
    if (agyFileToastTimer) {
      clearTimeout(agyFileToastTimer);
      agyFileToastTimer = 0;
    }
    if (agyFileToastEl) {
      agyFileToastEl.remove();
      agyFileToastEl = null;
    }
    agyFilePending.clear();
    if (window.__agy_on_file_action) window.__agy_on_file_action = null;
  }
