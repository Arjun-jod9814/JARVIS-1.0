import React, { useEffect, useRef } from 'react';

export type AssistantState = 'STANDBY' | 'CONNECTING' | 'LISTENING' | 'THINKING' | 'SPEAKING' | 'ERROR';

interface ArcReactorCanvasProps {
  state: AssistantState;
  inputEnergy: number;
  outputEnergy: number;
  inputBins?: Uint8Array;
  outputBins?: Uint8Array;
  isMuted?: boolean;
}

export const ArcReactorCanvas: React.FC<ArcReactorCanvasProps> = ({
  state,
  inputEnergy,
  outputEnergy,
  inputBins,
  outputBins,
  isMuted = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationFrameId: number;
    let rotationAngle = 0;
    let innerTurbineAngle = 0;
    let pulsePhase = 0;

    // Particle system for quantum core sparks
    const particles = Array.from({ length: 48 }, (_, i) => ({
      angle: (i / 48) * Math.PI * 2,
      radius: 40 + Math.random() * 55,
      speed: 0.02 + Math.random() * 0.03,
      size: 1 + Math.random() * 2,
      alpha: 0.3 + Math.random() * 0.7,
      wobble: Math.random() * Math.PI * 2,
    }));

    const render = () => {
      const width = canvas.width;
      const height = canvas.height;
      const cx = width / 2;
      const cy = height / 2;
      const baseRadius = Math.min(width, height) * 0.38;

      ctx.clearRect(0, 0, width, height);

      // Animation time advance based on state
      const rotationSpeed =
        state === 'THINKING'
          ? 0.045
          : state === 'SPEAKING'
          ? 0.025
          : state === 'LISTENING'
          ? 0.012
          : 0.005;

      rotationAngle += rotationSpeed;
      innerTurbineAngle -= rotationSpeed * 1.8;
      pulsePhase += 0.04;

      const effectiveInputEnergy = isMuted ? 0 : inputEnergy;
      const activeEnergy = Math.max(effectiveInputEnergy, outputEnergy);
      const breathingPulse = 1 + Math.sin(pulsePhase) * 0.03 + activeEnergy * 0.15;

      // Color Palette Definition based on state
      const isError = state === 'ERROR';
      const primaryCyan = isError ? '#ef4444' : '#00f0ff';
      const secondaryCyan = isError ? '#f97316' : '#38bdf8';
      const deepGlow = isError ? 'rgba(239, 68, 68, 0.2)' : 'rgba(0, 240, 255, 0.25)';
      const hotWhite = isError ? '#fee2e2' : '#ffffff';

      ctx.save();

      // ==========================================
      // 1. BACKGROUND AMBIENT GLOW
      // ==========================================
      const ambientGrad = ctx.createRadialGradient(cx, cy, 20, cx, cy, baseRadius * 1.45);
      ambientGrad.addColorStop(0, isError ? 'rgba(239, 68, 68, 0.18)' : `rgba(0, 240, 255, ${0.15 + activeEnergy * 0.25})`);
      ambientGrad.addColorStop(0.5, isError ? 'rgba(239, 68, 68, 0.04)' : `rgba(6, 182, 212, ${0.06 + activeEnergy * 0.1})`);
      ambientGrad.addColorStop(1, 'rgba(5, 8, 17, 0)');
      ctx.fillStyle = ambientGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius * 1.45, 0, Math.PI * 2);
      ctx.fill();

      // ==========================================
      // 2. OUTER AUDIO FREQUENCY WAVE RAYS
      // ==========================================
      const numRays = 72;
      const rayInnerR = baseRadius * 1.05;
      const rayMaxLen = baseRadius * 0.32;

      ctx.lineWidth = 2;
      for (let i = 0; i < numRays; i++) {
        const theta = (i / numRays) * Math.PI * 2;
        let binVal = 0;

        if (state === 'SPEAKING' && outputBins && outputBins.length > 0) {
          const binIndex = Math.floor((i / numRays) * (outputBins.length * 0.75));
          binVal = outputBins[binIndex] / 255;
        } else if (state === 'LISTENING' && inputBins && inputBins.length > 0) {
          const binIndex = Math.floor((i / numRays) * (inputBins.length * 0.75));
          binVal = (inputBins[binIndex] / 255) * (isMuted ? 0 : 1);
        } else {
          binVal = (Math.sin(pulsePhase * 2 + i * 0.4) + 1) * 0.08;
        }

        const rayLen = 4 + binVal * rayMaxLen * (state === 'SPEAKING' ? 1.4 : 1.0);
        const rStart = rayInnerR;
        const rEnd = rayInnerR + rayLen;

        const x1 = cx + Math.cos(theta) * rStart;
        const y1 = cy + Math.sin(theta) * rStart;
        const x2 = cx + Math.cos(theta) * rEnd;
        const y2 = cy + Math.sin(theta) * rEnd;

        ctx.strokeStyle = isError
          ? `rgba(239, 68, 68, ${0.2 + binVal * 0.7})`
          : state === 'SPEAKING'
          ? `rgba(0, 240, 255, ${0.3 + binVal * 0.7})`
          : state === 'LISTENING'
          ? `rgba(56, 189, 248, ${0.25 + binVal * 0.7})`
          : 'rgba(0, 240, 255, 0.12)';

        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      // ==========================================
      // 3. OUTER TITANIUM HOUSING & METRIC TICKS
      // ==========================================
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.35)';
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius * 1.04, 0, Math.PI * 2);
      ctx.stroke();

      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.2)';
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius * 0.98, 0, Math.PI * 2);
      ctx.stroke();

      // Outer bezel tick notches
      const totalTicks = 120;
      for (let i = 0; i < totalTicks; i++) {
        const theta = (i / totalTicks) * Math.PI * 2;
        const isMajor = i % 10 === 0;
        const isMedium = i % 5 === 0;
        const tickLength = isMajor ? 8 : isMedium ? 5 : 3;
        const r1 = baseRadius * 1.04;
        const r2 = r1 - tickLength;

        ctx.strokeStyle = isMajor
          ? primaryCyan
          : isMedium
          ? 'rgba(0, 240, 255, 0.5)'
          : 'rgba(0, 240, 255, 0.2)';
        ctx.lineWidth = isMajor ? 1.5 : 1;

        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(theta) * r1, cy + Math.sin(theta) * r1);
        ctx.lineTo(cx + Math.cos(theta) * r2, cy + Math.sin(theta) * r2);
        ctx.stroke();
      }

      // Three Heavy Mechanical Outer Lug Clamps (120 deg apart)
      for (let i = 0; i < 3; i++) {
        const lugAngle = (i * (Math.PI * 2)) / 3 - Math.PI / 2;
        const lugR = baseRadius * 1.04;
        const lx = cx + Math.cos(lugAngle) * lugR;
        const ly = cy + Math.sin(lugAngle) * lugR;

        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(lugAngle);
        ctx.fillStyle = '#112238';
        ctx.strokeStyle = primaryCyan;
        ctx.lineWidth = 1.5;
        ctx.fillRect(-12, -4, 24, 10);
        ctx.strokeRect(-12, -4, 24, 10);

        // Center rivet
        ctx.fillStyle = primaryCyan;
        ctx.beginPath();
        ctx.arc(0, 1, 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // ==========================================
      // 4. ROTATING TELEMETRY RINGS
      // ==========================================
      // Clockwise segmented arc ring
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rotationAngle);
      ctx.lineWidth = 3;
      ctx.strokeStyle = primaryCyan;
      const numSegments = 8;
      for (let i = 0; i < numSegments; i++) {
        const startA = (i / numSegments) * Math.PI * 2;
        const endA = startA + (Math.PI * 2) / numSegments - 0.25;
        ctx.beginPath();
        ctx.arc(0, 0, baseRadius * 0.92, startA, endA);
        ctx.stroke();

        // Marker dot at start of segment
        const dotX = Math.cos(startA) * (baseRadius * 0.92);
        const dotY = Math.sin(startA) * (baseRadius * 0.92);
        ctx.fillStyle = hotWhite;
        ctx.beginPath();
        ctx.arc(dotX, dotY, 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Counter-clockwise fine calibrated ring
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(innerTurbineAngle);
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.45)';
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      ctx.arc(0, 0, baseRadius * 0.84, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      // ==========================================
      // 5. THE 10 MARK VII PALLADIUM INDUCTION COILS
      // ==========================================
      const numCoils = 10;
      const coilRadius = baseRadius * 0.72;

      for (let i = 0; i < numCoils; i++) {
        const coilAngle = (i / numCoils) * Math.PI * 2;
        const coilX = cx + Math.cos(coilAngle) * coilRadius;
        const coilY = cy + Math.sin(coilAngle) * coilRadius;

        ctx.save();
        ctx.translate(coilX, coilY);
        ctx.rotate(coilAngle + Math.PI / 2);

        // Induction Coil Metallic Block
        const bw = 24;
        const bh = 14;
        ctx.fillStyle = '#0a1628';
        ctx.strokeStyle = 'rgba(0, 240, 255, 0.6)';
        ctx.lineWidth = 1.5;
        ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
        ctx.strokeRect(-bw / 2, -bh / 2, bw, bh);

        // Copper filament windings (3 horizontal lines)
        ctx.strokeStyle = isError ? '#f87171' : '#f59e0b';
        ctx.lineWidth = 1;
        for (let l = -3; l <= 3; l += 3) {
          ctx.beginPath();
          ctx.moveTo(-bw / 2 + 2, l);
          ctx.lineTo(bw / 2 - 2, l);
          ctx.stroke();
        }

        // Active Core Discharge on Coil when speaking or listening
        const coilGlowAlpha = Math.max(0.2, (activeEnergy * 0.9));
        ctx.fillStyle = isError
          ? `rgba(239, 68, 68, ${coilGlowAlpha})`
          : `rgba(0, 240, 255, ${coilGlowAlpha})`;
        ctx.beginPath();
        ctx.arc(0, 0, 3 + activeEnergy * 3, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      }

      // Circular interconnecting conductor channel for coils
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.4)';
      ctx.beginPath();
      ctx.arc(cx, cy, coilRadius - 10, 0, Math.PI * 2);
      ctx.stroke();

      // ==========================================
      // 6. TRIANGULAR CORE REINFORCEMENT FRAME
      // ==========================================
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rotationAngle * 0.3);

      const triR = baseRadius * 0.54 * breathingPulse;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = (i * (Math.PI * 2)) / 3 - Math.PI / 2;
        const tx = Math.cos(a) * triR;
        const ty = Math.sin(a) * triR;
        if (i === 0) ctx.moveTo(tx, ty);
        else ctx.lineTo(tx, ty);
      }
      ctx.closePath();

      ctx.lineWidth = 2;
      ctx.strokeStyle = primaryCyan;
      ctx.fillStyle = 'rgba(10, 25, 47, 0.45)';
      ctx.fill();
      ctx.stroke();

      // Corner accent bolts
      for (let i = 0; i < 3; i++) {
        const a = (i * (Math.PI * 2)) / 3 - Math.PI / 2;
        const tx = Math.cos(a) * triR;
        const ty = Math.sin(a) * triR;
        ctx.fillStyle = hotWhite;
        ctx.beginPath();
        ctx.arc(tx, ty, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // ==========================================
      // 7. HIGH-SPEED INNER CYCLOTRON COMMUTATOR
      // ==========================================
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(innerTurbineAngle * 2.2);

      const turbineR = baseRadius * 0.36;
      const numBlades = 12;
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.5)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < numBlades; i++) {
        const bAngle = (i / numBlades) * Math.PI * 2;
        const inR = turbineR * 0.5;
        const outR = turbineR;
        ctx.beginPath();
        ctx.moveTo(Math.cos(bAngle) * inR, Math.sin(bAngle) * inR);
        ctx.lineTo(Math.cos(bAngle + 0.25) * outR, Math.sin(bAngle + 0.25) * outR);
        ctx.stroke();
      }
      ctx.restore();

      // ==========================================
      // 8. QUANTUM ORBITAL PARTICLES
      // ==========================================
      ctx.save();
      ctx.translate(cx, cy);
      for (const p of particles) {
        p.angle += p.speed * (state === 'THINKING' ? 3.5 : state === 'SPEAKING' ? 2.0 : 1.0);
        p.wobble += 0.05;
        const currR = p.radius + Math.sin(p.wobble) * 6;
        const px = Math.cos(p.angle) * currR;
        const py = Math.sin(p.angle) * currR;

        ctx.fillStyle = isError
          ? `rgba(239, 68, 68, ${p.alpha})`
          : `rgba(0, 240, 255, ${p.alpha})`;
        ctx.beginPath();
        ctx.arc(px, py, p.size * (1 + activeEnergy), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // ==========================================
      // 9. CENTRAL PLASMA CORE (LENS FLARE & ENERGY)
      // ==========================================
      const coreR = baseRadius * 0.24 * breathingPulse;

      // Outer plasma aura
      const coreGlow = ctx.createRadialGradient(cx, cy, 2, cx, cy, coreR * 1.8);
      coreGlow.addColorStop(0, hotWhite);
      coreGlow.addColorStop(0.3, primaryCyan);
      coreGlow.addColorStop(0.7, secondaryCyan);
      coreGlow.addColorStop(1, 'rgba(0, 240, 255, 0)');

      ctx.fillStyle = coreGlow;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR * 1.8, 0, Math.PI * 2);
      ctx.fill();

      // Solid central lens
      const coreSphere = ctx.createRadialGradient(cx - 3, cy - 3, 2, cx, cy, coreR);
      coreSphere.addColorStop(0, hotWhite);
      coreSphere.addColorStop(0.45, primaryCyan);
      coreSphere.addColorStop(0.9, '#0284c7');
      coreSphere.addColorStop(1, '#034177');

      ctx.fillStyle = coreSphere;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
      ctx.fill();

      // Core perimeter containment ring
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = hotWhite;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
      ctx.stroke();

      // State-specific core icon / glyph inside center
      if (state === 'THINKING') {
        // Rotating triple-arc quantum vortex
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rotationAngle * 4);
        ctx.lineWidth = 2;
        ctx.strokeStyle = hotWhite;
        for (let i = 0; i < 3; i++) {
          const a = (i * Math.PI * 2) / 3;
          ctx.beginPath();
          ctx.arc(0, 0, coreR * 0.55, a, a + 1.2);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.restore();
      animationFrameId = requestAnimationFrame(render);
    };

    render();

    return () => {
      cancelAnimationFrame(animationFrameId);
    };
  }, [state, inputEnergy, outputEnergy, inputBins, outputBins, isMuted]);

  return (
    <div className="relative flex items-center justify-center w-full max-w-[460px] aspect-square mx-auto select-none pointer-events-none">
      <canvas
        ref={canvasRef}
        width={520}
        height={520}
        className="w-full h-full object-contain filter drop-shadow-[0_0_35px_rgba(0,240,255,0.35)]"
      />
    </div>
  );
};
