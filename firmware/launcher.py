"""
ElderGuard AI — Button Launcher
Waits silently for SOS button press, then starts the sensor station.
"""
import time
import subprocess
import sys
import os

try:
    import gpiod
except ImportError:
    print("gpiod not found, install with: sudo apt install python3-lgpio")
    sys.exit(1)

SOS_PIN = 27  # GPIO 27 (Pin 13)

print("=" * 50)
print("  ElderGuard AI — Waiting for SOS button...")
print("  Press the button to START the sensor station")
print("=" * 50)

# Setup GPIO
try:
    chip = gpiod.Chip('/dev/gpiochip4')
except Exception:
    chip = gpiod.Chip('/dev/gpiochip0')

config = gpiod.LineSettings(
    direction=gpiod.line.Direction.INPUT,
    bias=gpiod.line.Bias.PULL_UP
)
sos_line = chip.request_lines(consumer="elderguard-launcher", config={SOS_PIN: config})

# Wait for button press
while True:
    val = sos_line.get_value(SOS_PIN)
    if val == gpiod.line.Value.ACTIVE:
        print("\n🟢 Button pressed! Starting ElderGuard Station...\n")
        sos_line.release()
        chip.close()
        
        # Start the full sensor station
        script_dir = os.path.dirname(os.path.abspath(__file__))
        venv_python = os.path.join(script_dir, '..', 'venv', 'bin', 'python')
        station_script = os.path.join(script_dir, 'elderguard_station.py')
        
        # If venv python doesn't exist, try system python
        if not os.path.exists(venv_python):
            venv_python = os.path.expanduser('~/elderguard/venv/bin/python')
        
        os.execv(venv_python, [venv_python, os.path.expanduser('~/elderguard/elderguard_station.py')])
        break
    
    time.sleep(0.2)
