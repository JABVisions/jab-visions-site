"use client";

import { useRef, useState } from "react";
import styles from "./anderzone.module.css";

/** On-screen stick for touch. Reports a vector in -1..1 on each axis, screen-relative. */
export default function Joystick({ onMove }: { onMove(x: number, y: number): void }) {
  const ref = useRef<HTMLDivElement>(null);
  const pointer = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  const update = (clientX: number, clientY: number) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    const radius = box.width / 2;
    let x = (clientX - (box.left + radius)) / radius;
    let y = (clientY - (box.top + radius)) / radius;
    const length = Math.hypot(x, y);
    if (length > 1) {
      x /= length;
      y /= length;
    }
    setKnob({ x, y });
    onMove(x, y);
  };

  const release = () => {
    pointer.current = null;
    setKnob({ x: 0, y: 0 });
    onMove(0, 0);
  };

  return (
    <div
      ref={ref}
      className={styles.joystick}
      role="application"
      aria-label="Movement stick"
      onPointerDown={(event) => {
        pointer.current = event.pointerId;
        event.currentTarget.setPointerCapture(event.pointerId);
        update(event.clientX, event.clientY);
      }}
      onPointerMove={(event) => {
        if (pointer.current === event.pointerId) update(event.clientX, event.clientY);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
    >
      <div className={styles.joystickKnob} style={{ transform: `translate(${knob.x * 2.1}em, ${knob.y * 2.1}em)` }} />
    </div>
  );
}
