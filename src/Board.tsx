import { useEffect, useMemo, useRef, type ReactNode } from "react";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { BAR_PINS, PWM_PINS, type Frame } from "./sim";

export const PARTS = {
  mcu: { name: "NV328 Microcontroller", spec: "8-bit core · 16 MHz · 32 KB flash · 2 KB SRAM", text: "The brain of the board. It runs your sketch and reads or drives every pin." },
  usb: { name: "USB-C Port", spec: "5 V power + serial data", text: "Uploads firmware and carries Serial Monitor output to your computer." },
  uart: { name: "USB–UART Bridge", spec: "Up to 2 Mbps", text: "Translates USB packets into the serial signals on D0 (RX) and D1 (TX)." },
  jack: { name: "DC Barrel Jack", spec: "7–12 V input", text: "External power for when no USB cable is attached." },
  reg: { name: "Voltage Regulator", spec: "5 V · 800 mA", text: "Steps the input voltage down to a stable 5 V rail." },
  xtal: { name: "Crystal Oscillator", spec: "16.000 MHz", text: "The heartbeat: every instruction is timed against this quartz crystal." },
  digital: { name: "Digital Header", spec: "D0–D13 · ~ marks PWM", text: "General-purpose I/O. In Manual GPIO mode, click a pin to toggle it." },
  analog: { name: "Power & Analog Header", spec: "5V · 3V3 · GND · A0–A5", text: "Supply rails plus six 10-bit analog inputs." },
  leds: { name: "LED Bar", spec: "Wired to D2–D8", text: "Seven indicators for seeing pin states at a glance." },
  led13: { name: "Built-in LED", spec: "Wired to D13", text: "The famous 'L' LED used by the Blink sketch." },
  rgb: { name: "RGB LED", spec: "R=D9 · G=D10 · B=D11", text: "Three emitters in one package, mixed using PWM duty cycle." },
  oled: { name: "OLED Display", spec: "128×64 · I²C", text: "Shows live status from the running sketch." },
  button: { name: "Push Button", spec: "Wired to D12", text: "Press and hold it (or hold the spacebar)." },
  pot: { name: "Potentiometer", spec: "10 kΩ on A0", text: "Drag the knob up or down to change the analog reading." },
  reset: { name: "Reset Button", spec: "RESET line", text: "Restarts the sketch from setup()." },
  buzzer: { name: "Piezo Buzzer", spec: "Wired to D1", text: "Makes tones. Turn on sound in the toolbar to hear it." },
} as const;
export type PartId = keyof typeof PARTS;

export const pinX = (i: number) => -3.25 + i * 0.5;
const ANALOG_LABELS = ["5V", "3V3", "GND", "GND", "A0", "A1", "A2", "A3", "A4", "A5"];
const analogX = (i: number) => -2.5 + i * 0.5 + (i > 3 ? 0.4 : 0);

function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  draw(cv.getContext("2d")!);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function drawSilk(c: CanvasRenderingContext2D) {
  c.scale(2, 2);
  c.fillStyle = "#0b4f6c";
  c.fillRect(0, 0, 1200, 800);
  const X = (x: number) => (x + 6) * 100;
  const Z = (z: number) => (z + 4) * 100;
  // copper traces from the MCU
  c.strokeStyle = "rgba(90,200,220,.22)";
  c.lineWidth = 4;
  const trace = (x1: number, z1: number, x2: number, z2: number) => {
    c.beginPath();
    c.moveTo(X(x1), Z(z1));
    const mz = (z1 + z2) / 2;
    c.lineTo(X(x1), Z(mz - 0.2));
    c.lineTo(X(x2), Z(mz + 0.2));
    c.lineTo(X(x2), Z(z2));
    c.stroke();
  };
  for (let i = 0; i < 14; i++) trace(pinX(i), -3.4, -0.6 + i * 0.13, 0);
  for (let i = 0; i < 10; i++) trace(-0.5 + i * 0.17, 1.8, analogX(i), 3.4);
  [[-5, -1.8, -3.6, -1.6], [-3.6, -1.4, -0.7, 0.6], [-5, 1.8, -3.8, 1.8], [-2, 1, -0.7, 0.9], [1.3, 0.8, 3.6, -0.6], [1.3, 1.2, 3.2, 1.9], [1.3, 1.5, 5, 1.9]].forEach(
    ([a, b, d, e]) => trace(a, b, d, e),
  );
  c.fillStyle = "rgba(200,180,100,.55)";
  for (let i = 0; i < 160; i++) {
    c.beginPath();
    c.arc((i * 373) % 1180 + 10, (i * 211) % 780 + 10, 3, 0, 7);
    c.fill();
  }
  c.fillStyle = "#eef8ff";
  c.textAlign = "center";
  c.textBaseline = "middle";
  const text = (s: string, x: number, z: number, size = 18, bold = true) => {
    c.font = `${bold ? 700 : 500} ${size}px ui-monospace, monospace`;
    c.fillText(s, X(x), Z(z));
  };
  for (let i = 0; i < 14; i++) text(`${PWM_PINS.includes(i) ? "~" : ""}${i}`, pinX(i), -3.15);
  ANALOG_LABELS.forEach((l, i) => text(l, analogX(i), 3.15, 16));
  text("DIGITAL (PWM ~)", 0, -2.88, 16);
  text("POWER", -1.75, 2.87, 16);
  text("ANALOG IN", 1.4, 2.87, 16);
  BAR_PINS.forEach((p) => text(`D${p}`, pinX(p), -1.95, 14, false));
  text("L·13", pinX(13), -1.95, 14);
  text("NOVA-32", 3.8, -2.35, 52);
  text("DEVELOPMENT BOARD · REV C", 3.8, -1.93, 15, false);
  text("RESET", -5, -2.55, 16);
  text("BTN·D12", 3.2, 2.6, 16);
  text("POT·A0", 5, 2.75, 16);
  text("BUZZ·D1", -2.3, 2.72, 14);
  text("RGB", -1.9, -0.4, 16);
  text("ON", -4.2, 0.45, 16);
  text("16MHz", -2, 1.55, 14);
  c.strokeStyle = "#eef8ff";
  c.lineWidth = 2;
  c.strokeRect(X(-1.2), Z(-0.6), 300, 300);
  c.strokeRect(X(pinX(2) - 0.3), Z(-2.65), 360, 55);
}

type Common = {
  explode: boolean;
  selected: PartId | null;
  onSelect: (p: PartId) => void;
  onHover: (p: PartId | null) => void;
};

function Part({ id, at, lift = 1, size, children, explode, selected, onSelect, onHover }: Common & { id: PartId; at: [number, number]; lift?: number; size: [number, number]; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    if (ref.current) ref.current.position.y = THREE.MathUtils.damp(ref.current.position.y, explode ? lift : 0, 6, dt);
  });
  const outline = useMemo(() => new THREE.EdgesGeometry(new THREE.BoxGeometry(size[0], 0.02, size[1])), [size[0], size[1]]);
  return (
    <group
      ref={ref}
      position={[at[0], 0, at[1]]}
      onClick={(e) => {
        e.stopPropagation();
        if (e.delta < 6) onSelect(id);
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        onHover(id);
        document.body.style.cursor = "pointer";
      }}
      onPointerOut={() => {
        onHover(null);
        document.body.style.cursor = "auto";
      }}
    >
      {children}
      {selected === id && (
        <lineSegments geometry={outline} position-y={0.04}>
          <lineBasicMaterial color="#67e8f9" toneMapped={false} />
        </lineSegments>
      )}
    </group>
  );
}

const Metal = ({ color = "#cfd4da", rough = 0.3 }) => <meshStandardMaterial color={color} metalness={0.85} roughness={rough} />;
const Plastic = ({ color = "#16181d", rough = 0.55 }) => <meshStandardMaterial color={color} roughness={rough} metalness={0.1} />;

function Box({ p, s, children }: { p: [number, number, number]; s: [number, number, number]; children: ReactNode }) {
  return (
    <mesh position={p} castShadow receiveShadow>
      <boxGeometry args={s} />
      {children}
    </mesh>
  );
}
function Cyl({ p, r, h, children, seg = 32 }: { p: [number, number, number]; r: number; h: number; children: ReactNode; seg?: number }) {
  return (
    <mesh position={p} castShadow receiveShadow>
      <cylinderGeometry args={[r, r, h, seg]} />
      {children}
    </mesh>
  );
}

let haloTex: THREE.Texture;
const halo = () =>
  (haloTex ??= canvasTexture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.25, "rgba(255,255,255,.45)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  }));

function Led({ p = [0, 0, 0], color, level, r = 0.13 }: { p?: [number, number, number]; color: string | THREE.Color; level: number; r?: number }) {
  const col = new THREE.Color(color);
  return (
    <group position={p}>
      <Box p={[0, 0.05, 0]} s={[r * 2.6, 0.1, r * 2]}>
        <Plastic color="#e8e8e0" />
      </Box>
      <mesh position-y={0.11}>
        <sphereGeometry args={[r, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color={col.clone().multiplyScalar(0.25 + level * 0.75)} emissive={col} emissiveIntensity={level * 2.5} toneMapped={false} />
      </mesh>
      <sprite position-y={0.25} scale={r * 11} raycast={() => null} visible={level > 0.02}>
        <spriteMaterial map={halo()} color={col} opacity={level * 0.85} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </sprite>
    </group>
  );
}

function Chip({ w, d, label, sub, pins }: { w: number; d: number; label: string; sub: string; pins: number }) {
  const tex = useMemo(
    () =>
      canvasTexture(512, 512, (c) => {
        c.fillStyle = "#1b1d22";
        c.fillRect(0, 0, 512, 512);
        c.fillStyle = "#c9ced6";
        c.textAlign = "center";
        c.font = "700 96px ui-monospace, monospace";
        c.fillText(label, 256, 250);
        c.font = "500 44px ui-monospace, monospace";
        c.fillText(sub, 256, 330);
        c.beginPath();
        c.arc(70, 440, 22, 0, 7);
        c.fill();
      }),
    [label, sub],
  );
  const step = (w * 0.85) / pins;
  return (
    <group>
      <Box p={[0, 0.17, 0]} s={[w, 0.24, d]}>
        <Plastic />
      </Box>
      <mesh rotation-x={-Math.PI / 2} position-y={0.292}>
        <planeGeometry args={[w * 0.96, d * 0.96]} />
        <meshStandardMaterial map={tex} roughness={0.6} />
      </mesh>
      {Array.from({ length: pins }, (_, i) => {
        const o = -w * 0.425 + step * (i + 0.5);
        return (
          <group key={i}>
            {[-1, 1].map((s) => (
              <group key={s}>
                <Box p={[o, 0.06, s * (d / 2 + 0.1)]} s={[step * 0.45, 0.05, 0.22]}>
                  <Metal />
                </Box>
                <Box p={[s * (w / 2 + 0.1), 0.06, o]} s={[0.22, 0.05, step * 0.45]}>
                  <Metal />
                </Box>
              </group>
            ))}
          </group>
        );
      })}
    </group>
  );
}

function Oled({ lines }: { lines: string[] }) {
  const { cv, tex } = useMemo(() => {
    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = 256;
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    return { cv, tex };
  }, []);
  const key = lines.join("|");
  useEffect(() => {
    const c = cv.getContext("2d")!;
    c.fillStyle = "#020409";
    c.fillRect(0, 0, 512, 256);
    c.textAlign = "center";
    c.fillStyle = "#facc15";
    c.font = "700 36px ui-monospace, monospace";
    c.fillText(lines[0] ?? "", 256, 48);
    c.fillRect(20, 66, 472, 3);
    c.fillStyle = "#7dd3fc";
    c.font = "700 56px ui-monospace, monospace";
    c.fillText(lines[1] ?? "", 256, 145, 480);
    c.fillText(lines[2] ?? "", 256, 220, 480);
    tex.needsUpdate = true;
  }, [key]);
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={0.272}>
      <planeGeometry args={[2.7, 1.35]} />
      <meshBasicMaterial map={tex} toneMapped={false} />
    </mesh>
  );
}

function Header({ xs, onPin, levels }: { xs: number[]; onPin?: (i: number) => void; levels?: number[] }) {
  return (
    <>
      {xs.map((x, i) => (
        <group
          key={i}
          position-x={x}
          onClick={onPin ? (e) => e.delta < 6 && onPin(i) : undefined}
        >
          <Box p={[0, 0.22, 0]} s={[0.48, 0.44, 0.48]}>
            <Plastic />
          </Box>
          <Box p={[0, 0.445, 0]} s={[0.2, 0.02, 0.2]}>
            <meshStandardMaterial color={levels && levels[i] > 0.02 ? "#fde047" : "#b08d3c"} emissive="#facc15" emissiveIntensity={(levels?.[i] ?? 0) * 2} metalness={0.6} roughness={0.3} toneMapped={false} />
          </Box>
        </group>
      ))}
    </>
  );
}

export default function Board({
  frame,
  pot,
  button,
  onButton,
  onPotDrag,
  onReset,
  onPin,
  ...common
}: Common & {
  frame: Frame;
  pot: number;
  button: boolean;
  onButton: (v: boolean) => void;
  onPotDrag: (e: ThreeEvent<PointerEvent>) => void;
  onReset: () => void;
  onPin: (i: number) => void;
}) {
  const silk = useMemo(() => canvasTexture(2400, 1600, drawSilk), []);
  const d = frame.d;
  const rgb = new THREE.Color(d[9], d[10], d[11]);
  const rgbLevel = Math.max(d[9], d[10], d[11]);
  const rgbColor = rgbLevel > 0.01 ? rgb.clone().multiplyScalar(1 / rgbLevel) : new THREE.Color("#888");

  return (
    <group>
      {/* PCB */}
      <RoundedBox args={[12.2, 0.24, 8.2]} radius={0.1} position-y={-0.135} receiveShadow castShadow>
        <meshStandardMaterial color="#083d55" roughness={0.5} />
      </RoundedBox>
      <mesh rotation-x={-Math.PI / 2} position-y={0.001} receiveShadow>
        <planeGeometry args={[12, 8]} />
        <meshStandardMaterial map={silk} roughness={0.55} metalness={0.15} />
      </mesh>
      {[[-5.65, -3.65], [5.65, -3.65], [-5.65, 3.65], [5.65, 3.65]].map(([x, z], i) => (
        <group key={i} position={[x, 0, z]}>
          <Cyl p={[0, 0.01, 0]} r={0.27} h={0.02}>
            <Metal color="#d8b45a" />
          </Cyl>
          <Cyl p={[0, 0.02, 0]} r={0.15} h={0.02}>
            <meshBasicMaterial color="#05070c" />
          </Cyl>
        </group>
      ))}

      <Part id="mcu" at={[0.3, 0.9]} lift={2.2} size={[2.7, 2.7]} {...common}>
        <Chip w={2.1} d={2.1} label="NV328" sub="NOVA · 2638" pins={11} />
      </Part>
      <Part id="uart" at={[-3.6, -1.5]} lift={1.6} size={[1.4, 1.4]} {...common}>
        <Chip w={0.9} d={0.9} label="U2" sub="UART" pins={5} />
      </Part>

      <Part id="usb" at={[-5.5, -1.3]} lift={1.2} size={[1.9, 1.5]} {...common}>
        <RoundedBox args={[1.7, 0.6, 1.3]} radius={0.22} position={[-0.1, 0.32, 0]} castShadow>
          <Metal />
        </RoundedBox>
        <Box p={[-0.96, 0.32, 0]} s={[0.02, 0.3, 0.95]}>
          <Plastic color="#050505" />
        </Box>
      </Part>
      <Part id="jack" at={[-5.4, 1.8]} lift={1.2} size={[2, 1.6]} {...common}>
        <Box p={[-0.1, 0.5, 0]} s={[1.7, 1, 1.4]}>
          <Plastic />
        </Box>
        <mesh position={[-0.96, 0.55, 0]} rotation-y={-Math.PI / 2}>
          <circleGeometry args={[0.36, 32]} />
          <meshBasicMaterial color="#000" />
        </mesh>
      </Part>
      <Part id="reg" at={[-3.6, 1.7]} lift={1.4} size={[1.3, 1.5]} {...common}>
        <Box p={[0, 0.2, 0]} s={[0.9, 0.3, 0.75]}>
          <Plastic />
        </Box>
        <Box p={[0, 0.08, -0.55]} s={[0.7, 0.08, 0.35]}>
          <Metal />
        </Box>
        {[-0.28, 0, 0.28].map((x) => (
          <Box key={x} p={[x, 0.08, 0.5]} s={[0.12, 0.06, 0.3]}>
            <Metal />
          </Box>
        ))}
      </Part>

      {/* passives */}
      {[[-3, 0.2], [-2.3, 0.2]].map(([x, z]) => (
        <group key={x} position={[x, 0, z]}>
          <Cyl p={[0, 0.32, 0]} r={0.28} h={0.64}>
            <Metal rough={0.4} />
          </Cyl>
          <Cyl p={[0, 0.65, 0]} r={0.24} h={0.02}>
            <Metal color="#8a929c" />
          </Cyl>
        </group>
      ))}
      {Array.from({ length: 14 }, (_, i) => {
        const x = i < 7 ? -1.6 + i * 0.3 : 1.95;
        const z = i < 7 ? -1.05 : -0.2 + (i - 7) * 0.33;
        return (
          <group key={i} position={[x, 0, z]} rotation-y={i < 7 ? 0 : Math.PI / 2}>
            <Box p={[0, 0.05, 0]} s={[0.14, 0.09, 0.26]}>
              <Plastic color={i % 3 ? "#26221d" : "#a77b4a"} />
            </Box>
            {[-0.15, 0.15].map((o) => (
              <Box key={o} p={[0, 0.045, o]} s={[0.15, 0.08, 0.06]}>
                <Metal />
              </Box>
            ))}
          </group>
        );
      })}

      <Part id="xtal" at={[-2, 1.1]} lift={1.8} size={[1.2, 0.7]} {...common}>
        <RoundedBox args={[0.95, 0.35, 0.45]} radius={0.17} position-y={0.18} castShadow>
          <Metal />
        </RoundedBox>
      </Part>

      <Part id="digital" at={[0, -3.6]} lift={0.8} size={[7.2, 0.7]} {...common}>
        <Header xs={Array.from({ length: 14 }, (_, i) => pinX(i))} levels={d} onPin={onPin} />
      </Part>
      <Part id="analog" at={[0, 3.6]} lift={0.8} size={[6, 0.7]} {...common}>
        <Header xs={ANALOG_LABELS.map((_, i) => analogX(i))} />
      </Part>

      <Part id="leds" at={[0, -2.38]} lift={1.3} size={[7, 0.6]} {...common}>
        <group position-x={0}>
          {BAR_PINS.map((p, k) => (
            <Led key={p} p={[pinX(p), 0, 0]} color={["#ff3b3b", "#ff7a1a", "#ffb31a", "#ffe11a", "#a6f22a", "#2ee66b", "#22e6c0"][k]} level={d[p]} />
          ))}
        </group>
      </Part>
      <Part id="led13" at={[pinX(13), -2.38]} lift={1.5} size={[0.6, 0.6]} {...common}>
        <Led color="#ffb020" level={d[13]} />
      </Part>
      <group position={[-4.2, 0, 0.1]}>
        <Led color="#3dff6e" level={0.8} r={0.09} />
      </group>
      <Part id="rgb" at={[-1.9, -0.8]} lift={2} size={[0.9, 0.7]} {...common}>
        <Led color={rgbColor} level={rgbLevel} r={0.22} />
      </Part>

      <Part id="oled" at={[3.7, -0.55]} lift={2} size={[3.4, 2.2]} {...common}>
        <Box p={[0, 0.13, 0]} s={[3.1, 0.26, 1.9]}>
          <Plastic color="#0a0c12" rough={0.25} />
        </Box>
        <Oled lines={frame.oled} />
      </Part>

      <Part id="button" at={[3.2, 1.8]} lift={1.5} size={[1.3, 1.3]} {...common}>
        <Box p={[0, 0.18, 0]} s={[1.1, 0.36, 1.1]}>
          <Metal />
        </Box>
        <group
          position-y={button ? -0.1 : 0}
          onPointerDown={(e) => {
            e.stopPropagation();
            onButton(true);
          }}
        >
          <Cyl p={[0, 0.5, 0]} r={0.36} h={0.3}>
            <Plastic color={button ? "#ef4444" : "#b91c1c"} rough={0.35} />
          </Cyl>
        </group>
      </Part>

      <Part id="pot" at={[5, 1.8]} lift={1.7} size={[1.6, 1.6]} {...common}>
        <Box p={[0, 0.2, 0]} s={[1.3, 0.4, 1.3]}>
          <Plastic color="#1d4ed8" />
        </Box>
        <group rotation-y={THREE.MathUtils.degToRad(135 - (pot / 1023) * 270)} onPointerDown={onPotDrag}>
          <Cyl p={[0, 0.75, 0]} r={0.55} h={0.7}>
            <Plastic color="#e5e7eb" rough={0.4} />
          </Cyl>
          <Box p={[0, 1.11, -0.28]} s={[0.1, 0.03, 0.45]}>
            <Plastic color="#ef4444" />
          </Box>
        </group>
      </Part>

      <Part id="reset" at={[-5, -3]} lift={1} size={[0.9, 0.7]} {...common}>
        <Box p={[0, 0.13, 0]} s={[0.7, 0.26, 0.55]}>
          <Metal />
        </Box>
        <group
          onClick={(e) => e.delta < 6 && onReset()}
        >
          <Cyl p={[0, 0.34, 0]} r={0.17} h={0.18}>
            <Plastic color="#dc2626" />
          </Cyl>
        </group>
      </Part>

      <Part id="buzzer" at={[-2.3, 2.15]} lift={1.6} size={[1.2, 1.2]} {...common}>
        <Cyl p={[0, 0.32, 0]} r={0.48} h={0.64}>
          <Plastic />
        </Cyl>
        <Cyl p={[0, 0.645, 0]} r={0.12} h={0.02}>
          <meshBasicMaterial color={frame.tone ? "#22d3ee" : "#000"} />
        </Cyl>
      </Part>
    </group>
  );
}
