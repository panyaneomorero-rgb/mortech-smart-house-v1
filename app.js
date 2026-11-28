
import { initializeApp } from
  "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";

import {
  getAuth,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged
} from
  "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";

import {
  getDatabase,
  ref,
  onValue,
  set,
  push
} from
  "https://www.gstatic.com/firebasejs/13.4.0/firebase-database.js";

// =====================================================
// FIREBASE CONFIGURATION
// Copy these values from Firebase Project Settings.
// =====================================================

const firebaseConfig = {
  apiKey: "AIzaSyA4yHggAGvkLeCGgHee_k_OR60v176m1TE",
  authDomain: "mortech-smart-room-v1.firebaseapp.com",
  databaseURL: "https://mortech-smart-room-v1-default-rtdb.firebaseio.com",
  projectId: "mortech-smart-room-v1",
  storageBucket: "mortech-smart-room-v1.firebasestorage.app",
  messagingSenderId: "511617312401",
  appId: "1:511617312401:web:dcec1735a93744d6a58130"
};

const firebaseApp = initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);
const db = getDatabase(firebaseApp);

const ROOT = "Mortech/SmartRoom";

const $ = id => document.getElementById(id);

// =====================================================
// LOGIN
// =====================================================

$("loginBtn").addEventListener("click", async () => {

  const email = $("email").value.trim();
  const password = $("password").value;

  $("loginMessage").textContent = "Signing in...";

  try {

    await signInWithEmailAndPassword(
      auth,
      email,
      password
    );

    $("loginMessage").textContent = "";

  } catch (error) {

    $("loginMessage").textContent = error.message;
  }
});

$("logoutBtn").addEventListener("click", async () => {
  await signOut(auth);
});

onAuthStateChanged(auth, user => {

  $("loginScreen").classList.toggle("hidden", !!user);
  $("dashboard").classList.toggle("hidden", !user);

  if (user) {
    startDashboard();
  }
});

// =====================================================
// DASHBOARD STATE
// =====================================================

let started = false;
let chart = null;
let historyLabels = [];
let temperatureHistory = [];
let humidityHistory = [];

function startDashboard() {

  if (started) return;

  started = true;

  createChart();
  listenSensors();
  listenDevice();
  listenState();
synchronizeSwitches();
  listenSystem();
  listenLogs();

  addLog("Dashboard connected");
}

// =====================================================
// TEMPERATURE AND HUMIDITY
// =====================================================

function listenSensors() {

  const sensorRef = ref(db, `${ROOT}/Sensors`);

  onValue(sensorRef, snapshot => {

    const data = snapshot.val();

    if (!data) return;

    if (data.sensorError) {

      $("sensorHealth").textContent = "ERROR";

    } else {

      $("sensorHealth").textContent = "HEALTHY";

      $("temperature").textContent =
        Number(data.temperature).toFixed(1) + " °C";

      $("humidity").textContent =
        Number(data.humidity).toFixed(1) + " %";

      updateChart(
        data.temperature,
        data.humidity
      );
    }

    $("motion").textContent =
      data.motion ? "DETECTED" : "CLEAR";

    $("lastUpdated").textContent =
      data.lastUpdated
        ? new Date(data.lastUpdated).toLocaleTimeString()
        : "Waiting for data";
  });
}

// =====================================================
// DEVICE STATUS
// =====================================================


let lastHeartbeatValue = null;
let lastHeartbeatReceivedAt = 0;

function listenDevice() {

  const deviceRef = ref(db, `${ROOT}/Device`);

  onValue(deviceRef, snapshot => {

    const data = snapshot.val();

    if (!data) return;

    const heartbeat = Number(data.lastHeartbeat || 0);

    // Detect a new heartbeat rather than comparing
    // device uptime with the computer's clock.

    if (
      heartbeat > 0 &&
      heartbeat !== lastHeartbeatValue
    ) {

      lastHeartbeatValue = heartbeat;
      lastHeartbeatReceivedAt = Date.now();
    }

    $("wifi").textContent =
      (data.wifiRSSI ?? "--") + " dBm";
  });

  // Evaluate device status every second.

  setInterval(() => {

    const isOnline =
      lastHeartbeatReceivedAt > 0 &&
      Date.now() - lastHeartbeatReceivedAt < 30000;

    $("onlineDot").className =
      isOnline ? "dot online" : "dot offline";

    $("onlineText").textContent =
      isOnline ? "DEVICE ONLINE" : "DEVICE OFFLINE";

  }, 1000);
}


// =====================================================
// RELAY STATE
// =====================================================

function listenState() {

  const stateRef = ref(db, `${ROOT}/State`);

  onValue(stateRef, snapshot => {

    const data = snapshot.val();

    if (!data) return;

    $("lightRelay").textContent =
      data.light ? "ON" : "OFF";

    $("fanRelay").textContent =
      data.fan ? "ON" : "OFF";
  });
}

// =====================================================
// MANUAL LIGHT AND FAN COMMANDS
// =====================================================

$("lightSwitch").addEventListener("change", async event => {

  await sendCommand("light", event.target.checked);
});

$("fanSwitch").addEventListener("change", async event => {

  await sendCommand("fan", event.target.checked);
});

async function sendCommand(device, state) {

  const input = device === "light"
    ? $("lightSwitch")
    : $("fanSwitch");

  const previous = !state;

  input.disabled = true;

  $("controlMessage").textContent =
    "Sending command...";

  try {

    await set(
      ref(db, `${ROOT}/Controls/${device}`),
      state
    );

    $("controlMessage").textContent =
      `${device.toUpperCase()} command submitted`;

    addLog(
      `${device.toUpperCase()} command: ${state ? "ON" : "OFF"}`
    );

  } catch (error) {

    input.checked = previous;

    $("controlMessage").textContent =
      "Command failed: " + error.message;
  }

  input.disabled = false;
}

// Synchronize switches with confirmed ESP32 state.

function synchronizeSwitches() {

  onValue(ref(db, `${ROOT}/State`), snapshot => {

    const state = snapshot.val();

    if (!state) return;

    $("lightSwitch").checked = !!state.light;
    $("fanSwitch").checked = !!state.fan;

    $("lightStatus").textContent =
      state.light ? "ON" : "OFF";

    $("fanStatus").textContent =
      state.fan ? "ON" : "OFF";
  });
}

// =====================================================
// SYSTEM HEALTH
// =====================================================

function listenSystem() {

  onValue(ref(db, `${ROOT}/System`), snapshot => {

    const data = snapshot.val();

    if (!data) return;

    const seconds = Number(data.uptime || 0);

    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);

    $("uptime").textContent =
      `${days}d ${hours}h ${minutes}m`;
  });
}

// =====================================================
// CHART.JS
// =====================================================

function createChart() {

  const ctx = $("environmentChart").getContext("2d");

  chart = new Chart(ctx, {

    type: "line",

    data: {

      labels: historyLabels,

      datasets: [

        {
          label: "Temperature °C",
          data: temperatureHistory,
          borderColor: "#e53935",
          tension: 0.3
        },

        {
          label: "Humidity %",
          data: humidityHistory,
          borderColor: "#36c78a",
          tension: 0.3
        }

      ]
    },

    options: {

      responsive: true,
      maintainAspectRatio: false,

      interaction: {
        intersect: false,
        mode: "index"
      },

      scales: {
        y: {
          beginAtZero: true
        }
      }
    }
  });
}

function updateChart(temp, humidity) {

  if (!chart) return;

  historyLabels.push(
    new Date().toLocaleTimeString()
  );

  temperatureHistory.push(Number(temp));
  humidityHistory.push(Number(humidity));

  if (historyLabels.length > 20) {

    historyLabels.shift();
    temperatureHistory.shift();
    humidityHistory.shift();
  }

  chart.update("none");
}

// =====================================================
// EVENT LOGGING
// =====================================================

function addLog(message) {

  const list = $("logList");

  const entry = document.createElement("div");

  entry.className = "log-entry";

  entry.textContent =
    `${new Date().toLocaleString()} — ${message}`;

  list.prepend(entry);

  while (list.children.length > 30) {
    list.removeChild(list.lastChild);
  }
}

function listenLogs() {

  const logsRef = ref(db, `${ROOT}/Logs`);

  onValue(logsRef, snapshot => {

    const logs = snapshot.val();

    if (!logs) return;

    const entries = Object.entries(logs)
      .sort((a, b) => Number(b[0]) - Number(a[0]))
      .slice(0, 30);

    const list = $("logList");

    list.replaceChildren();

    entries.forEach(([id, item]) => {

      const entry = document.createElement("div");

      entry.className = "log-entry";

      entry.textContent =
        `${id} — ${item.message || "System event"}`;

      list.appendChild(entry);
    });
  });
}

// Start relay switch synchronization.
function startRelaySynchronization() {
  synchronizeSwitches();
}
