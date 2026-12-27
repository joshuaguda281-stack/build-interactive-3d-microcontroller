export type SketchId = "blink" | "chaser" | "breathe" | "traffic" | "button" | "analog" | "theremin" | "manual";

export interface Inputs {
  pot: number; // 0..1023
  button: boolean;
  speed: number;
}

export interface Frame {
  d: number[]; // D0..D13 duty 0..1
  tone: number; // Hz, 0 = silent
  oled: string[];
  log?: string;
}

export const PWM_PINS = [3, 5, 6, 9, 10, 11];
export const BAR_PINS = [2, 3, 4, 5, 6, 7, 8]; // LED bar
// RGB LED on D9/D10/D11, buzzer on D1, button on D12, built-in LED on D13

export const SKETCHES: Record<SketchId, { name: string; desc: string; code: string }> = {
  blink: {
    name: "Blink",
    desc: "The classic hello world on D13.",
    code: `void loop() {
  digitalWrite(13, HIGH);
  delay(500);
  digitalWrite(13, LOW);
  delay(500);
}`,
  },
  chaser: {
    name: "LED Chaser",
    desc: "A light bounces along D2–D8.",
    code: `void loop() {
  for (int p = 2; p <= 8; p++) flash(p, 90);
  for (int p = 7; p >= 3; p--) flash(p, 90);
}`,
  },
  breathe: {
    name: "RGB Breathe",
    desc: "PWM colour mixing on D9, D10, D11.",
    code: `void loop() {
  float t = millis() / 900.0;
  analogWrite(9,  wave(t));
  analogWrite(10, wave(t + 2.09));
  analogWrite(11, wave(t + 4.18));
}`,
  },
  traffic: {
    name: "Traffic Light",
    desc: "Red D2, amber D5, green D8. Button requests a crossing.",
    code: `void loop() {
  show(RED);    wait(3000);
  show(GREEN);  wait(4000); // or button
  show(AMBER);  wait(1200);
}`,
  },
  button: {
    name: "Button Counter",
    desc: "Press the on-board button to count in binary on D2–D8.",
    code: `void loop() {
  if (pressed(12)) count++;
  writeBinary(2, 8, count);
  digitalWrite(13, digitalRead(12));
}`,
  },
  analog: {
    name: "Analog Meter",
    desc: "Turn the potentiometer to drive the LED bar.",
    code: `void loop() {
  int v = analogRead(A0);
  int n = map(v, 0, 1023, 0, 7);
  bar(2, n);
  analogWrite(9, v / 4);
}`,
  },
  theremin: {
    name: "Theremin",
    desc: "Hold the button to play. The pot sets pitch (enable sound).",
    code: `void loop() {
  int hz = map(analogRead(A0), 0, 1023, 120, 1200);
  if (digitalRead(12)) tone(1, hz);
  else noTone(1);
}`,
  },
  manual: {
    name: "Manual GPIO",
    desc: "Click header pins (or the pin grid) to toggle them.",
    code: `void loop() {
  // you are the firmware:
  // click any digital pin
}`,
  },
};

export function createRunner(id: SketchId) {
  let t = 0; // sketch ms
  let prevButton = false;
  let count = 0;
  let phase = 0; // traffic phase
  let phaseStart = 0;
  let lastLog = -1e9;
  let prevKey = "";

  return (dt: number, inp: Inputs, manual: boolean[]): Frame => {
    t += dt * inp.speed;
    const d = Array(14).fill(0) as number[];
    let tone = 0;
    let log: string | undefined;
    let oled: string[] = [];
    const pressedEdge = inp.button && !prevButton;
    prevButton = inp.button;
    const changed = (key: string, msg: string) => {
      if (key !== prevKey) {
        prevKey = key;
        log = msg;
      }
    };
    const periodic = (ms: number, msg: string) => {
      if (t - lastLog >= ms) {
        lastLog = t;
        log = msg;
      }
    };

    switch (id) {
      case "blink": {
        const on = t % 1000 < 500;
        d[13] = on ? 1 : 0;
        changed(String(on), `LED ${on ? "ON" : "OFF"}`);
        oled = ["D13", on ? "■ HIGH" : "□ LOW"];
        break;
      }
      case "chaser": {
        const i = Math.floor(t / 90) % 12;
        const pos = i < 7 ? i : 12 - i;
        d[2 + pos] = 1;
        if (pos === 0 || pos === 6) changed(String(pos), `bounce at D${2 + pos}`);
        oled = ["CHASER", ".".repeat(pos) + "O" + ".".repeat(6 - pos)];
        break;
      }
      case "breathe": {
        const s = t / 900;
        [0, 2.09, 4.18].forEach((o, k) => (d[9 + k] = Math.pow((Math.sin(s + o) + 1) / 2, 2)));
        const v = [9, 10, 11].map((p) => Math.round(d[p] * 255));
        periodic(500, `R=${v[0]} G=${v[1]} B=${v[2]}`);
        oled = [`R ${v[0]}  G ${v[1]}`, `B ${v[2]}`];
        break;
      }
      case "traffic": {
        const durations = [3000, 4000, 1200];
        const names = ["RED - stop", "GREEN - go", "AMBER - wait"];
        if (phase === 1 && pressedEdge && t - phaseStart < 3400) {
          phaseStart = t - 3400;
          log = "crossing requested";
        }
        if (t - phaseStart >= durations[phase]) {
          phase = (phase + 1) % 3;
          phaseStart = t;
        }
        d[[2, 8, 5][phase]] = 1;
        if (!log) changed(String(phase), names[phase]);
        oled = [names[phase].split(" ")[0], `${Math.max(0, (durations[phase] - (t - phaseStart)) / 1000).toFixed(1)}s`];
        break;
      }
      case "button": {
        if (pressedEdge) {
          count = (count + 1) % 128;
          log = `count = ${count} (0b${count.toString(2).padStart(7, "0")})`;
        }
        BAR_PINS.forEach((p, k) => (d[p] = (count >> k) & 1));
        d[13] = inp.button ? 1 : 0;
        oled = ["COUNT", String(count)];
        break;
      }
      case "analog": {
        const n = Math.round((inp.pot / 1023) * 7);
        BAR_PINS.forEach((p, k) => (d[p] = k < n ? 1 : 0));
        d[9] = inp.pot / 1023;
        periodic(400, `analogRead(A0) = ${inp.pot}`);
        oled = [`A0 ${inp.pot}`, `${((inp.pot / 1023) * 5).toFixed(2)} V`];
        break;
      }
      case "theremin": {
        const hz = Math.round(120 + (inp.pot / 1023) * 1080);
        if (inp.button) {
          tone = hz;
          d[1] = 0.5;
          d[11] = inp.pot / 1023;
          d[9] = 1 - inp.pot / 1023;
          periodic(250, `tone ${hz} Hz`);
        }
        oled = [`${hz} Hz`, inp.button ? "♪ PLAYING" : "hold button"];
        break;
      }
      case "manual": {
        manual.forEach((v, i) => (d[i] = v ? 1 : 0));
        if (d[1]) tone = 440;
        const s = manual.map((v) => (v ? 1 : 0)).join("");
        changed(s, `D0..D13 = ${s}`);
        oled = ["MANUAL", `${manual.filter(Boolean).length} pins HIGH`];
        break;
      }
    }
    return { d, tone, oled: [SKETCHES[id].name, ...oled], log };
  };
}
