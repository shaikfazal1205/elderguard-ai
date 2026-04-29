# 🔧 ElderGuard AI — Raspberry Pi 5 Breadboard Wiring Guide

## Your Components
- Raspberry Pi 5 (8GB)
- DHT22 (or DHT11) — Temperature + Humidity
- BH1750 — Light level sensor (I2C)
- MAX30102 (V182) — Heart rate + SpO₂ (I2C)
- MQ-135 — Air quality / gas sensor
- TMB12A12 — Active buzzer (12mm)
- SOS Push Button
- LED + 220Ω resistor
- USB Webcam with microphone
- Screw terminal, breadboard, jumper wires

---

## Raspberry Pi 5 — GPIO Pins We'll Use

```
             3.3V  [1]  [2]  5V
    I2C SDA (GPIO2) [3]  [4]  5V       ◄── MQ-135 VCC
    I2C SCL (GPIO3) [5]  [6]  GND      ◄── Common GND
   DHT Data (GPIO4) [7]  [8]  
                     [9]  [10]
  MQ-135 DO(GPIO17) [11] [12] GPIO18   ◄── Buzzer +
  SOS Btn  (GPIO27) [13] [14] GND
  LED      (GPIO22) [15] [16]
               3.3V [17] [18]
                     [19] [20] GND
                     [21] [22]
                     [23] [24]
                     [25] [26]
                     [27] [28]
                     [29] [30]
                     [31] [32]
                     [33] [34] GND
                     [35] [36]
                     [37] [38]
                     [39] [40]
```

---

## BREADBOARD LAYOUT — Step by Step

### STEP 1: Set Up Power Rails

```
Breadboard Power Rails:
  + rail (red)  ──── Pi Pin 1 (3.3V)    [for sensors]
  - rail (blue) ──── Pi Pin 6 (GND)     [common ground]

Also connect:
  Pi Pin 4 (5V) ──── a separate + row   [for MQ-135 only]
```

### STEP 2: I2C Bus — BH1750 + MAX30102 (V182)

Both sensors share the same 2 data wires:

```
┌──────────────────────────────────────────────────────────┐
│  BH1750 (Light Sensor)     MAX30102 / V182 (Heart Rate)  │
│  ┌──────┐                  ┌──────┐                      │
│  │ VCC  │── 3.3V (+ rail)  │ VIN  │── 3.3V (+ rail)     │
│  │ GND  │── GND  (- rail)  │ GND  │── GND  (- rail)     │
│  │ SDA  │── Pi Pin 3 ◄──── │ SDA  │── Pi Pin 3          │
│  │ SCL  │── Pi Pin 5 ◄──── │ SCL  │── Pi Pin 5          │
│  └──────┘                  └──────┘                      │
└──────────────────────────────────────────────────────────┘

On breadboard: run a wire from Pi Pin 3 along one row,
plug both SDA pins into that same row.
Same for Pin 5 (SCL).
```

### STEP 3: DHT22 / DHT11 (Temperature + Humidity)

```
      DHT22 (front view, left to right):
      ┌─────────────┐
      │  1   2   3  4│    (some have 3 pins, some 4)
      └──┬───┬───┬──┬┘
         │   │   │  │
         │   │   │  └── Pin 4: GND → GND (- rail)
         │   │   └───── Pin 3: NC  (not connected)
         │   └───────── Pin 2: DATA → Pi Pin 7 (GPIO 4)
         └───────────── Pin 1: VCC  → 3.3V (+ rail)

      IMPORTANT: Add a 10KΩ resistor between Pin 1 (VCC) and Pin 2 (DATA)
      This is the "pullup resistor" — connect it on the breadboard like:

      3.3V rail ──[10KΩ]── same row as DATA wire
```

If your DHT has only 3 pins: VCC, DATA, GND (left to right). No NC pin.

### STEP 4: MQ-135 (Air Quality / Gas Sensor)

```
      MQ-135 Module:
      ┌──────────┐
      │ VCC      │── Pi Pin 4 (5V) ⚠️ MUST be 5V, not 3.3V
      │ GND      │── GND (- rail)
      │ DOUT     │── Pi Pin 11 (GPIO 17)   [digital: HIGH/LOW]
      │ AOUT     │── NOT CONNECTED*
      └──────────┘

      * Pi has no analog input. We use DOUT only.
        The onboard potentiometer sets the gas threshold.
        Turn it to adjust sensitivity.
```

> ⚠️ **MQ-135 Burn-In**: First time you power it, let it run for 24-48 hours
> continuously. The heater inside needs to stabilize. Readings will be
> inaccurate until then. This is normal.

### STEP 5: Buzzer (TMB12A12)

```
      TMB12A12 (Active Buzzer):
      ┌──────┐
      │  +   │── Pi Pin 12 (GPIO 18)
      │  -   │── GND (- rail)
      └──────┘

      Active buzzer = just send HIGH to make sound, LOW to stop.
      The + leg is usually longer, or marked with (+).
```

### STEP 6: SOS Push Button

```
      Button (2 legs or 4 legs):
      ┌───┐
      │   │── Leg A: Pi Pin 13 (GPIO 27)
      │   │── Leg B: GND (- rail)
      └───┘

      No external resistor needed — we use Pi's internal pullup in code.
      Press button = GPIO 27 reads LOW = SOS triggered.
```

### STEP 7: LED (Status Indicator)

```
      Pi Pin 15 (GPIO 22) ──[220Ω resistor]──► LED long leg (+)
                                                LED short leg (-) ──► GND

      On breadboard:
      1. GPIO 22 wire into row A
      2. 220Ω resistor from row A to row B
      3. LED long leg in row B, short leg in row C
      4. Wire from row C to GND rail
```

### STEP 8: USB Webcam

```
      Simply plug into any USB port on the Raspberry Pi.
      That's it. No wiring needed.
```

---

## Complete Wiring Summary Table

```
┌─────────────┬───────────────┬──────────────────┐
│  Component  │  Sensor Pin   │  Pi Connection   │
├─────────────┼───────────────┼──────────────────┤
│  BH1750     │  VCC          │  3.3V (Pin 1)    │
│             │  GND          │  GND  (Pin 6)    │
│             │  SDA          │  GPIO 2 (Pin 3)  │
│             │  SCL          │  GPIO 3 (Pin 5)  │
├─────────────┼───────────────┼──────────────────┤
│  MAX30102   │  VIN          │  3.3V (Pin 1)    │
│  (V182)     │  GND          │  GND  (Pin 6)    │
│             │  SDA          │  GPIO 2 (Pin 3)  │
│             │  SCL          │  GPIO 3 (Pin 5)  │
├─────────────┼───────────────┼──────────────────┤
│  DHT22      │  VCC          │  3.3V (Pin 1)    │
│             │  DATA         │  GPIO 4 (Pin 7)  │
│             │  GND          │  GND  (Pin 6)    │
│             │  (pullup)     │  10KΩ: VCC↔DATA  │
├─────────────┼───────────────┼──────────────────┤
│  MQ-135     │  VCC          │  5V   (Pin 4)    │
│             │  GND          │  GND  (Pin 6)    │
│             │  DOUT         │  GPIO 17 (Pin 11)│
├─────────────┼───────────────┼──────────────────┤
│  Buzzer     │  + (long)     │  GPIO 18 (Pin 12)│
│  TMB12A12   │  - (short)    │  GND  (Pin 6)    │
├─────────────┼───────────────┼──────────────────┤
│  SOS Button │  Leg A        │  GPIO 27 (Pin 13)│
│             │  Leg B        │  GND  (Pin 6)    │
├─────────────┼───────────────┼──────────────────┤
│  LED        │  + (long)     │  220Ω → GPIO 22  │
│             │               │       (Pin 15)   │
│             │  - (short)    │  GND  (Pin 6)    │
├─────────────┼───────────────┼──────────────────┤
│  Webcam     │  USB          │  Any USB port    │
└─────────────┴───────────────┴──────────────────┘
```

---

## Breadboard Visual Layout

```
     ← Power Rails →          ← Main Area →
    (+)(-)                 a  b  c  d  e  │  f  g  h  i  j
     │  │                                 │
     │  │  Row 1:  [  Pi 3.3V wire  ]     │  [  Pi GND wire  ]
     │  │                                 │
     │  │  Row 5:  [BH1750 VCC]──(+)      │  [BH1750 GND]──(-)
     │  │  Row 6:  [BH1750 SDA]─wire→Pi3  │  [BH1750 SCL]─wire→Pi5
     │  │                                 │
     │  │  Row 9:  [V182 VIN]──(+)        │  [V182 GND]──(-)
     │  │  Row 10: [V182 SDA]─same row 6  │  [V182 SCL]─same row 6
     │  │                                 │
     │  │  Row 14: [DHT VCC]──(+)         │  [DHT GND]──(-)
     │  │  Row 15: [DHT DATA]─wire→Pi7    │  [10KΩ: row14↔row15]
     │  │                                 │
     │  │  Row 19: [MQ VCC]─wire→Pi 5V    │  [MQ GND]──(-)
     │  │  Row 20: [MQ DOUT]─wire→Pi11    │
     │  │                                 │
     │  │  Row 24: [Buzzer+]─wire→Pi12    │  [Buzzer-]──(-)
     │  │                                 │
     │  │  Row 27: [SOS btn]─wire→Pi13    │  [SOS btn]──(-)
     │  │                                 │
     │  │  Row 30: [220Ω]─a─────b─[LED+]  │  [LED-]──(-)
     │  │          wire→Pi15 ↑             │
     │  │                                 │
```

---

## Checklist Before Powering On

- [ ] Double-check NO wire connects 5V to any sensor except MQ-135
- [ ] All GND wires go to the same GND rail
- [ ] I2C wires: SDA to Pin 3, SCL to Pin 5 (not swapped)
- [ ] 10KΩ pullup resistor on DHT22 DATA line
- [ ] 220Ω resistor on LED (prevents burnout)
- [ ] MQ-135 VCC goes to 5V Pin 4 (not 3.3V)
- [ ] Buzzer polarity correct (+ to GPIO, - to GND)
- [ ] LED polarity correct (long leg = +)
- [ ] USB webcam plugged in
- [ ] MicroSD card inserted with Raspberry Pi OS

## Power On Sequence

1. Insert microSD with Raspberry Pi OS
2. Connect all sensors as above
3. Plug in USB webcam
4. Connect USB-C power supply
5. Pi boots → open terminal
6. Run the ElderGuard Python software (next file)
