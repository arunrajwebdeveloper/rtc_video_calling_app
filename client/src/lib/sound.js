// Web Audio API Ringtone & Sound Synthesizer (No external files required)

class SoundManager {
  constructor() {
    this.audioCtx = null;
    this.callRingtoneInterval = null;
  }

  init() {
    if (!this.audioCtx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      this.audioCtx = new AudioContext();
    }
    if (this.audioCtx.state === "suspended") {
      this.audioCtx.resume();
    }
  }

  // Play subtle message notification chime
  playMessagePop() {
    try {
      this.init();
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(587.33, this.audioCtx.currentTime); // D5
      osc.frequency.exponentialRampToValueAtTime(880, this.audioCtx.currentTime + 0.15); // A5

      gain.gain.setValueAtTime(0.15, this.audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.audioCtx.currentTime + 0.3);

      osc.connect(gain);
      gain.connect(this.audioCtx.destination);

      osc.start();
      osc.stop(this.audioCtx.currentTime + 0.3);
    } catch (e) {
      console.error("Audio playback error:", e);
    }
  }

  // Play pleasant incoming call ringtone (repeating chime)
  startCallRingtone() {
    if (this.callRingtoneInterval) return;

    const playTone = () => {
      try {
        this.init();
        const now = this.audioCtx.currentTime;
        
        // Two-tone chime (e.g., C#5 then E5)
        [0, 0.15].forEach((delay, idx) => {
          const osc = this.audioCtx.createOscillator();
          const gain = this.audioCtx.createGain();

          osc.type = "triangle";
          osc.frequency.setValueAtTime(idx === 0 ? 554.37 : 659.25, now + delay);

          gain.gain.setValueAtTime(0.2, now + delay);
          gain.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.25);

          osc.connect(gain);
          gain.connect(this.audioCtx.destination);

          osc.start(now + delay);
          osc.stop(now + delay + 0.25);
        });
      } catch (e) {
        console.error("Ringtone error:", e);
      }
    };

    playTone();
    this.callRingtoneInterval = setInterval(playTone, 2000);
  }

  stopCallRingtone() {
    if (this.callRingtoneInterval) {
      clearInterval(this.callRingtoneInterval);
      this.callRingtoneInterval = null;
    }
  }
}

export const soundManager = new SoundManager();
