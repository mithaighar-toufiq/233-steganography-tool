'use strict';
/* 233 Steganography Tool — LSB hiding in canvas pixels. Local only, no network. */

/* ---------- Pure pixel logic (testable without a canvas) ---------- */
var HEADER_BYTES = 4; // 32-bit big-endian message length

function capacityBytes(width, height) {
  var totalBits = width * height * 3; // R,G,B per pixel
  return Math.max(0, Math.floor(totalBits / 8) - HEADER_BYTES);
}

/* Embed msgBytes (Uint8Array) into RGBA pixel data in place.
   Returns {ok:true, bitsUsed} or {ok:false, error}. */
function embedBytes(data, msgBytes) {
  var cap = Math.floor((data.length / 4) * 3 / 8) - HEADER_BYTES;
  if (msgBytes.length > cap) {
    return { ok: false, error: 'Message is ' + msgBytes.length + ' bytes but this image holds only ' + Math.max(0, cap) + ' bytes.' };
  }
  var payload = new Uint8Array(HEADER_BYTES + msgBytes.length);
  payload[0] = (msgBytes.length >>> 24) & 255;
  payload[1] = (msgBytes.length >>> 16) & 255;
  payload[2] = (msgBytes.length >>> 8) & 255;
  payload[3] = msgBytes.length & 255;
  payload.set(msgBytes, HEADER_BYTES);

  var bitIndex = 0;
  var totalBits = payload.length * 8;
  for (var i = 0; i < data.length && bitIndex < totalBits; i++) {
    if (i % 4 === 3) continue; // skip alpha
    var byte = payload[Math.floor(bitIndex / 8)];
    var bit = (byte >> (7 - (bitIndex % 8))) & 1;
    data[i] = (data[i] & 0xFE) | bit;
    bitIndex++;
  }
  return { ok: true, bitsUsed: totalBits };
}

/* Extract hidden bytes from RGBA pixel data.
   Returns {ok:true, bytes} or {ok:false, error}. */
function extractBytes(data) {
  var cap = Math.floor((data.length / 4) * 3 / 8) - HEADER_BYTES;
  if (cap < 0) return { ok: false, error: 'Image is too small to hold a message.' };
  // Single pass: collect LSBs until we know the length, then exactly enough.
  var bits = [];
  var length = -1;
  for (var i = 0; i < data.length; i++) {
    if (i % 4 === 3) continue; // skip alpha
    bits.push(data[i] & 1);
    if (length < 0 && bits.length === HEADER_BYTES * 8) {
      length = 0;
      for (var b = 0; b < bits.length; b++) length = ((length << 1) | bits[b]) >>> 0;
      if (length === 0) return { ok: false, error: 'No hidden message found (length header is zero).' };
      if (length > cap) {
        return { ok: false, error: 'No valid hidden message found (header claims ' + length + ' bytes, capacity is ' + cap + '). This image probably was never encoded, or was re-saved as JPEG.' };
      }
    }
    if (length > 0 && bits.length >= (HEADER_BYTES + length) * 8) break;
  }
  if (length <= 0 || bits.length < (HEADER_BYTES + length) * 8) {
    return { ok: false, error: 'Image ended before the hidden message was complete.' };
  }
  var bytes = new Uint8Array(length);
  for (var k = 0; k < length; k++) {
    var value = 0;
    for (var bit = 0; bit < 8; bit++) value = (value << 1) | bits[(HEADER_BYTES + k) * 8 + bit];
    bytes[k] = value;
  }
  return { ok: true, bytes: bytes };
}

function encodeMessageToPixels(data, text) {
  return embedBytes(data, new TextEncoder().encode(text));
}
function decodeMessageFromPixels(data) {
  var r = extractBytes(data);
  if (!r.ok) return r;
  try {
    return { ok: true, text: new TextDecoder('utf-8', { fatal: true }).decode(r.bytes) };
  } catch (e) {
    return { ok: false, error: 'Hidden bytes are not valid UTF-8 text.' };
  }
}

/* ---------- UI ---------- */
function $(id) { return document.getElementById(id); }
var hasImage = false;
var encoded = false;

function setStatus(id, msg, ok) {
  var el = $(id);
  el.textContent = msg;
  el.className = 'status ' + (ok ? 'ok' : 'err');
}

function refreshInfo() {
  var canvas = $('canvas');
  var cap = hasImage ? capacityBytes(canvas.width, canvas.height) : 0;
  $('capacity').textContent = String(cap);
  var bytes = new TextEncoder().encode($('msgInput').value).length;
  $('msgBytes').textContent = String(bytes);
  $('msgFit').textContent = !hasImage ? 'no image loaded'
    : bytes === 0 ? 'type a message'
    : bytes <= cap ? 'fits in this image' : 'too long for this image';
  $('btnDownload').disabled = !encoded;
}

function generateSample() {
  var canvas = $('canvas');
  canvas.width = 320; canvas.height = 240;
  var ctx = canvas.getContext && canvas.getContext('2d');
  if (!ctx) { setStatus('encodeStatus', 'Canvas is not available in this browser.', false); return; }
  var grad = ctx.createLinearGradient(0, 0, 320, 240);
  grad.addColorStop(0, '#0d9488'); grad.addColorStop(0.55, '#155e54'); grad.addColorStop(1, '#f59e0b');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, 320, 240);
  // deterministic pseudo-random speckles so LSB changes stay invisible
  var seed = 42;
  function rnd() { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }
  for (var i = 0; i < 900; i++) {
    ctx.fillStyle = 'rgba(' + Math.floor(rnd() * 255) + ',' + Math.floor(rnd() * 255) + ',' + Math.floor(rnd() * 255) + ',0.25)';
    ctx.fillRect(Math.floor(rnd() * 320), Math.floor(rnd() * 240), 3, 3);
  }
  ctx.fillStyle = '#fde68a';
  ctx.beginPath(); ctx.arc(250, 55, 30, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#04211d';
  ctx.beginPath();
  ctx.moveTo(0, 240); ctx.lineTo(90, 130); ctx.lineTo(170, 240);
  ctx.lineTo(230, 155); ctx.lineTo(320, 240); ctx.closePath(); ctx.fill();
  hasImage = true; encoded = false;
  $('imgInfo').textContent = 'Sample image ready: 320 x 240 px.';
  setStatus('encodeStatus', '', true);
  refreshInfo();
}

function loadUpload(file) {
  if (!file) return;
  if (!/^image\//.test(file.type)) {
    setStatus('encodeStatus', 'That file is not an image.', false);
    return;
  }
  var reader = new FileReader();
  reader.onerror = function () { setStatus('encodeStatus', 'Could not read that file.', false); };
  reader.onload = function () {
    var img = new Image();
    img.onerror = function () { setStatus('encodeStatus', 'Could not decode that image.', false); };
    img.onload = function () {
      var maxSide = 1000;
      var scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      var canvas = $('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      var ctx = canvas.getContext && canvas.getContext('2d');
      if (!ctx) { setStatus('encodeStatus', 'Canvas is not available in this browser.', false); return; }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      hasImage = true; encoded = false;
      $('imgInfo').textContent = 'Loaded "' + file.name + '": ' + canvas.width + ' x ' + canvas.height + ' px' +
        (scale < 1 ? ' (scaled down from ' + img.width + ' x ' + img.height + ')' : '') + '.';
      setStatus('encodeStatus', '', true);
      refreshInfo();
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

function getPixels() {
  var canvas = $('canvas');
  var ctx = canvas.getContext && canvas.getContext('2d');
  if (!ctx) return null;
  try { return { ctx: ctx, imageData: ctx.getImageData(0, 0, canvas.width, canvas.height) }; }
  catch (e) { return null; }
}

function doEncode() {
  if (!hasImage) { setStatus('encodeStatus', 'Load or generate an image first.', false); return; }
  var text = $('msgInput').value;
  if (!text) { setStatus('encodeStatus', 'Type a message first.', false); return; }
  var px = getPixels();
  if (!px) { setStatus('encodeStatus', 'Could not read pixels from the canvas.', false); return; }
  var result = encodeMessageToPixels(px.imageData.data, text);
  if (!result.ok) { setStatus('encodeStatus', result.error, false); return; }
  px.ctx.putImageData(px.imageData, 0, 0);
  encoded = true;
  setStatus('encodeStatus', 'Encoded ' + new TextEncoder().encode(text).length + ' bytes (' + result.bitsUsed + ' bits) into the image. Download it as PNG to keep the message.', true);
  refreshInfo();
}

function doDecode() {
  if (!hasImage) { setStatus('decodeStatus', 'Load or generate an image first.', false); return; }
  var px = getPixels();
  if (!px) { setStatus('decodeStatus', 'Could not read pixels from the canvas.', false); return; }
  var result = decodeMessageFromPixels(px.imageData.data);
  if (!result.ok) {
    $('msgOutput').value = '';
    setStatus('decodeStatus', result.error, false);
    return;
  }
  $('msgOutput').value = result.text;
  setStatus('decodeStatus', 'Recovered ' + new TextEncoder().encode(result.text).length + ' bytes from the image.', true);
}

function doDownload() {
  var canvas = $('canvas');
  function save(url) {
    var a = document.createElement('a');
    a.href = url;
    a.download = 'stego-encoded.png';
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  try {
    if (canvas.toBlob) {
      canvas.toBlob(function (blob) {
        if (!blob) { setStatus('encodeStatus', 'PNG export failed.', false); return; }
        var url = URL.createObjectURL(blob);
        save(url);
        setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
      }, 'image/png');
    } else {
      save(canvas.toDataURL('image/png'));
    }
  } catch (e) {
    setStatus('encodeStatus', 'PNG export failed: ' + e.message, false);
  }
}

function init() {
  $('btnSample').addEventListener('click', generateSample);
  $('fileInput').addEventListener('change', function (ev) { loadUpload(ev.target.files && ev.target.files[0]); });
  $('btnEncode').addEventListener('click', doEncode);
  $('btnDecode').addEventListener('click', doDecode);
  $('btnDownload').addEventListener('click', doDownload);
  $('msgInput').addEventListener('input', refreshInfo);
  refreshInfo();
}

if (typeof document !== 'undefined' && document.getElementById && document.getElementById('btnSample')) init();

if (typeof window !== 'undefined') {
  window.__test233 = {
    capacityBytes: capacityBytes,
    embedBytes: embedBytes,
    extractBytes: extractBytes,
    encodeMessageToPixels: encodeMessageToPixels,
    decodeMessageFromPixels: decodeMessageFromPixels
  };
}
