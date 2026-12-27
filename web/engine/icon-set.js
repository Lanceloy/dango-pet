/**
 * icon-set.js — R17 unified warm-brown SVG icon set (UMD, pure data).
 *
 * One hand-drawn-feel line icon family replaces every emoji that used to
 * act as UI chrome (tab labels, buttons, empty states, catalogs). Icons
 * are 24x24 stroke paths rendered with `currentColor`; the stylesheet
 * pins `.dango-icon`to the warm-brown ink token so the whole toolbox
 * reads as one ink, day and night. Emoji remain banned from UI strings
 * (tests/r17-storybook-icons.test.js scans web/ + docs/).
 *
 * Safety: iconSvg only ever emits paths from this frozen table — the
 * name is looked up, never interpolated — so innerHTML use is inert.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.PetApp = root.PetApp || {};
    root.PetApp.iconSet = api;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  // Inner SVG markup per icon (stroke set on the <svg>element).
  var ICON_PATHS = Object.freeze({
    timer: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9.5V13l2.6 1.8M9.5 3h5M12 3v2.5"/>',
    droplet: '<path d="M12 3.5c2.8 3.6 5.5 7 5.5 10.2a5.5 5.5 0 1 1-11 0C6.5 10.5 9.2 7.1 12 3.5z"/><path d="M9.4 14.2a2.7 2.7 0 0 0 2 3"/>',
    note: '<path d="M6 3.5h9L19 7.5v13H6z"/><path d="M15 3.5v4h4M9 12h6M9 15.5h6"/>',
    palette: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.4 0 1.9-.9 1.9-1.9 0-.8-.5-1.3-.5-2.1 0-1 .8-1.7 1.9-1.7H17a4.5 4.5 0 0 0 4.5-4.5C21.5 6.4 17.2 3.5 12 3.5z"/><circle cx="7.6" cy="10" r="1.15" fill="currentColor" stroke="none"/><circle cx="11.4" cy="7.2" r="1.15" fill="currentColor" stroke="none"/><circle cx="15.6" cy="9" r="1.15" fill="currentColor" stroke="none"/>',
    town: '<path d="M4 20.5h16M6 20.5v-7l6-4.5 6 4.5v7"/><path d="M10 20.5v-4.6h4v4.6"/><circle cx="18.2" cy="5.4" r="2"/>',
    bell: '<path d="M6 16.5v-5a6 6 0 0 1 12 0v5l1.4 2.6H4.6z"/><path d="M10 21a2.2 2.2 0 0 0 4 0"/>',
    cactus: '<path d="M10.5 21v-9.5a1.8 1.8 0 0 1 3.6 0V21M10.5 14H7.6a1.9 1.9 0 0 1-1.9-1.9V9.4M14.1 11.4h2.5a1.9 1.9 0 0 0 1.9-1.9V6.8"/><path d="M6.5 21h11"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    radio: '<path d="M5 21V8.5L17 4"/><circle cx="5" cy="21" r="0.6" fill="currentColor"/><path d="M8.6 14.6a4.6 4.6 0 0 1 4.4 4.4M11 11.6a8 8 0 0 1 7.4 7.4"/><path d="M4 21h7"/>',
    mailbox: '<path d="M3.5 19.5v-6a5 5 0 0 1 5-5h11v11h-16z"/><path d="M3.5 13.5h16M14.5 8.5V5h4l-1.6 1.8L18.5 8.5"/>',
    volume: '<path d="M4 10v4h3.5L13 18.5v-13L7.5 10z"/><path d="M16 9.5a4 4 0 0 1 0 5M18.4 7a7.4 7.4 0 0 1 0 10"/>',
    volumeOff: '<path d="M4 10v4h3.5L13 18.5v-13L7.5 10z"/><path d="m16.5 10 4.5 4.5M21 10l-4.5 4.5"/>',
    book: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.7A1.7 1.7 0 0 0 5 19.7z"/><path d="M5 18.5V4.5M19 18v3H6.5A1.5 1.5 0 0 1 5 19.5"/>',
    pin: '<path d="M9.5 4h5l-.7 6.2 3 3.3H7.2l3-3.3z"/><path d="M12 13.5V21"/>',
    search: '<circle cx="10.8" cy="10.8" r="6.3"/><path d="m15.6 15.6 4.9 4.9"/>',
    crown: '<path d="M4 18.5 3 8l5.2 3.6L12 5l3.8 6.6L21 8l-1 10.5z"/><path d="M4.5 21h15"/>',
    gift: '<path d="M4.5 11h15v9.5h-15zM3.5 7.5h17V11h-17zM12 7.5v13"/><path d="M12 7.5C9 7.5 7.4 6 7.8 4.3 8.2 2.7 11 2.9 12 7.5c1-4.6 3.8-4.8 4.2-3.2.4 1.7-1.2 3.2-4.2 3.2z"/>',
    lock: '<rect x="5.5" y="10.5" width="13" height="9.5" rx="1.6"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5"/><circle cx="12" cy="15.2" r="1.3" fill="currentColor" stroke="none"/>',
    unlock: '<rect x="5.5" y="10.5" width="13" height="9.5" rx="1.6"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 6.9-.8"/><circle cx="12" cy="15.2" r="1.3" fill="currentColor" stroke="none"/>',
    sparkle: '<path d="M12 3.5 13.8 9 19.5 12l-5.7 3L12 20.5 10.2 15 4.5 12l5.7-3z"/>',
    check: '<path d="m4.5 12.5 5 5L19.5 6.5"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    alert: '<path d="M12 4 21 20H3z"/><path d="M12 10v4.4"/><circle cx="12" cy="17.2" r="0.7" fill="currentColor" stroke="none"/>',
    dice: '<rect x="4" y="4" width="16" height="16" rx="3"/><circle cx="8.6" cy="8.6" r="1.25" fill="currentColor" stroke="none"/><circle cx="15.4" cy="15.4" r="1.25" fill="currentColor" stroke="none"/><circle cx="15.4" cy="8.6" r="1.25" fill="currentColor" stroke="none"/><circle cx="8.6" cy="15.4" r="1.25" fill="currentColor" stroke="none"/>',
    chat: '<path d="M4 5.5h16v10.5H9l-5 4z"/><path d="M8 10h8M8 13h5"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="1.6"/><path d="M5.5 15h-1A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5v1"/>',
    package: '<path d="M4 8 12 4l8 4v8l-8 4-8-4z"/><path d="M4 8l8 4 8-4M12 12v8M8 6l8 4"/>',
    inbox: '<path d="M4 5h16v14H4z"/><path d="M4 14h5l1.6 2.4h2.8L15 14h5M12 3.5v7M9.4 8 12 10.6 14.6 8"/>',
    film: '<rect x="3.5" y="5.5" width="17" height="13" rx="1.8"/><path d="M7.5 5.5v13M16.5 5.5v13M3.5 10h4M3.5 14.5h4M16.5 10h4M16.5 14.5h4"/>',
    camera: '<path d="M4 8.5h3l2-2.5h6l2 2.5h3v10H4z"/><circle cx="12" cy="13.2" r="3.4"/>',
    key: '<circle cx="8" cy="15.5" r="4.5"/><path d="m11.3 12.2 8.2-8.2M16.5 7l3 3M13.8 9.7l2.4 2.4"/>',
    backpack: '<path d="M6.5 21v-9a5.5 5.5 0 0 1 11 0v9z"/><path d="M9.5 21v-5.5h5V21M9.8 6.4A2.6 2.6 0 0 1 14.2 6.4"/>',
    mail: '<rect x="3.5" y="6" width="17" height="12.5" rx="1.6"/><path d="m4 7.5 8 6 8-6"/>',
    postcard: '<rect x="3.5" y="5.5" width="17" height="13" rx="1.6"/><path d="M12 5.5v13M15 9.5h3M15 12.5h3"/><circle cx="7.6" cy="9.6" r="1.5"/><path d="m4.5 17 2.8-3 2.4 2.2 1.8-1.7"/>',
    bread: '<path d="M5 10.5A4.5 4.5 0 0 1 8 5.6a5 5 0 0 1 8 0 4.5 4.5 0 0 1 3 4.9c0 1.7-.9 2.6-2 3.1V20H7v-6.4c-1.1-.5-2-1.4-2-3.1z"/><path d="M9.5 9.5l1.6 1.6M13 9.5l1.6 1.6"/>',
    ribbon: '<circle cx="12" cy="9" r="5"/><path d="m9 13.2-1.8 7 4.8-2.6 4.8 2.6-1.8-7"/>',
    medal: '<circle cx="12" cy="14.5" r="5.5"/><path d="m8.8 9.8-2-6h4l1.2 3.4L13.2 3.8h4l-2 6"/><path d="m12 11.6 1 2 2.2.3-1.6 1.5.4 2.2-2-1.1-2 1.1.4-2.2-1.6-1.5 2.2-.3z"/>',
    heart: '<path d="M12 20S4.5 15.4 4.5 9.6A4.3 4.3 0 0 1 12 6.7a4.3 4.3 0 0 1 7.5 2.9C19.5 15.4 12 20 12 20z"/>',
    paw: '<ellipse cx="12" cy="15.8" rx="4.4" ry="3.6"/><circle cx="5.4" cy="11" r="1.9"/><circle cx="9.2" cy="7.6" r="2"/><circle cx="14.8" cy="7.6" r="2"/><circle cx="18.6" cy="11" r="1.9"/>',
    moon: '<path d="M19.5 14.5A8 8 0 1 1 9.5 4.5a6.6 6.6 0 0 0 10 10z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2.4M12 18.6V21M3 12h2.4M18.6 12H21M5.6 5.6l1.7 1.7M16.7 16.7l1.7 1.7M18.4 5.6l-1.7 1.7M7.3 16.7l-1.7 1.7"/>',
    leaf: '<path d="M5 19C5 11 10 5.5 19.5 4.5 19.3 14 14 19.5 6.5 19.5"/><path d="M5 19c2.5-5.5 6.5-9.5 11-12"/>',
    calendar: '<rect x="4" y="5.5" width="16" height="15" rx="1.8"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
    refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.8 3.8v4h-4"/>',
    cloud: '<path d="M7 18.5a4.5 4.5 0 0 1-.6-8.9A6 6 0 0 1 18 8.6a4.2 4.2 0 0 1-.8 9.9z"/>',
    folder: '<path d="M3.5 6.5A1.5 1.5 0 0 1 5 5h4.5l2 2.5H19A1.5 1.5 0 0 1 20.5 9v9A1.5 1.5 0 0 1 19 19.5H5A1.5 1.5 0 0 1 3.5 18z"/>',
    glasses: '<circle cx="7" cy="14.5" r="3.6"/><circle cx="17" cy="14.5" r="3.6"/><path d="M10.6 13.5a2 2 0 0 1 2.8 0M3.4 13 2.5 8M20.6 13l.9-5"/>',
    hat: '<path d="M5 17.5c4.5-1.6 9.5-1.6 14 0 1.8.6 1.6 2.6-.4 2.9-4.4.7-8.8.7-13.2 0-2-.3-2.2-2.3-.4-2.9z"/><path d="M8 16.8c-.4-4 .8-8.6 4-10.3 3.2 1.7 4.4 6.3 4 10.3"/>',
    star: '<path d="m12 3.8 2.5 5.2 5.7.7-4.2 3.9 1.1 5.6L12 16.4l-5.1 2.8L8 13.6 3.8 9.7l5.7-.7z"/>',
    orange: '<circle cx="12" cy="13.5" r="7"/><path d="M12 6.5c0-1.8 1.2-3 3-3.2.2 1.9-1 3.2-3 3.2zM12 6.5V4.8"/>',
    scroll: '<path d="M7 4h11a2 2 0 0 1 2 2v11.5A2.5 2.5 0 0 1 17.5 20H7"/><path d="M7 4a2 2 0 1 0 0 4h11M7 20a2 2 0 1 1 0-4h10.5"/>',
    cursor: '<path d="M6 3.5 19 11l-6.8 1.6L9.5 19.5z"/><path d="M12.2 12.6 17 17.4"/>',
    theater: '<path d="M4 5.5h16v6a8 8 0 0 1-16 0z"/><path d="M8 10.2h.01M16 10.2h.01M9 14.4a4.4 4.4 0 0 0 6 0"/>',
    bolt: '<path d="M13 3 5 13.5h5L9.5 21 18 10h-5.2z"/>',
    wifi: '<path d="M3.5 10a13 13 0 0 1 17 0M6.5 13.6a8.4 8.4 0 0 1 11 0M9.6 17a4 4 0 0 1 4.8 0"/><circle cx="12" cy="20" r="0.8" fill="currentColor" stroke="none"/>',
    coffee: '<path d="M5 10h11v6a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M16 11.5h1.8a2.8 2.8 0 0 1 0 5.6H16M8.5 6.5c0-1 .8-1.2.8-2.2M12.5 6.5c0-1 .8-1.2.8-2.2"/>',
    cookie: '<circle cx="12" cy="12" r="8.5"/><circle cx="9" cy="9.5" r="1" fill="currentColor" stroke="none"/><circle cx="14.8" cy="8.6" r="1" fill="currentColor" stroke="none"/><circle cx="15.4" cy="14.6" r="1" fill="currentColor" stroke="none"/><circle cx="9.6" cy="15.4" r="1" fill="currentColor" stroke="none"/>',
    wrench: '<path d="M14.5 6.5a4.2 4.2 0 0 1 5.6-4l-2.9 2.9 1.2 2.8 3-1A4.2 4.2 0 0 1 16 12L7.6 20.4a2 2 0 0 1-2.8-2.8L13 9.2a4.2 4.2 0 0 1 1.5-2.7z"/>',
    hammer: '<path d="m13.5 10.5 7-7M11 8l5 5M14.8 4.2l5 5-2.4 2.4-5-5zM11.8 11.2 4.5 18.5a1.8 1.8 0 0 0 2.5 2.5l7.3-7.3"/>',
    tag: '<path d="M4 4h7.5L20 12.5 12.5 20 4 11.5z"/><circle cx="8.4" cy="8.4" r="1.4"/>',
    shadow: '<ellipse cx="12" cy="15" rx="8" ry="3.2"/><path d="M8 9.5a4.5 4.5 0 0 1 8 0"/>',
    quiet: '<path d="M18.5 13.8A7.4 7.4 0 1 1 10.2 5a6.1 6.1 0 0 0 8.3 8.8z"/><path d="M16.5 4.5h3l-3 3h3"/>',
    weather: '<circle cx="8" cy="8" r="3.2"/><path d="M8 2.5v1.6M2.5 8h1.6M4.2 4.2l1.1 1.1M11.8 4.2l-1.1 1.1"/><path d="M10.5 20.5a3.8 3.8 0 0 1-.5-7.5 5 5 0 0 1 9.7 1.2 3.4 3.4 0 0 1-.7 6.3z"/>',
    point: '<path d="M9.5 11.5V6a1.6 1.6 0 0 1 3.2 0v4.5l4.6 1.2c1 .3 1.6 1.3 1.3 2.3l-1.2 4.6A3.4 3.4 0 0 1 14.1 21h-2.6a4.5 4.5 0 0 1-3.6-1.8l-2.4-3.4a1.7 1.7 0 0 1 2.6-2.1l1.4 1.4z"/>',
    home: '<path d="M4.5 11 12 4l7.5 7M6.5 9.5V20h11V9.5"/><path d="M10 20v-5h4v5"/>',
    guitar: '<circle cx="9.5" cy="15.5" r="5"/><circle cx="9.5" cy="15.5" r="1.8"/><path d="m13 12 6.5-6.5M16.5 4.5l3 3M14.8 6.2l3 3"/>',
    apple: '<path d="M12 8c-1-2.4-4.6-2.8-6.4-.4C3.8 10 5.4 16.6 8 19.6c1.2 1.4 2.6.6 4 .6s2.8.8 4-.6c2.6-3 4.2-9.6 2.4-12-1.8-2.4-5.4-2-6.4.4z"/><path d="M12 8c0-2.2 1.4-3.8 3.6-4.2.2 2.4-1.3 4-3.6 4.2z"/>',
    bamboo: '<path d="M9 21V4M15 21V7M9 9h6M9 15h6M15 12.5h.01"/><path d="M9 4c-2-1.4-4.4-1.2-6 .2C4.6 5.8 7 6 9 4zM15 7c2-1.6 4.4-1.6 6-.4-1.4 1.8-3.8 2-6 .4z"/>',
    chair: '<path d="M7 4v9M7 13h10v8M7 17.5h10M17 13V9.5M7 21v-4"/>',
    sleep: '<path d="M5 5h6l-6 6h6M14 12.5h5l-5 5h5"/>',
    stop: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 8.5h7v7h-7z"/>',
    toolbox: '<path d="M4 9.5h16V20H4zM9.5 9.5v-3h5v3M4 14h16M10.5 14v2.5h3V14"/>',
    mountain: '<path d="m3.5 19 6-10 3.5 5 2.5-3.5 5 8.5z"/><circle cx="17.8" cy="5.8" r="1.9"/>',
    cat: '<path d="M5.5 10.5 4.8 5l4.4 2.4a8.6 8.6 0 0 1 5.6 0L19.2 5l-.7 5.5a7.6 7.6 0 1 1-13 0z"/><path d="M9 13.4h.01M15 13.4h.01M10.8 16.2h2.4M4 15.5l3 .6M20 15.5l-3 .6"/>',
    cowboy: '<path d="M4.5 16.5c5-1.8 10-1.8 15 0 1.6.6 1.4 2.4-.5 2.7-4.7.7-9.3.7-14 0-1.9-.3-2.1-2.1-.5-2.7z"/><path d="M8.2 15.8c-.3-4.2 1-8.8 3.8-10.6 2.8 1.8 4.1 6.4 3.8 10.6"/><path d="m12 9.6.7 1.5 1.6.2-1.2 1.1.3 1.6-1.4-.8-1.4.8.3-1.6-1.2-1.1 1.6-.2z"/>',
    save: '<path d="M5 4h11l3.5 3.5V20H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
    image: '<rect x="3.5" y="5" width="17" height="14" rx="1.8"/><circle cx="8.6" cy="10" r="1.6"/><path d="m4.5 17.5 4.8-4.8 3.4 3.4 2.8-2.6 4 4"/>',
    help: '<circle cx="12" cy="12" r="8.8"/><path d="M9.6 9.4A2.6 2.6 0 1 1 12 12.2v1.3"/><circle cx="12" cy="16.8" r="0.7" fill="currentColor" stroke="none"/>',
    music: '<path d="M9.5 18.5V6l10-2v11.5"/><circle cx="6.8" cy="18.5" r="2.7"/><circle cx="16.8" cy="15.5" r="2.7"/>'
  });

  var TAB_ICONS = Object.freeze({
    pomodoro: 'timer',
    water: 'droplet',
    todo: 'note',
    wardrobe: 'palette',
    town: 'town',
    'duo-station': 'bell',
    mischief: 'cactus',
    importer: 'plus',
    'status-hook': 'radio',
    'post-office': 'mailbox'
  });

  function hasIcon(name) {
    return typeof name === 'string' &&
      Object.prototype.hasOwnProperty.call(ICON_PATHS, name);
  }

  function iconSvg(name, size) {
    var inner = hasIcon(name) ? ICON_PATHS[name] : ICON_PATHS.sparkle;
    var px = Number.isFinite(size) ? Math.max(10, Math.min(64, Math.round(size))) : 16;
    return '<svg class="dango-icon" width="' + px + '" height="' + px +
      '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' +
      inner + '</svg>';
  }

  // DOM helper for hosts that build nodes with textContent elsewhere:
  // returns a span whose only innerHTML is the frozen path table above.
  function iconSpan(doc, name, size, className) {
    var span = doc.createElement('span');
    span.className = 'dango-icon-wrap' + (className ? ' ' + className : '');
    span.setAttribute('aria-hidden', 'true');
    span.innerHTML = iconSvg(name, size);
    return span;
  }

  return Object.freeze({
    ICON_PATHS: ICON_PATHS,
    TAB_ICONS: TAB_ICONS,
    hasIcon: hasIcon,
    iconSvg: iconSvg,
    iconSpan: iconSpan,
    iconNames: Object.freeze(Object.keys(ICON_PATHS))
  });
});
