/*!
 * Pinkoc i18n runtime
 * ---------------------------------------------------------------------------
 * A tiny, dependency-free internationalisation layer for the Pinkoc site.
 *
 * How it works
 *   - Translations live in `assets/i18n-data.js` (one entry per locale).
 *   - Markup opts into translation with `data-i18n` attributes:
 *       data-i18n="key"            -> textContent
 *       data-i18n-html="key"       -> innerHTML (for strings that contain markup)
 *       data-i18n-attr="a:key,b:key" -> attributes (placeholder, aria-label, title...)
 *       data-i18n-json="key"       -> parsed JSON (for arrays such as the flip words)
 *   - `{placeholder}` tokens inside a translation are filled from
 *     `data-i18n-vars='{"name":"value"}'`.
 *   - A translation that is missing in the active locale falls back to the
 *     base locale (zh-CN) and finally to the markup's original text, so the
 *     page never renders an empty string.
 *
 * Language selection order
 *   1. `?lang=` in the URL
 *   2. `localStorage['qa_lang']`
 *   3. the `<html lang>` attribute
 *   4. the browser's preferred languages
 *   5. the base locale (zh-CN)
 *
 * Switching languages never reloads the page and never leaves the current
 * document, which is what keeps the site free of one-page-per-language copies
 * (and therefore free of duplicated, drifting links).
 *
 * Right-to-left locales (Arabic) additionally flip `<html dir>` and the
 * `i18n:changed` event lets page scripts react.
 */
(function (global, factory) {
    if (typeof module === 'object' && module.exports) {
        module.exports = factory(global);
    } else {
        global.QA_I18N = factory(global);
    }
}(typeof window !== 'undefined' ? window : this, function (global) {
    'use strict';

    var BASE_LOCALE = 'zh-CN';
    var STORAGE_KEY = 'qa_lang';
    var URL_KEY = 'lang';

    /* Every locale the site ships with, in the order they are presented in the
     * language picker. `native` is shown to the visitor, `label` is the
     * English name used for `aria-label` / screen readers. */
    var LANGS = [
        { code: 'zh-CN', native: '简体中文', label: '简体中文', dir: 'ltr' },
        { code: 'en', native: 'English', label: 'English', dir: 'ltr' },
        { code: 'ar', native: 'العربية', label: 'Arabic', dir: 'rtl' },
        { code: 'fr', native: 'Français', label: 'Français', dir: 'ltr' },
        { code: 'ru', native: 'Русский', label: 'Русский', dir: 'ltr' },
        { code: 'es', native: 'Español', label: 'Español', dir: 'ltr' }
    ];

    var data = global.QA_I18N_DATA || {};
    var current = BASE_LOCALE;
    var originalText = new WeakMap();
    var listeners = [];

    function isObject(v) {
        return v !== null && typeof v === 'object';
    }

    function localeOf(code) {
        for (var i = 0; i < LANGS.length; i++) {
            if (LANGS[i].code.toLowerCase() === String(code).toLowerCase()) {
                return LANGS[i];
            }
        }
        return null;
    }

    function readStorage() {
        try {
            return window.localStorage.getItem(STORAGE_KEY);
        } catch (e) {
            return null;
        }
    }

    function writeStorage(code) {
        try {
            window.localStorage.setItem(STORAGE_KEY, code);
        } catch (e) { /* private mode / disabled storage - not fatal */ }
    }

    function fromUrl() {
        try {
            var params = new URLSearchParams(window.location.search);
            return params.get(URL_KEY);
        } catch (e) {
            var m = /[?&]lang=([^&#]*)/.exec(window.location.search);
            return m ? decodeURIComponent(m[1]) : null;
        }
    }

    function fromBrowser() {
        var list = navigator.languages || [navigator.language];
        for (var i = 0; i < list.length; i++) {
            var tag = String(list[i] || '').toLowerCase();
            if (!tag) { continue; }
            var exact = localeOf(tag);
            if (exact) { return exact.code; }
            var base = tag.split('-')[0];
            for (var j = 0; j < LANGS.length; j++) {
                if (LANGS[j].code.toLowerCase().split('-')[0] === base) {
                    return LANGS[j].code;
                }
            }
        }
        return null;
    }

    function detect() {
        var candidates = [fromUrl(), readStorage(), document.documentElement.getAttribute('lang'), fromBrowser()];
        for (var i = 0; i < candidates.length; i++) {
            var found = localeOf(candidates[i]);
            if (found) { return found.code; }
        }
        return BASE_LOCALE;
    }

    function interpolate(str, vars) {
        if (!vars) { return str; }
        return String(str).replace(/\{(\w+)\}/g, function (whole, key) {
            return Object.prototype.hasOwnProperty.call(vars, key) ? vars[key] : whole;
        });
    }

    /**
     * Look up `key` in the active locale without any fallback.
     * Returns the raw value: a string, or an array when the entry is a list.
     */
    function lookup(key) {
        if (!key) { return undefined; }
        var table = data[current] || {};
        if (table[key] !== undefined) { return table[key]; }
        var base = data[BASE_LOCALE] || {};
        return base[key];
    }

    /**
     * Translate `key` into the active locale.
     * Falls back to the base locale and then to `fallback`.
     */
    function t(key, vars, fallback) {
        if (!key) { return fallback === undefined ? '' : fallback; }
        var value = lookup(key);
        if (value === undefined) {
            return fallback === undefined ? '' : fallback;
        }
        if (Array.isArray(value)) { return value; }
        return interpolate(value, vars);
    }

    /**
     * Translate `key` and always return an array.
     * A missing or non-array entry degrades to an empty array.
     */
    function list(key) {
        var value = lookup(key);
        return Array.isArray(value) ? value : [];
    }

    function parseVars(el) {
        var attr = el.getAttribute('data-i18n-vars');
        if (!attr) { return null; }
        try {
            return JSON.parse(attr);
        } catch (e) {
            return null;
        }
    }

    function rememberOriginal(el) {
        if (!originalText.has(el)) {
            originalText.set(el, el.textContent);
        }
    }

    function applyNode(el) {
        var vars = parseVars(el);
        var key, value;

        key = el.getAttribute('data-i18n');
        if (key !== null) {
            rememberOriginal(el);
            value = t(key, vars, originalText.get(el));
            el.textContent = value;
        }

        key = el.getAttribute('data-i18n-html');
        if (key !== null) {
            value = t(key, vars, el.innerHTML);
            el.innerHTML = value;
        }

        key = el.getAttribute('data-i18n-json');
        if (key !== null) {
            var value2 = lookup(key);
            if (Array.isArray(value2)) {
                el.textContent = JSON.stringify(value2);
            } else if (typeof value2 === 'string') {
                try {
                    el.textContent = JSON.stringify(JSON.parse(value2));
                } catch (e) { /* leave the original text in place */ }
            }
        }

        key = el.getAttribute('data-i18n-attr');
        if (key !== null) {
            var pairs = key.split(',');
            for (var i = 0; i < pairs.length; i++) {
                var pair = pairs[i].split(':');
                var attr = (pair[0] || '').trim();
                var attrKey = (pair[1] || '').trim();
                if (!attr || !attrKey) { continue; }
                el.setAttribute(attr, t(attrKey, vars, el.getAttribute(attr) || ''));
            }
        }
    }

    function apply(root) {
        var scope = root || document;
        var nodes = scope.querySelectorAll(
            '[data-i18n],[data-i18n-html],[data-i18n-json],[data-i18n-attr]'
        );
        for (var i = 0; i < nodes.length; i++) {
            applyNode(nodes[i]);
        }
        if (scope === document) {
            var meta = localeOf(current);
            if (meta) {
                document.documentElement.setAttribute('lang', meta.code);
                document.documentElement.setAttribute('dir', meta.dir);
            }
            var titleKey = document.documentElement.getAttribute('data-i18n-title');
            if (titleKey) {
                document.title = t(titleKey, null, document.title);
            }
        }
        return scope;
    }

    /** Render the shared language picker into every `[data-qa-lang-list]`. */
    function renderLangLists(root) {
        var scope = root || document;
        var lists = scope.querySelectorAll('[data-qa-lang-list]');
        for (var i = 0; i < lists.length; i++) {
            var list = lists[i];
            list.innerHTML = '';
            for (var j = 0; j < LANGS.length; j++) {
                var lang = LANGS[j];
                var a = document.createElement('a');
                a.className = 'modal-btn qa-lang-btn';
                a.href = '?lang=' + encodeURIComponent(lang.code);
                a.setAttribute('data-qa-lang', lang.code);
                a.setAttribute('lang', lang.code);
                a.setAttribute('aria-label', lang.label);
                a.title = lang.label;
                if (lang.code === current) {
                    a.classList.add('is-active');
                    a.setAttribute('aria-current', 'true');
                }
                var icon = document.createElement('i');
                icon.className = 'qa-icon qa-icon--globe';
                icon.setAttribute('aria-hidden', 'true');
                var text = document.createElement('span');
                text.textContent = lang.native;
                a.appendChild(icon);
                a.appendChild(text);
                list.appendChild(a);
            }
        }
    }

    function updateLangLabels(root) {
        var scope = root || document;
        var meta = localeOf(current);
        if (!meta) { return; }
        var labels = scope.querySelectorAll('[data-qa-lang-label]');
        for (var i = 0; i < labels.length; i++) {
            labels[i].textContent = meta.native;
        }
    }

    function emit() {
        var detail = { locale: current, meta: localeOf(current) };
        for (var i = 0; i < listeners.length; i++) {
            try {
                listeners[i](detail);
            } catch (e) { /* a broken listener must not break the page */ }
        }
        try {
            document.dispatchEvent(new CustomEvent('i18n:changed', { detail: detail }));
        } catch (e) {
            /* CustomEvent is unavailable in very old browsers - not fatal */
        }
    }

    /** Switch the active locale and re-render the page in place. */
    function setLang(code, opts) {
        var meta = localeOf(code);
        if (!meta) { return false; }
        current = meta.code;
        if (!opts || opts.persist !== false) {
            writeStorage(current);
        }
        document.documentElement.setAttribute('lang', current);
        document.documentElement.setAttribute('dir', meta.dir);
        apply(document);
        renderLangLists(document);
        updateLangLabels(document);
        emit();
        return true;
    }

    function onChange(fn) {
        if (typeof fn === 'function') {
            listeners.push(fn);
        }
    }

    /** Keep the `?lang=` query parameter in sync with the active locale. */
    function syncUrl() {
        try {
            var url = new URL(window.location.href);
            url.searchParams.set(URL_KEY, current);
            window.history.replaceState({}, '', url.toString());
        } catch (e) { /* ignore */ }
    }

    function init() {
        current = detect();
        document.documentElement.setAttribute('lang', current);
        var meta = localeOf(current);
        document.documentElement.setAttribute('dir', meta ? meta.dir : 'ltr');
        apply(document);
        renderLangLists(document);
        updateLangLabels(document);

        // Intercept clicks on the generated language buttons.
        document.addEventListener('click', function (e) {
            var trigger = e.target.closest ? e.target.closest('[data-qa-lang]') : null;
            if (!trigger) { return; }
            e.preventDefault();
            if (setLang(trigger.getAttribute('data-qa-lang'))) {
                syncUrl();
            }
        });

        emit();
    }

    return {
        LANGS: LANGS,
        BASE_LOCALE: BASE_LOCALE,
        STORAGE_KEY: STORAGE_KEY,
        data: data,
        get locale() { return current; },
        t: t,
        list: list,
        lookup: lookup,
        raw: lookup,
        apply: apply,
        setLang: setLang,
        getLang: function () { return current; },
        localeOf: localeOf,
        onChange: onChange,
        renderLangLists: renderLangLists,
        syncUrl: syncUrl,
        init: init
    };
}));
