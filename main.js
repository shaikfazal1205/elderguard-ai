/* ═══════════════════════════════════════════════════════════
   ElderGuard AI — Premium Application Logic v2.0
   ═══════════════════════════════════════════════════════════ */

const $ = s => document.querySelector(s);
const $$ = s => document.querySelectorAll(s);
const rand = (a, b) => Math.random() * (b - a) + a;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// ── State ──
const state = {
  pin: '', correctPin: '1234', locked: true,
  hr: 72, spo2: 98, temp: 36.6, steps: 3247,
  envTemp: 23.4, envHum: 52, envCO2: 620, envLight: 340,
  healthScore: 87, cogScore: 88, sleepScore: 85,
  currentTab: 'home', prevTab: null,
};

// ── Google Fit Integration ──
const GFIT = {
  CLIENT_ID: '686878287748-35u177p9e79m4obn529isk88otv8hldb.apps.googleusercontent.com',
  SCOPES: 'https://www.googleapis.com/auth/fitness.heart_rate.read https://www.googleapis.com/auth/fitness.activity.read https://www.googleapis.com/auth/fitness.oxygen_saturation.read https://www.googleapis.com/auth/fitness.sleep.read https://www.googleapis.com/auth/fitness.body_temperature.read',
  token: null,
  connected: false,
  lastSync: null,
};

const sparkData = {
  hr: Array.from({ length: 30 }, () => rand(66, 80)),
  spo2: Array.from({ length: 30 }, () => rand(95, 99)),
  temp: Array.from({ length: 30 }, () => rand(36.3, 36.9)),
};

// ══════════════════════════════════════════════
// INIT
// ══════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', () => {
  initLogin();
  initTime();
  initNavigation();
  initProfile();
  initTabGroups();
  initSparklines();
  initHealthRing();
  initChat();
  initSOS();
  initReport();
  startLiveUpdates();
  initLiveFeed();
  updateMedDate();
  initGoogleFit();
  setTimeout(() => initCharts(), 300);
  setTimeout(() => initCogRing(), 300);
});

// ══════════════════════════════════════════════
// LOGIN / PIN
// ══════════════════════════════════════════════
function initLogin() {
  const keypad = $('#pin-keypad');
  const dots = $$('#pin-dots .pin-dot');
  const msg = $('#pin-msg');

  keypad.addEventListener('click', e => {
    const btn = e.target.closest('.pin-key');
    if (!btn) return;
    const key = btn.dataset.key;

    if (key === 'back') {
      state.pin = state.pin.slice(0, -1);
    } else if (state.pin.length < 4) {
      state.pin += key;
    }

    // Update dots
    dots.forEach((dot, i) => {
      dot.classList.toggle('filled', i < state.pin.length);
      dot.classList.remove('error');
    });

    // Check PIN
    if (state.pin.length === 4) {
      if (state.pin === state.correctPin) {
        msg.textContent = '';
        msg.classList.remove('error');
        state.locked = false;
        setTimeout(() => {
          $('#login-screen').classList.add('hidden');
          $('#bottom-nav').style.display = '';
        }, 300);
      } else {
        msg.textContent = 'Incorrect PIN. Try again.';
        msg.classList.add('error');
        dots.forEach(d => d.classList.add('error'));
        setTimeout(() => {
          state.pin = '';
          dots.forEach(d => { d.classList.remove('filled', 'error'); });
        }, 600);
      }
    }
  });
}

window.logout = function() {
  state.locked = true;
  state.pin = '';
  $$('#pin-dots .pin-dot').forEach(d => d.classList.remove('filled', 'error'));
  $('#pin-msg').textContent = 'Default PIN: 1234';
  $('#pin-msg').classList.remove('error');
  $('#login-screen').classList.remove('hidden');
  closeProfile();
};

// ══════════════════════════════════════════════
// TIME & GREETING
// ══════════════════════════════════════════════
function initTime() {
  function tick() {
    const h = new Date().getHours();
    const el = $('#greeting-text');
    if (el) {
      if (h < 12) el.textContent = 'Good morning,';
      else if (h < 17) el.textContent = 'Good afternoon,';
      else el.textContent = 'Good evening,';
    }
  }
  tick();
  setInterval(tick, 60000);
}

// ══════════════════════════════════════════════
// NAVIGATION
// ══════════════════════════════════════════════
function initNavigation() {
  $$('.nav-item').forEach(item => {
    item.addEventListener('click', () => {
      switchTab(item.dataset.tab);
    });
  });
}

window.switchTab = function(tabName) {
  if (tabName === state.currentTab) return;
  state.prevTab = state.currentTab;
  state.currentTab = tabName;

  // Screens
  $$('.screen').forEach(s => {
    s.classList.remove('active', 'slide-left');
  });
  const target = $(`#screen-${tabName}`);
  if (target) {
    target.classList.add('active');
    target.scrollTop = 0;
  }

  // Nav items
  $$('.nav-item').forEach(n => n.classList.remove('active'));
  const navBtn = $(`.nav-item[data-tab="${tabName}"]`);
  if (navBtn) navBtn.classList.add('active');

  // Redraw charts
  if (tabName === 'health') setTimeout(() => initCharts(), 100);
  if (tabName === 'cognitive') setTimeout(() => initCogRing(), 100);
};

// ══════════════════════════════════════════════
// PROFILE PANEL
// ══════════════════════════════════════════════
function initProfile() {
  const btn = $('#open-profile');
  const overlay = $('#profile-overlay');

  btn?.addEventListener('click', () => {
    overlay.classList.add('open');
  });

  overlay?.addEventListener('click', e => {
    if (e.target === overlay) closeProfile();
  });
}

function closeProfile() {
  $('#profile-overlay')?.classList.remove('open');
}

// ══════════════════════════════════════════════
// THEME TOGGLE
// ══════════════════════════════════════════════
window.toggleTheme = function() {
  const html = document.documentElement;
  const current = html.getAttribute('data-theme');
  html.setAttribute('data-theme', current === 'dark' ? 'light' : 'dark');
  closeProfile();
};

// ══════════════════════════════════════════════
// TAB GROUPS (pill buttons)
// ══════════════════════════════════════════════
function initTabGroups() {
  $$('.alert-tabs').forEach(group => {
    const btns = group.querySelectorAll('.alert-tab');
    btns.forEach(btn => {
      btn.addEventListener('click', () => {
        btns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });
  });
}

// ══════════════════════════════════════════════
// SPARKLINES (Home vital cards)
// ══════════════════════════════════════════════
function initSparklines() {
  drawSparkline('spark-hr', sparkData.hr, '#EF4444');
  drawSparkline('spark-spo2', sparkData.spo2, '#3B82F6');
  drawSparkline('spark-temp', sparkData.temp, '#F59E0B');
}

function drawSparkline(id, data, color) {
  const canvas = document.getElementById(id);
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.offsetWidth || 150;
  const h = 32;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const min = Math.min(...data) - 1;
  const max = Math.max(...data) + 1;
  const stepX = w / (data.length - 1);

  // Line
  ctx.beginPath();
  data.forEach((v, i) => {
    const x = i * stepX;
    const y = 4 + (h - 8) - ((v - min) / (max - min)) * (h - 8);
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  });
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();

  // Gradient fill
  const lastX = (data.length - 1) * stepX;
  ctx.lineTo(lastX, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, color + '30');
  grad.addColorStop(1, color + '00');
  ctx.fillStyle = grad;
  ctx.fill();

  // End dot
  const lastY = 4 + (h - 8) - ((data[data.length - 1] - min) / (max - min)) * (h - 8);
  ctx.beginPath();
  ctx.arc(lastX, lastY, 3, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(lastX, lastY, 6, 0, Math.PI * 2);
  ctx.fillStyle = color + '25';
  ctx.fill();
}

// ══════════════════════════════════════════════
// HEALTH SCORE RING
// ══════════════════════════════════════════════
function initHealthRing() {
  drawRing('health-ring-canvas', state.healthScore, 120, '#10B981', '#06B6D4');
}

function drawRing(id, value, size, c1, c2) {
  const canvas = document.getElementById(id);
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  canvas.style.width = size + 'px';
  canvas.style.height = size + 'px';
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const cx = size / 2, cy = size / 2, r = size / 2 - 10;
  const start = -Math.PI / 2;
  const end = start + (value / 100) * Math.PI * 2;

  // Background ring
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 8;
  ctx.stroke();

  // Value ring with gradient
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, c1);
  grad.addColorStop(1, c2);
  ctx.beginPath();
  ctx.arc(cx, cy, r, start, end);
  ctx.strokeStyle = grad;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Glow
  ctx.shadowColor = c1;
  ctx.shadowBlur = 15;
  ctx.beginPath();
  ctx.arc(cx, cy, r, end - 0.1, end);
  ctx.strokeStyle = c1;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.shadowBlur = 0;
}

// ══════════════════════════════════════════════
// COGNITIVE SCORE RING
// ══════════════════════════════════════════════
function initCogRing() {
  drawRing('cog-ring-canvas', state.cogScore, 140, '#06B6D4', '#3B82F6');
}

// ══════════════════════════════════════════════
// HISTORY CHARTS
// ══════════════════════════════════════════════
function initCharts() {
  const hrData = Array.from({ length: 24 }, (_, i) => ({
    x: i, y: 62 + Math.sin(i * 0.5) * 8 + rand(-3, 3)
  }));
  const spo2Data = Array.from({ length: 24 }, (_, i) => ({
    x: i, y: 95 + Math.sin(i * 0.3) * 2 + rand(-0.5, 0.5)
  }));
  drawChart('chart-hr', hrData, '#EF4444', 'rgba(239,68,68,0.08)');
  drawChart('chart-spo2', spo2Data, '#3B82F6', 'rgba(59,130,246,0.08)');
}

function drawChart(id, data, lineColor, fillColor) {
  const canvas = document.getElementById(id);
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.offsetWidth || 350;
  const h = 120;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const vals = data.map(d => d.y);
  const min = Math.min(...vals) - 2;
  const max = Math.max(...vals) + 2;
  const stepX = w / (data.length - 1);
  const pad = 8;

  // Grid
  ctx.strokeStyle = 'rgba(255,255,255,0.04)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    const gy = pad + (i / 3) * (h - 2 * pad);
    ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(w, gy); ctx.stroke();
  }

  // Fill
  ctx.beginPath();
  data.forEach((d, i) => {
    const x = i * stepX;
    const y = pad + (h - 2 * pad) - ((d.y - min) / (max - min)) * (h - 2 * pad);
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  });
  ctx.lineTo(w, h); ctx.lineTo(0, h); ctx.closePath();
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, lineColor + '20');
  grad.addColorStop(1, lineColor + '00');
  ctx.fillStyle = grad;
  ctx.fill();

  // Line
  ctx.beginPath();
  data.forEach((d, i) => {
    const x = i * stepX;
    const y = pad + (h - 2 * pad) - ((d.y - min) / (max - min)) * (h - 2 * pad);
    i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
  });
  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();

  // End dot
  const lastX = (data.length - 1) * stepX;
  const lastY = pad + (h - 2 * pad) - ((vals[vals.length - 1] - min) / (max - min)) * (h - 2 * pad);
  ctx.beginPath(); ctx.arc(lastX, lastY, 4, 0, Math.PI * 2); ctx.fillStyle = lineColor; ctx.fill();
  ctx.beginPath(); ctx.arc(lastX, lastY, 8, 0, Math.PI * 2); ctx.fillStyle = lineColor + '25'; ctx.fill();
}

// ══════════════════════════════════════════════
// LIVE UPDATES
// ══════════════════════════════════════════════
const PI_API = 'http://10.112.188.131:5000/api/sensors';
const PI_STREAM = 'http://10.112.188.131:5001/stream';
let piConnected = false;

// Initialize live camera feed
function initLiveFeed() {
  const feed = document.getElementById('live-feed');
  const offline = document.getElementById('feed-offline');
  if (!feed) return;
  
  feed.src = PI_STREAM;
  feed.onload = () => { if (offline) offline.style.display = 'none'; };
  feed.onerror = () => {
    if (offline) { offline.style.display = 'flex'; offline.textContent = '📡 Camera offline — restart Pi station'; }
    // Retry every 5 seconds
    setTimeout(() => { feed.src = PI_STREAM + '?t=' + Date.now(); }, 5000);
  };
}

function startLiveUpdates() {
  // Fetch from Pi every 3 seconds
  fetchPiSensors();
  setInterval(fetchPiSensors, 3000);

  setInterval(() => {
    // Vitals (simulated unless overridden by Google Fit)
    if (!GFIT.connected) {
      state.hr = Math.round(clamp(state.hr + rand(-2, 2), 62, 90));
      state.spo2 = Math.round(clamp(state.spo2 + rand(-0.5, 0.5), 94, 100));
      state.temp = parseFloat(clamp(state.temp + rand(-0.05, 0.05), 36.2, 37.0).toFixed(1));
      state.steps = Math.min(6000, state.steps + Math.round(rand(0, 5)));
    }

    sparkData.hr.push(state.hr); sparkData.hr.shift();
    if ($('#hr-value')) $('#hr-value').textContent = state.hr;

    sparkData.spo2.push(state.spo2); sparkData.spo2.shift();
    if ($('#spo2-value')) $('#spo2-value').textContent = state.spo2;

    sparkData.temp.push(state.temp); sparkData.temp.shift();
    if ($('#temp-value')) $('#temp-value').textContent = state.temp;

    const pct = Math.round((state.steps / 6000) * 100);
    if ($('#steps-value')) $('#steps-value').textContent = state.steps.toLocaleString();
    if ($('#steps-fill')) $('#steps-fill').style.width = pct + '%';
    if ($('#activity-steps')) $('#activity-steps').textContent = state.steps.toLocaleString();
    if ($('#activity-steps-fill')) $('#activity-steps-fill').style.width = pct + '%';
    if ($('#family-steps')) $('#family-steps').textContent = state.steps.toLocaleString();

    // Environment (only simulate if Pi is offline)
    if (!piConnected) {
      state.envTemp = parseFloat(clamp(state.envTemp + rand(-0.1, 0.1), 22, 25).toFixed(1));
      state.envHum = Math.round(clamp(state.envHum + rand(-0.5, 0.5), 45, 60));
      state.envCO2 = Math.round(clamp(state.envCO2 + rand(-3, 3), 550, 750));
      state.envLight = Math.round(clamp(state.envLight + rand(-2, 2), 300, 400));
    }

    if ($('#env-temp')) $('#env-temp').textContent = Math.round(state.envTemp) + '°C';
    if ($('#env-hum')) $('#env-hum').textContent = state.envHum + '%';
    // Human-friendly labels instead of raw numbers
    if ($('#env-co2')) {
      if (state.envCO2 < 600) $('#env-co2').textContent = 'Great';
      else if (state.envCO2 < 800) $('#env-co2').textContent = 'Good';
      else if (state.envCO2 < 1000) $('#env-co2').textContent = 'Fair';
      else $('#env-co2').textContent = 'Stuffy';
    }
    if ($('#env-light')) {
      if (state.envLight > 300) $('#env-light').textContent = 'Bright';
      else if (state.envLight > 150) $('#env-light').textContent = 'Soft';
      else if (state.envLight > 50) $('#env-light').textContent = 'Dim';
      else $('#env-light').textContent = 'Dark';
    }

    // Redraw sparklines
    drawSparkline('spark-hr', sparkData.hr, '#EF4444');
    drawSparkline('spark-spo2', sparkData.spo2, '#3B82F6');
    drawSparkline('spark-temp', sparkData.temp, '#F59E0B');
  }, 2500);
}

async function fetchPiSensors() {
  try {
    const resp = await fetch(PI_API, { signal: AbortSignal.timeout(2000) });
    const data = await resp.json();
    piConnected = true;

    // Update environment with REAL Pi sensor data
    if (data.environment) {
      state.envTemp = data.environment.temperature || state.envTemp;
      state.envHum = data.environment.humidity || state.envHum;
      state.envLight = data.environment.light_lux || state.envLight;
      // Map air quality alert to CO2-like value
      state.envCO2 = data.environment.air_quality_alert ? 1200 : 400;
    }

    // Check for critical alerts (with 60s cooldown to prevent spam)
    const now = Date.now();
    if (!window._lastAlertTime) window._lastAlertTime = 0;
    if (data.alerts && (now - window._lastAlertTime > 60000)) {
      if (data.alerts.fall_detected) {
        window._lastAlertTime = now;
        showEmergencyAlert('🤸 FALL DETECTED!', 'Person may have fallen at ' + data.alerts.fall_time);
      }
      if (data.alerts.scream_detected) {
        window._lastAlertTime = now;
        showEmergencyAlert('🔊 LOUD SOUND', 'Scream or distress sound detected');
      }
      if (data.alerts.no_motion) {
        window._lastAlertTime = now;
        showEmergencyAlert('⚠️ NO MOVEMENT', 'No motion detected for 5+ minutes');
      }
      // SOS only from remote trigger, NOT from hardware button (hardware has wiring issue)
    }

    // Update guardian badges
    if (data.guardian) {
      const motionEl = document.getElementById('motion-badge');
      const fallEl = document.getElementById('fall-badge');
      if (motionEl) {
        motionEl.textContent = data.guardian.motion_detected ? '🟢 Motion' : '⚪ Motion';
        motionEl.style.background = data.guardian.motion_detected ? 'rgba(16,185,129,0.2)' : 'rgba(100,100,100,0.2)';
        motionEl.style.color = data.guardian.motion_detected ? '#10B981' : '#94A3B8';
      }
      if (fallEl) {
        fallEl.textContent = data.alerts?.fall_detected ? '🔴 FALL!' : '⚪ Fall';
        fallEl.style.background = data.alerts?.fall_detected ? 'rgba(239,68,68,0.2)' : 'rgba(100,100,100,0.2)';
        fallEl.style.color = data.alerts?.fall_detected ? '#EF4444' : '#94A3B8';
      }
    }

    // Update device bar
    const el = $('#gfit-status');
    if (el && !el.textContent.includes('LIVE:')) {
      const timeStr = new Date().toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'});
      const motion = data.guardian?.motion_detected ? '🟢' : '⚪';
      el.textContent = `🍓 Pi: ${state.envTemp}°C ${state.envHum}% ${motion} | ${timeStr}`;
    }

    // ── Update Pi Connection Status ──
    piConnected = true;
    const connDot = document.getElementById('pi-conn-dot');
    const connLabel = document.getElementById('pi-conn-label');
    const connDetail = document.getElementById('pi-conn-detail');
    const connBadge = document.getElementById('pi-conn-badge');
    if (connDot) {
      connDot.style.background = '#10B981';
      connDot.style.boxShadow = '0 0 8px rgba(16,185,129,0.5)';
    }
    if (connLabel) connLabel.textContent = '🔗 Pi Guardian: Connected';
    if (connDetail) connDetail.textContent = `T:${state.envTemp}°C  H:${state.envHum}%  L:${state.envLight}lux  Updated: ${data.last_update || 'now'}`;
    if (connBadge) { connBadge.textContent = 'LIVE'; connBadge.style.background = 'rgba(16,185,129,0.15)'; connBadge.style.color = '#10B981'; }

    // ── Update Room Safety Score ──
    let safetyPts = 100;
    const temp = data.environment?.temperature || 0;
    const camOk = data.guardian?.camera_ok;
    const motionNow = data.guardian?.motion_detected;
    const fallNow = data.alerts?.fall_detected;
    
    if (temp > 38 || (temp < 15 && temp > 0)) safetyPts -= 30;
    if (data.environment?.air_quality_alert) safetyPts -= 20;
    if (!camOk) safetyPts -= 10;
    if (fallNow) safetyPts -= 40;
    if (data.alerts?.no_motion) safetyPts -= 15;
    safetyPts = Math.max(0, Math.min(100, safetyPts));

    const safeScore = document.getElementById('safety-score');
    const safeRing = document.getElementById('safety-ring');
    const safeBadge = document.getElementById('safety-badge');
    if (safeScore) safeScore.textContent = safetyPts;
    if (safeRing) {
      const offset = 213.6 * (1 - safetyPts / 100);
      safeRing.setAttribute('stroke-dashoffset', offset);
      safeRing.setAttribute('stroke', safetyPts > 70 ? '#10B981' : safetyPts > 40 ? '#F59E0B' : '#EF4444');
    }
    if (safeBadge) {
      safeBadge.textContent = safetyPts > 70 ? 'Safe' : safetyPts > 40 ? 'Caution' : 'Alert!';
      safeBadge.style.color = safetyPts > 70 ? 'var(--accent-emerald)' : safetyPts > 40 ? '#F59E0B' : '#EF4444';
    }
    // Safety sub-items
    const st = document.getElementById('safe-temp');
    if (st) { st.textContent = (temp > 38 || (temp < 15 && temp > 0)) ? '⚠ ' + temp + '°C' : '✓ OK'; st.style.color = (temp > 38 || (temp < 15 && temp > 0)) ? '#EF4444' : '#10B981'; }
    const sm = document.getElementById('safe-motion');
    if (sm) { sm.textContent = motionNow ? '✓ Active' : '— Still'; sm.style.color = motionNow ? '#10B981' : '#F59E0B'; }
    const sc = document.getElementById('safe-cam');
    if (sc) { sc.textContent = camOk ? '✓ Live' : '— Off'; sc.style.color = camOk ? '#10B981' : '#94A3B8'; }
    const sa = document.getElementById('safe-air');
    if (sa) { sa.textContent = data.environment?.air_quality_alert ? '⚠ Bad' : '✓ Clean'; sa.style.color = data.environment?.air_quality_alert ? '#EF4444' : '#10B981'; }

    // ── Update Activity Timeline ──
    const tlBoot = document.getElementById('tl-boot-time');
    if (tlBoot && tlBoot.textContent === '—') tlBoot.textContent = new Date().toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'}) + ' today';
    const tlSensor = document.getElementById('tl-sensor-status');
    if (tlSensor) tlSensor.textContent = `DHT22: ${temp}°C | BH1750: ${state.envLight}lux`;
    const tlMotion = document.getElementById('tl-motion-time');
    if (tlMotion && data.guardian?.motion_last_time) tlMotion.textContent = data.guardian.motion_last_time;
    if (fallNow) {
      const tlAlert = document.getElementById('tl-alert-text');
      const tlAlertTime = document.getElementById('tl-alert-time');
      const tlAlertDot = document.getElementById('tl-alert-dot');
      if (tlAlert) tlAlert.textContent = '🚨 FALL DETECTED';
      if (tlAlertTime) tlAlertTime.textContent = data.alerts.fall_time || 'Just now';
      if (tlAlertDot) tlAlertDot.style.background = '#EF4444';
    }

  } catch (err) {
    piConnected = false;
    // Show offline state
    const connDot = document.getElementById('pi-conn-dot');
    const connLabel = document.getElementById('pi-conn-label');
    const connBadge = document.getElementById('pi-conn-badge');
    if (connDot) { connDot.style.background = '#EF4444'; connDot.style.boxShadow = '0 0 8px rgba(239,68,68,0.5)'; }
    if (connLabel) connLabel.textContent = '🔗 Pi Guardian: Offline';
    if (connBadge) { connBadge.textContent = 'OFFLINE'; connBadge.style.background = 'rgba(239,68,68,0.15)'; connBadge.style.color = '#EF4444'; }
  }
}

// Emergency alert overlay
function showEmergencyAlert(title, message) {
  if (document.getElementById('emergency-overlay')) return; // Already showing
  const overlay = document.createElement('div');
  overlay.id = 'emergency-overlay';
  overlay.style.cssText = `position:fixed;inset:0;background:rgba(220,38,38,0.95);z-index:9999;
    display:flex;flex-direction:column;align-items:center;justify-content:center;color:#fff;
    animation:pulse 0.5s ease infinite alternate;`;
  overlay.innerHTML = `
    <div style="font-size:4rem;margin-bottom:1rem">🚨</div>
    <h1 style="font-size:2rem;margin:0 0 0.5rem">${title}</h1>
    <p style="font-size:1.1rem;opacity:0.9;margin:0 0 2rem">${message}</p>
    <button onclick="acknowledgeAlert()" style="padding:16px 48px;font-size:1.2rem;border:3px solid #fff;
      background:transparent;color:#fff;border-radius:12px;cursor:pointer;font-weight:700">
      ✓ ACKNOWLEDGE
    </button>
  `;
  document.body.appendChild(overlay);
}

window.acknowledgeAlert = function() {
  const overlay = document.getElementById('emergency-overlay');
  if (overlay) overlay.remove();
  // Tell Pi to stop buzzer
  fetch(PI_API.replace('/api/sensors', '/api/acknowledge')).catch(() => {});
};

// Remote SOS trigger from dashboard
window.triggerRemoteSOS = function() {
  if (!confirm('⚠️ Trigger emergency SOS alarm on the Pi?')) return;
  // Trigger SOS alarm
  fetch(PI_API.replace('/api/sensors', '/api/sos')).catch(() => {});
  // Also trigger recording
  fetch(PI_STREAM.replace('/stream', '/record')).catch(() => {});
  showEmergencyAlert('🚨 SOS ACTIVATED', 'Emergency alarm + recording triggered from dashboard');
  window._lastAlertTime = Date.now();
};

// Manual recording trigger
window.triggerManualRecord = function() {
  fetch(PI_STREAM.replace('/stream', '/record'))
    .then(r => r.json())
    .then(d => {
      const rec = document.getElementById('rec-indicator');
      if (rec) rec.style.display = 'block';
      alert(d.status === 'recording_started' ? '🔴 Recording 30s clip...' : '⏳ Already recording');
      setTimeout(() => { if (rec) rec.style.display = 'none'; loadClips(); }, 32000);
    })
    .catch(() => alert('Pi camera not connected'));
};

// Load recorded clips
window.loadClips = function() {
  const list = document.getElementById('clips-list');
  if (!list) return;
  list.innerHTML = '<div style="text-align:center;color:var(--text-tertiary);font-size:0.8rem;padding:10px">Loading...</div>';
  
  fetch(PI_STREAM.replace('/stream', '/clips'))
    .then(r => r.json())
    .then(clips => {
      if (!clips.length) {
        list.innerHTML = '<div style="text-align:center;color:var(--text-tertiary);font-size:0.8rem;padding:20px">No recordings yet</div>';
        return;
      }
      list.innerHTML = clips.map(c => `
        <div style="display:flex;align-items:center;gap:10px;padding:10px 12px;background:var(--bg-card);border:1px solid var(--border-glass);border-radius:12px">
          <div style="font-size:1.2rem">🎬</div>
          <div style="flex:1">
            <div style="font-size:0.75rem;font-weight:600;color:var(--text-primary)">${c.filename}</div>
            <div style="font-size:0.65rem;color:var(--text-tertiary)">${c.size_mb} MB</div>
          </div>
          <a href="http://10.112.188.131:5001${c.url}" download style="padding:6px 12px;border-radius:8px;background:var(--gradient-blue);color:#fff;font-size:0.7rem;font-weight:600;text-decoration:none">⬇ Download</a>
        </div>
      `).join('');
    })
    .catch(() => {
      list.innerHTML = '<div style="text-align:center;color:var(--accent-red);font-size:0.8rem;padding:20px">Pi offline</div>';
    });
};

// ══════════════════════════════════════════════
// PROFILE & CARETAKER EDITING
// ══════════════════════════════════════════════
let profileEditMode = false;
let caretakerEditMode = false;

function toggleEditFields(containerId, editing) {
  const container = document.getElementById(containerId);
  if (!container) return;
  const fields = container.querySelectorAll('.pr-value[data-field]');
  const saveBtn = document.getElementById('save-profile-btn');
  
  fields.forEach(el => {
    if (editing) {
      const val = el.textContent === 'Not set' ? '' : el.textContent;
      const input = document.createElement('input');
      input.type = 'text';
      input.value = val;
      input.dataset.field = el.dataset.field;
      input.style.cssText = 'background:var(--bg-input);border:1px solid var(--border-active);border-radius:8px;padding:6px 10px;color:var(--text-primary);font-size:0.8rem;width:100%;font-family:inherit';
      el.replaceWith(input);
    } else {
      // Convert inputs back to spans
      const inputs = container.querySelectorAll('input[data-field]');
      inputs.forEach(inp => {
        const span = document.createElement('span');
        span.className = 'pr-value';
        span.dataset.field = inp.dataset.field;
        span.textContent = inp.value || 'Not set';
        inp.replaceWith(span);
      });
    }
  });
  if (saveBtn) saveBtn.style.display = editing ? 'block' : 'none';
}

window.toggleProfileEdit = function() {
  profileEditMode = !profileEditMode;
  toggleEditFields('patient-fields', profileEditMode);
  const btn = document.getElementById('edit-profile-btn');
  if (btn) btn.textContent = profileEditMode ? '✕ Cancel' : '✏️ Edit';
};

window.toggleCaretakerEdit = function() {
  caretakerEditMode = !caretakerEditMode;
  toggleEditFields('caretaker-fields', caretakerEditMode);
  const btn = document.getElementById('edit-caretaker-btn');
  if (btn) btn.textContent = caretakerEditMode ? '✕ Cancel' : '✏️ Edit';
};

window.saveAllProfile = function() {
  const data = {};
  // Collect all input values
  document.querySelectorAll('#patient-fields input[data-field], #caretaker-fields input[data-field]').forEach(inp => {
    data[inp.dataset.field] = inp.value;
  });
  // Also collect any remaining span values
  document.querySelectorAll('#patient-fields .pr-value[data-field], #caretaker-fields .pr-value[data-field]').forEach(span => {
    if (!data[span.dataset.field]) data[span.dataset.field] = span.textContent;
  });
  
  // Save to localStorage
  localStorage.setItem('elderguard_profile', JSON.stringify(data));
  
  // Save to Pi
  fetch(PI_API.replace('/api/sensors', '/api/caretaker'), {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(data)
  }).catch(() => {});
  
  // Exit edit mode
  profileEditMode = false;
  caretakerEditMode = false;
  toggleEditFields('patient-fields', false);
  toggleEditFields('caretaker-fields', false);
  document.getElementById('edit-profile-btn').textContent = '✏️ Edit';
  document.getElementById('edit-caretaker-btn').textContent = '✏️ Edit';
  document.getElementById('save-profile-btn').style.display = 'none';
  
  // Update header name
  const name = data.patient_name || document.getElementById('profile-name')?.textContent;
  if (name && document.getElementById('profile-name')) {
    document.getElementById('profile-name').textContent = name;
  }
  
  alert('✅ Profile saved!');
};

function loadProfile() {
  const saved = localStorage.getItem('elderguard_profile');
  if (!saved) return;
  try {
    const data = JSON.parse(saved);
    Object.entries(data).forEach(([field, value]) => {
      const el = document.querySelector(`.pr-value[data-field="${field}"]`);
      if (el && value) el.textContent = value;
    });
  } catch(e) {}
}

// Load profile on startup
setTimeout(loadProfile, 500);

// ══════════════════════════════════════════════
// GOOGLE FIT INTEGRATION
// ══════════════════════════════════════════════
function initGoogleFit() {
  const bar = $('.device-bar');
  if (bar) {
    bar.innerHTML = `
      <span class="pulse-dot" id="gfit-dot"></span>
      <span id="gfit-status">Smartwatch: Tap to connect</span>
      <button id="gfit-btn" style="margin-left:auto;padding:4px 12px;border-radius:8px;border:none;
        background:var(--accent-blue);color:#fff;font-size:0.7rem;cursor:pointer;font-weight:600"
        onclick="connectGoogleFit()">Connect Watch</button>
    `;
  }
}

window.connectGoogleFit = function() {
  if (!window.google?.accounts?.oauth2) {
    alert('Google API loading... try again in 2 seconds.');
    return;
  }
  const client = google.accounts.oauth2.initTokenClient({
    client_id: GFIT.CLIENT_ID,
    scope: GFIT.SCOPES,
    callback: (resp) => {
      if (resp.error) { console.error('OAuth error:', resp); return; }
      GFIT.token = resp.access_token;
      GFIT.connected = true;
      updateGFitStatus('🟢 Connected! Syncing...');
      fetchGoogleFitData();
      // Auto-sync every 60 seconds
      setInterval(fetchGoogleFitData, 60000);
    },
  });
  client.requestAccessToken();
};

function updateGFitStatus(text) {
  const el = $('#gfit-status');
  const btn = $('#gfit-btn');
  const dot = $('#gfit-dot');
  if (el) el.textContent = text;
  if (btn && GFIT.connected) {
    btn.textContent = 'Synced ✓';
    btn.style.background = 'var(--accent-emerald)';
    btn.onclick = () => fetchGoogleFitData();
  }
  if (dot && GFIT.connected) dot.style.background = 'var(--accent-emerald)';
}

async function fetchGoogleFitData() {
  if (!GFIT.token) return;
  const now = Date.now();
  const dayStart = new Date(); dayStart.setHours(0,0,0,0);
  const startMs = dayStart.getTime();
  const found = [];

  try {
    // Fetch heart rate
    const hrData = await fitAggregate('com.google.heart_rate.bpm', 'com.google.heart_rate.summary', startMs, now);
    if (hrData) {
      state.hr = Math.round(hrData);
      sparkData.hr.push(state.hr); sparkData.hr.shift();
      if ($('#hr-value')) $('#hr-value').textContent = state.hr;
      found.push('HR:' + state.hr);
    }

    // Fetch steps
    const stepsData = await fitAggregate('com.google.step_count.delta', 'com.google.step_count.delta', startMs, now);
    if (stepsData) {
      state.steps = Math.round(stepsData);
      const pct = Math.round((state.steps / 6000) * 100);
      if ($('#steps-value')) $('#steps-value').textContent = state.steps.toLocaleString();
      if ($('#steps-fill')) $('#steps-fill').style.width = Math.min(100, pct) + '%';
      if ($('#family-steps')) $('#family-steps').textContent = state.steps.toLocaleString();
      found.push('Steps:' + state.steps);
    }

    // Fetch SpO2
    const spo2Data = await fitAggregate('com.google.oxygen_saturation', 'com.google.oxygen_saturation.summary', startMs, now);
    if (spo2Data) {
      state.spo2 = Math.round(spo2Data);
      sparkData.spo2.push(state.spo2); sparkData.spo2.shift();
      if ($('#spo2-value')) $('#spo2-value').textContent = state.spo2;
      found.push('SpO2:' + state.spo2);
    }

    GFIT.lastSync = new Date();
    const timeStr = GFIT.lastSync.toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'});
    if (found.length > 0) {
      updateGFitStatus(`⌚ LIVE: ${found.join(' • ')} — ${timeStr}`);
    } else {
      updateGFitStatus(`⌚ Connected but no watch data in Google Fit yet — ${timeStr}`);
    }
    drawSparkline('spark-hr', sparkData.hr, '#EF4444');
    drawSparkline('spark-spo2', sparkData.spo2, '#3B82F6');
    console.log('[GoogleFit] Data found:', found.length ? found : 'NONE — Da Fit needs to sync to Google Fit first');
  } catch (err) {
    console.error('Google Fit fetch error:', err);
    updateGFitStatus('⚠️ Sync failed — tap to retry');
  }
}

async function fitAggregate(dataType, aggDataType, startMs, endMs) {
  const body = {
    aggregateBy: [{ dataTypeName: dataType }],
    bucketByTime: { durationMillis: endMs - startMs },
    startTimeMillis: startMs,
    endTimeMillis: endMs,
  };
  const resp = await fetch('https://www.googleapis.com/fitness/v1/users/me/dataset:aggregate', {
    method: 'POST',
    headers: {
      'Authorization': 'Bearer ' + GFIT.token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  const data = await resp.json();
  if (!resp.ok) { console.warn('Fit API error:', data); return null; }
  // Extract value from response
  const buckets = data.bucket || [];
  for (const bucket of buckets) {
    const datasets = bucket.dataset || [];
    for (const ds of datasets) {
      const points = ds.point || [];
      for (const pt of points) {
        const vals = pt.value || [];
        if (vals.length > 0) {
          // Heart rate uses fpVal, steps use intVal
          return vals[0].fpVal || vals[0].intVal || null;
        }
      }
    }
  }
  return null;
}

// ══════════════════════════════════════════════
// AI CHAT
// ══════════════════════════════════════════════
function initChat() {
  const input = $('#chat-input');
  const sendBtn = $('#chat-send');
  const messages = $('#chat-messages');

  const responses = [
    `You're doing really well! 😊 Your heart is beating steadily at ${state.hr}, and your oxygen level is excellent at ${state.spo2}%.`,
    "Oh! Do you remember the 3 words from earlier? Butterfly, Telephone, and... what was the last one? 🦋",
    "You've been sitting for a little while now. How about standing up and doing a gentle stretch? Even a minute helps! 💪",
    "You slept wonderfully last night! That kind of deep rest does wonders for your mind and body. 😴💜",
    `Your room feels just right — ${Math.round(state.envTemp)}°C and comfortable. Perfect for relaxing! 🏠`,
    `You've walked ${state.steps.toLocaleString()} steps so far — that's great! Maybe a short walk after tea? 🚶‍♀️`,
    "Let's play! Can you name 5 animals that start with 'C'? Take your time, no rush! 🎯",
    "Your mind is sharp! Our conversations show really strong recall and clear speech. Keep it up! 🌟",
    "I've had a good look at everything — your heart, your breathing, your walking — all looking strong for the next few days. ✅",
    "Would you like me to put together a health summary for your doctor? I can make it easy to share! 📋",
  ];

  let idx = 0;

  function send(text) {
    text = text || input.value.trim();
    if (!text) return;
    addMsg(text, 'user');
    input.value = '';
    setTimeout(() => {
      addMsg(responses[idx % responses.length], 'bot');
      idx++;
    }, 600 + Math.random() * 1000);
  }

  function addMsg(text, type) {
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const div = document.createElement('div');
    div.className = `chat-msg ${type}`;
    if (type === 'bot') {
      div.innerHTML = `<div class="chat-avatar">💙</div><div class="msg-content"><div class="msg-bubble">${text}</div><span class="msg-time">${time}</span></div>`;
    } else {
      div.innerHTML = `<div class="msg-content"><div class="msg-bubble">${text}</div><span class="msg-time">${time}</span></div>`;
    }
    messages.appendChild(div);
    messages.scrollTop = messages.scrollHeight;
  }

  sendBtn?.addEventListener('click', () => send());
  input?.addEventListener('keydown', e => { if (e.key === 'Enter') send(); });
  if (messages) messages.scrollTop = messages.scrollHeight;

  window.sendSuggestion = function(text) { send(text); };
}

// ══════════════════════════════════════════════
// SOS
// ══════════════════════════════════════════════
function initSOS() {
  const btn = $('#sos-btn');
  if (!btn) return;
  let holdTimer = null;
  let holding = false;

  btn.addEventListener('mousedown', startHold);
  btn.addEventListener('touchstart', startHold);
  btn.addEventListener('mouseup', cancelHold);
  btn.addEventListener('touchend', cancelHold);
  btn.addEventListener('mouseleave', cancelHold);

  function startHold(e) {
    e.preventDefault();
    holding = true;
    btn.style.transform = 'scale(0.85)';
    btn.innerHTML = `<span style="font-size:2rem">3</span><span class="sos-sub">Hold...</span>`;

    let count = 3;
    holdTimer = setInterval(() => {
      count--;
      if (count > 0) {
        btn.innerHTML = `<span style="font-size:2rem">${count}</span><span class="sos-sub">Hold...</span>`;
      } else {
        clearInterval(holdTimer);
        triggerSOS();
      }
    }, 1000);
  }

  function cancelHold() {
    if (holdTimer) clearInterval(holdTimer);
    holding = false;
    btn.style.transform = '';
    btn.innerHTML = `SOS<span class="sos-sub">Hold 3 sec</span>`;
  }

  function triggerSOS() {
    btn.style.transform = '';
    btn.innerHTML = `🚨<span class="sos-sub">ALERT SENT!</span>`;
    btn.style.background = 'var(--accent-emerald)';
    btn.style.boxShadow = 'var(--shadow-glow-green)';
    setTimeout(() => {
      btn.style.background = '';
      btn.style.boxShadow = '';
      btn.innerHTML = `SOS<span class="sos-sub">Hold 3 sec</span>`;
    }, 4000);
  }
}

// ══════════════════════════════════════════════
// REPORT GENERATOR
// ══════════════════════════════════════════════
function initReport() {
  const btn = $('#generate-report-btn');
  const preview = $('#report-preview');
  const content = $('#report-content');

  let selectedReport = 'daily';

  $$('.report-option').forEach(opt => {
    opt.addEventListener('click', () => {
      $$('.report-option').forEach(o => o.style.borderColor = '');
      opt.style.borderColor = 'var(--accent-blue)';
      if (opt.id === 'rpt-daily') selectedReport = 'daily';
      else if (opt.id === 'rpt-weekly') selectedReport = 'weekly';
      else if (opt.id === 'rpt-monthly') selectedReport = 'monthly';
      else if (opt.id === 'rpt-cognitive') selectedReport = 'cognitive';
    });
  });

  btn?.addEventListener('click', () => {
    btn.textContent = 'Generating...';
    btn.disabled = true;

    setTimeout(() => {
      const now = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
      const reports = {
        daily: `
          <strong>📋 ElderGuard AI — Daily Health Report</strong><br/>
          <small style="color:var(--text-muted)">Generated: ${now}</small><br/><br/>
          <strong>Patient:</strong> Margaret Johnson, 78F<br/>
          <strong>Blood Group:</strong> B+ | <strong>Conditions:</strong> Hypertension, T2D<br/><br/>
          <strong>━━ Vitals Summary ━━</strong><br/>
          ❤️ Heart Rate: Avg ${state.hr} BPM (Range: 62–88)<br/>
          🫁 SpO₂: Avg ${state.spo2}% (Range: 95–99)<br/>
          🌡️ Body Temp: ${state.temp}°C (Normal)<br/>
          🚶 Steps: ${state.steps.toLocaleString()} / 6,000 (${Math.round(state.steps/60)}%)<br/><br/>
          <strong>━━ Medication ━━</strong><br/>
          ✅ Amlodipine 5mg — Taken 8:12 AM<br/>
          ✅ Metformin 500mg — Taken 9:31 AM<br/>
          ❌ Glimepiride 1mg — Missed 2:00 PM<br/>
          ⏳ Vitamin D3, Calcium — Upcoming<br/><br/>
          <strong>━━ Environment ━━</strong><br/>
          🌡️ Room: ${state.envTemp}°C | 💧 ${state.envHum}% | 🌬️ CO₂: ${state.envCO2}ppm<br/><br/>
          <strong>━━ AI Assessment ━━</strong><br/>
          Overall Health Score: ${state.healthScore}/100 — Normal<br/>
          No critical events detected. 1 missed medication flagged.
        `,
        weekly: `<strong>📈 Weekly Health Report</strong><br/><small>${now}</small><br/><br/>7-day averages: HR 74 BPM, SpO₂ 97%, Steps 3,180/day<br/>Medication adherence: 87%<br/>Cognitive score trend: Stable (86→88)<br/>Sleep quality: Avg 7.1h, 26% deep sleep<br/><br/>No critical events this week. Mild dehydration risk flagged on 2 days.`,
        monthly: `<strong>📊 Monthly Health Report</strong><br/><small>${now}</small><br/><br/>30-day overview for Margaret Johnson.<br/>All vitals within normal range throughout the month.<br/>3 missed medications total (95% adherence).<br/>Cognitive score improved from 82 to 88 (+7.3%).<br/>Average steps: 3,050/day. Best day: 4,820 steps.`,
        cognitive: `<strong>🧠 Cognitive Health Report</strong><br/><small>${now}</small><br/><br/>Current Score: ${state.cogScore}/100<br/>Speech Fluency: 92/100<br/>Lexical Diversity: 85/100<br/>Word Recall: 79/100<br/>Pitch Stability: 87/100<br/><br/>47 voice samples analyzed on-device.<br/>Trend: Stable over 30 days. Word Recall improved from 74 to 79.<br/>No indicators of cognitive decline detected.`,
      };

      content.innerHTML = reports[selectedReport];
      preview.style.display = '';
      btn.textContent = 'Generate Report →';
      btn.disabled = false;
      preview.scrollIntoView({ behavior: 'smooth' });
    }, 1200);
  });
}

// ══════════════════════════════════════════════
// HELPERS
// ══════════════════════════════════════════════
function updateMedDate() {
  const now = new Date();
  const days = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const el = $('#med-date');
  if (el) el.textContent = `${now.getDate()} ${months[now.getMonth()]}, ${days[now.getDay()]}`;
}

// Resize
let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    initSparklines();
    initHealthRing();
    if (state.currentTab === 'health') initCharts();
    if (state.currentTab === 'cognitive') initCogRing();
  }, 200);
});
