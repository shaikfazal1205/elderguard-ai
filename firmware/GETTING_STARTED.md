# 🚀 ElderGuard AI — Getting Started (Step by Step)

## You'll do 4 things:
1. **Wire the breadboard** (~20 minutes)
2. **Set up the Raspberry Pi OS** (~15 minutes)
3. **Install Python libraries** (~5 minutes)
4. **Run the station** (~2 minutes)

---

## STEP 1: Wire the Breadboard

### 1A. Place components on breadboard

```
Left side of breadboard:              Right side:
┌────────────────────────┐            ┌────────────────────┐
│ Row 5:  BH1750         │            │                    │
│ Row 10: MAX30102 (V182)│            │                    │
│ Row 15: DHT22          │            │ Row 20: MQ-135     │
│ Row 24: Buzzer         │            │ Row 27: SOS Button │
│ Row 30: LED + Resistor │            │                    │
└────────────────────────┘            └────────────────────┘
```

### 1B. Connect power rails FIRST
```
Red jumper:    Pi Pin 1  (3.3V) → Breadboard (+) red rail
Black jumper:  Pi Pin 6  (GND)  → Breadboard (-) blue rail
Red jumper:    Pi Pin 4  (5V)   → MQ-135 VCC directly
```

### 1C. Connect I2C bus (2 wires, shared by BH1750 + V182)
```
Blue jumper:   Pi Pin 3  (SDA)  → BH1750 SDA + V182 SDA (same row)
Yellow jumper: Pi Pin 5  (SCL)  → BH1750 SCL + V182 SCL (same row)
```
Both sensors also need VCC→(+) rail and GND→(-) rail.

### 1D. Connect DHT22
```
Red:    DHT VCC  → (+) rail
Black:  DHT GND  → (-) rail
Green:  DHT DATA → Pi Pin 7 (GPIO 4)
Add 10KΩ resistor between VCC row and DATA row on breadboard
```

### 1E. Connect MQ-135
```
Red:    MQ VCC  → Pi Pin 4 (5V) — NOT 3.3V!
Black:  MQ GND  → (-) rail
White:  MQ DOUT → Pi Pin 11 (GPIO 17)
```

### 1F. Connect Buzzer, Button, LED
```
Buzzer (+) → Pi Pin 12 (GPIO 18),  Buzzer (-) → GND rail
SOS leg A  → Pi Pin 13 (GPIO 27),  SOS leg B  → GND rail
GPIO 22    → 220Ω resistor → LED (+long leg),  LED (-) → GND rail
```

### 1G. Plug webcam into USB port

### ✅ Checklist before powering on:
- [ ] All GNDs connected to same rail
- [ ] MQ-135 on 5V, everything else on 3.3V
- [ ] 10KΩ pullup on DHT22 DATA line
- [ ] 220Ω resistor on LED
- [ ] No loose wires touching each other

---

## STEP 2: Set Up Raspberry Pi OS

### 2A. Flash the SD Card
1. On your PC, download **Raspberry Pi Imager**: https://www.raspberrypi.com/software/
2. Insert your 64GB MicroSD card
3. Open Imager → Choose OS → **Raspberry Pi OS (64-bit)**
4. Choose your SD card
5. Click the ⚙️ gear icon BEFORE writing:
   - Set hostname: `elderguard`
   - Enable SSH: ✅
   - Set username: `pi`, password: `your-password`
   - Configure WiFi: enter your WiFi name + password
6. Click **Write** → wait for it to finish

### 2B. First Boot
1. Insert SD card into Pi
2. Connect all sensor wires (from Step 1)
3. Plug in USB-C power supply
4. Wait 1-2 minutes for boot
5. Find Pi's IP address (check your router, or use a monitor+keyboard)

### 2C. Connect via SSH (from your PC)
```bash
ssh pi@elderguard.local
# or
ssh pi@<Pi-IP-Address>
```
Enter your password when prompted.

---

## STEP 3: Install Python Libraries

Run these commands on the Pi (via SSH or terminal):

```bash
# Update system
sudo apt update && sudo apt upgrade -y

# Enable I2C
sudo raspi-config nonint do_i2c 0

# Install Python dependencies
sudo apt install -y python3-pip python3-dev libgpiod-dev

# Install sensor libraries
pip3 install adafruit-circuitpython-dht
pip3 install adafruit-circuitpython-bh1750
pip3 install adafruit-blinka
pip3 install max30102
pip3 install gpiod

# Verify I2C sensors are detected
sudo i2cdetect -y 1
```

After running `i2cdetect`, you should see:
```
     0  1  2  3  4  5  6  7  8  9  a  b  c  d  e  f
00:          -- -- -- -- -- -- -- -- -- -- -- -- --
10: -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- --
20: -- -- -- 23 -- -- -- -- -- -- -- -- -- -- -- --    ← 0x23 = BH1750
30: -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- --
40: -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- --
50: -- -- -- -- -- -- -- 57 -- -- -- -- -- -- -- --    ← 0x57 = MAX30102
60: -- -- -- -- -- -- -- -- -- -- -- -- -- -- -- --
70: -- -- -- -- -- -- -- --
```

If you see `23` and `57`, your I2C sensors are wired correctly! ✅

---

## STEP 4: Copy Firmware & Run

### 4A. Copy the Python file to Pi
From your PC (in a new terminal):
```bash
scp firmware/elderguard_station.py pi@elderguard.local:~/elderguard_station.py
```

### 4B. Run it
On the Pi:
```bash
cd ~
python3 elderguard_station.py
```

You should see:
```
==================================================
  ElderGuard AI — Sensor Station (Pi 5)
==================================================
[OK] DHT22 initialized on GPIO 4
[OK] I2C bus initialized
[OK] BH1750 initialized (addr 0x23)
[OK] MAX30102 initialized (addr 0x57)
[OK] API server on http://0.0.0.0:5000/api/sensors

[LIVE] Sensor loop running...
  T:24.3°C  H:52%  L:340lux  AQ:OK  HR:72bpm  SpO2:98%
```

### 4C. Test the API
Open this URL on your phone (same WiFi):
```
http://elderguard.local:5000/api/sensors
```
You'll see live JSON sensor data!

### 4D. Run on boot (auto-start)
```bash
# Create a systemd service
sudo nano /etc/systemd/system/elderguard.service
```
Paste this:
```ini
[Unit]
Description=ElderGuard AI Sensor Station
After=network.target

[Service]
ExecStart=/usr/bin/python3 /home/pi/elderguard_station.py
WorkingDirectory=/home/pi
User=pi
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```
Save (Ctrl+X, Y, Enter), then:
```bash
sudo systemctl enable elderguard
sudo systemctl start elderguard
```
Now it starts automatically on every boot!

---

## What Happens Next

Once the station is running, your web dashboard at `localhost:5173` can fetch
live data from `http://elderguard.local:5000/api/sensors` instead of using
simulated data. We'll update the dashboard JavaScript to connect to real sensors.

## Troubleshooting

| Problem | Fix |
|---|---|
| `i2cdetect` shows nothing | Check SDA/SCL wires, run `sudo raspi-config` → enable I2C |
| DHT22 gives errors | Normal — it fails ~10% of reads. Code handles this. |
| MQ-135 always shows alert | Turn the potentiometer on the MQ module to adjust threshold |
| MAX30102 not detected | Check VCC is 3.3V, not 5V. Try address 0x57. |
| Buzzer doesn't sound | Check + / - polarity. Try swapping wires. |
| Can't SSH into Pi | Connect monitor+keyboard, run `hostname -I` to find IP |
