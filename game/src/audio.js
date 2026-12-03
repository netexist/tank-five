/* 坦克五连 · 音效
 * 开炮 / 坦克被摧毁：直接用原版 Battle City 的 APU 波形采样（src/sfx-data.js，
 *   由 tools/extract_sfx.py 从 NES ROM 抓取后裁切、归一化、转 16bit/22050Hz/base64）。
 * 移动 / 清障：WebAudio 实时合成（原版没有对应的一次性短音）。
 * 全部在内存里解码，不加载外部音频文件，双击 index.html 也能出声。
 */
(function (root) {
  const KEY = 'gd5_sound';
  const AC = root.AudioContext || root.webkitAudioContext;
  const DATA = root.GD5SfxData || null;

  let ctx = null;
  let master = null;
  let noise = null;
  let enabled = true;
  const lastAt = {};
  const buffers = {};

  try {
    if (localStorage.getItem(KEY) === '0') enabled = false;
  } catch (e) { /* 隐私模式忽略 */ }

  function ensure() {
    if (!AC) return null;
    if (!ctx) {
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.42;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function base64Bytes(str) {
    const bin = atob(str);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  // 把 sfx-data.js 里的 base64 16bit PCM 解成 AudioBuffer
  function buffer(name) {
    if (buffers[name]) return buffers[name];
    if (!DATA || !DATA[name]) return null;
    try {
      const bytes = base64Bytes(DATA[name]);
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const count = bytes.byteLength >> 1;
      const samples = new Float32Array(count);
      for (let i = 0; i < count; i++) samples[i] = view.getInt16(i * 2, true) / 32768;
      const buf = ctx.createBuffer(1, count, DATA.rate || 22050);
      if (buf.copyToChannel) buf.copyToChannel(samples, 0);
      else buf.getChannelData(0).set(samples);
      buffers[name] = buf;
      return buf;
    } catch (e) {
      console.warn('音效解码失败：' + name, e);
      buffers[name] = null;
      return null;
    }
  }

  // 按屏幕位置做左右声像（±0.8 以内，避免全偏）
  function connectOut(node, pan) {
    if (typeof ctx.createStereoPanner !== 'function') {
      node.connect(master);
      return;
    }
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-0.8, Math.min(0.8, pan || 0));
    p.connect(master);
    node.connect(p);
  }

  // 播放原版采样（开炮 / 爆炸）
  function playSample(name, volume, pan) {
    const buf = buffer(name);
    if (!buf) return false;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    src.connect(gain);
    connectOut(gain, pan);
    src.start();
    return true;
  }

  function noiseBuffer() {
    if (noise) return noise;
    const len = Math.floor(ctx.sampleRate * 0.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    noise = buf;
    return buf;
  }

  // 坦克移动：低频履带摩擦 + 引擎下沉（合成）
  function move(pan) {
    const t0 = ctx.currentTime + 0.001;
    const dur = 0.42;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer();
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(430, t0);
    lp.frequency.exponentialRampToValueAtTime(170, t0 + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(0.26, t0 + 0.07);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(lp);
    lp.connect(gain);
    connectOut(gain, pan);
    src.start(t0);
    src.stop(t0 + dur + 0.02);

    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(54, t0);
    osc.frequency.linearRampToValueAtTime(38, t0 + dur);
    og.gain.setValueAtTime(0.07, t0);
    og.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(og);
    connectOut(og, pan);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  // 指挥坦克大招：上扬的电子蓄能音（合成，原版没有对应音效）
  function ult(pan) {
    const t0 = ctx.currentTime + 0.001;
    const dur = 0.55;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(220, t0);
    osc.frequency.exponentialRampToValueAtTime(880, t0 + dur * 0.8);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(0.16, t0 + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    connectOut(gain, pan);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(440, t0 + 0.12);
    osc2.frequency.exponentialRampToValueAtTime(1320, t0 + dur);
    const gain2 = ctx.createGain();
    gain2.gain.setValueAtTime(0.0001, t0 + 0.12);
    gain2.gain.linearRampToValueAtTime(0.1, t0 + 0.2);
    gain2.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc2.connect(gain2);
    connectOut(gain2, pan);
    osc2.start(t0 + 0.12);
    osc2.stop(t0 + dur + 0.02);
  }

  // 工程车清障：短促碎土声（合成）
  function dig(pan) {
    const t0 = ctx.currentTime + 0.001;
    const dur = 0.2;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1100, t0);
    lp.frequency.exponentialRampToValueAtTime(320, t0 + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(0.24, t0 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(lp);
    lp.connect(gain);
    connectOut(gain, pan);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  root.GD5Audio = {
    isEnabled() { return enabled; },
    // 首次用户操作时解锁并预解码两个原版采样，避免第一炮有延迟
    unlock() {
      if (!ensure()) return;
      buffer('shoot');
      buffer('boom');
    },
    toggle() {
      enabled = !enabled;
      try { localStorage.setItem(KEY, enabled ? '1' : '0'); } catch (e) { /* 忽略 */ }
      if (enabled) ensure();
      return enabled;
    },
    // opt: { bullet, x, width } —— x 用于左右声像
    play(kind, opt) {
      if (!enabled) return;
      if (!ensure()) return;
      const now = performance.now();
      const gap = kind === 'shoot' ? 40 : kind === 'boom' ? 60 : kind === 'move' ? 110 : kind === 'ult' ? 140 : 70;
      if (lastAt[kind] && now - lastAt[kind] < gap) return;
      lastAt[kind] = now;

      const o = opt || {};
      const width = o.width || 1024;
      const pan = typeof o.x === 'number' ? (o.x / width) * 2 - 1 : 0;
      if (kind === 'shoot') playSample('shoot', 0.62, pan);
      else if (kind === 'boom') playSample('boom', 0.85, pan);
      else if (kind === 'move') move(pan);
      else if (kind === 'dig') dig(pan);
      else if (kind === 'ult') ult(pan);
    }
  };
})(typeof self !== 'undefined' ? self : window);
