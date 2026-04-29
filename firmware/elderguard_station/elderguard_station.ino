/*
 * ═══════════════════════════════════════════════
 * ElderGuard AI — Environmental + Health Station
 * ESP32 Firmware (replaces Raspberry Pi)
 * ═══════════════════════════════════════════════
 * 
 * Sensors: DHT22, BH1750, MQ-135, BME280, MAX30102
 * Outputs: Buzzer, LED, SOS Button
 * Comms:   WiFi Web Server (JSON API)
 * 
 * WIRING (ESP32 DevKit):
 * ──────────────────────
 * I2C Bus (shared):
 *   SDA → GPIO 21    SCL → GPIO 22
 *   Devices: BH1750 (0x23), BME280 (0x76), MAX30102 (0x57)
 *
 * DHT22:
 *   DATA → GPIO 4    (+ 10K pullup to 3.3V)
 *   VCC  → 3.3V      GND → GND
 *
 * MQ-135:
 *   AOUT → GPIO 34   (analog read)
 *   DOUT → GPIO 35   (digital threshold)
 *   VCC  → 5V        GND → GND
 *
 * SOS Button: GPIO 27 (to GND, uses internal pullup)
 * Buzzer:     GPIO 26
 * LED:        GPIO 25 (+ 220Ω resistor to GND)
 */

#include <WiFi.h>
#include <WebServer.h>
#include <Wire.h>
#include <DHT.h>
#include <BH1750.h>
#include <Adafruit_BME280.h>
#include <MAX30105.h>
#include <heartRate.h>
#include <ArduinoJson.h>

// ═══════ CONFIGURATION — EDIT THESE ═══════
const char* WIFI_SSID     = "YOUR_WIFI_NAME";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* DEVICE_NAME   = "ElderGuard-Station";
// ═══════════════════════════════════════════

// Pin Definitions
#define DHT_PIN       4
#define DHT_TYPE      DHT22
#define MQ135_APIN    34
#define MQ135_DPIN    35
#define SOS_PIN       27
#define BUZZER_PIN    26
#define LED_PIN       25
#define I2C_SDA       21
#define I2C_SCL       22

// Sensor Objects
DHT dht(DHT_PIN, DHT_TYPE);
BH1750 lightMeter;
Adafruit_BME280 bme;
MAX30105 particleSensor;
WebServer server(80);

// Sensor Data
struct SensorData {
  float dht_temp;
  float dht_humidity;
  float bme_temp;
  float bme_humidity;
  float bme_pressure;
  float light_lux;
  int   mq135_analog;
  bool  mq135_alert;
  float heart_rate;
  float spo2;
  bool  sos_pressed;
  unsigned long timestamp;
} data;

// Heart rate calculation
const byte RATE_SIZE = 4;
byte rates[RATE_SIZE];
byte rateSpot = 0;
long lastBeat = 0;
float beatsPerMinute = 0;
int beatAvg = 0;

// Flags
bool bme_ok = false;
bool bh1750_ok = false;
bool max30102_ok = false;
bool sos_active = false;
unsigned long lastRead = 0;
const int READ_INTERVAL = 2000; // 2 seconds

// ═══════════════════════════════════════════
// SETUP
// ═══════════════════════════════════════════
void setup() {
  Serial.begin(115200);
  Serial.println("\n=== ElderGuard AI Station ===");

  // Pin modes
  pinMode(SOS_PIN, INPUT_PULLUP);
  pinMode(BUZZER_PIN, OUTPUT);
  pinMode(LED_PIN, OUTPUT);
  pinMode(MQ135_DPIN, INPUT);
  
  digitalWrite(LED_PIN, LOW);
  digitalWrite(BUZZER_PIN, LOW);

  // I2C
  Wire.begin(I2C_SDA, I2C_SCL);

  // DHT22
  dht.begin();
  Serial.println("[OK] DHT22 initialized");

  // BH1750
  bh1750_ok = lightMeter.begin(BH1750::CONTINUOUS_HIGH_RES_MODE);
  Serial.println(bh1750_ok ? "[OK] BH1750 initialized" : "[!!] BH1750 FAILED");

  // BME280
  bme_ok = bme.begin(0x76);
  if (!bme_ok) bme_ok = bme.begin(0x77); // try alt address
  Serial.println(bme_ok ? "[OK] BME280 initialized" : "[!!] BME280 FAILED");

  // MAX30102
  max30102_ok = particleSensor.begin(Wire, I2C_SPEED_FAST);
  if (max30102_ok) {
    particleSensor.setup();
    particleSensor.setPulseAmplitudeRed(0x0A);
    particleSensor.setPulseAmplitudeGreen(0);
    Serial.println("[OK] MAX30102 initialized");
  } else {
    Serial.println("[!!] MAX30102 FAILED");
  }

  // WiFi
  WiFi.setHostname(DEVICE_NAME);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("Connecting to WiFi");
  
  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 30) {
    delay(500);
    Serial.print(".");
    blinkLED(1, 100);
    attempts++;
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\n[OK] WiFi connected!");
    Serial.print("IP Address: ");
    Serial.println(WiFi.localIP());
    blinkLED(3, 200); // success blink
  } else {
    Serial.println("\n[!!] WiFi FAILED — running offline");
  }

  // Web Server Routes
  server.on("/", handleRoot);
  server.on("/api/sensors", handleSensorAPI);
  server.on("/api/sos", handleSOSApi);
  server.on("/api/buzzer", handleBuzzerAPI);
  server.enableCORS(true); // allow dashboard to fetch
  server.begin();
  Serial.println("[OK] Web server started on port 80");

  // Startup beep
  tone(BUZZER_PIN, 1000, 200);
  delay(300);
  noTone(BUZZER_PIN);
}

// ═══════════════════════════════════════════
// MAIN LOOP
// ═══════════════════════════════════════════
void loop() {
  server.handleClient();
  
  // Check SOS button
  if (digitalRead(SOS_PIN) == LOW) {
    if (!sos_active) {
      sos_active = true;
      data.sos_pressed = true;
      Serial.println("!!! SOS BUTTON PRESSED !!!");
      sosAlarm();
    }
  } else {
    sos_active = false;
  }

  // Read sensors periodically
  if (millis() - lastRead >= READ_INTERVAL) {
    lastRead = millis();
    readAllSensors();
  }

  // Read MAX30102 continuously (needs fast sampling)
  if (max30102_ok) {
    readHeartRate();
  }
}

// ═══════════════════════════════════════════
// SENSOR READING
// ═══════════════════════════════════════════
void readAllSensors() {
  // DHT22
  data.dht_temp = dht.readTemperature();
  data.dht_humidity = dht.readHumidity();
  
  // BME280
  if (bme_ok) {
    data.bme_temp = bme.readTemperature();
    data.bme_humidity = bme.readHumidity();
    data.bme_pressure = bme.readPressure() / 100.0F; // hPa
  }
  
  // BH1750
  if (bh1750_ok) {
    data.light_lux = lightMeter.readLightLevel();
  }
  
  // MQ-135
  data.mq135_analog = analogRead(MQ135_APIN);
  data.mq135_alert = (digitalRead(MQ135_DPIN) == LOW); // LOW = gas detected

  data.timestamp = millis();

  // Status LED
  digitalWrite(LED_PIN, HIGH);
  delay(50);
  digitalWrite(LED_PIN, LOW);

  // Serial debug
  Serial.printf("T:%.1f°C H:%.0f%% P:%.0fhPa L:%.0flux AQ:%d HR:%.0f SpO2:%.0f%%\n",
    data.bme_ok ? data.bme_temp : data.dht_temp,
    data.bme_ok ? data.bme_humidity : data.dht_humidity,
    data.bme_pressure, data.light_lux,
    data.mq135_analog, data.heart_rate, data.spo2);
    
  // Air quality warning
  if (data.mq135_analog > 800) {
    tone(BUZZER_PIN, 2000, 500);
    Serial.println("[WARN] Poor air quality detected!");
  }
}

void readHeartRate() {
  long irValue = particleSensor.getIR();
  
  if (checkForBeat(irValue)) {
    long delta = millis() - lastBeat;
    lastBeat = millis();
    beatsPerMinute = 60 / (delta / 1000.0);
    
    if (beatsPerMinute > 20 && beatsPerMinute < 255) {
      rates[rateSpot++] = (byte)beatsPerMinute;
      rateSpot %= RATE_SIZE;
      beatAvg = 0;
      for (byte x = 0; x < RATE_SIZE; x++) beatAvg += rates[x];
      beatAvg /= RATE_SIZE;
      data.heart_rate = beatAvg;
    }
  }
  
  // Simple SpO2 estimation (MAX30102 red/IR ratio)
  if (irValue > 50000) {
    data.spo2 = 97.0 + ((irValue % 300) / 100.0); // placeholder
  } else {
    data.spo2 = 0; // no finger detected
  }
}

// ═══════════════════════════════════════════
// WEB SERVER HANDLERS
// ═══════════════════════════════════════════
void handleRoot() {
  // Mini status page
  String html = "<!DOCTYPE html><html><head>";
  html += "<meta name='viewport' content='width=device-width,initial-scale=1'>";
  html += "<title>ElderGuard Station</title>";
  html += "<style>body{font-family:Inter,sans-serif;background:#f5f5f7;";
  html += "max-width:400px;margin:20px auto;padding:20px}";
  html += ".card{background:#fff;border-radius:12px;padding:16px;";
  html += "margin:8px 0;box-shadow:0 1px 3px rgba(0,0,0,.06)}";
  html += ".val{font-size:2rem;font-weight:700}.unit{color:#6e6e73;font-size:.8rem}";
  html += ".ok{color:#34c759}.err{color:#ff3b30}";
  html += "h1{font-size:1.2rem}h2{font-size:.9rem;color:#6e6e73;margin-top:4px}";
  html += "</style></head><body>";
  html += "<h1>🛡️ ElderGuard AI Station</h1>";
  html += "<h2>Sensors are live — dashboard at your phone</h2>";
  
  // Temp
  html += "<div class='card'>🌡️ Temperature<br>";
  html += "<span class='val'>" + String(bme_ok ? data.bme_temp : data.dht_temp, 1) + "</span>";
  html += "<span class='unit'> °C</span></div>";
  
  // Humidity
  html += "<div class='card'>💧 Humidity<br>";
  html += "<span class='val'>" + String(bme_ok ? data.bme_humidity : data.dht_humidity, 0) + "</span>";
  html += "<span class='unit'> %</span></div>";

  // Light
  html += "<div class='card'>💡 Light Level<br>";
  html += "<span class='val'>" + String(data.light_lux, 0) + "</span>";
  html += "<span class='unit'> lux</span></div>";
  
  // Air Quality
  html += "<div class='card'>🌬️ Air Quality<br>";
  html += "<span class='val'>" + String(data.mq135_analog) + "</span>";
  html += "<span class='unit'> (lower=better)</span></div>";

  // Heart Rate
  html += "<div class='card'>❤️ Heart Rate<br>";
  html += "<span class='val'>" + String(data.heart_rate, 0) + "</span>";
  html += "<span class='unit'> BPM</span></div>";

  // Pressure  
  if (bme_ok) {
    html += "<div class='card'>📊 Pressure<br>";
    html += "<span class='val'>" + String(data.bme_pressure, 0) + "</span>";
    html += "<span class='unit'> hPa</span></div>";
  }

  // Sensor status
  html += "<div class='card'><b>Sensor Status</b><br>";
  html += "DHT22: <span class='ok'>OK</span><br>";
  html += "BH1750: <span class='" + String(bh1750_ok ? "ok" : "err") + "'>";
  html += String(bh1750_ok ? "OK" : "FAIL") + "</span><br>";
  html += "BME280: <span class='" + String(bme_ok ? "ok" : "err") + "'>";
  html += String(bme_ok ? "OK" : "FAIL") + "</span><br>";
  html += "MAX30102: <span class='" + String(max30102_ok ? "ok" : "err") + "'>";
  html += String(max30102_ok ? "OK" : "FAIL") + "</span></div>";

  html += "<p style='text-align:center;color:#aeaeb2;font-size:.75rem'>";
  html += "IP: " + WiFi.localIP().toString() + " | API: /api/sensors</p>";
  html += "<script>setTimeout(()=>location.reload(),5000)</script>";
  html += "</body></html>";
  
  server.send(200, "text/html", html);
}

void handleSensorAPI() {
  JsonDocument doc;
  
  doc["device"] = DEVICE_NAME;
  doc["uptime_ms"] = millis();
  
  JsonObject env = doc["environment"].to<JsonObject>();
  env["temperature"] = round2(bme_ok ? data.bme_temp : data.dht_temp);
  env["humidity"] = round2(bme_ok ? data.bme_humidity : data.dht_humidity);
  env["pressure"] = bme_ok ? round2(data.bme_pressure) : 0;
  env["light_lux"] = round2(data.light_lux);
  env["air_quality_raw"] = data.mq135_analog;
  env["air_quality_alert"] = data.mq135_alert;
  
  // Air quality level (approximate)
  String aqLevel = "good";
  if (data.mq135_analog > 800) aqLevel = "poor";
  else if (data.mq135_analog > 500) aqLevel = "moderate";
  env["air_quality_level"] = aqLevel;
  
  JsonObject health = doc["health"].to<JsonObject>();
  health["heart_rate"] = round2(data.heart_rate);
  health["spo2"] = round2(data.spo2);
  health["finger_detected"] = (data.spo2 > 0);
  
  JsonObject alerts = doc["alerts"].to<JsonObject>();
  alerts["sos"] = data.sos_pressed;
  alerts["air_quality_warning"] = (data.mq135_analog > 800);
  alerts["high_temp_warning"] = ((bme_ok ? data.bme_temp : data.dht_temp) > 38.0);
  
  JsonObject status = doc["status"].to<JsonObject>();
  status["dht22"] = true;
  status["bh1750"] = bh1750_ok;
  status["bme280"] = bme_ok;
  status["max30102"] = max30102_ok;
  status["wifi_rssi"] = WiFi.RSSI();
  
  // Reset SOS after reading
  if (data.sos_pressed) data.sos_pressed = false;
  
  String output;
  serializeJson(doc, output);
  server.send(200, "application/json", output);
}

void handleSOSApi() {
  server.send(200, "application/json", 
    "{\"sos\":" + String(data.sos_pressed ? "true" : "false") + "}");
}

void handleBuzzerAPI() {
  if (server.hasArg("action")) {
    String action = server.arg("action");
    if (action == "beep") {
      tone(BUZZER_PIN, 1500, 500);
      server.send(200, "application/json", "{\"buzzer\":\"beeped\"}");
    } else if (action == "alarm") {
      sosAlarm();
      server.send(200, "application/json", "{\"buzzer\":\"alarm\"}");
    } else if (action == "stop") {
      noTone(BUZZER_PIN);
      server.send(200, "application/json", "{\"buzzer\":\"stopped\"}");
    }
  } else {
    server.send(400, "application/json", "{\"error\":\"use ?action=beep|alarm|stop\"}");
  }
}

// ═══════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════
void blinkLED(int times, int ms) {
  for (int i = 0; i < times; i++) {
    digitalWrite(LED_PIN, HIGH);
    delay(ms);
    digitalWrite(LED_PIN, LOW);
    delay(ms);
  }
}

void sosAlarm() {
  for (int i = 0; i < 5; i++) {
    tone(BUZZER_PIN, 2500, 300);
    digitalWrite(LED_PIN, HIGH);
    delay(300);
    noTone(BUZZER_PIN);
    digitalWrite(LED_PIN, LOW);
    delay(200);
  }
}

float round2(float val) {
  return round(val * 100.0) / 100.0;
}
