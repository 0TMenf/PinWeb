/*!
 * Pinkoc i18n runtime
 * ---------------------------------------------------------------------------
 * A tiny, dependency-free internationalisation layer for the Pinkoc site.
 *
 * Each language lives in its own directory tree:
 *   /            -> zh-CN (source of truth)
 *   /zh_tw/...   -> zh-TW
 *   /en_us/...   -> English
 *
 * The page declares its locale once via `<html data-qa-locale="zh-TW">`
 * (set by the page builders). The runtime reads it, pulls the matching
 * table from `assets/i18n-data.js` and applies it to the markup:
 *
 *   data-i18n="key"              -> textContent
 *   data-i18n-html="key"         -> innerHTML (strings that contain markup)
 *   data-i18n-attr="a:key,b:key" -> attributes (placeholder, aria-label...)
 *   data-i18n-json="key"         -> parsed JSON (arrays such as the flip words)
 *
 * A missing key falls back to the base locale (zh-CN) and finally to the
 * markup's original text, so a page never renders an empty string.
 * Switching languages is a plain link to the sibling directory - no runtime
 * state, no persistence, no URL rewriting.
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

    /* Every locale the site ships with, in menu order. */
    var LANGS = [
        { code: 'zh-CN', native: '简体中文', label: 'Simplified Chinese', dir: 'ltr', dirPrefix: '' },
        { code: 'zh-TW', native: '繁體中文', label: 'Traditional Chinese', dir: 'ltr', dirPrefix: 'zh_tw/' },
        { code: 'en', native: 'English', label: 'English', dir: 'ltr', dirPrefix: 'en_us/' }
    ];

    var data = global.QA_I18N_DATA || {};
    var current = BASE_LOCALE;
    var listeners = [];

    function isObject(v) {
        return v !== null && typeof v === 'object';
    }

    function localeOf(code) {
        if (!code) { return null; }
        var needle = String(code).toLowerCase().replace('_', '-');
        for (var i = 0; i < LANGS.length; i++) {
            if (LANGS[i].code.toLowerCase() === needle) { return LANGS[i]; }
        }
        return null;
    }

    /**
     * The page's locale: the `data-qa-locale` attribute wins, then `<html
     * lang>`, then the base locale. There is deliberately no URL parameter,
     * storage or browser sniffing - the directory *is* the language.
     */
    function detect() {
        var doc = typeof document !== 'undefined' ? document.documentElement : null;
        if (doc) {
            var attr = doc.getAttribute('data-qa-locale');
            var meta = localeOf(attr);
            if (meta) { return meta.code; }
            meta = localeOf(doc.getAttribute('lang'));
            if (meta) { return meta.code; }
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

    function applyNode(el) {
        var vars = parseVars(el);
        var key, value;

        key = el.getAttribute('data-i18n');
        if (key !== null) {
            value = t(key, vars, el.textContent);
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
        }
        return scope;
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

    /** Re-apply the page under a different locale (mainly for tests). */
    function setLang(code) {
        var meta = localeOf(code);
        if (!meta) { return false; }
        current = meta.code;
        document.documentElement.setAttribute('lang', current);
        document.documentElement.setAttribute('dir', meta.dir);
        document.documentElement.setAttribute('data-qa-locale', current);
        apply(document);
        emit();
        return true;
    }

    function onChange(fn) {
        if (typeof fn === 'function') {
            listeners.push(fn);
        }
    }

    function init() {
        current = detect();
        var meta = localeOf(current) || localeOf(BASE_LOCALE);
        document.documentElement.setAttribute('lang', current);
        document.documentElement.setAttribute('dir', meta ? meta.dir : 'ltr');
        apply(document);
        emit();
    }

    return {
        LANGS: LANGS,
        BASE_LOCALE: BASE_LOCALE,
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
        init: init
    };
}));
