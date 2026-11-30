import React from 'react';
import { Mic, MicOff, Volume2, RefreshCw } from 'lucide-react';
import { ArcReactorCanvas, AssistantState } from './ArcReactorCanvas';

export interface ActiveToolInfo {
  name: string;
  query?: string;
}

interface TacticalHudProps {
  state: AssistantState;
  isMuted: boolean;
  isConnected: boolean;
  latencyMs: number;
  uptimeSeconds: number;
  inputEnergy: number;
  outputEnergy: number;
  inputBins?: Uint8Array;
  outputBins?: Uint8Array;
  activeTool?: ActiveToolInfo | null;
  errorMessage: string | null;
  onTogglePower: () => void;
  onToggleMute: () => void;
  onRetry: () => void;
}

export const TacticalHud: React.FC<TacticalHudProps> = ({
  state,
  isMuted,
  isConnected,
  latencyMs,
  uptimeSeconds,
  inputEnergy,
  outputEnergy,
  inputBins,
  outputBins,
  activeTool,
  errorMessage,
  onTogglePower,
  onToggleMute,
  onRetry,
}) => {
  // Format uptime timer as 00:00:00
  const formatUptime = (totalSeconds: number) => {
    const hrs = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = totalSeconds % 60;
    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Convert normalized energy to pseudo-dB
  const inputDb = Math.max(-60, Math.round(inputEnergy * 50 - 50));
  const outputDb = Math.max(-60, Math.round(outputEnergy * 50 - 50));

  const getStateDescription = () => {
    if (activeTool) {
      return `EXECUTING TOOL: ${activeTool.name.replace(/_/g, ' ').toUpperCase()}`;
    }
    switch (state) {
      case 'STANDBY':
        return 'REACTOR ON STANDBY · TAP CORE TO ENGAGE';
      case 'CONNECTING':
        return 'ESTABLISHING NEURAL LINK WITH GEMINI LIVE...';
      case 'LISTENING':
        return isMuted ? 'MICROPHONE MUTED · TAP TO UNMUTE' : 'FULL-DUPLEX ACTIVE · LISTENING TO SIR...';
      case 'THINKING':
        return 'ANALYZING & REASONING CONTEXT...';
      case 'SPEAKING':
        return 'ASSISTANT TRANSMITTING VOCAL RESPONSE';
      case 'ERROR':
        return 'ANOMALY DETECTED IN AUDIO COMM LINK';
    }
  };

  const getStateColor = () => {
    if (activeTool) {
      return 'text-amber-300 border-amber-400/60 bg-amber-950/30 shadow-[0_0_15px_rgba(245,158,11,0.25)]';
    }
    switch (state) {
      case 'ERROR':
        return 'text-rose-400 border-rose-500/40 bg-rose-950/20';
      case 'SPEAKING':
        return 'text-cyan-300 border-cyan-400/50 bg-cyan-950/30';
      case 'LISTENING':
        return 'text-sky-300 border-sky-400/40 bg-sky-950/20';
      case 'THINKING':
        return 'text-amber-300 border-amber-400/40 bg-amber-950/20';
      case 'CONNECTING':
        return 'text-cyan-400 border-cyan-500/30 bg-cyan-950/20';
      case 'STANDBY':
      default:
        return 'text-slate-400 border-slate-700/50 bg-slate-900/30';
    }
  };

  return (
    <div className="flex flex-col justify-center w-full min-h-screen text-slate-100 font-sans pointer-events-auto">
      {/* ========================================================
          MAIN STAGE: CIRCULAR ARC REACTOR AS ACTIVATION BUTTON
      ======================================================== */}
      <main className="relative flex-1 flex flex-col items-center justify-center p-4 md:p-8 select-none overflow-hidden">
        {/* Left Telemetry Wing (Desktop) */}
        <div className="hidden xl:flex flex-col gap-4 absolute left-8 top-1/2 -translate-y-1/2 w-64 p-4 border border-cyan-500/15 bg-slate-950/60 backdrop-blur-sm rounded-lg text-xs font-mono pointer-events-auto">
          <div className="flex items-center justify-between pb-2 border-b border-cyan-500/20 text-cyan-400 font-semibold tracking-wider">
            <span>INPUT TELEMETRY</span>
            {isConnected ? (
              <button
                onClick={onToggleMute}
                className="hover:text-cyan-200 transition-colors cursor-pointer p-0.5"
                title={isMuted ? 'Unmute microphone' : 'Mute microphone'}
              >
                {isMuted ? <MicOff className="w-3.5 h-3.5 text-amber-400" /> : <Mic className="w-3.5 h-3.5 text-cyan-400" />}
              </button>
            ) : (
              <Mic className="w-3.5 h-3.5" />
            )}
          </div>

          <div className="space-y-1.5 text-slate-400">
            <div className="flex justify-between">
              <span>MIC CAPTURE:</span>
              <span className="text-slate-200">{isMuted ? 'MUTED' : isConnected ? '16,000 Hz' : 'IDLE'}</span>
            </div>
            <div className="flex justify-between">
              <span>INPUT LEVEL:</span>
              <span className="text-slate-200 tabular-nums">{isConnected && !isMuted ? `${inputDb} dB` : '-INF'}</span>
            </div>
            {/* Input meter bar */}
            <div className="w-full h-1.5 bg-slate-900 rounded overflow-hidden border border-cyan-500/20">
              <div
                className="h-full bg-gradient-to-r from-cyan-600 to-cyan-300 transition-all duration-75"
                style={{ width: `${Math.min(100, (isMuted ? 0 : inputEnergy) * 100)}%` }}
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-800 text-[11px] text-slate-500 leading-relaxed">
            NATURAL INTERRUPTION ARMED: SPEAK OVER ASSISTANT AT ANY TIME TO INTERRUPT
          </div>
        </div>

        {/* Right Telemetry Wing (Desktop) */}
        <div className="hidden xl:flex flex-col gap-4 absolute right-8 top-1/2 -translate-y-1/2 w-64 p-4 border border-cyan-500/15 bg-slate-950/60 backdrop-blur-sm rounded-lg text-xs font-mono pointer-events-none">
          <div className="flex items-center justify-between pb-2 border-b border-cyan-500/20 text-cyan-400 font-semibold tracking-wider">
            <span>OUTPUT TELEMETRY</span>
            <Volume2 className="w-3.5 h-3.5" />
          </div>

          <div className="space-y-1.5 text-slate-400">
            <div className="flex justify-between">
              <span>SPEAKER DUPLEX:</span>
              <span className="text-slate-200">{isConnected ? '24,000 Hz' : 'IDLE'}</span>
            </div>
            <div className="flex justify-between">
              <span>VOCAL ENERGY:</span>
              <span className="text-slate-200 tabular-nums">{isConnected ? `${outputDb} dB` : '-INF'}</span>
            </div>
            {/* Output meter bar */}
            <div className="w-full h-1.5 bg-slate-900 rounded overflow-hidden border border-cyan-500/20">
              <div
                className="h-full bg-gradient-to-r from-sky-600 to-cyan-300 transition-all duration-75"
                style={{ width: `${Math.min(100, outputEnergy * 100)}%` }}
              />
            </div>
          </div>

          <div className="pt-2 border-t border-slate-800 flex justify-between text-slate-400">
            <span>LINK LATENCY:</span>
            <span className="text-slate-200 tabular-nums">{isConnected ? `${latencyMs} ms` : 'OFFLINE'}</span>
          </div>

          <div className="flex justify-between text-slate-400">
            <span>SESSION RUNTIME:</span>
            <span className="text-cyan-300 tabular-nums">{formatUptime(uptimeSeconds)}</span>
          </div>
        </div>

        {/* Central State Kicker & Active Tool Badge */}
        <div className="flex flex-col items-center text-center max-w-lg mb-6 z-20 pointer-events-none">
          {activeTool && (
            <div className="flex items-center gap-2 px-3 py-1 rounded border border-amber-400/50 bg-amber-950/60 backdrop-blur-md text-[11px] font-mono tracking-wider text-amber-300 shadow-[0_0_15px_rgba(245,158,11,0.3)] animate-pulse mb-2">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shadow-[0_0_6px_#f59e0b]" />
              <span className="font-semibold uppercase">{activeTool.name.replace(/_/g, ' ')}</span>
              {activeTool.query && (
                <>
                  <span className="text-amber-500">·</span>
                  <span className="text-slate-300 truncate max-w-[260px]">"{activeTool.query}"</span>
                </>
              )}
            </div>
          )}

          <div
            className={`px-5 py-2 rounded border text-xs font-mono tracking-widest uppercase transition-all duration-300 shadow-sm ${getStateColor()}`}
          >
            {getStateDescription()}
          </div>
        </div>

        {/* ========================================================
            CIRCULAR ARC REACTOR ACTIVATION BUTTON
        ======================================================== */}
        <div className="relative flex flex-col items-center justify-center my-auto z-20">
          <button
            type="button"
            onClick={onTogglePower}
            className="group relative flex items-center justify-center rounded-full p-2 focus:outline-none focus-visible:ring-4 focus-visible:ring-cyan-400 cursor-pointer transition-all duration-300 hover:scale-[1.03] active:scale-[0.98]"
            aria-label={isConnected ? 'Disengage Assistant Audio Stream' : 'Activate Assistant Audio Stream'}
          >
            {/* Outer holographic targeting reticle on hover */}
            <div className="absolute inset-0 rounded-full border border-cyan-500/20 group-hover:border-cyan-400/80 group-hover:shadow-[0_0_40px_rgba(0,240,255,0.45)] transition-all duration-300 pointer-events-none" />
            <div className="absolute -inset-3 rounded-full border border-dashed border-cyan-500/10 group-hover:border-cyan-400/40 transition-all duration-500 pointer-events-none" />

            {/* Canvas Core */}
            <ArcReactorCanvas
              state={state}
              inputEnergy={inputEnergy}
              outputEnergy={outputEnergy}
              inputBins={inputBins}
              outputBins={outputBins}
              isMuted={isMuted}
            />

            {/* Tactile prompt overlay attached to the reactor core */}
            <div className="absolute bottom-4 px-4 py-1.5 rounded-full bg-slate-950/85 border border-cyan-500/40 backdrop-blur-md text-[11px] font-mono tracking-widest text-cyan-300 uppercase shadow-[0_0_15px_rgba(0,240,255,0.3)] transition-all duration-300 group-hover:border-cyan-300 group-hover:text-white group-hover:scale-105 pointer-events-none">
              {isConnected ? 'TAP CORE TO DISENGAGE' : 'TAP CORE TO ENGAGE'}
            </div>
          </button>
        </div>

        {/* Error notification banner if any */}
        {errorMessage && (
          <div className="mt-4 max-w-md p-3 border border-rose-500/40 bg-rose-950/80 rounded text-rose-200 text-xs font-mono flex items-center justify-between gap-3 shadow-[0_0_20px_rgba(244,63,94,0.3)] z-20">
            <div className="flex items-center gap-2">
              <span className="text-rose-400 font-bold">ERROR:</span>
              <span>{errorMessage}</span>
            </div>
            <button
              onClick={onRetry}
              className="px-2 py-1 bg-rose-900/60 hover:bg-rose-800 border border-rose-500/50 rounded text-rose-100 text-[11px] flex items-center gap-1 cursor-pointer shrink-0"
            >
              <RefreshCw className="w-3 h-3" />
              <span>RETRY</span>
            </button>
          </div>
        )}
      </main>
    </div>
  );
};
