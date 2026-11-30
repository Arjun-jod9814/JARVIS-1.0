/**
 * J.A.R.V.I.S. Voice-to-Voice AI Assistant
 * Powered by Google Gemini Live API (gemini-3.8-live)
 * Pure Voice Interface - No Keyboard, No Text Chat, No Bubbles
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { AudioManager } from './lib/audioManager';
import type { AssistantState } from './components/ArcReactorCanvas';
import { TacticalHud, type ActiveToolInfo } from './components/TacticalHud';

export default function App() {
  const [state, setState] = useState<AssistantState>('STANDBY');
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [latencyMs, setLatencyMs] = useState<number>(18);
  const [uptimeSeconds, setUptimeSeconds] = useState<number>(0);
  const [inputEnergy, setInputEnergy] = useState<number>(0);
  const [outputEnergy, setOutputEnergy] = useState<number>(0);
  const [activeTool, setActiveTool] = useState<ActiveToolInfo | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // References to keep state intact across animation frames
  const audioManagerRef = useRef<AudioManager | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const pingTimeRef = useRef<number>(0);
  const inputBinsRef = useRef<Uint8Array>(new Uint8Array(128));
  const outputBinsRef = useRef<Uint8Array>(new Uint8Array(128));
  const isSpeakingRef = useRef<boolean>(false);

  // Initialize or get AudioManager
  const getAudioManager = useCallback(() => {
    if (!audioManagerRef.current) {
      audioManagerRef.current = new AudioManager();
    }
    return audioManagerRef.current;
  }, []);

  // Handle natural interruption
  const handleInterruption = useCallback(() => {
    console.log('[App] Interruption detected');
    const audio = audioManagerRef.current;
    if (audio) {
      audio.interruptPlayback();
    }
    isSpeakingRef.current = false;
    setActiveTool(null);
    setState('LISTENING');
  }, []);

  // Disengage session cleanly
  const disengageSession = useCallback(() => {
    console.log('[App] Disengaging session');
    if (wsRef.current) {
      wsRef.current.close();
      wsRef.current = null;
    }
    if (audioManagerRef.current) {
      audioManagerRef.current.stop();
      audioManagerRef.current = null;
    }
    setIsConnected(false);
    setActiveTool(null);
    setState('STANDBY');
    setInputEnergy(0);
    setOutputEnergy(0);
    setUptimeSeconds(0);
  }, []);

  // Engage session with Gemini Live API
  const engageSession = useCallback(async () => {
    try {
      setErrorMessage(null);
      setState('CONNECTING');

      const audio = getAudioManager();

      // Determine WebSocket protocol based on current location
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = `${protocol}//${window.location.host}/live`;
      console.log('[App] Connecting WebSocket to:', wsUrl);

      const ws = new WebSocket(wsUrl);
      wsRef.current = ws;

      ws.onopen = async () => {
        console.log('[App] WebSocket connected to server bridge');
        try {
          // Initialize microphone capture and start streaming 16kHz PCM chunks
          await audio.startRecording((base64Audio: string) => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({
                type: 'audio',
                audio: base64Audio,
              }));
            }
          });

          // Ensure output audio context is unlocked
          await audio.ensureOutputContext();
          setIsConnected(true);
          setState('LISTENING');
        } catch (micErr: any) {
          console.error('[App] Microphone capture failed:', micErr);
          setErrorMessage(micErr?.message || 'Microphone access denied or unavailable.');
          disengageSession();
          setState('ERROR');
        }
      };

      ws.onmessage = async (event) => {
        try {
          const msg = JSON.parse(event.data);

          if (msg.type === 'ready') {
            console.log('[App] Gemini Live session established. Model:', msg.model);
            setIsConnected(true);
            setState('LISTENING');
          } else if (msg.type === 'tool_call') {
            console.log('[App] Tool invoked by assistant:', msg.name, msg.args);
            setActiveTool({
              name: msg.name,
              query: msg.args?.query || msg.args?.expression || msg.args?.timezone,
            });
            setState('THINKING');
          } else if (msg.type === 'tool_complete') {
            console.log('[App] Tool complete:', msg.name);
          } else if (msg.type === 'audio' && msg.audio) {
            // Incoming 24kHz raw PCM from Assistant
            setActiveTool(null);
            isSpeakingRef.current = true;
            setState('SPEAKING');
            await audio.playChunk(msg.audio);
          } else if (msg.type === 'interrupted') {
            setActiveTool(null);
            handleInterruption();
          } else if (msg.type === 'turn_complete') {
            setActiveTool(null);
            // Turn completed by model
            setTimeout(() => {
              if (!audio.isAiSpeaking()) {
                isSpeakingRef.current = false;
                setState('LISTENING');
              }
            }, 300);
          } else if (msg.type === 'pong') {
            const elapsed = Date.now() - pingTimeRef.current;
            setLatencyMs(elapsed);
          } else if (msg.type === 'error') {
            setActiveTool(null);
            console.error('[App] Server error received:', msg.message);
            setErrorMessage(msg.message || 'Error communicating with Gemini Live.');
            setState('ERROR');
          }
        } catch (parseErr) {
          console.error('[App] Failed to parse WebSocket message:', parseErr);
        }
      };

      ws.onerror = (err) => {
        console.error('[App] WebSocket error:', err);
        setErrorMessage('Network error connecting to J.A.R.V.I.S. audio stream.');
        setState('ERROR');
      };

      ws.onclose = () => {
        console.log('[App] WebSocket closed');
        if (state !== 'ERROR') {
          disengageSession();
        }
      };
    } catch (err: any) {
      console.error('[App] Failed to engage session:', err);
      setErrorMessage(err?.message || 'Failed to initialize J.A.R.V.I.S.');
      setState('ERROR');
    }
  }, [getAudioManager, handleInterruption, disengageSession, state]);

  // Toggle power (Engage / Disengage)
  const handleTogglePower = () => {
    if (isConnected || state === 'CONNECTING') {
      disengageSession();
    } else {
      engageSession();
    }
  };

  // Toggle Mute
  const handleToggleMute = () => {
    const audio = audioManagerRef.current;
    if (audio) {
      const nextMute = !isMuted;
      audio.setMuted(nextMute);
      setIsMuted(nextMute);
    }
  };

  // Retry after error
  const handleRetry = () => {
    disengageSession();
    engageSession();
  };

  // Real-time telemetry sampling loop (every 50ms)
  useEffect(() => {
    const interval = setInterval(() => {
      const audio = audioManagerRef.current;
      if (audio && isConnected) {
        const inEnergy = audio.getInputEnergy();
        const outEnergy = audio.getOutputEnergy();
        setInputEnergy(inEnergy);
        setOutputEnergy(outEnergy);

        audio.getFrequencyBins(inputBinsRef.current, outputBinsRef.current);

        // State dynamic transitions based on audio activity
        if (outEnergy > 0.05) {
          if (state !== 'SPEAKING') {
            setState('SPEAKING');
          }
        } else if (inEnergy > 0.08 && !isMuted) {
          if (state === 'SPEAKING') {
            // User speaks while J.A.R.V.I.S. is speaking -> natural interruption trigger!
            handleInterruption();
          } else if (state !== 'LISTENING') {
            setState('LISTENING');
          }
        } else if (state === 'SPEAKING' && !audio.isAiSpeaking()) {
          setState('LISTENING');
        }
      }
    }, 50);

    return () => clearInterval(interval);
  }, [isConnected, isMuted, state, handleInterruption]);

  // Session uptime counter (every second)
  useEffect(() => {
    if (!isConnected) return;
    const timer = setInterval(() => {
      setUptimeSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isConnected]);

  // WebSocket ping loop for real latency tracking
  useEffect(() => {
    if (!isConnected) return;
    const pingInterval = setInterval(() => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        pingTimeRef.current = Date.now();
        wsRef.current.send(JSON.stringify({ type: 'ping' }));
      }
    }, 3000);
    return () => clearInterval(pingInterval);
  }, [isConnected]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      disengageSession();
    };
  }, [disengageSession]);

  return (
    <div className="relative min-h-screen bg-[#050811] overflow-hidden flex flex-col justify-between selection:bg-cyan-500 selection:text-black">
      {/* Background Stark Grid and Ambient Gradient */}
      <div
        className="absolute inset-0 pointer-events-none opacity-20"
        style={{
          backgroundImage: `
            linear-gradient(to right, rgba(0, 240, 255, 0.08) 1px, transparent 1px),
            linear-gradient(to bottom, rgba(0, 240, 255, 0.08) 1px, transparent 1px)
          `,
          backgroundSize: '40px 40px',
        }}
      />
      <div className="absolute inset-0 bg-radial from-cyan-950/20 via-transparent to-transparent pointer-events-none" />

      {/* HUD Telemetry, Arc Reactor Activation Button, and Header Shell */}
      <div className="relative z-20 flex-1 flex flex-col justify-between">
        <TacticalHud
          state={state}
          isMuted={isMuted}
          isConnected={isConnected}
          latencyMs={latencyMs}
          uptimeSeconds={uptimeSeconds}
          inputEnergy={inputEnergy}
          outputEnergy={outputEnergy}
          inputBins={inputBinsRef.current}
          outputBins={outputBinsRef.current}
          activeTool={activeTool}
          errorMessage={errorMessage}
          onTogglePower={handleTogglePower}
          onToggleMute={handleToggleMute}
          onRetry={handleRetry}
        />
      </div>
    </div>
  );
}
