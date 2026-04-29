"""
ElderGuard AI — Raspberry Pi 5 Sensor Station
Reads: DHT22, BH1750, MAX30102(V182), MQ-135, SOS Button
Camera: Motion Detection, Fall Detection
Mic: Scream/Sound Detection
Outputs: Buzzer (TMB12A12), LED
Serves: JSON API on port 5000 for the web dashboard
"""

import time
import json
import threading
import sys
import os
from datetime import datetime
from http.server import HTTPServer, BaseHTTPRequestHandler

# Add firmware dir to path for guardian import
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
try:
    from guardian import MotionFallDetector, SoundMonitor, create_alarm_buzzer, guardian_data, start_stream_server
    GUARDIAN_AVAILABLE = True
except ImportError:
    GUARDIAN_AVAILABLE = False
    guardian_data = {}

# ── GPIO & Sensor Imports ──
# Install these first: see SETUP section at bottom
import board
import adafruit_dht
import busio
from adafruit_bh1750 import BH1750
try:
    import gpiod  # RPi5 uses gpiod instead of RPi.GPIO
    USE_GPIOD = True
except ImportError:
    import RPi.GPIO as GPIO
    USE_GPIOD = False

# ═══════════════════════════════════════════════
# PIN CONFIGURATION (BCM numbering)
# ═══════════════════════════════════════════════
DHT_PIN = board.D4        # GPIO 4  (Pin 7)
MQ135_DOUT_PIN = 17       # GPIO 17 (Pin 11)
BUZZER_PIN = 18           # GPIO 18 (Pin 12)
SOS_PIN = 27              # GPIO 27 (Pin 13)
LED_PIN = 22              # GPIO 22 (Pin 15)
# I2C is auto: SDA=GPIO2 (Pin 3), SCL=GPIO3 (Pin 5)

# ═══════════════════════════════════════════════
# SENSOR DATA STORE
# ═══════════════════════════════════════════════
sensor_data = {
    "temperature": 0.0,
    "humidity": 0.0,
    "light_lux": 0.0,
    "air_quality_alert": False,
    "heart_rate": 0,
    "spo2": 0,
    "sos_pressed": False,
    "last_update": "",
    "sensors_ok": {
        "dht22": False,
        "bh1750": False,
        "max30102": False,
        "mq135": True,
    }
}

# ═══════════════════════════════════════════════
# GPIO SETUP
# ═══════════════════════════════════════════════
def setup_gpio():
    if USE_GPIOD:
        # Raspberry Pi 5 uses libgpiod v2
        try:
            chip = gpiod.Chip('/dev/gpiochip4')
        except Exception:
            chip = gpiod.Chip('/dev/gpiochip0')
        
        out_config = gpiod.LineSettings(direction=gpiod.line.Direction.OUTPUT)
        in_pullup = gpiod.LineSettings(direction=gpiod.line.Direction.INPUT, bias=gpiod.line.Bias.PULL_UP)
        in_plain = gpiod.LineSettings(direction=gpiod.line.Direction.INPUT)
        
        # Single request for ALL pins
        req = chip.request_lines(consumer="elderguard", config={
            BUZZER_PIN: out_config,
            LED_PIN: out_config,
            SOS_PIN: in_pullup,
            MQ135_DOUT_PIN: in_plain,
        })
        return req
    else:
        GPIO.setmode(GPIO.BCM)
        GPIO.setwarnings(False)
        GPIO.setup(BUZZER_PIN, GPIO.OUT)
        GPIO.setup(LED_PIN, GPIO.OUT)
        GPIO.setup(SOS_PIN, GPIO.IN, pull_up_down=GPIO.PUD_UP)
        GPIO.setup(MQ135_DOUT_PIN, GPIO.IN)
        return None

def write_pin(lines, pin, value):
    if USE_GPIOD:
        pin_num = {'buzzer': BUZZER_PIN, 'led': LED_PIN}[pin]
        lines.set_value(pin_num, gpiod.line.Value.ACTIVE if value else gpiod.line.Value.INACTIVE)
    else:
        GPIO.output({'buzzer': BUZZER_PIN, 'led': LED_PIN}[pin], value)

def read_pin(lines, pin):
    if USE_GPIOD:
        pin_num = {'sos': SOS_PIN, 'mq135': MQ135_DOUT_PIN}[pin]
        val = lines.get_value(pin_num)
        return 0 if val == gpiod.line.Value.ACTIVE else 1
    else:
        return GPIO.input({'sos': SOS_PIN, 'mq135': MQ135_DOUT_PIN}[pin])


# ═══════════════════════════════════════════════
# SENSOR INITIALIZATION
# ═══════════════════════════════════════════════
def init_sensors():
    sensors = {}

    # DHT22
    try:
        sensors['dht'] = adafruit_dht.DHT22(DHT_PIN)
        sensor_data['sensors_ok']['dht22'] = True
        print("[OK] DHT22 initialized on GPIO 4")
    except Exception as e:
        print(f"[!!] DHT22 failed: {e}")
        sensors['dht'] = None

    # I2C Bus
    try:
        i2c = busio.I2C(board.SCL, board.SDA)
        sensors['i2c'] = i2c
        print("[OK] I2C bus initialized")
    except Exception as e:
        print(f"[!!] I2C failed: {e}")
        sensors['i2c'] = None
        return sensors

    # BH1750 Light Sensor
    try:
        sensors['bh1750'] = BH1750(i2c)
        sensor_data['sensors_ok']['bh1750'] = True
        print("[OK] BH1750 initialized (addr 0x23)")
    except Exception as e:
        print(f"[!!] BH1750 failed: {e}")
        sensors['bh1750'] = None

    # MAX30102 (V182) — Heart Rate
    try:
        from max30102 import MAX30102
        sensors['max30102'] = MAX30102(i2c)
        sensor_data['sensors_ok']['max30102'] = True
        print("[OK] MAX30102 initialized (addr 0x57)")
    except Exception as e:
        print(f"[!!] MAX30102 failed: {e}")
        print("     Install: pip install max30102")
        sensors['max30102'] = None

    return sensors

# ═══════════════════════════════════════════════
# SENSOR READING LOOP
# ═══════════════════════════════════════════════
def read_sensors(sensors, lines):
    """Read all sensors and update sensor_data dict."""
    now = time.time()

    # DHT22 — Temperature & Humidity
    if sensors.get('dht'):
        try:
            sensor_data['temperature'] = round(sensors['dht'].temperature, 1)
            sensor_data['humidity'] = round(sensors['dht'].humidity, 1)
        except RuntimeError:
            pass  # DHT22 occasionally fails, just skip

    # BH1750 — Light Level
    if sensors.get('bh1750'):
        try:
            sensor_data['light_lux'] = round(sensors['bh1750'].lux, 1)
        except Exception:
            pass

    # MQ-135 — DISABLED (no sensor connected = false alarms)
    # Uncomment below when MQ-135 is physically wired:
    # mq_val = read_pin(lines, 'mq135')
    # if mq_val == 0:
    #     sensor_data['_mq_count'] = sensor_data.get('_mq_count', 0) + 1
    # else:
    #     sensor_data['_mq_count'] = 0
    # sensor_data['air_quality_alert'] = sensor_data.get('_mq_count', 0) >= 3
    sensor_data['air_quality_alert'] = False

    # SOS Button — DISABLED (no physical button = pin floats LOW = false triggers)
    # Remote SOS from dashboard still works via /api/sos
    # Uncomment below when physical SOS button is wired with pull-up:
    # sos_val = read_pin(lines, 'sos')
    # if sos_val == 0:
    #     sensor_data['_sos_hold'] = sensor_data.get('_sos_hold', 0) + 1
    # else:
    #     sensor_data['_sos_hold'] = 0
    # if sensor_data.get('_sos_hold', 0) >= 5 and (now - sensor_data.get('_sos_last', 0)) > 120:
    #     sensor_data['sos_pressed'] = True
    #     sensor_data['_sos_last'] = now
    #     sensor_data['_sos_hold'] = 0
    #     print("\n!!! SOS BUTTON PRESSED !!!\n")
    #     sos_alarm(lines)

    # MAX30102 — Heart Rate (basic reading)
    if sensors.get('max30102'):
        try:
            hr, spo2 = sensors['max30102'].read_sequential()
            if hr and hr > 30 and hr < 200:
                sensor_data['heart_rate'] = int(hr)
            if spo2 and spo2 > 80:
                sensor_data['spo2'] = int(spo2)
        except Exception:
            pass

    # ── SMART LED: ON when light detected, OFF when dark ──
    if sensor_data['light_lux'] > 10:
        write_pin(lines, 'led', 1)  # Light detected → LED ON
    else:
        write_pin(lines, 'led', 0)  # Dark → LED OFF

    # ── TEMP ALERT: Log only, NO buzzer (buzzer only for SOS/fall) ──
    temp = sensor_data['temperature']
    if temp != 0 and (temp > 38 or temp < 15):
        if (now - sensor_data.get('_temp_log_last', 0)) > 60:
            sensor_data['_temp_log_last'] = now
            print(f"\n⚠️ TEMP WARNING: {temp}°C")

    sensor_data['last_update'] = datetime.now().strftime("%H:%M:%S")

def sensor_loop(sensors, lines):
    """Background thread: read sensors every 2 seconds."""
    print("\n[LIVE] Sensor loop running...\n")
    while True:
        try:
            read_sensors(sensors, lines)
            # Print to terminal
            print(f"  T:{sensor_data['temperature']}°C  "
                  f"H:{sensor_data['humidity']}%  "
                  f"L:{sensor_data['light_lux']}lux  "
                  f"AQ:{'⚠️ ALERT' if sensor_data['air_quality_alert'] else 'OK'}  "
                  f"HR:{sensor_data['heart_rate']}bpm  "
                  f"SpO2:{sensor_data['spo2']}%", end='\r')
        except Exception as e:
            print(f"[ERR] Sensor read: {e}")
        time.sleep(2)

# ═══════════════════════════════════════════════
# BUZZER & LED HELPERS
# ═══════════════════════════════════════════════
def beep(lines, duration=0.3):
    write_pin(lines, 'buzzer', 1)
    time.sleep(duration)
    write_pin(lines, 'buzzer', 0)

def sos_alarm(lines):
    for _ in range(5):
        write_pin(lines, 'buzzer', 1)
        write_pin(lines, 'led', 1)
        time.sleep(0.3)
        write_pin(lines, 'buzzer', 0)
        write_pin(lines, 'led', 0)
        time.sleep(0.2)

# ═══════════════════════════════════════════════
# WEB SERVER (JSON API for Dashboard)
# ═══════════════════════════════════════════════
class SensorAPIHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        # CORS headers so the web dashboard can fetch
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()

        if self.path == '/api/sensors':
            response = {
                "device": "ElderGuard-Pi5",
                "environment": {
                    "temperature": sensor_data['temperature'],
                    "humidity": sensor_data['humidity'],
                    "light_lux": sensor_data['light_lux'],
                    "air_quality_alert": sensor_data['air_quality_alert'],
                },
                "health": {
                    "heart_rate": sensor_data['heart_rate'],
                    "spo2": sensor_data['spo2'],
                },
                "alerts": {
                    "sos": sensor_data['sos_pressed'],
                    "fall_detected": guardian_data.get('fall_detected', False),
                    "fall_time": guardian_data.get('fall_time', ''),
                    "no_motion": guardian_data.get('no_motion_alert', False),
                    "scream_detected": guardian_data.get('scream_detected', False),
                    "alert_active": guardian_data.get('alert_active', False),
                    "alert_type": guardian_data.get('alert_type', ''),
                },
                "guardian": {
                    "motion_detected": guardian_data.get('motion_detected', False),
                    "motion_last_time": guardian_data.get('motion_last_time', ''),
                    "sound_level": guardian_data.get('sound_level', 0),
                    "camera_ok": guardian_data.get('camera_ok', False),
                    "mic_ok": guardian_data.get('mic_ok', False),
                },
                "status": sensor_data['sensors_ok'],
                "last_update": sensor_data['last_update'],
            }
            # Reset SOS after reading
            sensor_data['sos_pressed'] = False
        elif self.path == '/api/acknowledge':
            guardian_data['alert_active'] = False
            guardian_data['alert_acknowledged'] = True
            guardian_data['fall_detected'] = False
            response = {"status": "acknowledged"}
        elif self.path == '/api/sos':
            sensor_data['sos_pressed'] = True
            guardian_data['alert_active'] = True
            guardian_data['alert_type'] = 'REMOTE_SOS'
            guardian_data['alert_time'] = datetime.now().strftime("%H:%M:%S")
            guardian_data['alert_acknowledged'] = False
            print("\n" + "!" * 50)
            print("  🚨 REMOTE SOS FROM DASHBOARD!")
            print("!" * 50 + "\n")
            # Trigger alarm in background
            if GUARDIAN_AVAILABLE:
                alarm_cb = create_alarm_buzzer(write_pin, SensorAPIHandler._lines)
                threading.Thread(target=alarm_cb, args=("REMOTE_SOS",), daemon=True).start()
            else:
                threading.Thread(target=sos_alarm, args=(SensorAPIHandler._lines,), daemon=True).start()
            # Send email notification
            threading.Thread(target=send_alert_email, args=("🚨 REMOTE SOS", "Emergency SOS triggered from ElderGuard dashboard!"), daemon=True).start()
            response = {"status": "sos_triggered"}
        elif self.path.startswith('/api/caretaker'):
            # Return or update caretaker config
            response = load_caretaker_config()
        else:
            response = {
                "message": "ElderGuard AI Station",
                "endpoints": ["/api/sensors", "/api/acknowledge"],
            }

        self.wfile.write(json.dumps(response).encode())

    def do_POST(self):
        content_len = int(self.headers.get('Content-Length', 0))
        body = self.rfile.read(content_len)
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        
        if self.path == '/api/caretaker':
            try:
                data = json.loads(body)
                save_caretaker_config(data)
                response = {"status": "saved"}
            except Exception as e:
                response = {"status": "error", "message": str(e)}
        else:
            response = {"status": "unknown endpoint"}
        
        self.wfile.write(json.dumps(response).encode())

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type')
        self.end_headers()

    def log_message(self, format, *args):
        pass  # Suppress request logs

# ═══════════════════════════════════════════════
# CARETAKER CONFIG
# ═══════════════════════════════════════════════
CARETAKER_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'caretaker.json')

def load_caretaker_config():
    try:
        with open(CARETAKER_FILE, 'r') as f:
            return json.load(f)
    except Exception:
        return {
            "patient_name": "Margaret Johnson",
            "patient_age": 78,
            "patient_blood": "B+",
            "patient_phone": "+91 98765 43210",
            "caretaker_name": "",
            "caretaker_email": "",
            "caretaker_phone": "",
            "emergency_contact": "",
        }

def save_caretaker_config(data):
    with open(CARETAKER_FILE, 'w') as f:
        json.dump(data, f, indent=2)
    print(f"[OK] Caretaker config saved")

# ═══════════════════════════════════════════════
# EMAIL NOTIFICATIONS
# ═══════════════════════════════════════════════
def send_alert_email(subject, message):
    """Send email alert to caretaker using SMTP."""
    config = load_caretaker_config()
    to_email = config.get('caretaker_email', '')
    if not to_email:
        print("[!!] No caretaker email configured — skipping notification")
        return
    
    try:
        import smtplib
        from email.mime.text import MIMEText
        from email.mime.multipart import MIMEMultipart
        
        # Use Gmail SMTP (caretaker can configure their own)
        smtp_user = config.get('smtp_user', '')
        smtp_pass = config.get('smtp_pass', '')
        
        if not smtp_user or not smtp_pass:
            print("[!!] SMTP not configured — email not sent")
            print(f"     Would notify {to_email}: {subject}")
            return
        
        msg = MIMEMultipart()
        msg['From'] = smtp_user
        msg['To'] = to_email
        msg['Subject'] = f"ElderGuard Alert: {subject}"
        
        body = f"""
🛡️ ElderGuard AI — Emergency Alert

{subject}

{message}

Patient: {config.get('patient_name', 'Unknown')}
Time: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}

Sensor Data:
  Temperature: {sensor_data.get('temperature', 'N/A')}°C
  Humidity: {sensor_data.get('humidity', 'N/A')}%
  Light: {sensor_data.get('light_lux', 'N/A')} lux

— ElderGuard AI Monitoring System
"""
        msg.attach(MIMEText(body, 'plain'))
        
        with smtplib.SMTP('smtp.gmail.com', 587) as server:
            server.starttls()
            server.login(smtp_user, smtp_pass)
            server.send_message(msg)
        
        print(f"[OK] Alert email sent to {to_email}")
    except Exception as e:
        print(f"[!!] Email failed: {e}")

def start_server(gpio_lines):
    SensorAPIHandler._lines = gpio_lines
    server = HTTPServer(('0.0.0.0', 5000), SensorAPIHandler)
    print(f"[OK] API server on http://0.0.0.0:5000/api/sensors")
    server.serve_forever()

# ═══════════════════════════════════════════════
# MAIN
# ═══════════════════════════════════════════════
if __name__ == '__main__':
    print("=" * 50)
    print("  ElderGuard AI — Sensor Station (Pi 5)")
    print("  + Guardian: Motion | Fall | Sound Detection")
    print("=" * 50)

    lines = setup_gpio()
    sensors = init_sensors()

    # Force buzzer OFF on startup (in case it was stuck)
    write_pin(lines, 'buzzer', 0)
    write_pin(lines, 'led', 0)
    time.sleep(0.5)
    # Quick startup beep
    beep(lines, 0.1)

    # Start sensor reading in background thread
    sensor_thread = threading.Thread(target=sensor_loop, args=(sensors, lines), daemon=True)
    sensor_thread.start()

    # ── Start Guardian Systems ──
    if GUARDIAN_AVAILABLE:
        alarm_cb = create_alarm_buzzer(write_pin, lines)
        
        # Camera: Motion + Fall Detection
        detector = MotionFallDetector(buzzer_callback=alarm_cb)
        detector.start()
        
        # Start live video stream
        start_stream_server()
        
        # Microphone: Sound/Scream Detection
        sound = SoundMonitor(buzzer_callback=alarm_cb)
        sound.start()
    else:
        print("[!!] Guardian module not found — camera/mic disabled")
        print("     Install: pip install opencv-python-headless numpy sounddevice")

    # Start web server (blocks main thread)
    start_server(lines)
