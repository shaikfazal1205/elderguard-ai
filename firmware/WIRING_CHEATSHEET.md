# ElderGuard AI — Wiring Cheat Sheet
## (Print this and take to SP Road / makerspace)

---

## MY COMPONENTS

| # | Component       | Pins | What it does        |
|---|-----------------|------|---------------------|
| 1 | Raspberry Pi 5  | 40   | Main computer       |
| 2 | BH1750 module   | 5    | Light sensor (I2C)  |
| 3 | V182 sensor     | 3    | Temperature (+,OUT,-)|
| 4 | MQ-135 module   | 4    | Air quality sensor  |
| 5 | TMB12A12 buzzer | 2    | Alert buzzer        |
| 6 | Red LED         | 2    | Status light        |
| 7 | SOS push button | 2    | Emergency button    |
| 8 | USB webcam      | USB  | Camera              |
| 9 | 10KΩ resistor   | -    | NOT NEEDED (no DHT22)|
| 10| 220Ω resistor   | 1    | For LED protection  |

---

## RASPBERRY PI 5 — GPIO PINS USED

```
         3.3V [Pin 1]  [Pin 2]  5V
    SDA  GPIO2 [Pin 3]  [Pin 4]  5V        ← MQ-135 VCC
    SCL  GPIO3 [Pin 5]  [Pin 6]  GND       ← Main Ground
         GPIO4 [Pin 7]  [Pin 8]
               [Pin 9]  [Pin 10]
   MQ135 GPIO17[Pin 11] [Pin 12] GPIO18    ← Buzzer +
  Button GPIO27[Pin 13] [Pin 14] GND
     LED GPIO22[Pin 15] [Pin 16]
               ...rest not used...
```

---

## WIRING TABLE — ALL CONNECTIONS

### Power Rail Connections (breadboard only)

| From              | To              | Wire Color |
|-------------------|-----------------|------------|
| Pi Pin 1 (3.3V)   | (+) power rail  | RED        |
| Pi Pin 6 (GND)    | (-) ground rail | BLACK      |

### BH1750 Light Sensor (I2C, 5 pins)

| BH1750 Pin | Connect To         | Wire     |
|------------|--------------------|----------|
| VCC        | (+) power rail     | RED      |
| GND        | (-) ground rail    | BLACK    |
| SCL        | Pi Pin 5 (GPIO3)   | YELLOW   |
| SDA        | Pi Pin 3 (GPIO2)   | BLUE     |
| ADDR       | (-) ground rail    | BLACK    |

### V182 Temperature Sensor (3 pins)

| V182 Pin | Connect To         | Wire     |
|----------|--------------------|----------|
| +        | (+) power rail     | RED      |
| OUT      | Pi Pin 7 (GPIO4)   | GREEN    |
| -        | (-) ground rail    | BLACK    |

> NOTE: V182 is analog. Pi cannot read analog directly.
> May need ADS1115 ADC module (₹100) for accurate readings.
> Or just connect OUT to GPIO4 and use it as HIGH/LOW threshold.

### MQ-135 Air Quality Sensor (4 pins)

| MQ-135 Pin | Connect To         | Wire     |
|------------|--------------------|----------|
| VCC        | Pi Pin 4 (5V) ⚠️   | RED      |
| GND        | (-) ground rail    | BLACK    |
| DOUT       | Pi Pin 11 (GPIO17) | WHITE    |
| AOUT       | NOT CONNECTED      | —        |

> ⚠️ MQ-135 VCC MUST use 5V (Pi Pin 4), NOT 3.3V!
> ⚠️ MQ-135 gets warm — this is normal (internal heater).
> ⚠️ Needs 24-48 hours burn-in for accurate readings.

### TMB12A12 Buzzer (2 pins)

| Buzzer Pin     | Connect To          | Wire     |
|----------------|---------------------|----------|
| + (long leg)   | Pi Pin 12 (GPIO18)  | ORANGE   |
| - (short leg)  | (-) ground rail     | BLACK    |

### LED + 220Ω Resistor (2 pins)

| LED Pin           | Connect To          | Wire     |
|-------------------|---------------------|----------|
| + (long leg)      | 220Ω resistor →     | —        |
| 220Ω resistor     | Pi Pin 15 (GPIO22)  | GRAY     |
| - (short leg)     | (-) ground rail     | BLACK    |

> LED wiring: Pi Pin 15 → 220Ω resistor → LED long leg → LED short leg → GND

### SOS Emergency Button (2 pins)

| Button Pin   | Connect To          | Wire     |
|--------------|---------------------|----------|
| Leg A        | Pi Pin 13 (GPIO27)  | PURPLE   |
| Leg B        | (-) ground rail     | BLACK    |

> Use DIAGONAL legs on 4-leg buttons.
> Pi uses internal pullup resistor (configured in software).

### USB Webcam

| Device  | Connect To          |
|---------|---------------------|
| Webcam  | Any Pi USB port     |

---

## WIRE SUMMARY — 12 WIRES TOTAL

| #  | Color    | From           | To                |
|----|----------|----------------|-------------------|
| 1  | RED      | Pi Pin 1       | (+) power rail    |
| 2  | BLACK    | Pi Pin 6       | (-) ground rail   |
| 3  | BLUE     | Pi Pin 3       | BH1750 SDA        |
| 4  | YELLOW   | Pi Pin 5       | BH1750 SCL        |
| 5  | GREEN    | Pi Pin 7       | V182 OUT           |
| 6  | RED      | Pi Pin 4 (5V)  | MQ-135 VCC         |
| 7  | WHITE    | Pi Pin 11      | MQ-135 DOUT        |
| 8  | ORANGE   | Pi Pin 12      | Buzzer (+)         |
| 9  | PURPLE   | Pi Pin 13      | SOS Button         |
| 10 | GRAY     | Pi Pin 15      | 220Ω → LED (+)     |
| 11 | -        | 220Ω resistor between Pi wire and LED |
| 12 | -        | USB webcam in Pi USB port |

+ SHORT BLACK wires from each component GND to (-) rail
+ SHORT RED wires from BH1750 VCC and V182 (+) to (+) rail

---

## DIAGRAMS (show these to the shop person)

### Full Wiring Diagram:
![Complete wiring diagram](wiring_diagram.png)

### Pi Pinout — Which Pin Goes Where:
![Raspberry Pi GPIO pinout](pi_pinout.png)

### Text Diagram (backup):

```
                    RASPBERRY PI 5
                    ┌─────────────────┐
        3.3V  Pin1 ─┤■ ○              │──── USB Webcam
        SDA   Pin3 ─┤■ ○ Pin4  5V ────│──── MQ-135 VCC
        SCL   Pin5 ─┤■ ○ Pin6  GND ──│──── (-) ground rail
       V182   Pin7 ─┤■ ○              │
              Pin9 ─┤○ ○              │
MQ-DOUT Pin11 ─┤■ ○ Pin12 Buzzer+│
 Button Pin13 ─┤■ ○ Pin14         │
    LED Pin15 ─┤■ ○              │
                    └─────────────────┘
                         │
           ┌─────────────┘
           ▼
    ┌──────────────────────────────────────┐
    │  (+) rail ●●●●●●●●●●●●●●●●●●●●●●●  │
    │  (-) rail ●●●●●●●●●●●●●●●●●●●●●●●  │
    │                                      │
    │  BH1750    MQ-135    Buzzer   V182   │
    │  [5pins]   [4pins]   [2legs]  [3pins]│
    │                                      │
    │          LED+Resistor    SOS Button   │
    │                                      │
    └──────────────────────────────────────┘
```

---

## AFTER WIRING — SOFTWARE SETUP

1. Flash Raspberry Pi OS (64-bit) to MicroSD card
2. Boot Pi, SSH in: `ssh pi@elderguard.local`
3. Install: `pip3 install adafruit-circuitpython-bh1750 gpiod`
4. Run: `python3 elderguard_station.py`
5. Dashboard: `http://elderguard.local:5000`

---

**Project: ElderGuard AI — Elderly Monitoring System**
**Contact: [Your Name / Phone Number]**
**Date: April 2026**
