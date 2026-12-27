import { useCallback, useEffect, useRef, useState } from "react";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { ContactShadows, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import Board, { PARTS, type PartId } from "./Board";
import { createRunner, PWM_PINS, SKETCHES, type Frame, type SketchId } from "./sim";

type View = "iso" | "top" | "front";
const VIEWS: Record<View, [number, number, number]> = { iso: [5, 10, 11], top: [0, 16, 0.01], front: [0, 5, 14] };

function CameraRig({ view, nonce, dragging }: { view: View; nonce: number; dragging: boolean }) {
  const { camera, size } = useThree();
  const controls = useRef<any>(null);
  const goal = useRef<THREE.Vector3 | null>(null);
  useEffect(() => {
    const aspect = size.width / size.height;
    goal.current = new THREE.Vector3(...VIEWS[view]).multiplyScalar(Math.max(1, 1.45 / aspect));
  }, [view, nonce, size.width, size.height]);
  useFrame((_, dt) => {
    if (!goal.current) return;
    camera.position.lerp(goal.current, 1 - Math.exp(-5 * dt));
    controls.current?.update();
    if (camera.position.distanceTo(goal.current) < 0.05) goal.current = null;
  });
  return (
    <OrbitControls
      ref={controls}
      enabled={!dragging}
      enablePan={false}
      minDistance={5}
      maxDistance={50}
      maxPolarAngle={Math.PI / 2.1}
      onStart={() => (goal.current = null)}
    />
  );
}

const btn = "rounded-lg border px-3 py-1.5 text-xs font-medium transition ";
const idle = "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10";
const active = "border-cyan-400/60 bg-cyan-400/15 text-cyan-200";
const panel = "rounded-2xl border border-white/10 bg-slate-900/70 p-4 backdrop-blur";

export default function App() {
  const [sketch, setSketch] = useState<SketchId>("chaser");
  const [resetCount, setResetCount] = useState(0);
  const [running, setRunning] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [pot, setPot] = useState(512);
  const [button, setButton] = useState(false);
  const [manual, setManual] = useState<boolean[]>(Array(14).fill(false));
  const [frame, setFrame] = useState<Frame>({ d: Array(14).fill(0), tone: 0, oled: ["NOVA-32", "booting"] });
  const [logs, setLogs] = useState<{ id: number; text: string }[]>([]);
  const [selected, setSelected] = useState<PartId | null>("mcu");
  const [hover, setHover] = useState<PartId | null>(null);
  const [explode, setExplode] = useState(false);
  const [view, setView] = useState<View>("iso");
  const [nonce, setNonce] = useState(0);
  const [sound, setSound] = useState(false);
  const [dragging, setDragging] = useState(false);

  const inputs = useRef({ pot, button, speed, manual, running });
  inputs.current = { pot, button, speed, manual, running };
  // A quick tap must still be seen by the next firmware tick.
  const latched = useRef(false);
  const press = useCallback((v: boolean) => {
    if (v) latched.current = true;
    setButton(v);
  }, []);
  const logId = useRef(0);
  const logBox = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const run = createRunner(sketch);
    let last = performance.now();
    setLogs([{ id: logId.current++, text: `> boot: ${SKETCHES[sketch].name} @ 9600 baud` }]);
    const tick = () => {
      const now = performance.now();
      const dt = Math.min(100, now - last);
      last = now;
      const i = inputs.current;
      if (!i.running) return;
      const f = run(dt, { pot: i.pot, speed: i.speed, button: i.button || latched.current }, i.manual);
      latched.current = false;
      setFrame(f);
      if (f.log) setLogs((l) => [...l.slice(-60), { id: logId.current++, text: f.log! }]);
    };
    const h = setInterval(tick, 33);
    return () => clearInterval(h);
  }, [sketch, resetCount]);

  useEffect(() => {
    logBox.current?.scrollTo(0, logBox.current.scrollHeight);
  }, [logs]);

  // Buzzer audio
  const audio = useRef<{ ctx: AudioContext; osc: OscillatorNode; gain: GainNode } | null>(null);
  const toggleSound = () => {
    if (!audio.current) {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "square";
      gain.gain.value = 0;
      osc.connect(gain).connect(ctx.destination);
      osc.start();
      audio.current = { ctx, osc, gain };
    }
    audio.current.ctx.resume();
    setSound((s) => !s);
  };
  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    if (frame.tone) a.osc.frequency.setTargetAtTime(frame.tone, a.ctx.currentTime, 0.01);
    a.gain.gain.setTargetAtTime(sound && running && frame.tone ? 0.04 : 0, a.ctx.currentTime, 0.01);
  }, [frame.tone, sound, running]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space" || e.target instanceof HTMLButtonElement || e.target instanceof HTMLInputElement) return;
      e.preventDefault();
      if (!e.repeat) press(true);
    };
    const up = (e: KeyboardEvent) => e.code === "Space" && setButton(false);
    const release = () => setButton(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", release);
    window.addEventListener("blur", release);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      window.removeEventListener("blur", release);
    };
  }, [press]);

  const onPotDrag = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    setSelected("pot");
    setDragging(true);
    const startY = e.nativeEvent.clientY;
    const startX = e.nativeEvent.clientX;
    const start = inputs.current.pot;
    const move = (ev: PointerEvent) => setPot(Math.round(THREE.MathUtils.clamp(start + (startY - ev.clientY + ev.clientX - startX) * 5, 0, 1023)));
    const up = () => {
      setDragging(false);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const togglePin = (i: number) => {
    const next = sketch === "manual" ? [...manual] : frame.d.map((v) => v > 0.5);
    next[i] = !next[i];
    setManual(next);
    setSketch("manual");
    setRunning(true);
  };

  const reset = () => {
    setManual(Array(14).fill(false));
    setResetCount((c) => c + 1);
    setRunning(true);
  };

  const info = PARTS[hover ?? selected ?? "mcu"];

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-200 lg:h-screen lg:overflow-hidden">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight">
            NOVA<span className="text-cyan-400">-32</span> <span className="font-normal text-slate-400">3D Microcontroller Lab</span>
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          {(["iso", "top", "front"] as View[]).map((v) => (
            <button key={v} className={btn + (view === v ? active : idle)} onClick={() => { setView(v); setNonce((n) => n + 1); }}>
              {v === "iso" ? "3D" : v === "top" ? "Top" : "Front"}
            </button>
          ))}
          <button className={btn + (explode ? active : idle)} onClick={() => setExplode((x) => !x)}>Exploded view</button>
          <button className={btn + (sound ? active : idle)} onClick={toggleSound}>{sound ? "🔊 Sound on" : "🔇 Sound off"}</button>
        </div>
      </header>

      <main className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <aside className="order-2 flex shrink-0 flex-col gap-3 p-3 lg:order-1 lg:w-80 lg:overflow-y-auto">
          <section className={panel}>
            <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-slate-500">Sketch</h2>
            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(SKETCHES) as SketchId[]).map((id) => (
                <button key={id} className={btn + (sketch === id ? active : idle)} onClick={() => { setSketch(id); setRunning(true); }}>
                  {SKETCHES[id].name}
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs text-slate-400">{SKETCHES[sketch].desc}</p>
            <pre className="mt-2 overflow-x-auto rounded-lg bg-black/50 p-3 text-[11px] leading-relaxed text-emerald-300">{SKETCHES[sketch].code}</pre>
          </section>
        </aside>

        <div className="relative order-1 h-[60vh] min-w-0 lg:order-2 lg:h-auto lg:flex-1" style={{ touchAction: "none" }}>
          <Canvas shadows dpr={[1, 2]} camera={{ position: VIEWS.iso, fov: 42 }} onPointerMissed={() => setSelected(null)}>
            <color attach="background" args={["#070b16"]} />
            <hemisphereLight args={["#dbeafe", "#1e1b4b", 1.1]} />
            <directionalLight position={[6, 12, 5]} intensity={2.2} castShadow shadow-mapSize={[2048, 2048]} shadow-bias={-0.0005} shadow-camera-left={-9} shadow-camera-right={9} shadow-camera-top={9} shadow-camera-bottom={-9} />
            <directionalLight position={[-8, 5, -6]} intensity={0.9} color="#67e8f9" />
            <Board
              frame={frame}
              pot={pot}
              button={button}
              explode={explode}
              selected={selected}
              onSelect={setSelected}
              onHover={setHover}
              onButton={press}
              onPotDrag={onPotDrag}
              onReset={reset}
              onPin={togglePin}
            />
            <ContactShadows position={[0, -0.8, 0]} scale={22} blur={2.5} opacity={0.6} far={3} frames={1} />
            <gridHelper args={[60, 60, "#1e3a5f", "#111c30"]} position={[0, -0.82, 0]} />
            <CameraRig view={view} nonce={nonce} dragging={dragging} />
          </Canvas>
          <div className="pointer-events-none absolute left-3 top-3 max-w-xs rounded-xl border border-white/10 bg-slate-900/80 p-3 backdrop-blur">
            <div className="text-sm font-semibold text-cyan-300">{info.name}</div>
            <div className="font-mono text-[11px] text-amber-300">{info.spec}</div>
            <p className="mt-1 hidden text-xs text-slate-300 sm:block">{info.text}</p>
          </div>
          <div className="pointer-events-none absolute inset-x-0 bottom-2 text-center text-[11px] text-slate-500">
            Drag to orbit · Scroll to zoom · Click parts and pins · Hold Space for button
          </div>
        </div>

        <aside className="order-3 flex shrink-0 flex-col gap-3 p-3 lg:w-72 lg:overflow-y-auto">
          <section className={panel + " space-y-3"}>
            <div className="flex gap-2">
              <button className={btn + "flex-1 " + (running ? idle : active)} onClick={() => setRunning((r) => !r)}>{running ? "⏸ Pause" : "▶ Run"}</button>
              <button className={btn + "flex-1 " + idle} onClick={reset}>↺ Reset</button>
            </div>
            <label className="block text-xs text-slate-400">
              Clock speed <span className="float-right font-mono text-slate-200">{speed.toFixed(2)}×</span>
              <input type="range" min={0.25} max={3} step={0.25} value={speed} onChange={(e) => setSpeed(+e.target.value)} className="w-full accent-cyan-400" />
            </label>
            <label className="block text-xs text-slate-400">
              Potentiometer (A0) <span className="float-right font-mono text-slate-200">{pot}</span>
              <input type="range" min={0} max={1023} value={pot} onChange={(e) => setPot(+e.target.value)} className="w-full accent-cyan-400" />
            </label>
            <button
              className={btn + "w-full select-none py-3 " + (button ? "border-red-400 bg-red-500/40 text-white" : "border-red-400/30 bg-red-500/10 text-red-200")}
              style={{ touchAction: "none" }}
              onPointerDown={() => press(true)}
              onKeyDown={(e) => !e.repeat && (e.key === " " || e.key === "Enter") && press(true)}
              onKeyUp={() => setButton(false)}
              onContextMenu={(e) => e.preventDefault()}
            >
              Hold button (D12)
            </button>
          </section>
          <section className={panel}>
            <h2 className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-slate-500">Digital pins</h2>
            <div className="grid grid-cols-7 gap-1">
              {frame.d.map((v, i) => (
                <button key={i} onClick={() => togglePin(i)} aria-pressed={v > 0} aria-label={`Toggle pin D${i}`} className="rounded-md border border-white/10 py-1.5 font-mono text-[11px]" style={{ background: `rgba(250,204,21,${v * 0.85 + 0.04})`, color: v > 0.5 ? "#0f172a" : "#cbd5e1" }}>
                  {PWM_PINS.includes(i) ? "~" : ""}{i}
                </button>
              ))}
            </div>
          </section>
          <section className={panel + " flex min-h-40 flex-1 flex-col"}>
            <div className="mb-2 flex justify-between text-[11px] font-semibold uppercase tracking-widest text-slate-500">
              Serial monitor
              <button className="hover:text-slate-200" onClick={() => setLogs([])}>Clear</button>
            </div>
            <div ref={logBox} className="h-32 flex-auto overflow-y-auto rounded-lg bg-black/50 p-2 font-mono text-[11px] text-emerald-300 lg:h-0">
              {logs.map((l) => <div key={l.id}>{l.text}</div>)}
            </div>
          </section>
        </aside>
      </main>
    </div>
  );
}
