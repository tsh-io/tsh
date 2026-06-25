/* ck - TSH Device/IP/Fingerprint Checker Plugin
 *
 * Usage: ck [category]
 *   ck            显示所有信息
 *   ck device     仅显示设备信息
 *   ck screen     仅显示屏幕信息
 *   ck browser    仅显示浏览器信息
 *   ck ip         仅显示IP/网络信息
 *   ck fp         仅显示浏览器指纹
 *
 * Collects: device type, OS, CPU, memory, screen, browser,
 *           public IP + geo/ISP, canvas/WebGL fingerprint.
 */
return (async function() {
  var n = navigator;
  var s = screen;
  var filter = (args.slice(1).join(' ') || '').trim().toLowerCase();

  /* ── DJB2 hash ── */
  function hash(str) {
    var h = 5381;
    for (var i = 0; i < str.length; i++) h = ((h << 5) + h) + str.charCodeAt(i);
    h = h >>> 0;
    var hex = h.toString(16).toUpperCase();
    while (hex.length < 8) hex = '0' + hex;
    return hex;
  }

  /* ── Device ── */
  var ua = n.userAgent;
  var platform = n.platform || 'unknown';
  var cores = n.hardwareConcurrency || 'unknown';
  var memory = n.deviceMemory ? n.deviceMemory + ' GB' : 'unknown';
  var touch = n.maxTouchPoints > 0 ? 'yes (' + n.maxTouchPoints + ' points)' : 'no';
  var deviceType = /Mobile|Android|iPhone/i.test(ua) ? 'Mobile'
                 : (/iPad|Tablet/i.test(ua) ? 'Tablet' : 'Desktop');
  var os = /Windows NT 10/.test(ua) ? 'Windows 10/11'
         : /Windows NT/.test(ua) ? 'Windows'
         : /Mac OS X ([\d_]+)/.test(ua) ? 'macOS ' + RegExp.$1.replace(/_/g, '.')
         : /Android ([\d.]+)/.test(ua) ? 'Android ' + RegExp.$1
         : /(iPhone|iPad).*OS ([\d_]+)/.test(ua) ? 'iOS ' + RegExp.$2.replace(/_/g, '.')
         : /Linux/.test(ua) ? 'Linux' : 'unknown';

  /* ── Browser ── */
  var browser = /Edg\/([\d.]+)/.test(ua) ? 'Edge ' + RegExp.$1
              : /OPR\/([\d.]+)/.test(ua) ? 'Opera ' + RegExp.$1
              : /Chrome\/([\d.]+)/.test(ua) ? 'Chrome ' + RegExp.$1
              : /Firefox\/([\d.]+)/.test(ua) ? 'Firefox ' + RegExp.$1
              : /Version\/([\d.]+).*Safari/.test(ua) ? 'Safari ' + RegExp.$1
              : 'unknown';
  var lang = n.language || 'unknown';
  var langs = (n.languages || []).join(', ') || 'unknown';
  var cookie = n.cookieEnabled ? 'enabled' : 'disabled';
  var dnt = (n.doNotTrack === '1' || n.doNotTrack === 'yes') ? 'enabled' : 'disabled';
  var online = n.onLine ? 'online' : 'offline';
  var tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'unknown';
  var conn = n.connection || n.mozConnection || n.webkitConnection;
  var connType = conn ? (conn.effectiveType || 'unknown') : 'unavailable';

  /* ── Screen ── */
  var screenRes = s.width + 'x' + s.height;
  var availRes = s.availWidth + 'x' + s.availHeight;
  var colorDepth = s.colorDepth + '-bit';
  var pixelRatio = (window.devicePixelRatio || 1) + 'x';

  /* ── Canvas fingerprint ── */
  var canvasHash = 'blocked';
  try {
    var cv = document.createElement('canvas');
    cv.width = 220; cv.height = 50;
    var ctx = cv.getContext('2d');
    ctx.textBaseline = 'top';
    ctx.font = '14px Arial';
    ctx.fillStyle = '#f60';
    ctx.fillRect(125, 1, 62, 20);
    ctx.fillStyle = '#069';
    ctx.fillText('TSH-ck-fingerprint-2026', 2, 15);
    ctx.fillStyle = 'rgba(102, 204, 0, 0.7)';
    ctx.fillText('TSH-ck-fingerprint-2026', 4, 17);
    canvasHash = hash(cv.toDataURL());
  } catch(e) {}

  /* ── WebGL info ── */
  var glVendor = 'unavailable', glRenderer = 'unavailable';
  try {
    var cv2 = document.createElement('canvas');
    var gl = cv2.getContext('webgl') || cv2.getContext('experimental-webgl');
    if (gl) {
      var dbg = gl.getExtension('WEBGL_debug_renderer_info');
      glVendor = dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR);
      glRenderer = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    }
  } catch(e) {}

  /* ── Combined device fingerprint ── */
  var fpHash = hash(canvasHash + glVendor + glRenderer + ua + screenRes + tz + lang + pixelRatio + cores);

  /* ── IP info (async, CORS-friendly) ── */
  var ip = 'unavailable', ipDetail = '';
  try {
    var resp = await fetch('https://ipwho.is/');
    if (resp.ok) {
      var d = await resp.json();
      if (d && d.success !== false) {
        ip = d.ip || 'unknown';
        var loc = [];
        if (d.city) loc.push(d.city);
        if (d.region) loc.push(d.region);
        if (d.country) loc.push(d.country);
        ipDetail = loc.join(', ');
        if (d.connection && d.connection.isp) ipDetail += '  |  ISP: ' + d.connection.isp;
      }
    }
  } catch(e) {}
  if (ip === 'unavailable') {
    try {
      var r2 = await fetch('https://api.ipify.org?format=json');
      if (r2.ok) { var d2 = await r2.json(); ip = d2.ip || 'unknown'; }
    } catch(e) {}
  }

  /* ── Format output ── */
  var C = '\x1b[36m', G = '\x1b[32m', Y = '\x1b[33m', W = '\x1b[97m', D = '\x1b[90m', B = '\x1b[1m', R = '\x1b[0m';
  var out = [];
  function pad(label) { while (label.length < 14) label += ' '; return label; }
  function row(label, val) { out.push('  ' + G + pad(label) + R + ': ' + W + val + R); }
  function section(title) { out.push(C + B + '  ▸ ' + title + R); }

  var all = !filter;
  if (all || filter === 'device' || filter === 'dev') {
    section('Device');
    row('Type', deviceType);
    row('OS', os);
    row('Platform', platform);
    row('CPU Cores', cores);
    row('Memory', memory);
    row('Touch', touch);
    out.push('');
  }
  if (all || filter === 'screen') {
    section('Screen');
    row('Resolution', screenRes);
    row('Available', availRes);
    row('Color Depth', colorDepth);
    row('Pixel Ratio', pixelRatio);
    out.push('');
  }
  if (all || filter === 'browser' || filter === 'br') {
    section('Browser');
    row('Browser', browser);
    row('Language', lang);
    row('Languages', langs);
    row('Cookies', cookie);
    row('Do Not Track', dnt);
    row('Online', online);
    row('Timezone', tz);
    row('Connection', connType);
    out.push('');
  }
  if (all || filter === 'ip' || filter === 'net') {
    section('Network');
    row('IP Address', ip);
    if (ipDetail) row('Location', ipDetail);
    out.push('');
  }
  if (all || filter === 'fp' || filter === 'fingerprint') {
    section('Fingerprint');
    row('Canvas Hash', Y + canvasHash + R);
    row('WebGL Vendor', glVendor);
    row('WebGL Renderer', glRenderer);
    row('Device FP', Y + B + fpHash + R);
    out.push('');
  }

  if (out.length === 0) {
    return '\x1b[31mck: unknown category "' + filter + '". Try: device, screen, browser, ip, fp\x1b[0m\r\n';
  }
  return out.join('\r\n') + '\r\n';
})();
