"""
ElderGuard AI — Guardian Module v3
Features: Motion Detection, Fall Detection, Sound Monitoring, MJPEG Live Stream, Emergency Recording
Uses: USB Webcam + USB Microphone
"""

import cv2
import numpy as np
import threading
import time
import json
import os
import glob
from datetime import datetime
from http.server import HTTPServer, BaseHTTPRequestHandler

# ═══════════════════════════════════════════════
# CONFIGURATION
# ═══════════════════════════════════════════════
MOTION_THRESHOLD = 5000      # Pixel change threshold for motion
FALL_RATIO_THRESHOLD = 1.2   # Width/Height ratio indicating fall (lying down)
SOUND_THRESHOLD = 0.15       # Sound level threshold for scream detection
NO_MOTION_TIMEOUT = 300      # 5 minutes with no motion = alert
FALL_CONFIRM_FRAMES = 5      # Frames to confirm a fall
STREAM_PORT = 5001           # MJPEG stream port
CLIPS_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'clips')
RECORD_DURATION = 30         # Record 30 seconds on emergency
os.makedirs(CLIPS_DIR, exist_ok=True)

# ═══════════════════════════════════════════════
# GUARDIAN STATE
# ═══════════════════════════════════════════════
guardian_data = {
    "motion_detected": False,
    "motion_last_time": "",
    "no_motion_alert": False,
    "fall_detected": False,
    "fall_time": "",
    "sound_level": 0.0,
    "scream_detected": False,
    "camera_ok": False,
    "mic_ok": False,
    "alert_active": False,
    "alert_type": "",
    "alert_time": "",
    "alert_acknowledged": False,
    "recording": False,
    "last_clip": "",
    "clips": [],
}

# Shared frame for MJPEG streaming
_current_frame = None
_frame_lock = threading.Lock()

def get_current_frame():
    with _frame_lock:
        return _current_frame

def set_current_frame(frame):
    global _current_frame
    with _frame_lock:
        _current_frame = frame

# ═══════════════════════════════════════════════
# MOTION & FALL DETECTION (Camera) — v3 Optimized
# ═══════════════════════════════════════════════
class MotionFallDetector:
    def __init__(self, buzzer_callback=None):
        self.cap = None
        self.buzzer_cb = buzzer_callback
        self.running = False
        # MOG2 — far more accurate than simple frame diff
        self.bg_sub = cv2.createBackgroundSubtractorMOG2(
            history=500, varThreshold=50, detectShadows=True
        )
        self.fall_counter = 0
        self.last_motion_time = time.time()
        self.person_history = []  # Track aspect ratios over time
        
    def start(self):
        try:
            self.cap = cv2.VideoCapture(0)
            self.cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
            self.cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
            self.cap.set(cv2.CAP_PROP_FPS, 15)
            self.cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
            
            if not self.cap.isOpened():
                print("[!!] Camera not found")
                guardian_data['camera_ok'] = False
                return
            
            guardian_data['camera_ok'] = True
            self.running = True
            print("[OK] Camera: 640x480 @ 15fps (MOG2 engine)")
            
            thread = threading.Thread(target=self._detect_loop, daemon=True)
            thread.start()
        except Exception as e:
            print(f"[!!] Camera error: {e}")
            guardian_data['camera_ok'] = False
    
    def _detect_loop(self):
        kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
        
        while self.running:
            try:
                ret, frame = self.cap.read()
                if not ret:
                    time.sleep(0.2)
                    continue
                
                display = frame.copy()
                h_frame, w_frame = frame.shape[:2]
                
                # Process at half resolution for speed
                small = cv2.resize(frame, (320, 240))
                
                # MOG2 foreground mask
                fg_mask = self.bg_sub.apply(small, learningRate=0.005)
                fg_mask[fg_mask == 127] = 0  # Remove shadows
                fg_mask = cv2.morphologyEx(fg_mask, cv2.MORPH_OPEN, kernel)
                fg_mask = cv2.morphologyEx(fg_mask, cv2.MORPH_CLOSE, kernel)
                fg_mask = cv2.dilate(fg_mask, kernel, iterations=2)
                
                # Motion detection
                motion_pixels = cv2.countNonZero(fg_mask)
                motion_detected = motion_pixels > 1500
                
                if motion_detected:
                    guardian_data['motion_detected'] = True
                    guardian_data['motion_last_time'] = datetime.now().strftime("%H:%M:%S")
                    self.last_motion_time = time.time()
                    guardian_data['no_motion_alert'] = False
                else:
                    guardian_data['motion_detected'] = False
                    if time.time() - self.last_motion_time > NO_MOTION_TIMEOUT:
                        guardian_data['no_motion_alert'] = True
                        self._trigger_alert("NO_MOTION", "No movement for 5+ min!")
                
                # Find person contours
                contours, _ = cv2.findContours(fg_mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
                
                fall_detected_frame = False
                biggest_area = 0
                biggest_ratio = 0
                
                for contour in contours:
                    area = cv2.contourArea(contour)
                    if area < 800:
                        continue
                    
                    sx, sy, sw, sh = cv2.boundingRect(contour)
                    ar = sw / max(sh, 1)
                    x, y, w, h = sx*2, sy*2, sw*2, sh*2  # Scale to display
                    
                    if area > biggest_area:
                        biggest_area = area
                        biggest_ratio = ar
                    
                    # Draw boxes
                    if ar > FALL_RATIO_THRESHOLD and sy > 84:
                        cv2.rectangle(display, (x, y), (x+w, y+h), (0, 0, 255), 3)
                        cv2.putText(display, "!! FALL !!", (x, y-10),
                                   cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 0, 255), 2)
                        fall_detected_frame = True
                    elif area > 2000:
                        cv2.rectangle(display, (x, y), (x+w, y+h), (0, 255, 0), 2)
                        cv2.putText(display, f"Person", (x, y-8),
                                   cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 255, 0), 1)
                    else:
                        cv2.rectangle(display, (x, y), (x+w, y+h), (0, 200, 255), 1)
                
                # Track aspect ratio history for smarter fall detection
                if biggest_area > 800:
                    self.person_history.append(biggest_ratio)
                    if len(self.person_history) > 30:
                        self.person_history = self.person_history[-30:]
                    
                    if len(self.person_history) >= 10:
                        recent = self.person_history[-5:]
                        older = self.person_history[-15:-10]
                        if older:
                            avg_r = sum(recent) / len(recent)
                            avg_o = sum(older) / len(older)
                            if avg_o < 0.8 and avg_r > 1.1:
                                fall_detected_frame = True
                
                if fall_detected_frame:
                    self.fall_counter += 1
                    if self.fall_counter >= FALL_CONFIRM_FRAMES:
                        guardian_data['fall_detected'] = True
                        guardian_data['fall_time'] = datetime.now().strftime("%H:%M:%S")
                        self._trigger_alert("FALL", "FALL DETECTED!")
                        self.fall_counter = 0
                        self.person_history.clear()
                else:
                    self.fall_counter = max(0, self.fall_counter - 1)
                    if self.fall_counter == 0:
                        guardian_data['fall_detected'] = False
                
                # HUD
                now_str = datetime.now().strftime("%H:%M:%S")
                cv2.rectangle(display, (0, 0), (w_frame, 30), (0, 0, 0), -1)
                cv2.putText(display, f"ElderGuard AI | {now_str} | px:{motion_pixels}", (8, 20),
                           cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 200, 255), 1)
                
                mc = (0, 255, 0) if guardian_data['motion_detected'] else (80, 80, 80)
                cv2.circle(display, (520, 15), 6, mc, -1)
                cv2.putText(display, "MOT", (532, 20), cv2.FONT_HERSHEY_SIMPLEX, 0.35, mc, 1)
                fc = (0, 0, 255) if guardian_data['fall_detected'] else (80, 80, 80)
                cv2.circle(display, (575, 15), 6, fc, -1)
                cv2.putText(display, "FALL", (587, 20), cv2.FONT_HERSHEY_SIMPLEX, 0.35, fc, 1)
                
                if guardian_data.get('recording'):
                    cv2.circle(display, (20, h_frame-20), 8, (0, 0, 255), -1)
                    cv2.putText(display, 'REC', (35, h_frame-14), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 0, 255), 2)
                
                if guardian_data['fall_detected']:
                    cv2.rectangle(display, (0, h_frame-36), (w_frame, h_frame), (0, 0, 200), -1)
                    cv2.putText(display, "!! FALL DETECTED !!", (w_frame//2 - 120, h_frame-12),
                               cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 2)
                
                set_current_frame(display)
                time.sleep(0.05)  # ~20 FPS
                
            except Exception as e:
                print(f"[ERR] Camera: {e}")
                time.sleep(1)
    
    def _trigger_alert(self, alert_type, message):
        if guardian_data.get('alert_active') and not guardian_data.get('alert_acknowledged'):
            return
        
        guardian_data['alert_active'] = True
        guardian_data['alert_type'] = alert_type
        guardian_data['alert_time'] = datetime.now().strftime("%H:%M:%S")
        guardian_data['alert_acknowledged'] = False
        print(f"\n{'!'*50}")
        print(f"  🚨 ALERT: {message}")
        print(f"{'!'*50}\n")
        
        # Start emergency recording
        threading.Thread(target=self._record_clip, args=(alert_type,), daemon=True).start()
        
        if self.buzzer_cb:
            threading.Thread(target=self.buzzer_cb, args=(alert_type,), daemon=True).start()
    
    def _record_clip(self, alert_type):
        """Record a 30-second emergency clip."""
        if guardian_data.get('recording'):
            return
        guardian_data['recording'] = True
        ts = datetime.now().strftime('%Y%m%d_%H%M%S')
        filename = f"{alert_type}_{ts}.avi"
        filepath = os.path.join(CLIPS_DIR, filename)
        
        fourcc = cv2.VideoWriter_fourcc(*'XVID')
        out = cv2.VideoWriter(filepath, fourcc, 10.0, (640, 480))
        
        print(f"🔴 RECORDING: {filename} ({RECORD_DURATION}s)")
        start = time.time()
        while time.time() - start < RECORD_DURATION:
            frame = get_current_frame()
            if frame is not None:
                # Add recording indicator
                cv2.circle(frame, (20, 460), 8, (0, 0, 255), -1)
                cv2.putText(frame, 'REC', (35, 468), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 255), 2)
                out.write(frame)
            time.sleep(0.1)
        
        out.release()
        guardian_data['recording'] = False
        guardian_data['last_clip'] = filename
        # Update clips list
        guardian_data['clips'] = get_clip_list()
        print(f"✅ CLIP SAVED: {filename}")
    
    def stop(self):
        self.running = False
        if self.cap:
            self.cap.release()


# ═══════════════════════════════════════════════
# MJPEG LIVE STREAM SERVER
# ═══════════════════════════════════════════════
class MJPEGHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == '/stream':
            self.send_response(200)
            self.send_header('Content-Type', 'multipart/x-mixed-replace; boundary=frame')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.send_header('Cache-Control', 'no-cache')
            self.end_headers()
            
            try:
                while True:
                    frame = get_current_frame()
                    if frame is None:
                        time.sleep(0.1)
                        continue
                    
                    _, jpeg = cv2.imencode('.jpg', frame, [cv2.IMWRITE_JPEG_QUALITY, 70])
                    data = jpeg.tobytes()
                    
                    self.wfile.write(b'--frame\r\n')
                    self.wfile.write(b'Content-Type: image/jpeg\r\n')
                    self.wfile.write(f'Content-Length: {len(data)}\r\n'.encode())
                    self.wfile.write(b'\r\n')
                    self.wfile.write(data)
                    self.wfile.write(b'\r\n')
                    
                    time.sleep(0.066)  # ~15 FPS
            except (BrokenPipeError, ConnectionResetError):
                pass
        elif self.path == '/snapshot':
            frame = get_current_frame()
            if frame is not None:
                _, jpeg = cv2.imencode('.jpg', frame, [cv2.IMWRITE_JPEG_QUALITY, 85])
                data = jpeg.tobytes()
                self.send_response(200)
                self.send_header('Content-Type', 'image/jpeg')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.send_header('Content-Length', str(len(data)))
                self.end_headers()
                self.wfile.write(data)
            else:
                self.send_response(503)
                self.end_headers()
        elif self.path == '/clips':
            clips = get_clip_list()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(json.dumps(clips).encode())
        elif self.path.startswith('/clip/'):
            filename = self.path.split('/clip/')[1]
            filepath = os.path.join(CLIPS_DIR, filename)
            if os.path.exists(filepath):
                self.send_response(200)
                self.send_header('Content-Type', 'video/x-msvideo')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.send_header('Content-Disposition', f'attachment; filename="{filename}"')
                self.send_header('Content-Length', str(os.path.getsize(filepath)))
                self.end_headers()
                with open(filepath, 'rb') as f:
                    self.wfile.write(f.read())
            else:
                self.send_response(404)
                self.end_headers()
        elif self.path == '/record':
            # Manual recording trigger
            if not guardian_data.get('recording'):
                threading.Thread(target=manual_record, daemon=True).start()
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(b'{"status":"recording_started"}')
            else:
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Access-Control-Allow-Origin', '*')
                self.end_headers()
                self.wfile.write(b'{"status":"already_recording"}')
        else:
            self.send_response(200)
            self.send_header('Content-Type', 'text/html')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(b'<html><body><h2>ElderGuard Live</h2><img src="/stream"></body></html>')
    
    def log_message(self, format, *args):
        pass

def get_clip_list():
    """Get list of recorded clips with metadata."""
    clips = []
    for f in sorted(glob.glob(os.path.join(CLIPS_DIR, '*.avi')), reverse=True):
        name = os.path.basename(f)
        size = os.path.getsize(f)
        clips.append({
            "filename": name,
            "size_mb": round(size / 1024 / 1024, 1),
            "url": f"/clip/{name}"
        })
    return clips[:20]  # Max 20 clips

def manual_record():
    """Manually trigger a 30s recording."""
    guardian_data['recording'] = True
    ts = datetime.now().strftime('%Y%m%d_%H%M%S')
    filename = f"MANUAL_{ts}.avi"
    filepath = os.path.join(CLIPS_DIR, filename)
    
    fourcc = cv2.VideoWriter_fourcc(*'XVID')
    out = cv2.VideoWriter(filepath, fourcc, 10.0, (640, 480))
    
    print(f"🔴 MANUAL RECORDING: {filename}")
    start = time.time()
    while time.time() - start < RECORD_DURATION:
        frame = get_current_frame()
        if frame is not None:
            out.write(frame)
        time.sleep(0.1)
    
    out.release()
    guardian_data['recording'] = False
    guardian_data['last_clip'] = filename
    guardian_data['clips'] = get_clip_list()
    print(f"✅ CLIP SAVED: {filename}")

def start_stream_server():
    """Start MJPEG streaming server on port 5001"""
    server = HTTPServer(('0.0.0.0', STREAM_PORT), MJPEGHandler)
    print(f"[OK] Live stream on http://0.0.0.0:{STREAM_PORT}/stream")
    print(f"[OK] Clips at http://0.0.0.0:{STREAM_PORT}/clips")
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    return server


# ═══════════════════════════════════════════════
# SOUND MONITORING (Microphone)
# ═══════════════════════════════════════════════
class SoundMonitor:
    def __init__(self, buzzer_callback=None):
        self.buzzer_cb = buzzer_callback
        self.running = False
    
    def start(self):
        try:
            import sounddevice as sd
            self.sd = sd
            guardian_data['mic_ok'] = True
            self.running = True
            print("[OK] Microphone initialized for sound monitoring")
            
            thread = threading.Thread(target=self._monitor_loop, daemon=True)
            thread.start()
        except Exception as e:
            print(f"[!!] Microphone error: {e}")
            guardian_data['mic_ok'] = False
    
    def _monitor_loop(self):
        while self.running:
            try:
                audio = self.sd.rec(int(0.5 * 16000), samplerate=16000, channels=1, dtype='float32')
                self.sd.wait()
                
                rms = float(np.sqrt(np.mean(audio ** 2)))
                guardian_data['sound_level'] = round(rms, 4)
                
                if rms > SOUND_THRESHOLD:
                    guardian_data['scream_detected'] = True
                    print(f"\n🔊 LOUD SOUND DETECTED! Level: {rms:.4f}")
                    
                    guardian_data['alert_active'] = True
                    guardian_data['alert_type'] = "SOUND"
                    guardian_data['alert_time'] = datetime.now().strftime("%H:%M:%S")
                    guardian_data['alert_acknowledged'] = False
                    
                    if self.buzzer_cb:
                        threading.Thread(target=self.buzzer_cb, args=("SOUND",), daemon=True).start()
                else:
                    guardian_data['scream_detected'] = False
                    
            except Exception as e:
                print(f"[ERR] Mic: {e}")
                time.sleep(2)
    
    def stop(self):
        self.running = False


# ═══════════════════════════════════════════════
# CONTINUOUS BUZZER ALARM
# ═══════════════════════════════════════════════
def create_alarm_buzzer(write_pin_func, lines):
    """Creates a buzzer callback that loops until alert is acknowledged."""
    def alarm_loop(alert_type):
        print(f"🔔 ALARM BUZZING — {alert_type} — Press SOS to acknowledge")
        while guardian_data.get('alert_active') and not guardian_data.get('alert_acknowledged'):
            try:
                for _ in range(3):
                    write_pin_func(lines, 'buzzer', 1)
                    time.sleep(0.2)
                    write_pin_func(lines, 'buzzer', 0)
                    time.sleep(0.1)
                time.sleep(1)
            except Exception:
                break
        write_pin_func(lines, 'buzzer', 0)
        print("🔕 Alarm stopped")
    return alarm_loop
