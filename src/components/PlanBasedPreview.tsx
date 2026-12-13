"use client";

import { Player, type PlayerRef, type ErrorFallback } from "@remotion/player";
import React, { useEffect, useMemo, useRef } from "react";
import { ASPECT_RATIOS, type AspectRatioId } from "@/types/generation";
import type { MotionSpecification, MotionLayer } from "@/motion/schemas/motion-specification";

interface PlanBasedPreviewProps {
  spec: MotionSpecification | null;
  isStreaming: boolean;
  isCompiling: boolean;
  error: string | null;
  onDurationChange?: (duration: number) => void;
  onFpsChange?: (fps: number) => void;
  aspectRatio?: AspectRatioId;
  onAspectRatioChange?: (id: AspectRatioId) => void;
}

const errorFallback: ErrorFallback = ({ error }) => (
  <div style={{ padding: 24, color: "#fff", fontFamily: "monospace" }}>
    Runtime error: {error.message || "Unknown error"}
  </div>
);

/**
 * Renders a MotionSpecification directly using Remotion Player.
 * This bypasses the code generation/evaluation path entirely.
 */
export const PlanBasedPreview: React.FC<PlanBasedPreviewProps> = ({
  spec,
  isStreaming,
  isCompiling,
  error,
  onDurationChange,
  onFpsChange,
  aspectRatio = "9:16",
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  onAspectRatioChange,
}) => {
  const playerRef = useRef<PlayerRef>(null);

  const { width, height } = ASPECT_RATIOS[aspectRatio];

  // Build the Remotion component from the spec using useMemo
  // This ensures the component is created at render time, not in an effect,
  // so Remotion hooks (useVideoConfig, etc.) are called in the correct order
  const Component = useMemo(() => {
    if (!spec) return null;

    try {
      return buildRemotionComponent(spec);
    } catch (e) {
      console.error("Failed to build component from spec:", e);
      return null;
    }
  }, [spec]);

  // Call callbacks after render to avoid "Cannot update a component while rendering a different component"
  useEffect(() => {
    if (spec) {
      onDurationChange?.(spec.composition.durationInFrames);
      onFpsChange?.(spec.composition.fps);
    }
  }, [spec, onDurationChange, onFpsChange]);

  const renderContent = () => {
    if (isStreaming) {
      return (
        <div className="w-full aspect-video max-h-[calc(100%-80px)] flex flex-col justify-center items-center gap-4 bg-background-elevated rounded-lg overflow-hidden shadow-[0_0_60px_rgba(0,0,0,0.5)]">
          <div className="w-12 h-12 border-4 border-border border-t-primary rounded-full animate-spin" />
          <p className="text-muted-foreground text-sm">Generating plan...</p>
        </div>
      );
    }

    if (isCompiling) {
      return (
        <div className="w-full aspect-video max-h-[calc(100%-80px)] flex justify-center items-center bg-background-elevated rounded-lg overflow-hidden shadow-[0_0_60px_rgba(0,0,0,0.5)]">
          <div className="w-12 h-12 border-4 border-border border-t-primary rounded-full animate-spin" />
        </div>
      );
    }

    if (error) {
      return (
        <div className="w-full aspect-video max-h-[calc(100%-80px)] flex justify-center items-center bg-background-elevated rounded-lg overflow-hidden shadow-[0_0_60px_rgba(0,0,0,0.5)] text-red-500 p-4 text-center">
          {error}
        </div>
      );
    }

    if (!Component) {
      return (
        <div className="w-full aspect-video max-h-[calc(100%-80px)] flex justify-center items-center bg-background-elevated rounded-lg overflow-hidden shadow-[0_0_60px_rgba(0,0,0,0.5)] text-muted-foreground-dim text-lg font-sans">
          No plan generated yet
        </div>
      );
    }

    return (
      <div className="w-full aspect-video max-h-[calc(100%-80px)] rounded-lg overflow-hidden shadow-[0_0_60px_rgba(0,0,0,0.5)]">
        <Player
          ref={playerRef}
          key={spec?.project.id || "plan-preview"}
          component={Component}
          durationInFrames={spec?.composition.durationInFrames || 150}
          fps={spec?.composition.fps || 30}
          compositionHeight={height}
          compositionWidth={width}
          style={{
            width: "100%",
            height: "100%",
            backgroundColor: spec?.composition.backgroundColor || "#101828",
          }}
          controls
          autoPlay
          loop
          errorFallback={errorFallback}
          spaceKeyToPlayOrPause={false}
          clickToPlay={false}
          initiallyMuted
          acknowledgeRemotionLicense={true}
        />
      </div>
    );
  };

  return (
    <div className="flex flex-col bg-background min-w-0 h-full">
      <div className="w-full h-full flex flex-col">{renderContent()}</div>
    </div>
  );
}

/**
 * Builds a Remotion component from a MotionSpecification.
 * This is a simplified renderer that creates the composition structure.
 */
function buildRemotionComponent(spec: MotionSpecification): React.ComponentType {
  // Import Remotion primitives dynamically
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const remotion = require("remotion");
  const { useVideoConfig, Sequence, AbsoluteFill } = remotion;

  return () => {
    const { fps, width, height } = useVideoConfig();

    return (
      <div style={{
        width,
        height,
        backgroundColor: spec.composition.backgroundColor,
        fontFamily: "Cairo, sans-serif",
        direction: spec.subtitles.direction === "rtl" ? "rtl" : "ltr",
        overflow: "hidden",
      }}>
        {spec.scenes.map((scene) => (
          <Sequence
            key={scene.id}
            from={scene.startFrame}
            durationInFrames={scene.durationInFrames}
          >
            <AbsoluteFill style={{
              backgroundColor: spec.composition.backgroundColor,
              transition: scene.transition ? `opacity ${scene.transition.durationInFrames / fps}s ${scene.transition.type}` : "none",
            }}>
              {scene.layers
                .sort((a, b) => a.startFrame - b.startFrame)
                .map((layer) => (
                  <Sequence
                    key={layer.id}
                    from={layer.startFrame}
                    durationInFrames={layer.durationInFrames}
                  >
                    <AbsoluteFill style={getLayerStyle(layer)}>
                      {renderLayerContent(layer, spec)}
                    </AbsoluteFill>
                  </Sequence>
                ))}
            </AbsoluteFill>
          </Sequence>
        ))}
      </div>
    );
  };
}

function getLayerStyle(layer: MotionLayer): React.CSSProperties {
  const { layout } = layer;
  const opacity = layer.opacity ?? 1;
  const keyframes = layer.keyframes || [];

  // Calculate animated values from keyframes
  const style: React.CSSProperties = {
    position: "absolute",
    left: `${layout.xPercent}%`,
    top: `${layout.yPercent}%`,
    width: `${layout.widthPercent}%`,
    height: `${layout.heightPercent}%`,
    transformOrigin: "center center",
    opacity,
    overflow: "hidden",
  };

  // Apply keyframe animations
  for (const kf of keyframes) {
    // Simplified: just apply the final values for now
    // A full implementation would use interpolate/spring from Remotion
    if (kf.property === "opacity") {
      style.opacity = typeof kf.value === "number" ? kf.value : opacity;
    } else if (kf.property === "scale") {
      style.transform = `scale(${typeof kf.value === "number" ? kf.value : 1})`;
    } else if (kf.property === "xPercent") {
      style.left = `${typeof kf.value === "number" ? kf.value : layout.xPercent}%`;
    } else if (kf.property === "yPercent") {
      style.top = `${typeof kf.value === "number" ? kf.value : layout.yPercent}%`;
    } else if (kf.property === "rotation") {
      style.transform = `${style.transform || ""} rotate(${typeof kf.value === "number" ? kf.value : 0}deg)`;
    }
  }

  return style;
}

function renderLayerContent(layer: MotionLayer, spec: MotionSpecification): React.ReactNode {
  switch (layer.type) {
    case "text": {
      const textLayer = layer as MotionLayer & { type: "text"; content: string; style: Record<string, unknown> };
      return (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: textLayer.style?.fontFamily || "Cairo, sans-serif",
            fontSize: textLayer.style?.fontSize || 64,
            color: textLayer.style?.color || "#FFFFFF",
            textAlign: textLayer.style?.alignment || "center",
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            direction: (textLayer.style?.direction as any) || "rtl",
            fontWeight: textLayer.style?.weight || "bold",
            backgroundColor: textLayer.style?.backgroundColor,
            padding: 20,
            boxSizing: "border-box",
            whiteSpace: "pre-wrap",
            wordWrap: "break-word",
          }}
        >
          {textLayer.content}
        </div>
      );
    }
    case "image": {
      const imgLayer = layer as MotionLayer & { type: "image"; assetId: string; fit: string; alt: string };
      const asset = spec.assets.find((a) => a.id === imgLayer.assetId);
      if (!asset) return null;
      return (
        <img
          src={asset.source}
          alt={imgLayer.alt || ""}
          style={{
            width: "100%",
            height: "100%",
            objectFit: imgLayer.fit || "cover",
          }}
        />
      );
    }
    case "video": {
      const vidLayer = layer as MotionLayer & { type: "video"; assetId: string; fit: string; muted: boolean };
      const asset = spec.assets.find((a) => a.id === vidLayer.assetId);
      if (!asset) return null;
      return (
        <video
          src={asset.source}
          muted={vidLayer.muted}
          style={{
            width: "100%",
            height: "100%",
            objectFit: vidLayer.fit || "cover",
          }}
        />
      );
    }
    case "shape": {
      const shapeLayer = layer as MotionLayer & { type: "shape"; shape: string; fillColor: string; strokeColor?: string; strokeWidth: number; cornerRadius: number };
      return (
        <div
          style={{
            width: "100%",
            height: "100%",
            backgroundColor: shapeLayer.fillColor,
            border: shapeLayer.strokeColor && shapeLayer.strokeWidth > 0
              ? `${shapeLayer.strokeWidth}px solid ${shapeLayer.strokeColor}`
              : "none",
            borderRadius: `${shapeLayer.cornerRadius}px`,
            ...(shapeLayer.shape === "circle" && { borderRadius: "50%" }),
            ...(shapeLayer.shape === "line" && { height: "2px", width: "100%" }),
          }}
        />
      );
    }
    default:
      return null;
  }
}