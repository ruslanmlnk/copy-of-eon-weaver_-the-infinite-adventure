
export function decodeBase64(base64: string): Uint8Array {
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

export async function decodeAudioData(
  data: Uint8Array,
  ctx: AudioContext,
  sampleRate: number,
  numChannels: number,
): Promise<AudioBuffer> {
  const dataInt16 = new Int16Array(data.buffer);
  const frameCount = dataInt16.length / numChannels;
  const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);

  for (let channel = 0; channel < numChannels; channel++) {
    const channelData = buffer.getChannelData(channel);
    for (let i = 0; i < frameCount; i++) {
      channelData[i] = dataInt16[i * numChannels + channel] / 32768.0;
    }
  }
  return buffer;
}

let currentSource: AudioBufferSourceNode | null = null;
let ambientOscillator: OscillatorNode | null = null;
let ambientGain: GainNode | null = null;

const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });

export async function playRawAudio(base64Data: string): Promise<void> {
  // Браузери вимагають відновлення контексту після взаємодії
  if (audioContext.state === 'suspended') {
    await audioContext.resume();
  }

  if (currentSource) {
    try { currentSource.stop(); } catch (e) {}
  }

  const audioData = decodeBase64(base64Data);
  const audioBuffer = await decodeAudioData(audioData, audioContext, 24000, 1);
  
  return new Promise((resolve) => {
    const source = audioContext.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(audioContext.destination);
    
    source.onended = () => {
      currentSource = null;
      resolve();
    };

    source.start();
    currentSource = source;
  });
}

export async function playSFX(type: 'click' | 'hover' | 'success') {
  if (audioContext.state === 'suspended') {
    await audioContext.resume();
  }

  const osc = audioContext.createOscillator();
  const gain = audioContext.createGain();
  
  osc.connect(gain);
  gain.connect(audioContext.destination);
  
  const now = audioContext.currentTime;
  
  if (type === 'click') {
    osc.type = 'sine';
    osc.frequency.setValueAtTime(440, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.1);
    gain.gain.setValueAtTime(0.1, now);
    gain.gain.linearRampToValueAtTime(0, now + 0.1);
  } else if (type === 'hover') {
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(880, now);
    gain.gain.setValueAtTime(0.02, now);
    gain.gain.linearRampToValueAtTime(0, now + 0.05);
  } else {
    osc.type = 'square';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.linearRampToValueAtTime(440, now + 0.2);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.linearRampToValueAtTime(0, now + 0.3);
  }
  
  osc.start();
  osc.stop(now + 0.5);
}

export async function startAmbient() {
  if (audioContext.state === 'suspended') {
    await audioContext.resume();
  }

  if (ambientOscillator) return;
  
  ambientOscillator = audioContext.createOscillator();
  ambientGain = audioContext.createGain();
  
  ambientOscillator.type = 'sine';
  ambientOscillator.frequency.setValueAtTime(60, audioContext.currentTime);
  
  ambientGain.gain.setValueAtTime(0, audioContext.currentTime);
  ambientGain.gain.linearRampToValueAtTime(0.05, audioContext.currentTime + 2);
  
  ambientOscillator.connect(ambientGain);
  ambientGain.connect(audioContext.destination);
  ambientOscillator.start();
}

export function updateAmbient(sceneText: string) {
  if (!ambientOscillator) return;
  
  let freq = 60;
  const lowerText = sceneText.toLowerCase();
  if (lowerText.includes('бій') || lowerText.includes('вогонь') || lowerText.includes('небезпека')) freq = 90;
  if (lowerText.includes('ліс') || lowerText.includes('вода') || lowerText.includes('спокій')) freq = 50;
  if (lowerText.includes('ніч') || lowerText.includes('темрява') || lowerText.includes('печера')) freq = 40;
  
  ambientOscillator.frequency.exponentialRampToValueAtTime(freq, audioContext.currentTime + 3);
}

export function stopAudio() {
  if (currentSource) {
    try { currentSource.stop(); } catch (e) {}
    currentSource = null;
  }
}

export function toggleMute(mute: boolean) {
  if (ambientGain) {
    ambientGain.gain.linearRampToValueAtTime(mute ? 0 : 0.05, audioContext.currentTime + 0.5);
  }
}
