"use client";

import { useAppearance } from "@/components/appearance/AppearanceProvider";
import { useEffect, useRef, useState } from "react";

const PARTICLE_GLYPHS = ["♔", "♕", "♖", "♗", "♘", "♙"];

type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  glyph: string | null;
};

type NavigatorWithDataSaver = Navigator & {
  connection?: { saveData?: boolean };
};

export default function AnimatedBackground() {
  const { appearance } = useAppearance();
  const settings = appearance.animatedBackground;
  const settingsRef = useRef(settings);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const speedPaused = settings.speed === 0;

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateReducedMotion = () => setReducedMotion(media.matches);
    updateReducedMotion();
    media.addEventListener("change", updateReducedMotion);
    return () => media.removeEventListener("change", updateReducedMotion);
  }, []);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    if (!settings.enabled || settings.mode !== "particles" || reducedMotion) return;
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;

    const deviceNavigator = navigator as NavigatorWithDataSaver;
    const lowEndDevice = deviceNavigator.hardwareConcurrency <= 2 || deviceNavigator.connection?.saveData === true;
    const devicePixelRatio = Math.min(window.devicePixelRatio || 1, lowEndDevice ? 1 : 2);
    const frameInterval = 1000 / (lowEndDevice ? 18 : 30);
    const color = getComputedStyle(canvas).getPropertyValue("--animated-background-color").trim() ||
      (appearance.theme === "light" ? "rgba(14, 80, 105, .3)" : "rgba(100, 220, 255, .4)");
    let width = 0;
    let height = 0;
    let particles: Particle[] = [];
    let animationFrame = 0;
    let lastFrameTime = 0;
    let disposed = false;

    const createParticle = (): Particle => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.34,
      vy: (Math.random() - 0.5) * 0.34,
      size: 2 + Math.random() * 2,
      glyph: Math.random() < 0.18
        ? PARTICLE_GLYPHS[Math.floor(Math.random() * PARTICLE_GLYPHS.length)]
        : null,
    });

    const resizeCanvas = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * devicePixelRatio);
      canvas.height = Math.round(height * devicePixelRatio);
      context.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
      particles = [];
    };

    const draw = () => {
      const current = settingsRef.current;
      const intensity = current.intensity / 100;
      context.clearRect(0, 0, width, height);
      if (intensity === 0) return;

      const baseCount = Math.ceil((width * height) / (lowEndDevice ? 72000 : 28000));
      const maxCount = lowEndDevice ? 24 : 72;
      const count = Math.max(8, Math.min(maxCount, Math.round(baseCount * (0.25 + 0.75 * intensity))));
      while (particles.length < count) particles.push(createParticle());
      if (particles.length > count) particles.length = count;

      const speed = current.speed / 50;
      for (const particle of particles) {
        particle.x += particle.vx * speed;
        particle.y += particle.vy * speed;
        if (particle.x < -12) particle.x = width + 12;
        else if (particle.x > width + 12) particle.x = -12;
        if (particle.y < -12) particle.y = height + 12;
        else if (particle.y > height + 12) particle.y = -12;
      }

      const linkDistance = lowEndDevice ? 92 : 118;
      context.lineWidth = 0.7;
      context.strokeStyle = color;
      for (let first = 0; first < particles.length; first += 1) {
        for (let second = first + 1; second < particles.length; second += 1) {
          const a = particles[first];
          const b = particles[second];
          const distance = Math.hypot(a.x - b.x, a.y - b.y);
          if (distance >= linkDistance) continue;
          context.globalAlpha = intensity * 0.13 * (1 - distance / linkDistance);
          context.beginPath();
          context.moveTo(a.x, a.y);
          context.lineTo(b.x, b.y);
          context.stroke();
        }
      }

      for (const particle of particles) {
        context.globalAlpha = intensity * (particle.glyph ? 0.2 : 0.28);
        context.fillStyle = color;
        if (particle.glyph) {
          context.font = `${12 + particle.size * 2}px serif`;
          context.fillText(particle.glyph, particle.x, particle.y);
        } else {
          context.beginPath();
          context.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
          context.fill();
        }
      }
      context.globalAlpha = 1;
    };

    const handleResize = () => {
      resizeCanvas();
      if (settingsRef.current.speed === 0) draw();
    };

    const renderFrame = (time: number) => {
      animationFrame = 0;
      if (disposed || document.hidden) return;
      if (time - lastFrameTime >= frameInterval) {
        draw();
        lastFrameTime = time;
      }
      if (settingsRef.current.speed > 0) {
        animationFrame = window.requestAnimationFrame(renderFrame);
      }
    };

    const startAnimation = () => {
      if (disposed || document.hidden || animationFrame !== 0 || settingsRef.current.speed === 0) return;
      animationFrame = window.requestAnimationFrame(renderFrame);
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        if (animationFrame !== 0) window.cancelAnimationFrame(animationFrame);
        animationFrame = 0;
      } else if (settingsRef.current.speed === 0) {
        draw();
      } else {
        lastFrameTime = 0;
        startAnimation();
      }
    };

    resizeCanvas();
    if (speedPaused) draw();
    else startAnimation();
    window.addEventListener("resize", handleResize);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      disposed = true;
      if (animationFrame !== 0) window.cancelAnimationFrame(animationFrame);
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      canvas.width = 0;
      canvas.height = 0;
    };
  }, [appearance.theme, reducedMotion, settings.enabled, settings.mode, speedPaused]);

  if (!settings.enabled || reducedMotion) return null;

  const animationDuration = `${Math.max(14, 72 - settings.speed * 0.55)}s`;
  const paused = settings.speed === 0;

  return (
    <div
      className="animated-background"
      data-mode={settings.mode}
      data-theme={appearance.theme}
      aria-hidden="true"
    >
      {settings.mode === "particles" && <canvas ref={canvasRef} className="animated-background-canvas" />}
      {settings.mode === "pulse-grid" && (
        <div
          className="animated-background-pulse-grid"
          style={{
            opacity: settings.intensity / 100 * 0.34,
            animationDuration,
            animationPlayState: paused ? "paused" : "running",
          }}
        />
      )}
      {settings.mode === "aurora" && (
        <div className="animated-background-aurora">
          <span
            className="animated-background-aurora-wave aurora-wave-one"
            style={{
              opacity: settings.intensity / 100 * 0.4,
              animationDuration: `${animationDuration}`,
              animationPlayState: paused ? "paused" : "running",
            }}
          />
          <span
            className="animated-background-aurora-wave aurora-wave-two"
            style={{
              opacity: settings.intensity / 100 * 0.28,
              animationDuration: `${Number.parseFloat(animationDuration) * 1.35}s`,
              animationPlayState: paused ? "paused" : "running",
            }}
          />
        </div>
      )}
    </div>
  );
}
